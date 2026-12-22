# founding engineer

Find founding engineers and go-to-market hires by what they have actually shipped. Every score links back to the work behind it.

Live: https://foundeng.vercel.app

## What it does

- **Search** by role (Engineering or Go-to-market), a short description of what you're building, and topics.
- **Ranked cards.** Each person is scored on four signals:
  - **Resilience:** kept shipping demos before anyone liked them.
  - **Launches:** distinct releases of their own projects.
  - **Building in public:** days with demo or work posts.
  - **Ownership:** shipped original projects they own.
- **Weights.** Presets (Balanced, Grit, Launch-proven) or sliders re-rank the list instantly, in the browser, with no new request.
- **Receipts drawer.** Open a card to see:
  - a summary, signals and a company check
  - a timeline and standout posts
  - peer feedback and praise
  - the evidence behind each claim, with links
  - a draft message you can copy
- **Live search (optional).** With live search turned on, a search also returns real people found on the web, listed after the sample profiles.
- **Analyze one profile (API).** `POST /api/analyze` checks one pasted profile link or full name against the current search.

## Data rules

- **Sample profiles are simulated.** The built-in candidates are fictional sample profiles; only live search returns real people.
- **Real people come from live search only.** Someone is shown only when their name is on a page the search actually returned, matches the page author, or matches the owner of a GitHub repo on that page. Their score stays empty unless a signal is measured from public data; it is never estimated.
- **No X (Twitter) data.** The app never fetches x.com or twitter.com, and live search excludes them.
- **Nothing is stored.** Searches aren't saved. With live search on, the search text goes to Exa to find people.
- **No messages are sent.** The draft message is copy-only.
- **Praise isn't an endorsement.** Peer praise is shown as written, isn't verified, and never affects the score.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. It runs on the built-in sample data with no setup.

## Environment variables

All are optional. Without them the app uses sample data only. Put them in `.env.local`, which is untracked, or in the Vercel project settings. Never commit real values.

| Variable | What it does |
| --- | --- |
| `RECEIPTS_LIVE` | Set to `1` to turn on live search. It also needs `EXA_API_KEY`. |
| `EXA_API_KEY` | **Secret.** API key for [Exa](https://exa.ai), the web search used by live search. |
| `RECEIPTS_LIVE_MAX` | The most paid live searches one server process will run. Defaults to `25`. |
| `RECEIPTS_LIVE_TOKEN` | **Secret.** When set, explicit live mode (`"mode": "live"` on `/api/match`) requires this value in the `x-receipts-live-token` header. Mixed searches from the UI don't need it. |
| `ANTHROPIC_API_KEY` | **Secret.** Only used by `scripts/prepare.ts --ai` to write the sample profiles' copy. The app never calls it at runtime. |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server. |
| `npm run build` / `npm start` | Make a production build and serve it. |
| `npm run typecheck` | Generate Next.js route types, then run `tsc`. |
| `npm run lint` | ESLint. |
| `npm test` | Unit tests (`node:test` via `tsx`) for `lib/` and `app/`. |
| `npx tsx scripts/prepare.ts` | Rebuild the sample data snapshot `lib/receipts/prepared.json`. Add `--ai` to write hero copy with the model. |

CI runs typecheck, lint, tests and build on every pull request. Vercel deploys a preview for each pull request.

## Project layout

```
app/
  page.tsx              the page: header and the matcher
  ui/                   matcher, search and weights panels, cards, drawer, motion helpers
  api/match/            POST /api/match: search and rank candidates
  api/analyze/          POST /api/analyze: check one pasted profile against the search
lib/receipts/
  types.ts              shared types: Candidate is exactly what the cards and drawer render
  match.ts              request validation, sample, live and mixed search, the live-call guard
  rank.ts               scoring and presets; browser-safe, used for instant re-ranking
  exa.ts                live web search and verification of real people
  analyze.ts            the one-profile check
  evidence.ts, copy.ts  turn raw evidence into signals and card copy
  synthetic.ts          the fictional sample corpus
scripts/prepare.ts      builds lib/receipts/prepared.json from the sample corpus
handoff/                API contract, example request and responses, ranking vectors
```

## API

Both endpoints take and return JSON. Errors look like `{ "error": { "code", "message" } }`.

- `POST /api/match`: body like [`handoff/request.example.json`](handoff/request.example.json). It returns ranked candidates plus `meta`, which says whether the data is sample, live or mixed.
- `POST /api/analyze`: one profile plus the current search. It returns that person as a candidate, plus which of the search's topics their work shows. The contract is in [`handoff/analyze.md`](handoff/analyze.md).

The full contract and the rules the UI follows are in [`handoff/README.md`](handoff/README.md).

Built with Next.js, React and Tailwind CSS, and deployed on Vercel.
