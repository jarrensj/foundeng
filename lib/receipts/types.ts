/**
 * Shared wire and internal types for the Receipts match API. Owned by A0.
 * Author: qdrtech
 * Date: 2026-12-21
 */

export const SIGNAL_KEYS = [
  "resilience",
  "launches",
  "online",
  "ownership",
] as const;
export type SignalKey = (typeof SIGNAL_KEYS)[number];
export type Role = "eng" | "gtm";
export type Mode = "synthetic" | "live";
export type Source = "X" | "GitHub" | "Company" | "Web";
export type Weights = Record<SignalKey, number>;
export type Signals = Record<SignalKey, number>;
export type Coverage = Record<SignalKey, boolean>;
export type Provenance = "synthetic" | "retrieved";
export type Id = string;
export type IsoDate = string;

export interface MatchRequest {
  founderHandle: string;
  role: Role;
  intent: string;
  interests: string[];
  weights: Weights;
  mode: Mode;
}

export interface PublicRequest {
  founderHandle?: string;
  role: Role;
  intent?: string;
  interests?: string[];
  weights: Weights;
  mode?: Mode;
}

export interface EvidenceItem {
  id: Id;
  source: Source;
  kind: "source" | "aggregate";
  url: string | null;
  at: IsoDate | null;
  excerpt: string;
  claim: string;
  provenance: Provenance;
  sourceIds: Id[];
  window?: { from: IsoDate; until: IsoDate; scope: string };
}

export type SignalRefs = Record<SignalKey, Id[]>;
export type SignalDetail = {
  observed: number | null;
  cap: number;
  unit: string;
  scope: string;
};
export type SignalDetails = Record<SignalKey, SignalDetail>;

export interface CompanyCheck {
  handle: string | null;
  verdict: "SHIPPED" | "QUIET" | "NO PRIOR CO" | "UNKNOWN";
  note: string;
  evidenceIds: Id[];
}

export interface TimelineItem {
  id: Id;
  date: IsoDate | null;
  src: Source;
  text: string;
  evidenceIds: Id[];
}
export interface PeerReply {
  id: Id;
  who: string;
  co: string | null;
  on: string;
  text: string;
  kind: "substantive_question" | "specific_feedback" | "praise";
  evidenceIds: Id[];
}
export interface Vouches {
  n: number;
  companies: string[];
  replies: PeerReply[];
  praise: PeerReply[];
}
export interface StandoutTweet {
  id: Id;
  text: string;
  date: IsoDate | null;
  likes: string | null;
  rts: string | null;
  url: string | null;
}
export interface Socials {
  x: string | null;
  github: string | null;
  site: string | null;
}
export interface CopyRefs {
  tldr: Id[];
  dm: Id[];
  questions: Id[][];
}
export interface Draft {
  tldr: string;
  dm: string;
  questions: string[];
  copyRefs: CopyRefs;
  copySource: "template" | "model";
}
export interface RawSource {
  id: Id;
  source: Source;
  at: IsoDate | null;
  excerpt: string;
  url: string | null;
}
export interface RawPost {
  id: Id;
  at: IsoDate;
  text: string;
  kind: "demo" | "work" | "other";
  original: boolean;
  likes: number | null;
  reposts: number | null;
  evidenceId: Id;
}
export interface RawProject {
  id: Id;
  title: string;
  type: "repository" | "product" | "campaign" | "article";
  at: IsoDate | null;
  owner: boolean | null;
  original: boolean | null;
  shipped: boolean | null;
  releaseId: string | null;
  evidenceIds: Id[];
}
export interface RawCompanyPost {
  id: Id;
  companyHandle: string;
  at: IsoDate;
  kind: "release" | "teaser" | "other";
  releaseId: Id | null;
  evidenceId: Id;
}
export interface RawEmployment {
  handle: string;
  from: IsoDate;
  until: IsoDate;
  complete: boolean;
}
export interface RawPeer {
  id: Id;
  authorId: Id;
  authorRole: string;
  company: string | null;
  at: IsoDate;
  postId: Id;
  comment: string;
  kind: "substantive_question" | "specific_feedback" | "generic";
  coworker: boolean;
  evidenceId: Id;
}
export interface RawCandidate {
  id: Id;
  name: string;
  handle: string;
  role: Role;
  mode: Mode;
  pfp?: string | null;
  socials: Socials;
  topics: string[];
  sources: RawSource[];
  posts: RawPost[];
  projects: RawProject[];
  employment: RawEmployment | null;
  employmentKnown: boolean;
  companyPosts: RawCompanyPost[];
  peers: RawPeer[];
  ownGitHubSummary: string | null;
  observedCoverage: Coverage;
  window: { from: IsoDate; until: IsoDate; scope: string } | null;
}
export interface ReceiptCore {
  id: Id;
  name: string;
  handle: string;
  role: Role;
  mode: Mode;
  pfp: string | null;
  socials: Socials;
  topics: string[];
  headline: string;
  sig: Signals;
  coverage: Coverage;
  signalDetails: SignalDetails;
  signalRefs: SignalRefs;
  company: CompanyCheck;
  github: string | null;
  timeline: TimelineItem[];
  badges: string[];
  vouches: Vouches;
  tweets: StandoutTweet[];
  evidence: Record<Id, EvidenceItem>;
}
export type Prepared = ReceiptCore & Draft;

/**
 * The exact renderable frontend row: a prepared receipt plus its score under
 * the request weights and the request topics it shares.
 */
export interface Candidate extends Prepared {
  score: number | null;
  overlap: string[];
}
export interface LiveMeta {
  status: "ok" | "unavailable" | "timeout" | "failed" | "off";
  count: number;
}
export interface MatchMeta {
  schemaVersion: "1";
  requestedMode: Mode;
  dataMode: Mode | "mixed";
  stage: "preview" | "prepared" | "live" | "mixed";
  dataVersion: string;
  intentStatus: "none" | "matched" | "unrecognized" | "no_match" | "live";
  message?: string;
  live?: LiveMeta;
}
export interface MatchResponse {
  candidates: Candidate[];
  meta: MatchMeta;
}
export interface ErrorResponse {
  error: {
    code:
      | "INVALID_REQUEST"
      | "LIVE_UNAVAILABLE"
      | "LIVE_FAILED"
      | "LIVE_TIMEOUT"
      | "INTERNAL_ERROR";
    message: string;
  };
}
export interface DiscoveryRequest {
  role: Role;
  intent: string;
  interests: string[];
  limit: number;
}
export type Discover = (req: DiscoveryRequest) => Promise<RawCandidate[]>;
export interface PreparedSnapshot {
  version: string;
  mode: "synthetic";
  candidates: Prepared[];
}

/**
 * Body of POST /api/analyze: one specific person to check against the founder's search.
 * `profile` is a public work URL (personal site, GitHub, portfolio, article) or a full name.
 */
export interface AnalyzeRequest {
  profile: string;
  role: Role;
  intent: string;
  interests: string[];
  weights: Weights;
}
export interface FitMatch {
  topic: string;
  evidenceIds: Id[];
}
export interface AnalyzeFit {
  matched: FitMatch[];
  missing: string[];
}
export interface AnalyzeMeta {
  schemaVersion: "1";
  status: "ok" | "not_found" | "unsupported_source";
  dataVersion: string;
  message?: string;
}
export interface AnalyzeResponse {
  candidate: Candidate | null;
  fit: AnalyzeFit;
  meta: AnalyzeMeta;
}
