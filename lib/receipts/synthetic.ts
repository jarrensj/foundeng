/**
 * Fictional raw source corpus for the synthetic Receipts demo. It emits raw
 * dated events and proof records only; A4 derives every metric from them.
 * All people, organizations and handles are fictional. All URLs are null.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import type {
  Coverage,
  RawCandidate,
  RawCompanyPost,
  RawPeer,
  RawPost,
  RawProject,
  RawSource,
  Role,
  SignalKey,
  Source,
} from "./types";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const END = Date.parse("2026-12-21T00:00:00Z");
const FROM = END - 200 * DAY;

export const WINDOW_FROM = new Date(FROM).toISOString();
export const WINDOW_UNTIL = new Date(END).toISOString();
export const SAMPLE_PFP: Partial<Record<string, string>> = {
  kai: "/avatars/8159657.jpg",
  mara: "/avatars/4350178.jpg",
  dani: "/avatars/7562313.jpg",
  ren: "/avatars/6652928.jpg",
  tomas: "/avatars/7322232.jpg",
};
export const SAMPLE_WINDOW = {
  from: WINDOW_FROM,
  until: WINDOW_UNTIL,
  scope: "200-day public-work sample; recorded like counts",
};

const ALL_COVERED: Coverage = {
  resilience: true,
  launches: true,
  online: true,
  ownership: true,
};

/**
 * Returns the ISO timestamp for noon UTC on a window day.
 * @param i Zero-based day index from the window start.
 * @returns ISO date string.
 */
export function at(i: number): string {
  return new Date(FROM + i * DAY + 12 * HOUR).toISOString();
}

type ProjectSpec = {
  title: string;
  day: number;
  excerpt: string;
  extra?: { suffix: string; source: Source; excerpt: string }[];
};

type Scenario = {
  id: string;
  name: string;
  role: Role;
  topics: string[];
  streak: number;
  activeDays: number;
  releases: number;
  projectType: RawProject["type"];
  proofSource: Source;
  demoLines: string[];
  workLines: string[];
  highlights: Record<number, string>;
  likesFor: (i: number) => number;
  projects: ProjectSpec[];
  handle: string;
};

const KAI: Scenario = {
  id: "kai",
  name: "Kai",
  handle: "@kai_ships",
  role: "eng",
  topics: ["local-first", "devtools", "distributed systems"],
  streak: 72,
  activeDays: 180,
  releases: 4,
  projectType: "repository",
  proofSource: "GitHub",
  demoLines: [
    "demo of Typed Sync SDK pushing a local edit through a flaky transport",
    "Typed Sync SDK now surfaces TransportError as a typed union, demo inside",
    "replaying an offline queue against the SDK after a forced disconnect",
    "showing the generated client types for the sync protocol",
    "demo: conflict callback receives both versions with typed metadata",
    "backoff policy demo, retries stop at the configured ceiling",
    "SDK handshake demo with version negotiation between two clients",
    "short clip of the SDK resuming a stream after a laptop sleep",
    "demo of the typed error map for timeouts versus auth failures",
  ],
  workLines: [
    "Work update on Typed Sync SDK: tightened the retry policy types",
    "Wrote migration notes for the sync protocol schema",
    "Reviewed transport adapter tests for the offline queue",
    "Cut the changelog draft for the next SDK minor version",
    "Profiled cold start of the sync client on a large local store",
    "Refactored the error union so callers must handle TransportError",
    "Paired notes: how the SDK batches writes during reconnect",
    "Benchmarked the schema migration CLI on a 50k row fixture",
  ],
  highlights: {
    0: "Day 1: demo of Typed Sync SDK, a local edit syncing to a second client over a fake network.",
    35: "Day 36: still shipping a demo a day. Today the SDK reports a dropped socket as a typed TransportError instead of a generic throw.",
    71: "Published a typed SDK release that isolates transport failures with typed errors.",
    118: "Released sync-retry-policy: the retry rules from the SDK, extracted into its own typed package.",
    176: "Released schema-migrate CLI so sync stores can move between schema versions without a full resync.",
  },
  likesFor: (i) => 2 + (i % 9),
  projects: [
    {
      title: "Typed Sync SDK",
      day: 64,
      excerpt:
        "Typed Sync SDK v1.0.0 release. Original project; Kai is the documented owner.",
      extra: [
        {
          suffix: "notes",
          source: "GitHub",
          excerpt:
            "Release notes, Typed Sync SDK v1.0.0: TransportError is now a discriminated union (Timeout | Disconnected | Rejected). sync() returns Result<Ack, TransportError> instead of throwing. Retry policy is configurable per call with a max attempt ceiling. Breaking change: onError callback removed.",
        },
      ],
    },
    {
      title: "sync-retry-policy",
      day: 118,
      excerpt:
        "sync-retry-policy v0.3.0 release: typed retry and backoff rules extracted from the SDK. Kai is the documented owner.",
    },
    {
      title: "Offline Queue Inspector",
      day: 151,
      excerpt:
        "Offline Queue Inspector v0.1.0 release: a CLI that lists pending local writes and their retry state. Kai is the documented owner.",
    },
    {
      title: "schema-migrate CLI",
      day: 176,
      excerpt:
        "schema-migrate CLI v1.0.0 release: moves local sync stores between schema versions. Kai is the documented owner.",
    },
  ],
};

