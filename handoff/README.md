# Receipts backend handoff (schema v1)

- Types: `lib/receipts/types.ts` (`Candidate` is the exact card/drawer row; `MatchResponse` is the POST body).
- Endpoint: `POST /api/match`, JSON body like `request.example.json`. Run with `npm run dev`, then post to `http://localhost:3000/api/match`.
- Static fixtures for UI work now: `response.preview.json` (eng: Kai, Mara), `response.preview.gtm.json` (Dani).
- Rank helper: `lib/receipts/rank.ts` (`score`, `rank`, `PRESETS`) is browser-safe. Re-rank on slider moves locally, with no API call. Always call `rank()` on the list exactly as the API returned it, never on your previously sorted list. Live results come back in the search provider's order, unsorted, so `rank()` can keep unscored live rows in that order.
- `ranking-vectors.json`: expected scores per preset.

Data rules the UI must show:
- `meta.stage` = `preview` | `prepared` | `live`. Preview and prepared rows are fictional: label them "Simulated".
- `score` can be `null` (no measured evidence). `url` and dates can be `null`. `company.verdict` can be `UNKNOWN`.
- `dm` is a draft. Never send it automatically.
- `vouches.praise` (max 3) lists generic praise replies from outside peers, one per author, never someone already in `vouches.replies`. It is not an endorsement and is not verified. It never affects the score, the badges or `vouches.n`.
- Errors: `400 INVALID_REQUEST`, `503 LIVE_UNAVAILABLE`, `502 LIVE_FAILED`, `504 LIVE_TIMEOUT`, shape `{ "error": { "code", "message" } }`.
