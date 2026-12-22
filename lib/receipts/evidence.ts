/**
 * Deterministic extraction from raw candidate events to a cited ReceiptCore,
 * and strict validation of prepared receipt rows. Owned by A4.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { SIGNAL_KEYS } from "./types";
import type {
  CompanyCheck,
  Coverage,
  EvidenceItem,
  Id,
  PeerReply,
  Prepared,
  Provenance,
  RawCandidate,
  RawPeer,
  RawPost,
  RawProject,
  ReceiptCore,
  SignalDetails,
  SignalKey,
  SignalRefs,
  Signals,
  Source,
  StandoutTweet,
  TimelineItem,
  Vouches,
} from "./types";

const DAY = 86_400_000;

export const CAPS: Record<SignalKey, number> = {
  resilience: 180,
  launches: 4,
  online: 200,
  ownership: 4,
};

export const UNITS: Record<SignalKey, string> = {
  resilience: "consecutive demo days at recorded zero likes",
  launches: "documented attributable releases",
  online: "distinct original work-post days",
  ownership: "documented original shipped projects",
};

export const COMPANY_NOTE =
  "Company announced during recorded tenure; not proof of contribution.";

type Window = { from: string; until: string };

/**
 * Scale an observed count to 0..100 against the signal cap.
 * @param n observed count
 * @param k signal key
 * @returns rounded scaled score
 */
export function scaled(n: number, k: SignalKey): number {
  return Math.round(100 * Math.min(n / CAPS[k], 1));
}

/**
 * Check that a value is a parseable timestamp string.
 * @param at candidate timestamp
 * @returns true when Date.parse gives a finite value
 */
function validTime(at: unknown): at is string {
  return typeof at === "string" && Number.isFinite(Date.parse(at));
}

/**
 * Return the UTC calendar day of a timestamp.
 * @param at valid timestamp
 * @returns yyyy-mm-dd in UTC
 */
function dayKey(at: string): string {
  return new Date(Date.parse(at)).toISOString().slice(0, 10);
}

/**
 * Check a timestamp against a half-open window [from, until).
 * @param at valid timestamp
 * @param w window, or null for no bound
 * @returns true when inside the window or when there is no window
 */
function within(at: string, w: Window | null): boolean {
  if (w === null) return true;
  const t = Date.parse(at);
  return t >= Date.parse(w.from) && t < Date.parse(w.until);
}

/**
 * Find the longest run of consecutive UTC days.
 * @param days yyyy-mm-dd day keys, duplicates allowed
 * @returns the days of the first longest run, ascending
 */
export function longestRun(days: string[]): string[] {
  const sorted = [...new Set(days)].sort();
  let bestStart = 0;
  let bestLen = 0;
  let start = 0;
  for (let i = 0; i < sorted.length; i++) {
    const gap =
      i === 0
        ? NaN
        : Date.parse(sorted[i] + "T00:00:00Z") -
          Date.parse(sorted[i - 1] + "T00:00:00Z");
    if (gap !== DAY) start = i;
    if (i - start + 1 > bestLen) {
      bestLen = i - start + 1;
      bestStart = start;
    }
  }
  return sorted.slice(bestStart, bestStart + bestLen);
}

/**
 * Shorten text to a maximum length with an ellipsis.
 * @param s input text
 * @param n maximum length
 * @returns the text, cut when longer than n
 */
export function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + "…";
}

/**
 * Order two timestamped records by time, then by ID.
 * @param a first record
 * @param b second record
 * @returns sort comparator value
 */
function byTime(
  a: { at: string | null; id: Id },
  b: { at: string | null; id: Id },
): number {
  const ta = a.at && validTime(a.at) ? Date.parse(a.at) : Infinity;
  const tb = b.at && validTime(b.at) ? Date.parse(b.at) : Infinity;
  return ta - tb || a.id.localeCompare(b.id);
}

/**
 * Keep the first record for each ID.
 * @param items records with IDs
 * @returns records with unique IDs in input order
 */
function uniqueById<T extends { id: Id }>(items: T[]): T[] {
  const seen = new Set<Id>();
  return items.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}

/**
 * Derive the company verdict from tenure and company release posts only.
 * @param raw raw candidate
 * @param has source-ID existence check
 * @param evidence evidence map to receive the company aggregate
 * @param provenance provenance for the aggregate
 * @returns the company check and the date of the last qualifying release
 */