const MARA: Scenario = {
  id: "mara",
  name: "Mara",
  handle: "@mara_traces",
  role: "eng",
  topics: ["local-first", "devtools", "distributed systems"],
  streak: 187,
  activeDays: 188,
  releases: 1,
  projectType: "repository",
  proofSource: "GitHub",
  demoLines: [
    "Replay Debugger records every queue job attempt with its timestamps",
    "replaying yesterday's sync session frame by frame",
    "Replay Debugger diffing two runs of the same offline edit",
    "timeline view now shows which worker claimed each job",
    "stepping back through a retry storm one attempt at a time",
    "added a filter for jobs that ran more than once",
    "Replay Debugger exporting a trace that another dev can load locally",
    "demo of pausing a replay at the exact retry boundary",
    "showing queue depth over time next to the replay cursor",
    "replay of a local-first merge with both clients side by side",
    "tiny demo: hover a job to see its idempotency key",
  ],
  workLines: ["Wrote up the duplicate-retry fix and opened it for review"],
  highlights: {
    0: "Day 1: demo of Replay Debugger, a recorder for queue jobs in a local-first app.",
    59: "Day 60: Replay Debugger can now replay a session against a fresh local store and compare results.",
    120: "Day 121: shipped queue-trace, the small library the debugger uses to tag each job attempt.",
    186: "Day 187: replay debugger caught a duplicate queue job after a retry; traced the idempotency key through both attempts.",
    187: "Follow-up: the idempotency key is now written in the same transaction as the job claim, and the replay shows a single execution.",
  },
  likesFor: () => 1,
  projects: [
    {
      title: "Replay Debugger",
      day: 190,
      excerpt:
        "Replay Debugger v0.1.0 release. Original project; Mara is the documented owner.",
      extra: [
        {
          suffix: "trace",
          source: "GitHub",
          excerpt:
            "Replay Debugger trace: job sync-push#4471 attempt 1 claimed with idempotency key ik_7f3a; worker timed out at 30s and the queue retried. Attempt 2 read key ik_7f3a before attempt 1 committed it, so the dedupe check passed and the job ran twice. Fix: write the key in the same transaction as the job claim. Replay after the fix shows one execution.",
        },
      ],
    },
    {
      title: "queue-trace",
      day: 120,
      excerpt:
        "queue-trace (repository): tags each queue job attempt with a stable attempt ID. Original shipped project; Mara is the documented owner.",
    },
    {
      title: "idempotency-lint",
      day: 160,
      excerpt:
        "idempotency-lint (repository): flags queue handlers that write side effects before recording their idempotency key. Original shipped project; Mara is the documented owner.",
    },
  ],
};

