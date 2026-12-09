# SHOWHAUS landing skeleton

Barebone structure; the visual design goes on top without touching behaviour.

| File | Who edits it | What it holds |
|---|---|---|
| `skin.css` | design | tokens only (colour, type, spacing, motion). Replace this file to re-skin. |
| `panels.json` | content | per-panel copy, 6 s loop beats, expanded-video outline, CTA, honest app status. Drop footage in by setting `loop.src` / `loop.src_mobile` / `expanded.src`. |
| `landing.css`, `app/app.css` | structure | wide (≥900px) A\|B / C fold, D and E bands; narrow A↔B 12 s slot + C. Reads only skin variables. |
| `landing.js`, `landing-core.mjs` | behaviour | loops, mobile A/B cycle, lazy D/E, `<dialog>` sheet, `#a..#e` deep links, analytics. |
| `lib/v1.js` | backend contract | session, sha256 upload, jobs (SSE watch), find, local. UI never builds API URLs itself. |
| `app/{room,furnish,reels,find,local}/` | apps | D is live (real listings); A/B partial; C uploads only; E waits on licensed reviews. |

Tests: `node --test scripts/showhaus-landing.test.mjs`. Local: `SH_LOCAL_DB=<sqlite from au_load.py --sqlite> node scripts/showhaus-local-worker.mjs 8791` → http://127.0.0.1:8791/showhaus/landing/
