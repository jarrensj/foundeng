import { alertsConfig } from "@/lib/alerts/config";
import { executeMatch } from "@/lib/receipts/match";
import { PRESETS } from "@/lib/receipts/rank";
import type { MatchResponse, Role, Weights } from "@/lib/receipts/types";
import Matcher from "@/app/ui/matcher";
import type { Query } from "@/app/ui/matcher";

const INITIAL_QUERY: Query = {
  role: "eng",
  intent: "",
  interests: [],
};

/**
 * Everyone in one role's pool, through the same code path as POST /api/match.
 * @param role pool to load
 * @param weights ranking weights
 * @returns the role's full result set
 */
function pool(role: Role, weights: Weights): Promise<MatchResponse> {
  return executeMatch({
    role,
    intent: "",
    interests: [],
    founderHandle: "",
    mode: "synthetic",
    weights,
  });
}

/**
 * Topics across a result set, offered as one-click suggestions.
 * @param res result set
 * @returns unique topics in result order
 */
function topicsOf(res: MatchResponse): string[] {
  return [...new Set(res.candidates.flatMap((c) => c.topics))];
}

export default async function Home() {
  const weights = { ...PRESETS.balanced };
  // The first results ship with the HTML; later searches go through POST /api/match.
  const [eng, gtm] = await Promise.all([pool("eng", weights), pool("gtm", weights)]);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <header className="mb-8 max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">founding engineer</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Find candidates by what they have actually shipped. Every score links back to the work
          behind it.
        </p>
      </header>
      <Matcher
        initial={eng}
        initialQuery={INITIAL_QUERY}
        initialWeights={weights}
        topics={{ eng: topicsOf(eng), gtm: topicsOf(gtm) }}
        alertsEnabled={alertsConfig() !== null}
      />
    </main>
  );
}