const DANI: Scenario = {
  id: "dani",
  name: "Dani",
  handle: "@dani_grows",
  role: "gtm",
  topics: ["growth", "developer tools", "campaigns"],
  streak: 36,
  activeDays: 120,
  releases: 4,
  projectType: "campaign",
  proofSource: "Web",
  demoLines: [
    "demo of the onboarding email sequence for a CLI tool",
    "walkthrough of the activation checklist in the trial workspace",
    "showing the two landing page variants side by side",
    "demo: the in-product tip that points new users to the docs quickstart",
    "replaying the signup flow with the shorter form",
    "demo of the welcome video draft for developers",
  ],
  workLines: [
    "Work update on Onboarding Campaign: cleaned the activation event names",
    "Drafted the follow-up email for users who stalled at install",
    "Mapped the trial funnel from signup to first sync",
    "Wrote the brief for the docs-led campaign",
    "Reviewed variant copy with the product team",
    "Set up the holdout group for the next experiment",
    "Summarized week-two activation numbers for the campaign log",
  ],
  highlights: {
    0: "Day 1: demo of Onboarding Campaign, the first email of a five-step sequence for a developer tool.",
    35: "Published an onboarding experiment teardown comparing two messaging variants.",
    88: "Launched the docs-led campaign: every onboarding email now links to one runnable example.",
    171: "Launched the community office-hours campaign for trial users.",
  },
  likesFor: (i) => 4 + (i % 6),
  projects: [
    {
      title: "Onboarding Campaign",
      day: 45,
      excerpt:
        "Onboarding Campaign launch page. Original campaign; Dani is the documented owner.",
      extra: [
        {
          suffix: "teardown",
          source: "Web",
          excerpt:
            "Experiment teardown: variant A led with features, variant B led with a single runnable example. Over 14 days, B moved trial users to first sync faster in the recorded sample. Dani kept B and moved the feature list to email three.",
        },
      ],
    },
    {
      title: "Docs-led Campaign",
      day: 88,
      excerpt:
        "Docs-led Campaign launch page: onboarding emails point to one runnable example each. Dani is the documented owner.",
    },
    {
      title: "Activation Checklist Campaign",
      day: 132,
      excerpt:
        "Activation Checklist Campaign launch page: a five-item checklist shown in the trial workspace. Dani is the documented owner.",
    },
    {
      title: "Office Hours Campaign",
      day: 171,
      excerpt:
        "Office Hours Campaign launch page: weekly live sessions for trial users. Dani is the documented owner.",
    },
  ],
};

/**
 * Picks the stage-visible text for one post day of a scenario.
 * @param s The scenario.
 * @param i Zero-based day index.
 * @returns Post text.
 */
function postText(s: Scenario, i: number): string {
  const highlight = s.highlights[i];
  if (highlight) return highlight;
  if (i < s.streak)
    return "Day " + (i + 1) + ": " + s.demoLines[i % s.demoLines.length];
  return s.workLines[(i - s.streak) % s.workLines.length];
}

/**
 * Builds the base raw candidate: daily posts, owned projects and their proofs.
 * Counts follow the scenario numbers exactly.
 * @param s The scenario.
 * @returns A raw candidate with no company or peer context.
 */
function build(s: Scenario): RawCandidate {
  const posts: RawPost[] = [];
  const sources: RawSource[] = [];
  const projects: RawProject[] = [];
  for (let i = 0; i < s.activeDays; i++) {
    const id = s.id + ":post:" + i;
    const sourceId = id + ":source";
    const text = postText(s, i);
    const demo = i < s.streak;
    posts.push({
      id,
      at: at(i),
      text,
      kind: demo ? "demo" : "work",
      original: true,
      likes: demo ? 0 : s.likesFor(i),
      reposts: 0,
      evidenceId: sourceId,
    });
    sources.push({ id: sourceId, source: "X", at: at(i), excerpt: text, url: null });
  }
  s.projects.forEach((p, i) => {
    const id = s.id + ":project:" + i;
    const proofId = id + ":proof";
    const evidenceIds = [proofId];
    sources.push({
      id: proofId,
      source: s.proofSource,
      at: at(p.day),
      excerpt: p.excerpt,
      url: null,
    });
    for (const e of p.extra ?? []) {
      const extraId = id + ":" + e.suffix;
      evidenceIds.push(extraId);
      sources.push({ id: extraId, source: e.source, at: at(p.day), excerpt: e.excerpt, url: null });
    }
    projects.push({
      id,
      title: p.title,
      type: s.projectType,
      at: at(p.day),
      owner: true,
      original: true,
      shipped: true,
      releaseId: i < s.releases ? s.id + ":release:" + i : null,
      evidenceIds,
    });
  });
  return {
    id: s.id,
    name: s.name,
    handle: s.handle,
    role: s.role,
    mode: "synthetic",
    pfp: SAMPLE_PFP[s.id] ?? null,
    socials: { x: null, github: null, site: null },
    topics: s.topics,
    sources,
    posts,
    projects,
    employment: null,
    employmentKnown: true,
    companyPosts: [],
    peers: [],
    ownGitHubSummary:
      s.role === "eng"
        ? s.projects.length + " documented original projects"
        : null,
    observedCoverage: { ...ALL_COVERED },
    window: { ...SAMPLE_WINDOW },
  };
}

