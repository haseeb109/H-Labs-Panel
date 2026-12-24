-- H-Labs Panel: poora database. Supabase ke SQL Editor mein ek dafa chalayein.
-- Dobara chalana bhi mehfooz hai: data delete nahi hota.

create table if not exists public.pcs (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 60),
  version text, os text, last_seen timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Key ka sirf hash rehta hai, aur alag table mein, taake panel bhi use na parh sake.
create table if not exists public.pc_keys (
  pc_id uuid primary key references public.pcs on delete cascade,
  key_hash bytea not null unique
);
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  pc_id uuid not null references public.pcs on delete cascade,
  run text not null,
  title text not null default '', channel text not null default '',
  status text not null default 'running' check (status in ('running','done','stuck')),
  started_at timestamptz not null, ended_at timestamptz,
  stages jsonb not null default '[]',          -- [{s, a, b}]
  attempts int not null default 0,
  cause text, cause_kind text check (cause_kind in ('code','service','user')), error_key text,
  ai_cost numeric not null default 0, voice_chars int not null default 0,
  version text, updated_at timestamptz not null default now(),
  unique (pc_id, run)
);
create index if not exists videos_updated on public.videos (updated_at);
create index if not exists videos_started on public.videos (started_at);
create table if not exists public.events (
  id bigint generated always as identity primary key,
  pc_id uuid not null references public.pcs on delete cascade,
  video_id uuid references public.videos on delete cascade,
  uid text not null, at timestamptz not null, type text not null, stage text, message text,
  unique (pc_id, uid)                          -- dobara bheja gaya event do dafa nahi ginta
);
create index if not exists events_video on public.events (video_id, at);
create index if not exists events_at on public.events (at);
create table if not exists public.samples (
  pc_id uuid not null references public.pcs on delete cascade,
  at timestamptz not null, cpu real, encoder real,
  primary key (pc_id, at)
);
create index if not exists samples_at on public.samples (at);
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  voice_usd_per_1000_chars numeric,            -- null = rate abhi maloom nahi
  daily_target int not null default 3, ready_by_hour int not null default 15,
  last_cleanup timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict do nothing;
create table if not exists public.panel_admins (user_id uuid primary key);

-- ---------- Kaun kya dekh sakta hai ----------
create or replace function public.is_panel_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.panel_admins where user_id = auth.uid()) $$;

do $$ declare t text; begin
  foreach t in array array['pcs','pc_keys','videos','events','samples','settings','panel_admins'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists admin_read on public.%I', t);
    if t not in ('pc_keys','panel_admins') then
      execute format('grant select on public.%I to authenticated', t);
      execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_panel_admin()))', t);
    end if;
  end loop;
end $$;
grant update (voice_usd_per_1000_chars, daily_target, ready_by_hour) on public.settings to authenticated;
drop policy if exists admin_update on public.settings;
create policy admin_update on public.settings for update to authenticated
  using ((select public.is_panel_admin())) with check ((select public.is_panel_admin()));

-- ---------- Madadgar functions ----------
-- Dusri hifazat: H-Labs khud bhi keys hatata hai, yeh phir bhi aam shaklein chhupata hai.
create or replace function public.hl_clean(t text, n int) returns text
language sql immutable set search_path = '' as $$
  select left(regexp_replace(regexp_replace(t,
    '(sk-|AIza|gh[pousr]_|github_pat_|xox[a-z]-|eyJ)[A-Za-z0-9_\-\.]{12,}', '[hidden]', 'g'),
    '((api[_-]?key|token|secret|password|authorization)["'']?\s*[:=]\s*["'']?(bearer\s+)?)[^\s"''&,]{6,}', '\1[hidden]', 'gi'), n)
$$;
-- Ek hi ghalti, alag number ya path ke sath, ek hi card mein aaye.
create or replace function public.hl_error_key(t text) returns text
language sql immutable set search_path = '' as $$
  select md5(regexp_replace(regexp_replace(lower(coalesce(t,'')), '([a-z]:)?[\\/][^\s"'']+', '<path>', 'g'), '[0-9a-f]*[0-9][0-9a-f]*', '#', 'g'))
$$;
create or replace function public.hl_close_stages(s jsonb, t timestamptz) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(case when e->>'b' is null
    then e || jsonb_build_object('b', greatest(t, (e->>'a')::timestamptz)) else e end order by o), '[]')
  from jsonb_array_elements(s) with ordinality x(e, o)
$$;

