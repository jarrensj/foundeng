/**
 * Event-time snapshot builder: synthetic raw corpus -> extract -> template ->
 * validatePrepared -> golden checks -> atomic write of lib/receipts/prepared.json.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildExtendedSamples } from "../lib/receipts/synthetic";
import { extract, validatePrepared } from "../lib/receipts/evidence";
import { template } from "../lib/receipts/copy";
import { SIGNAL_KEYS } from "../lib/receipts/types";
import type { Prepared, PreparedSnapshot } from "../lib/receipts/types";

const GOLDEN: Record<string, number[]> = {
  kai: [40, 100, 90, 100],
  mara: [100, 25, 94, 75],
  dani: [20, 100, 60, 100],
};
const MAX_CANDIDATES = 7;
const OUT = fileURLToPath(new URL("../lib/receipts/prepared.json", import.meta.url));

/**
 * Build, validate and atomically write the prepared snapshot. Hero rows must
 * validate and match golden vectors; a failing supporting row is dropped and
 * reported. Nothing is written unless every check passes.
 */
function main(): void {
  const candidates: Prepared[] = [];
  const dropped: string[] = [];
  for (const raw of buildExtendedSamples()) {
    try {
      const core = extract(raw);
      const p: Prepared = { ...core, ...template(core) };
      validatePrepared(p);
      candidates.push(p);
    } catch (e) {
      if (raw.id in GOLDEN) throw e;
      dropped.push(raw.id + ": " + (e as Error).message);
    }
  }
  const ids = candidates.map((c) => c.id);
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate candidate ids");
  if (!candidates.some((c) => c.role === "eng") || !candidates.some((c) => c.role === "gtm"))
    throw new Error("Both roles must be present");
  if (candidates.length > MAX_CANDIDATES)
    throw new Error("More than " + MAX_CANDIDATES + " candidates");
  for (const [id, want] of Object.entries(GOLDEN)) {
    const c = candidates.find((x) => x.id === id);
    if (!c) throw new Error("Missing hero " + id);
    const got = SIGNAL_KEYS.map((k) => c.sig[k]);
    if (got.join() !== want.join())
      throw new Error("Golden mismatch " + id + ": got " + got + ", want " + want);
  }
  const snapshot: PreparedSnapshot = { version: "prepared-v1", mode: "synthetic", candidates };
  const tmp = OUT + ".tmp";
  writeFileSync(tmp, JSON.stringify(snapshot) + "\n");
  renameSync(tmp, OUT);
  for (const c of candidates)
    console.log(
      [
        c.id.padEnd(6),
        c.role,
        "observed " + SIGNAL_KEYS.map((k) => c.signalDetails[k].observed ?? "-").join("/"),
        "sig " + SIGNAL_KEYS.map((k) => c.sig[k]).join("/"),
        "company " + c.company.verdict,
        "vouches " + c.vouches.n,
        "evidence " + Object.keys(c.evidence).length,
        "timeline " + c.timeline.length,
      ].join("  "),
    );
  for (const d of dropped) console.log("dropped " + d);
  console.log("wrote " + OUT + " (" + candidates.length + " candidates, prepared-v1)");
}

main();