/**
 * Adds a company post and its proof source to a raw candidate.
 * @param raw The candidate to mutate.
 * @param post The company post.
 * @param excerpt The proof excerpt.
 */
function addCompanyPost(raw: RawCandidate, post: RawCompanyPost, excerpt: string): void {
  raw.companyPosts.push(post);
  raw.sources.push({ id: post.evidenceId, source: "Company", at: post.at, excerpt, url: null });
}

/**
 * Adds a peer reply and its proof source to a raw candidate.
 * @param raw The candidate to mutate.
 * @param peer The peer reply.
 */
function addPeer(raw: RawCandidate, peer: RawPeer): void {
  raw.peers.push(peer);
  raw.sources.push({ id: peer.evidenceId, source: "X", at: peer.at, excerpt: peer.comment, url: null });
}

/**
 * Adds Kai's fictional employer window, company announcements, a forked
 * repository that must not count toward Kai's releases or ownership, and two
 * praise replies that never count as peer feedback.
 * @param raw Kai's base candidate.
 * @returns The same candidate.
 */
function enrichKai(raw: RawCandidate): RawCandidate {
  raw.employmentKnown = true;
  raw.employment = { handle: "@larkspursync", from: at(40), until: at(150), complete: true };
  addCompanyPost(
    raw,
    { id: "kai:org:0", companyHandle: "@larkspursync", at: at(20), kind: "release", releaseId: "demo_co:release:0", evidenceId: "kai:org:0:proof" },
    "Larkspur Sync announced Sync Console beta, before Kai's recorded tenure.",
  );
  addCompanyPost(
    raw,
    { id: "kai:org:3", companyHandle: "@larkspursync", at: at(90), kind: "teaser", releaseId: null, evidenceId: "kai:org:3:proof" },
    "Larkspur Sync teased something new for sync teams.",
  );
  addCompanyPost(
    raw,
    { id: "kai:org:1", companyHandle: "@larkspursync", at: at(100), kind: "release", releaseId: "demo_co:release:1", evidenceId: "kai:org:1:proof" },
    "Larkspur Sync announced Sync Console v1.",
  );
  addCompanyPost(
    raw,
    { id: "kai:org:2", companyHandle: "@larkspursync", at: at(101), kind: "release", releaseId: "demo_co:release:1", evidenceId: "kai:org:2:proof" },
    "Larkspur Sync repeated the v1 launch announcement.",
  );
  raw.sources.push({
    id: "kai:project:fork:0:proof",
    source: "GitHub",
    at: at(130),
    excerpt: "Fork of a CRDT benchmark repository with Kai's config changes; upstream is not Kai's project.",
    url: null,
  });
  raw.projects.push({
    id: "kai:project:fork:0",
    title: "crdt-bench (fork)",
    type: "repository",
    at: at(130),
    owner: false,
    original: false,
    shipped: true,
    releaseId: "kai:release:fork:0",
    evidenceIds: ["kai:project:fork:0:proof"],
  });
  addPeer(raw, {
    id: "kai:peer:1",
    authorId: "demo_peer_7",
    authorRole: "Mobile engineer",
    company: "Marrowfield Apps",
    at: at(72),
    postId: "kai:post:71",
    comment: "Typed errors in a sync SDK, finally. Great API.",
    kind: "generic",
    coworker: false,
    evidenceId: "kai:peer:1:proof",
  });
  addPeer(raw, {
    id: "kai:peer:2",
    authorId: "demo_peer_8",
    authorRole: "Staff engineer",
    company: "Pebblewick Data",
    at: at(177),
    postId: "kai:post:176",
    comment: "Schema moves without a full resync is exactly what our offline app needed.",
    kind: "generic",
    coworker: false,
    evidenceId: "kai:peer:2:proof",
  });
  return raw;
}