function companyCheck(
  raw: RawCandidate,
  has: (id: Id) => boolean,
  evidence: Record<Id, EvidenceItem>,
  provenance: Provenance,
): { check: CompanyCheck; lastAt: string | null } {
  const emp = raw.employment;
  if (emp === null) {
    return raw.employmentKnown
      ? {
          check: {
            handle: null,
            verdict: "NO PRIOR CO",
            note: "No prior company recorded in this sample.",
            evidenceIds: [],
          },
          lastAt: null,
        }
      : {
          check: {
            handle: null,
            verdict: "UNKNOWN",
            note: "Company history not observed.",
            evidenceIds: [],
          },
          lastAt: null,
        };
  }
  const tenure = { from: emp.from, until: emp.until };
  const posts = uniqueById(raw.companyPosts)
    .filter(
      (c) =>
        c.companyHandle === emp.handle &&
        c.kind === "release" &&
        c.releaseId !== null &&
        has(c.evidenceId) &&
        validTime(c.at) &&
        validTime(emp.from) &&
        validTime(emp.until) &&
        within(c.at, tenure),
    )
    .sort(byTime);
  const releases = new Set(posts.map((c) => c.releaseId));
  const aggId = raw.id + ":company";
  const window = {
    from: emp.from,
    until: emp.until,
    scope: emp.complete
      ? "recorded company tenure"
      : "partial recorded company tenure",
  };
  if (releases.size > 0) {
    const note =
      releases.size +
      " distinct company release" +
      (releases.size === 1 ? "" : "s") +
      (emp.complete ? "" : " in a partial tenure record") +
      ". " +
      COMPANY_NOTE;
    evidence[aggId] = {
      id: aggId,
      source: "Company",
      kind: "aggregate",
      url: null,
      at: posts[posts.length - 1].at,
      excerpt: note,
      claim: note,
      provenance,
      sourceIds: [...new Set(posts.map((c) => c.evidenceId))],
      window,
    };
    return {
      check: { handle: emp.handle, verdict: "SHIPPED", note, evidenceIds: [aggId] },
      lastAt: posts[posts.length - 1].at,
    };
  }
  if (emp.complete) {
    const note = "No company release observed in the complete recorded tenure.";
    evidence[aggId] = {
      id: aggId,
      source: "Company",
      kind: "aggregate",
      url: null,
      at: null,
      excerpt: note,
      claim: note,
      provenance,
      sourceIds: [],
      window,
    };
    return {
      check: { handle: emp.handle, verdict: "QUIET", note, evidenceIds: [aggId] },
      lastAt: null,
    };
  }
  return {
    check: {
      handle: emp.handle,
      verdict: "UNKNOWN",
      note: "Company tenure record is incomplete and shows no release.",
      evidenceIds: [],
    },
    lastAt: null,
  };
}

/**
 * Count qualifying peer replies by distinct author, then keep at most two.
 * Generic replies become praise: at most three, one per author, never an
 * author who already has a counted reply. Praise never changes the count.
 * @param raw raw candidate
 * @param postById eligible candidate posts
 * @param has source-ID existence check
 * @param live true for retrieved rows, which carry no praise
 * @returns vouches and every counted peer comment
 */
function peerVouches(
  raw: RawCandidate,
  postById: Map<Id, RawPost>,
  has: (id: Id) => boolean,
  live: boolean,
): { vouches: Vouches; counted: RawPeer[] } {
  const self = new Set([raw.id, raw.handle, raw.handle.replace(/^@/, "")]);
  const firstByAuthor = new Map<Id, RawPeer>();
  const praiseByAuthor = new Map<Id, RawPeer>();
  const counted: RawPeer[] = [];
  for (const pe of uniqueById(raw.peers).slice().sort(byTime)) {
    if (
      !postById.has(pe.postId) ||
      self.has(pe.authorId) ||
      pe.coworker ||
      !has(pe.evidenceId) ||
      !validTime(pe.at)
    )
      continue;
    if (pe.kind === "generic") {
      if (!praiseByAuthor.has(pe.authorId)) praiseByAuthor.set(pe.authorId, pe);
      continue;
    }
    if (pe.kind !== "substantive_question" && pe.kind !== "specific_feedback")
      continue;
    counted.push(pe);
    if (!firstByAuthor.has(pe.authorId)) firstByAuthor.set(pe.authorId, pe);
  }
  const firsts = [...firstByAuthor.values()];
  const reply = (pe: RawPeer, kind: PeerReply["kind"]): PeerReply => {
    const post = postById.get(pe.postId) as RawPost;
    return {
      id: pe.id,
      who: pe.authorRole,
      co: pe.company,
      on: clip(post.text, 90),
      text: pe.comment,
      kind,
      evidenceIds: [pe.evidenceId, post.evidenceId],
    };
  };
  const praise = live
    ? []
    : [...praiseByAuthor.values()]
        .filter((pe) => !firstByAuthor.has(pe.authorId))
        .slice(0, 3)
        .map((pe) => reply(pe, "praise"));
  return {
    counted,
    vouches: {
      n: firsts.length,
      companies: [
        ...new Set(
          firsts.map((p) => p.company).filter((c): c is string => c !== null),
        ),
      ],
      replies: firsts
        .slice(0, 2)
        .map((pe) => reply(pe, pe.kind as "substantive_question" | "specific_feedback")),
      praise,
    },
  };
}

