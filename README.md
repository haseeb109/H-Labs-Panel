# H-Labs Panel

Sab PCs par chalne wale H-Labs ka ek panel: live haal, phansi hui videos ki wajah, 30 din ke logs, time, cost aur versions.

- `web/` panel. Koi build step nahi. Sample data: `?demo=1`
- `supabase/schema.sql` poora database, login ke rules aur `hl_ingest`, jahan PCs data bhejte hain
- `tests/` database aur browser ke tests

## Lagane ka tareeqa

1. Supabase par naya project banayein. SQL Editor mein `supabase/schema.sql` poora paste karke chalayein.
2. Authentication mein apna user (email, password) banayein, aur "Allow new users to sign up" band kar dein.
3. SQL Editor mein apne aap ko panel ki ijazat dein: `insert into panel_admins select id from auth.users where email = 'APNI EMAIL';`
4. Supabase ke **Connect** button se Project URL aur **publishable** key (`sb_publishable_...`) le kar `web/config.js` mein likhein. Secret ya service_role key kabhi nahi.
5. Cloudflare Pages ko is repo se jorein. Build command khali, output folder `web`.
6. Panel mein PCs screen par har PC add karein. Key ek dafa dikhti hai, woh usi PC par lagti hai.

## PC kya bhejta hai

`POST {SUPABASE_URL}/rest/v1/rpc/hl_ingest`, header `apikey: <public key>`, body `{"p_key": "hlp_...", "p_events": [...]}`. Ek dafa mein 500 events tak.

Har event: `type`, `at` (ISO waqt, timezone ke sath). `heartbeat` ke ilawa sab mein `uid` (is PC par unique) aur `run` (video ki id).

| type | matlab | mazeed fields |
|---|---|---|
| `heartbeat` | har 60 second | `cpu`, `encoder` (0 se 100), `version`, `os` |
| `video_start` | video shuru, ya nayi koshish | `title`, `channel`, `version` |
| `stage_start`, `stage_end` | marhala | `stage`: `download`, `script`, `voice`, `render` |
| `try_failed` | ek koshish nakam. 3 par video phansi hui | `message`, `kind`: `code`, `service`, `user` |
| `video_failed` | video ruk gayi | `message`, `kind` |
| `video_done` | tayyar | |
| `log` | log ki line | `message` |

`ai_cost` (USD) aur `voice_chars` kisi bhi video event mein aa sakte hain, hamesha us video ka ab tak ka total. Jawab `{"saved", "duplicate", "rejected"}` aata hai. 200 par queue se hata dein, warna baad mein wohi batch dobara bhejein: `uid` ki wajah se do dafa nahi ginta. Keys PC par hi log se hata dein; database sirf dusri hifazat hai.

## Tests

`bash tests/db.sh` aur `POSTGREST=/path/to/postgrest node tests/e2e.cjs` (Postgres aur Playwright chahiye).