/**
 * Adds Mara's peer replies on her day-187 post. Two replies qualify and two
 * generic replies become praise; the rest cover the exclusion cases
 * (duplicate author, coworker, self, unrelated post).
 * @param raw Mara's base candidate.
 * @returns The same candidate.
 */
function enrichMara(raw: RawCandidate): RawCandidate {
  const heroId = "mara:post:186";
  const peer = (
    n: number,
    authorId: string,
    authorRole: string,
    company: string | null,
    postId: string,
    comment: string,
    kind: RawPeer["kind"],
    coworker: boolean,
  ): RawPeer => ({
    id: "mara:peer:" + n,
    authorId,
    authorRole,
    company,
    at: at(187),
    postId,
    comment,
    kind,
    coworker,
    evidenceId: "mara:peer:" + n + ":proof",
  });
  const replies: RawPeer[] = [
    peer(1, "demo_peer_1", "Platform engineer", "Quillqueue", heroId,
      "How do you preserve the idempotency key between retry attempts?", "substantive_question", false),
    peer(2, "demo_peer_2", "Systems engineer", "Tidewell Tools", heroId,
      "The duplicate execution trace isolates the retry boundary clearly.", "specific_feedback", false),
    peer(3, "demo_peer_1", "Platform engineer", "Quillqueue", heroId,
      "Writing the key inside the claim transaction is the right fix; we hit the same race.", "specific_feedback", false),
    peer(4, "demo_peer_3", "Developer", null, heroId,
      "Nice!", "generic", false),
    peer(5, "demo_peer_4", "Engineer", "Fernhollow Labs", heroId,
      "Does the replay also catch duplicates across two workers?", "substantive_question", true),
    peer(6, "mara", "Author", null, heroId,
      "Adding the fix notes in the next reply.", "specific_feedback", false),
    peer(7, "demo_peer_5", "Backend engineer", "Brackwater Infra", "external:post:1",
      "Which queue library does this use for retries?", "substantive_question", false),
    peer(8, "demo_peer_9", "Site reliability engineer", "Ninebark Systems", heroId,
      "This replay view is so clean. Wish every queue had this.", "generic", false),
  ];
  for (const r of replies) addPeer(raw, r);
  return raw;
}

/**
 * Adds Dani's fictional employer window with only a teaser (no release), one
 * specific peer reply on the teardown post and two praise replies.
 * @param raw Dani's base candidate.
 * @returns The same candidate.
 */
function enrichDani(raw: RawCandidate): RawCandidate {
  raw.employmentKnown = true;
  raw.employment = { handle: "@saltmarshgrowth", from: at(10), until: at(160), complete: true };
  addCompanyPost(
    raw,
    { id: "dani:org:1", companyHandle: "@saltmarshgrowth", at: at(70), kind: "teaser", releaseId: null, evidenceId: "dani:org:1:proof" },
    "Saltmarsh Growth teased an upcoming product update.",
  );
  addPeer(raw, {
    id: "dani:peer:1",
    authorId: "demo_peer_6",
    authorRole: "Lifecycle marketer",
    company: "Wrenfield Funnel",
    at: at(36),
    postId: "dani:post:35",
    comment: "Leading with one runnable example instead of a feature list is a clear test. How long was the holdout?",
    kind: "substantive_question",
    coworker: false,
    evidenceId: "dani:peer:1:proof",
  });
  addPeer(raw, {
    id: "dani:peer:2",
    authorId: "demo_peer_10",
    authorRole: "Growth lead",
    company: "Kestrelwick",
    at: at(36),
    postId: "dani:post:35",
    comment: "Best onboarding teardown I've read this year.",
    kind: "generic",
    coworker: false,
    evidenceId: "dani:peer:2:proof",
  });
  addPeer(raw, {
    id: "dani:peer:3",
    authorId: "demo_peer_11",
    authorRole: "Product marketer",
    company: "Bramblecast",
    at: at(1),
    postId: "dani:post:0",
    comment: "That first email is tight. Stealing the subject line for our trial sequence.",
    kind: "generic",
    coworker: false,
    evidenceId: "dani:peer:3:proof",
  });
  return raw;
}