-- ---------- PC yahan data bhejta hai ----------
create or replace function public.hl_ingest(p_key text, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pc uuid; e jsonb; ty text; t timestamptz; v public.videos; msg text; ins bigint;
  saved int := 0; dup int := 0; bad int := 0;
begin
  select pc_id into pc from public.pc_keys where key_hash = sha256(convert_to(coalesce(p_key,''), 'UTF8'));
  if pc is null then raise exception 'unknown key' using errcode = '28000'; end if;
  if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) > 500 then
    raise exception 'events must be an array of at most 500' using errcode = '22023'; end if;
  -- Ek PC ke do batches ek sath na chalein.
  update public.pcs set last_seen = now(), updated_at = now() where id = pc;

  for e in select * from jsonb_array_elements(p_events) loop
    begin
      ty := e->>'type'; t := least((e->>'at')::timestamptz, now());
      if t is null or ty is null then raise exception 'at and type needed'; end if;
      if e ? 'version' or e ? 'os' then
        update public.pcs set version = coalesce(left(e->>'version',40), version), os = coalesce(left(e->>'os',80), os) where id = pc;
      end if;
      if t < now() - interval '30 days' then dup := dup + 1; continue; end if;

      if ty = 'heartbeat' then
        if e ? 'cpu' or e ? 'encoder' then
          insert into public.samples values (pc, t, (e->>'cpu')::real, (e->>'encoder')::real) on conflict do nothing;
        end if;
        saved := saved + 1; continue;
      end if;
      if ty not in ('video_start','stage_start','stage_end','try_failed','video_failed','video_done','log') then
        raise exception 'unknown type'; end if;
      if coalesce(e->>'uid','') = '' or coalesce(e->>'run','') = '' then raise exception 'uid and run needed'; end if;
      if exists (select 1 from public.events where pc_id = pc and uid = e->>'uid') then dup := dup + 1; continue; end if;

      msg := public.hl_clean(e->>'message', 8000);
      insert into public.videos (pc_id, run, started_at) values (pc, e->>'run', t) on conflict do nothing;
      select * into v from public.videos where pc_id = pc and run = e->>'run' for update;
      insert into public.events (pc_id, video_id, uid, at, type, stage, message)
        values (pc, v.id, e->>'uid', t, ty, left(e->>'stage',60), msg) returning id into ins;

      v.title := coalesce(public.hl_clean(e->>'title',200), v.title);
      v.channel := coalesce(left(e->>'channel',80), v.channel);
      v.version := coalesce(left(e->>'version',40), v.version);
      v.ai_cost := coalesce((e->>'ai_cost')::numeric, v.ai_cost);        -- ab tak ka total
      v.voice_chars := coalesce((e->>'voice_chars')::int, v.voice_chars); -- ab tak ka total

      if ty in ('video_start','stage_start') then
        if ty = 'video_start' then v.attempts := 0; v.stages := public.hl_close_stages(v.stages, t); end if;
        v.status := 'running'; v.ended_at := null;
        if ty = 'video_start' then v.cause := null; v.cause_kind := null; v.error_key := null; end if;
      end if;
      if ty = 'stage_start' then
        v.stages := public.hl_close_stages(v.stages, t) || jsonb_build_object('s', left(coalesce(e->>'stage','?'),60), 'a', t, 'b', null);
      elsif ty = 'stage_end' then
        v.stages := public.hl_close_stages(v.stages, t);
      elsif ty in ('try_failed','video_failed') then
        if ty = 'try_failed' then v.attempts := v.attempts + 1; end if;
        v.cause := coalesce(left(msg,600), v.cause, 'Wajah nahi bheji gayi');
        v.cause_kind := coalesce(e->>'kind', v.cause_kind);
        v.error_key := public.hl_error_key(v.cause);
        if ty = 'video_failed' or v.attempts >= 3 then
          v.status := 'stuck'; v.ended_at := t; v.stages := public.hl_close_stages(v.stages, t); end if;
      elsif ty = 'video_done' then
        v.status := 'done'; v.ended_at := t; v.stages := public.hl_close_stages(v.stages, t);
        v.cause := null; v.cause_kind := null; v.error_key := null;
      end if;

      update public.videos set title=v.title, channel=v.channel, status=v.status, ended_at=v.ended_at, stages=v.stages,
        attempts=v.attempts, cause=v.cause, cause_kind=v.cause_kind, error_key=v.error_key, ai_cost=v.ai_cost,
        voice_chars=v.voice_chars, version=v.version, updated_at=now() where id = v.id;
      saved := saved + 1;
    exception when others then bad := bad + 1;  -- ek kharab event poori queue na roke
    end;
  end loop;

  -- 30 din se purana data, din mein ek dafa. Alag cron ki zaroorat nahi.
  update public.settings set last_cleanup = now() where id = 1 and last_cleanup < now() - interval '1 day';
  if found then
    delete from public.events where at < now() - interval '30 days';
    delete from public.samples where at < now() - interval '30 days';
    delete from public.videos where coalesce(ended_at, updated_at) < now() - interval '30 days';
  end if;
  return jsonb_build_object('saved', saved, 'duplicate', dup, 'rejected', bad);
end $$;

-- ---------- Admin: naya PC, ya purane PC ki nayi key ----------
create or replace function public.hl_pc_key(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare k text := 'hlp_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); pc uuid;
begin
  if not public.is_panel_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.pcs (name) values (trim(p_name)) on conflict (name) do update set updated_at = now() returning id into pc;
  insert into public.pc_keys values (pc, sha256(convert_to(k,'UTF8'))) on conflict (pc_id) do update set key_hash = excluded.key_hash;
  return k;
end $$;

revoke all on function public.hl_ingest(text,jsonb), public.hl_pc_key(text), public.is_panel_admin(),
  public.hl_clean(text,int), public.hl_error_key(text), public.hl_close_stages(jsonb,timestamptz) from public, anon, authenticated;
grant execute on function public.hl_ingest(text,jsonb) to anon;
grant execute on function public.hl_pc_key(text), public.is_panel_admin() to authenticated;