/**
 * Extract a cited receipt from raw candidate events. Pure and deterministic.
 * Synthetic rows score only observed fictional events. Live rows never score
 * resilience or online and never score missing evidence as zero.
 * @param raw raw candidate from the synthetic corpus or the live adapter
 * @returns the receipt core with evidence map, signals, refs and context
 */
export function extract(raw: RawCandidate): ReceiptCore {
  const live = raw.mode === "live";
  const provenance: Provenance = live ? "retrieved" : "synthetic";
  const window = raw.window;
  const evidence: Record<Id, EvidenceItem> = {};
  const ids = new Set<Id>();
  for (const s of raw.sources) {
    if (ids.has(s.id))
      throw new Error("Duplicate source id " + s.id + " in " + raw.id);
    ids.add(s.id);
    const url =
      live && typeof s.url === "string" && /^https?:\/\//i.test(s.url)
        ? s.url
        : null;
    if (live && url === null) continue;
    evidence[s.id] = {
      id: s.id,
      source: s.source,
      kind: "source",
      url,
      at: validTime(s.at) ? s.at : null,
      excerpt: s.excerpt,
      claim: s.excerpt,
      provenance,
      sourceIds: [],
    };
  }
  const has = (id: Id) => Object.prototype.hasOwnProperty.call(evidence, id);

  const posts = uniqueById(raw.posts)
    .filter(
      (p) =>
        p.original === true &&
        has(p.evidenceId) &&
        validTime(p.at) &&
        within(p.at, window),
    )
    .sort(byTime);
  const demoDays = new Map<string, Id>();
  const workDays = new Map<string, Id>();
  for (const p of posts) {
    const d = dayKey(p.at);
    if (p.kind === "demo" && p.likes === 0 && !demoDays.has(d))
      demoDays.set(d, p.evidenceId);
    if ((p.kind === "demo" || p.kind === "work") && !workDays.has(d))
      workDays.set(d, p.evidenceId);
  }
  const run = longestRun([...demoDays.keys()]);

  const proven = (pr: RawProject) =>
    pr.evidenceIds.length > 0 &&
    pr.evidenceIds.every(has) &&
    (window === null
      ? pr.at === null || validTime(pr.at)
      : validTime(pr.at) && within(pr.at, window));
  const projects = uniqueById(raw.projects).filter(proven);
  const owned = projects.filter(
    (pr) => pr.owner === true && pr.original === true && pr.shipped === true,
  );
  const releases = new Map<string, Id[]>();
  for (const pr of owned)
    if (pr.releaseId !== null && !releases.has(pr.releaseId))
      releases.set(pr.releaseId, pr.evidenceIds);

  const counts: Record<SignalKey, { n: number; ids: Id[] }> = {
    resilience: { n: run.length, ids: run.map((d) => demoDays.get(d) as Id) },
    launches: { n: releases.size, ids: [...releases.values()].flat() },
    online: { n: workDays.size, ids: [...workDays.values()] },
    ownership: { n: owned.length, ids: owned.flatMap((p) => p.evidenceIds) },
  };
  const coverage: Coverage = {
    resilience: !live && raw.observedCoverage.resilience === true,
    online: !live && raw.observedCoverage.online === true,
    launches:
      raw.observedCoverage.launches === true &&
      (!live || counts.launches.n > 0),
    ownership:
      raw.observedCoverage.ownership === true &&
      (!live || counts.ownership.n > 0),
  };
  const scope =
    window?.scope ?? (live ? "retrieved work sample" : "recorded sample");

  const sig = {} as Signals;
  const signalRefs = {} as SignalRefs;
  const signalDetails = {} as SignalDetails;
  for (const k of SIGNAL_KEYS) {
    if (!coverage[k]) {
      sig[k] = 0;
      signalRefs[k] = [];
      signalDetails[k] = {
        observed: null,
        cap: CAPS[k],
        unit: UNITS[k],
        scope: "not observed",
      };
      continue;
    }
    const { n } = counts[k];
    const sourceIds = [...new Set(counts[k].ids)];
    const aggId = raw.id + ":metric:" + k;
    if (has(aggId)) throw new Error("Aggregate id collides: " + aggId);
    const claim =
      n === 0
        ? "0 " +
          UNITS[k] +
          " observed in " +
          scope +
          "; a bounded observed zero, not an unknown."
        : n +
          " " +
          UNITS[k] +
          (live ? " observed in retrieved sample" : " in " + scope) +
          " (cap " +
          CAPS[k] +
          ").";
    const first = sourceIds.length ? evidence[sourceIds[0]] : undefined;
    const source: Source = first ? first.source : live ? "Web" : "X";
    evidence[aggId] = {
      id: aggId,
      source,
      kind: "aggregate",
      url: null,
      at: null,
      excerpt: n + " / " + CAPS[k] + " " + UNITS[k],
      claim,
      provenance,
      sourceIds,
      ...(window ? { window: { ...window } } : {}),
    };
    sig[k] = scaled(n, k);
    signalRefs[k] = [aggId];
    signalDetails[k] = { observed: n, cap: CAPS[k], unit: UNITS[k], scope };
  }

  const company = companyCheck(raw, has, evidence, provenance);
  const postById = new Map(posts.map((p) => [p.id, p]));
  const { vouches, counted } = peerVouches(raw, postById, has, live);

  const repliesPerPost = new Map<Id, number>();
  for (const pe of counted)
    repliesPerPost.set(pe.postId, (repliesPerPost.get(pe.postId) ?? 0) + 1);
  const ranked = live
    ? []
    : posts
        .slice()
        .sort(
          (a, b) =>
            (repliesPerPost.get(b.id) ?? 0) - (repliesPerPost.get(a.id) ?? 0) ||
            b.text.length - a.text.length ||
            Date.parse(b.at) - Date.parse(a.at) ||
            a.id.localeCompare(b.id),
        );
  const standout: RawPost[] = [];
  for (const p of ranked) {
    if (standout.length === 2) break;
    if (!standout.some((s) => s.text === p.text)) standout.push(p);
  }
  const tweets: StandoutTweet[] = standout.map((p) => ({
    id: p.id,
    text: p.text,
    date: p.at,
    likes: p.likes === null ? null : String(p.likes),
    rts: p.reposts === null ? null : String(p.reposts),
    url: evidence[p.evidenceId].url,
  }));

  const orderedProjects = projects
    .slice()
    .sort(
      (a, b) =>
        Number(owned.includes(b)) - Number(owned.includes(a)) ||
        byTime(a, b),
    );
  const projectItem = (pr: RawProject): TimelineItem => ({
    id: raw.id + ":tl:" + pr.id,
    date: pr.at,
    src: evidence[pr.evidenceIds[0]].source,
    text: clip(pr.title + ": " + evidence[pr.evidenceIds[0]].excerpt, 160),
    evidenceIds: [...new Set(pr.evidenceIds)],
  });
  const picks: TimelineItem[] = [];
  if (standout[0])
    picks.push({
      id: raw.id + ":tl:" + standout[0].id,
      date: standout[0].at,
      src: evidence[standout[0].evidenceId].source,
      text: clip(standout[0].text, 160),
      evidenceIds: [standout[0].evidenceId],
    });
  if (orderedProjects[0]) picks.push(projectItem(orderedProjects[0]));
  if (company.check.verdict === "SHIPPED")
    picks.push({
      id: raw.id + ":tl:company",
      date: company.lastAt,
      src: "Company",
      text: clip(
        company.check.handle + " shipped a release during recorded tenure (company credit, not personal).",
        160,
      ),
      evidenceIds: company.check.evidenceIds,
    });
  const firstPeer = counted[0];
  if (firstPeer)
    picks.push({
      id: raw.id + ":tl:" + firstPeer.id,
      date: firstPeer.at,
      src: evidence[firstPeer.evidenceId].source,
      text: clip(firstPeer.authorRole + ': "' + firstPeer.comment + '"', 160),
      evidenceIds: [firstPeer.evidenceId],
    });
  for (const pr of orderedProjects.slice(1)) {
    if (picks.length >= 5) break;
    picks.push(projectItem(pr));
  }
  const timeline = uniqueById(picks)
    .slice(0, 5)
    .sort(
      (a, b) =>
        (b.date ? Date.parse(b.date) : -Infinity) -
          (a.date ? Date.parse(a.date) : -Infinity) || a.id.localeCompare(b.id),
    );

  const headlineKey = (["launches", "resilience", "ownership", "online"] as const)
    .filter((k) => coverage[k] && counts[k].n > 0)
    .sort((a, b) => sig[b] - sig[a])[0];
  const phrase: Record<SignalKey, (n: number) => string> = {
    resilience: (n) => n + "-day zero-like demo streak",
    launches: (n) => n + " documented release" + (n === 1 ? "" : "s"),
    ownership: (n) => n + " original shipped project" + (n === 1 ? "" : "s"),
    online: (n) => n + " work-post days",
  };
  const badgeText: Record<SignalKey, (n: number) => string> = {
    resilience: (n) => n + "-DAY DEMO STREAK",
    launches: (n) => n + " RELEASES",
    ownership: (n) => n + " OWNED PROJECTS",
    online: (n) => n + " WORK DAYS",
  };
  const title = (owned[0] ?? orderedProjects[0])?.title;
  const headline =
    [headlineKey ? phrase[headlineKey](counts[headlineKey].n) : null, title ?? null]
      .filter((x): x is string => !!x)
      .join(" · ") || (live ? "Retrieved work sample" : "Recorded work sample");
  const badges = [
    ...(live ? ["RETRIEVED WORK"] : []),
    ...SIGNAL_KEYS.filter((k) => coverage[k] && sig[k] === 100).map((k) =>
      badgeText[k](counts[k].n),
    ),
    ...(vouches.n > 0 ? ["PEER FEEDBACK"] : []),
  ];

  return {
    id: raw.id,
    name: raw.name,
    handle: raw.handle,
    role: raw.role,
    mode: raw.mode,
    pfp: raw.mode === "synthetic" ? (raw.pfp ?? null) : null,
    socials: { ...raw.socials },
    topics: [...raw.topics],
    headline,
    sig,
    coverage,
    signalDetails,
    signalRefs,
    company: company.check,
    github: raw.ownGitHubSummary,
    timeline,
    badges,
    vouches,
    tweets,
    evidence,
  };
}