/**
 * Builds the three fictional hero candidates (Kai, Mara, Dani) from raw events.
 * Observed counts derived per spec 6.1 are 72/4/180/4, 187/1/188/3 and
 * 36/4/120/4 (resilience/launches/online/ownership).
 * @returns Fresh raw candidates; callers may mutate them.
 */
export function buildSamples(): RawCandidate[] {
  return [enrichKai(build(KAI)), enrichMara(build(MARA)), enrichDani(build(DANI))];
}

/**
 * Creates a compact supporting scenario with one inspectable proof per project.
 * @returns Scenario.
 */
function support(
  id: string,
  name: string,
  handle: string,
  role: Role,
  topics: string[],
  counts: [streak: number, releases: number, activeDays: number],
  product: string,
  demoLines: string[],
  workLines: string[],
  projects: [title: string, day: number, excerpt: string][],
): Scenario {
  return {
    id,
    name,
    handle,
    role,
    topics,
    streak: counts[0],
    releases: counts[1],
    activeDays: counts[2],
    projectType: role === "eng" ? "repository" : "campaign",
    proofSource: role === "eng" ? "GitHub" : "Web",
    demoLines,
    workLines,
    highlights: { 0: "Day 1: demo of " + product + "." },
    likesFor: (i) => 3 + (i % 5),
    projects: projects.map(([title, day, excerpt]) => ({ title, day, excerpt })),
  };
}

const SUPPORT: Scenario[] = [
  support("ines", "Ines", "@ines_offline", "eng", ["local-first", "mobile", "sync"], [110, 2, 150], "Offline Notes Engine",
    ["notes engine merging edits from two phones offline", "conflict view for a note edited on both devices", "sync resumes after airplane mode", "attachment sync with partial uploads"],
    ["Work update on Offline Notes Engine: compaction pass", "Measured sync payload size after compaction", "Wrote the merge rules doc"],
    [["Offline Notes Engine", 95, "Offline Notes Engine v1.0.0 release. Ines is the documented owner."],
      ["note-merge", 130, "note-merge v0.2.0 release: text merge rules for offline notes. Ines is the documented owner."]]),
  support("ren", "Ren", "@ren_samples", "eng", ["observability", "devtools", "distributed systems"], [20, 2, 140], "Trace Sampler",
    ["tail sampling keeps only slow traces", "sampler config reload without restart", "trace view for a fan-out request"],
    ["Work update on Trace Sampler: cut memory per span", "Added a sampling budget per service", "Wrote the sampler tuning guide"],
    [["Trace Sampler", 70, "Trace Sampler v1.0.0 release. Ren is the documented owner."],
      ["span-budget", 115, "span-budget v0.1.0 release. Ren is the documented owner."],
      ["trace-diff", 160, "trace-diff (repository): compares two traces of the same request. Ren is the documented owner."]]),
  support("tomas", "Tomas", "@tomas_compacts", "eng", ["databases", "distributed systems", "storage"], [8, 3, 90], "Log-structured KV Store",
    ["compaction running while writes continue", "crash recovery replays the write-ahead log", "range scans over the merged levels"],
    ["Work update on the KV store: bloom filter per level", "Benchmarked write amplification", "Fixed a recovery edge case in tests"],
    [["Log-structured KV Store", 40, "Log-structured KV Store v0.5.0 release. Tomas is the documented owner."],
      ["wal-check", 90, "wal-check v1.0.0 release: validates write-ahead log files. Tomas is the documented owner."],
      ["kv-bench", 140, "kv-bench v0.2.0 release: repeatable storage benchmarks. Tomas is the documented owner."]]),
  support("yara", "Yara", "@yara_writes", "gtm", ["developer tools", "community", "content"], [60, 2, 160], "Docs Content Program",
    ["tutorial series outline for a sync tool", "first video in the build-along series", "community Q&A thread format"],
    ["Work update on Docs Content Program: edited tutorial three", "Planned the next community call", "Reviewed search terms that lead to the docs"],
    [["Docs Content Program", 50, "Docs Content Program launch page. Yara is the documented owner."],
      ["Build-along Series", 100, "Build-along Series launch page: weekly tutorial videos. Yara is the documented owner."],
      ["Community Q&A", 150, "Community Q&A program page: monthly public Q&A threads. Yara is the documented owner."]]),
];

