\set ON_ERROR_STOP 1
\pset tuples_only on
create role anon; create role authenticated; create schema auth;
grant usage on schema auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('t.uid', true),''), nullif(current_setting('request.jwt.claims', true),'')::json->>'sub')::uuid $$;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
\ir ../supabase/schema.sql
\ir ../supabase/schema.sql
insert into panel_admins values ('00000000-0000-0000-0000-000000000001');
create table keys(k text); grant all on keys to authenticated, anon;
set role authenticated; set t.uid = '00000000-0000-0000-0000-000000000001';
insert into keys select hl_pc_key('PC A');
set t.uid = '00000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from pcs) = 0, 'stranger sees pcs';
  begin perform hl_pc_key('X'); assert false, 'stranger made key'; exception when insufficient_privilege then null; end; end $$;
set role anon;
do $$ begin
  begin perform count(*) from pcs; assert false, 'anon read'; exception when insufficient_privilege then null; end;
  begin perform hl_ingest('wrong','[]'); assert false, 'wrong key ok'; exception when invalid_authorization_specification then null; end; end $$;
do $$ declare k text := (select k from keys); n text := now()::text; r jsonb; b jsonb; begin
  b := jsonb_build_array(
   jsonb_build_object('type','heartbeat','at',n,'cpu',40,'encoder',80,'version','2026.12.23.39'),
   jsonb_build_object('type','video_start','uid','1','run','r1','at',now()-interval '30 min','title','<b>T</b>','channel','C'),
   jsonb_build_object('type','stage_start','uid','2','run','r1','at',now()-interval '30 min','stage','download'),
   jsonb_build_object('type','stage_start','uid','3','run','r1','at',now()-interval '20 min','stage','voice'),
   jsonb_build_object('type','try_failed','uid','4','run','r1','at',n,'kind','service','message','Timeout after 31s api_key=abcdef123456 sk-abcdefghijklmnopqrst'),
   jsonb_build_object('type','try_failed','uid','5','run','r1','at',n,'kind','service','message','Timeout after 32s'),
   jsonb_build_object('type','nonsense','at',n),
   jsonb_build_object('type','video_start','uid','6','run','r2','at',now()-interval '9 min','title','Two','channel','C'),
   jsonb_build_object('type','video_done','uid','7','run','r2','at',n,'ai_cost',0.12,'voice_chars',9000));
  r := hl_ingest(k,b); assert r = '{"saved":8,"duplicate":0,"rejected":1}', r::text;
  r := hl_ingest(k,b); assert r->>'duplicate' = '7', r::text;
end $$;
reset role;
do $$ declare v videos; begin
  select * into v from videos where run='r1';
  assert v.status='running' and v.attempts=2 and jsonb_array_length(v.stages)=2, 'two tries '||v::text;
  assert not exists(select 1 from events where message ~ 'abcdef'), 'key leaked';
  assert hl_error_key('Timeout after 31s in C:\a\b.py') = hl_error_key('timeout after 7s in D:\x.py'), 'grouping';
end $$;
select hl_ingest((select k from keys), jsonb_build_array(jsonb_build_object('type','try_failed','uid','8','run','r1','at',now(),'kind','service','message','Timeout after 33s')));
do $$ declare v videos; begin select * into v from videos where run='r1';
  assert v.status='stuck' and v.ended_at is not null and v.stages->1->>'b' is not null, 'third try'; end $$;
update events set at = now()-interval '31 days' where uid='7'; update settings set last_cleanup = now()-interval '2 days';
select hl_ingest((select k from keys), '[]');
do $$ begin assert not exists(select 1 from events where uid='7'), 'cleanup'; end $$;
\echo ALL DATABASE TESTS PASSED