/**
 * Throw a validation error for a prepared row.
 * @param id candidate ID
 * @param msg failure reason
 */
function bad(id: unknown, msg: string): never {
  throw new Error("validatePrepared(" + String(id) + "): " + msg);
}

/**
 * Validate a prepared receipt row before it is exposed. Checks shape, score
 * range, coverage placeholders, that every reference resolves inside the row's
 * own evidence map, and that provenance and URLs match the row's single mode.
 * @param p prepared row
 * @throws Error on the first broken rule
 */
export function validatePrepared(p: Prepared): void {
  if (!p || typeof p !== "object") bad(undefined, "not an object");
  const id = p.id;
  const isStr = (x: unknown): x is string => typeof x === "string";
  const strArr = (x: unknown) => Array.isArray(x) && x.every(isStr);
  if (!isStr(id) || !id) bad(id, "missing id");
  if (!isStr(p.name) || !p.name) bad(id, "missing name");
  if (!isStr(p.handle)) bad(id, "missing handle");
  if (p.role !== "eng" && p.role !== "gtm") bad(id, "bad role");
  if (p.mode !== "synthetic" && p.mode !== "live") bad(id, "bad mode");
  if (!isStr(p.headline) || !p.headline) bad(id, "missing headline");
  if (!strArr(p.topics) || !strArr(p.badges)) bad(id, "bad topics or badges");
  if (!p.socials || typeof p.socials !== "object") bad(id, "missing socials");
  if (!p.evidence || typeof p.evidence !== "object" || Array.isArray(p.evidence))
    bad(id, "missing evidence map");
  if (!p.sig || !p.coverage || !p.signalDetails || !p.signalRefs)
    bad(id, "missing signal blocks");

  const ev = p.evidence;
  const resolve = (ref: unknown, where: string) => {
    if (!isStr(ref) || !Object.prototype.hasOwnProperty.call(ev, ref))
      bad(id, "unresolved ref " + String(ref) + " in " + where);
  };
  const refs = (list: unknown, where: string) => {
    if (!strArr(list)) bad(id, where + " is not an id list");
    for (const r of list as string[]) resolve(r, where);
  };

  const provenance: Provenance = p.mode === "live" ? "retrieved" : "synthetic";
  for (const [key, item] of Object.entries(ev)) {
    if (!item || item.id !== key) bad(id, "evidence key mismatch " + key);
    if (item.kind !== "source" && item.kind !== "aggregate")
      bad(id, "bad evidence kind " + key);
    if (!isStr(item.excerpt) || !isStr(item.claim))
      bad(id, "evidence text missing " + key);
    if (item.provenance !== provenance) bad(id, "mixed modes at " + key);
    if (p.mode === "synthetic" && item.url !== null)
      bad(id, "synthetic evidence has url " + key);
    if (p.mode === "live" && item.kind === "source") {
      if (!isStr(item.url) || !/^https?:\/\//i.test(item.url))
        bad(id, "retrieved source lacks public url " + key);
    }
    if (item.kind === "aggregate") refs(item.sourceIds, "aggregate " + key);
    else if (!Array.isArray(item.sourceIds) || item.sourceIds.length !== 0)
      bad(id, "source item has sourceIds " + key);
  }

  for (const k of SIGNAL_KEYS) {
    const s = p.sig[k];
    const c = p.coverage[k];
    const d = p.signalDetails[k];
    if (typeof c !== "boolean") bad(id, "coverage." + k + " not boolean");
    if (typeof s !== "number" || !Number.isInteger(s) || s < 0 || s > 100)
      bad(id, "sig." + k + " out of range");
    if (!d || typeof d.cap !== "number" || !isStr(d.unit) || !isStr(d.scope))
      bad(id, "signalDetails." + k + " bad shape");
    refs(p.signalRefs[k], "signalRefs." + k);
    if (c) {
      if (typeof d.observed !== "number" || p.signalRefs[k].length === 0)
        bad(id, "covered " + k + " lacks observation or refs");
    } else if (s !== 0 || d.observed !== null || p.signalRefs[k].length !== 0) {
      bad(id, "unobserved " + k + " must be 0, null and unreferenced");
    }
  }

  const verdicts = ["SHIPPED", "QUIET", "NO PRIOR CO", "UNKNOWN"];
  if (!p.company || !verdicts.includes(p.company.verdict))
    bad(id, "bad company verdict");
  refs(p.company.evidenceIds, "company");

  if (!Array.isArray(p.timeline)) bad(id, "timeline not array");
  const tl = new Set<string>();
  for (const t of p.timeline) {
    if (!isStr(t.id) || tl.has(t.id)) bad(id, "timeline id bad or duplicate");
    tl.add(t.id);
    if (!isStr(t.text)) bad(id, "timeline text missing");
    refs(t.evidenceIds, "timeline " + t.id);
  }

  const v = p.vouches;
  if (!v || typeof v.n !== "number" || !Array.isArray(v.replies) || !strArr(v.companies))
    bad(id, "bad vouches");
  if (v.replies.length > 2 || v.replies.length > v.n)
    bad(id, "vouches replies exceed limit or count");
  for (const r of v.replies) refs(r.evidenceIds, "vouch " + r.id);
  if (!Array.isArray(v.praise) || v.praise.length > 3)
    bad(id, "vouches praise missing or over limit");
  for (const r of v.praise) refs(r.evidenceIds, "praise " + r.id);

  if (!Array.isArray(p.tweets) || p.tweets.length > 2) bad(id, "bad tweets");
  for (const t of p.tweets)
    if (p.mode === "synthetic" && t.url !== null) bad(id, "synthetic tweet url");

  if (!isStr(p.tldr) || !isStr(p.dm) || !Array.isArray(p.questions))
    bad(id, "missing draft text");
  if (p.dm.length > 280) bad(id, "dm over 280 characters");
  if (p.copySource !== "template" && p.copySource !== "model")
    bad(id, "bad copySource");
  if (!p.copyRefs) bad(id, "missing copyRefs");
  refs(p.copyRefs.tldr, "copyRefs.tldr");
  refs(p.copyRefs.dm, "copyRefs.dm");
  if (
    p.questions.length > 2 ||
    !Array.isArray(p.copyRefs.questions) ||
    p.copyRefs.questions.length !== p.questions.length ||
    new Set(p.questions).size !== p.questions.length
  )
    bad(id, "questions and refs mismatch");
  p.copyRefs.questions.forEach((q, i) => refs(q, "copyRefs.questions." + i));
}