/**
 * Builds the heroes plus four smaller fictional candidates (5 eng, 2 GTM).
 * Supporting counts: ines 110/2/150/2, ren 20/2/140/3, tomas 8/3/90/3,
 * yara 60/2/160/3. Supporting candidates have unknown employment.
 * @returns Fresh raw candidates, heroes first.
 */
export function buildExtendedSamples(): RawCandidate[] {
  return [
    ...buildSamples(),
    ...SUPPORT.map((s) => {
      const raw = build(s);
      raw.employmentKnown = false;
      return raw;
    }),
  ];
}

export type EdgeExpect = {
  counts: Record<SignalKey, number | null>;
  verdict: "SHIPPED" | "QUIET" | "NO PRIOR CO" | "UNKNOWN";
  vouches: number;
};
export type EdgeCase = { name: string; raw: RawCandidate; expect: EdgeExpect };

/**
 * Builds a bare fictional candidate shell for edge-case fixtures.
 * @param id Candidate ID.
 * @returns Candidate with empty event lists.
 */
function shell(id: string): RawCandidate {
  return {
    id,
    name: "Edge " + id,
    handle: "@" + id,
    role: "eng",
    mode: "synthetic",
    socials: { x: null, github: null, site: null },
    topics: ["devtools"],
    sources: [],
    posts: [],
    projects: [],
    employment: null,
    employmentKnown: false,
    companyPosts: [],
    peers: [],
    ownGitHubSummary: null,
    observedCoverage: { ...ALL_COVERED },
    window: { ...SAMPLE_WINDOW },
  };
}

/**
 * Builds small fictional fixtures for extractor edge cases, each with the
 * counts, company verdict and vouch count that spec 6.1 rules produce.
 * @returns Edge cases; not part of the demo pool.
 */
