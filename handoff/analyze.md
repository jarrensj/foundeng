# Analyze one profile (draft contract)

A founder pastes one person and sees how their public work fits the search. Types live in `lib/receipts/types.ts` (`AnalyzeRequest`, `AnalyzeResponse`).

## Request

`POST /api/analyze`

```json
{
  "profile": "https://hiten.dev/work/slipstream/",
  "role": "eng",
  "intent": "local-first sync engine, CRDTs, offline-first developer tools",
  "interests": ["local-first", "sync"],
  "weights": { "resilience": 25, "launches": 25, "online": 25, "ownership": 25 }
}
```

- `profile`: a public work URL (personal site, GitHub user or repo, portfolio, article) or a full name. At most 300 characters.
- The other fields follow `/api/match` and the same limits apply.

## Response

```json
{
  "candidate": { "...": "the same Candidate shape the cards and drawer already render, mode \"live\"" },
  "fit": {
    "matched": [{ "topic": "local-first", "evidenceIds": ["live-...:src:0"] }],
    "missing": ["sync"]
  },
  "meta": { "schemaVersion": "1", "status": "ok", "dataVersion": "live-2026-12-22T02:30:00Z" }
}
```

- `candidate` reuses the existing receipt, so the drawer works unchanged. It is `null` when `status` is not `ok`.
- `fit.matched`: requested topics that the person's real work shows, each with the evidence IDs that prove it. `fit.missing`: requested topics with no evidence. Missing evidence is not proof of absence.
- `score`: `null` unless a signal is actually counted from public data (for example GitHub releases or owned repos). It is never estimated.
- `meta.status`:
  - `ok`
  - `not_found`: no attributable public work for this person
  - `unsupported_source`: the link is on a site we do not read

## How it works

1. A URL goes into one targeted Exa search on that page and the person's work. A name goes into one Exa search on the name plus the intent.
2. Results go through the same `normalizeExa` → `extract` → `template` → `validatePrepared` path as live search. A person is kept only if their name is on a page Exa returned, matches the page author, or is the GitHub owner.
3. `fit` comes from `overlap()` in `rank.ts` between the requested topics and words in the verified excerpts and titles.
4. The same live guards apply: the `RECEIPTS_LIVE` flag, the `RECEIPTS_LIVE_MAX` call cap, an 8s timeout, and no retries.

## Hard limits

- **No X data.** An `x.com` or `twitter.com` link returns `unsupported_source`, and we never fetch it. X's developer terms forbid using X content to profile people or decide employment eligibility, scraping x.com is against its terms, and Exa excludes x.com.
- **No made-up evidence.** There are no personality or "grit" guesses, no invented metrics, and no fake links. Role and company are shown as stated, not verified.
- **No contact.** The draft message is copy-only, as in the drawer today.

## Errors

These use the same shape as `/api/match`:
- `400 INVALID_REQUEST` for bad input.
- `503 LIVE_UNAVAILABLE` when the flag is off or the cap is reached.
- `502 LIVE_FAILED`.
- `504 LIVE_TIMEOUT`.