export function buildEdgeCases(): EdgeCase[] {
  const days = shell("edge_days");
  const post = (
    id: string,
    when: string,
    kind: RawPost["kind"],
    likes: number | null,
    original = true,
    withSource = true,
  ) => {
    const evidenceId = "edge_days:post:" + id + ":source";
    days.posts.push({ id: "edge_days:post:" + id, at: when, text: "Edge post " + id, kind, original, likes, reposts: 0, evidenceId });
    if (withSource && !days.sources.some((x) => x.id === evidenceId))
      days.sources.push({ id: evidenceId, source: "X", at: when, excerpt: "Edge post " + id, url: null });
  };
  const d = (i: number, h = 12) => new Date(FROM + i * DAY + h * HOUR).toISOString();
  post("start", WINDOW_FROM, "demo", 0);
  post("d1a", d(1, 1), "demo", 0);
  post("d1b", d(1, 23), "demo", 0);
  post("d2", d(2), "demo", 0);
  post("d2", d(2), "demo", 0);
  post("d4", d(4), "demo", 0);
  post("d5_nolikes", d(5), "demo", null);
  post("d6", d(6), "demo", 0);
  post("d7_repost", d(7), "demo", 0, false);
  post("d8_other", d(8), "other", 0);
  post("d9_nosource", d(9), "work", 3, true, false);
  post("end", WINDOW_UNTIL, "demo", 0);
  post("before", new Date(FROM - DAY).toISOString(), "demo", 0);

  const proj = (
    id: string,
    when: string,
    releaseId: string | null,
    flags: { owner?: boolean; original?: boolean; shipped?: boolean; source?: boolean } = {},
  ) => {
    const proofId = "edge_days:project:" + id + ":proof";
    days.projects.push({
      id: "edge_days:project:" + id,
      title: "Edge project " + id,
      type: "repository",
      at: when,
      owner: flags.owner ?? true,
      original: flags.original ?? true,
      shipped: flags.shipped ?? true,
      releaseId,
      evidenceIds: [proofId],
    });
    if ((flags.source ?? true) && !days.sources.some((x) => x.id === proofId))
      days.sources.push({ id: proofId, source: "GitHub", at: when, excerpt: "Edge project " + id, url: null });
  };
  proj("a", d(20), "edge_days:release:a");
  proj("a", d(20), "edge_days:release:a");
  proj("b", d(30), "edge_days:release:a");
  proj("fork", d(40), "edge_days:release:fork", { original: false });
  proj("unshipped", d(50), "edge_days:release:unshipped", { shipped: false });
  proj("notowner", d(55), "edge_days:release:notowner", { owner: false });
  proj("end", WINDOW_UNTIL, "edge_days:release:end");
  proj("noproof", d(60), "edge_days:release:noproof", { source: false });

  const bounds = shell("edge_company_bounds");
  bounds.employmentKnown = true;
  bounds.employment = { handle: "@mossbanklabs", from: at(10), until: at(50), complete: true };
  addCompanyPost(
    bounds,
    { id: "edge_company_bounds:org:before", companyHandle: "@mossbanklabs", at: at(5), kind: "release", releaseId: "bounds:release:0", evidenceId: "edge_company_bounds:org:before:proof" },
    "Mossbank Labs release before the recorded tenure.",
  );
  addCompanyPost(
    bounds,
    { id: "edge_company_bounds:org:end", companyHandle: "@mossbanklabs", at: at(50), kind: "release", releaseId: "bounds:release:1", evidenceId: "edge_company_bounds:org:end:proof" },
    "Mossbank Labs release exactly at the tenure end.",
  );
  addCompanyPost(
    bounds,
    { id: "edge_company_bounds:org:teaser", companyHandle: "@mossbanklabs", at: at(20), kind: "teaser", releaseId: null, evidenceId: "edge_company_bounds:org:teaser:proof" },
    "Mossbank Labs teaser during tenure.",
  );
  addCompanyPost(
    bounds,
    { id: "edge_company_bounds:org:other", companyHandle: "@demo_other_co", at: at(30), kind: "release", releaseId: "other:release:0", evidenceId: "edge_company_bounds:org:other:proof" },
    "Demo Other Co. release from a different organization.",
  );

  const partial = shell("edge_company_partial");
  partial.employmentKnown = true;
  partial.employment = { handle: "@demo_partial_co", from: at(10), until: at(90), complete: false };

  const unobserved = shell("edge_unobserved");
  unobserved.employmentKnown = true;
  unobserved.observedCoverage = { resilience: false, launches: true, online: false, ownership: true };

  return [
    {
      name: "day and project rules: start included, end excluded, duplicate day/ID/release, gap, missing likes, repost, other kind, missing proof, fork, unshipped, not owner",
      raw: days,
      expect: { counts: { resilience: 3, launches: 1, online: 6, ownership: 2 }, verdict: "UNKNOWN", vouches: 0 },
    },
    {
      name: "company releases before tenure, at tenure end, teaser and other org do not count",
      raw: bounds,
      expect: { counts: { resilience: 0, launches: 0, online: 0, ownership: 0 }, verdict: "QUIET", vouches: 0 },
    },
    {
      name: "incomplete employer window with no release",
      raw: partial,
      expect: { counts: { resilience: 0, launches: 0, online: 0, ownership: 0 }, verdict: "UNKNOWN", vouches: 0 },
    },
    {
      name: "measured zero versus unobserved coverage",
      raw: unobserved,
      expect: { counts: { resilience: null, launches: 0, online: null, ownership: 0 }, verdict: "NO PRIOR CO", vouches: 0 },
    },
  ];
}
