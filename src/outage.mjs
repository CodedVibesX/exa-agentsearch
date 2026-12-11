// @ts-check
// The outage window of this test. On the run date the Exa account ran out of credits and Exa refused
// every call until credits were added. runs/outage.json records that window. A session that was left to
// finish and ran inside the window is dropped whatever it did: dropping only the sessions that hit a
// refusal would keep exactly the sessions that never called Exa, and that is a result made by the rule.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './env.mjs';

/** @typedef {{ from: string, to: string | null, note?: string, removedAndRunAgain?: Record<string, number> }} Outage */

export const OUTAGE_REASON = 'the run ended while Exa refused calls for lack of credits';

/** @returns {Outage | null} */
export function loadOutage() {
  const file = path.join(ROOT, 'runs', 'outage.json');
  if (!fs.existsSync(file)) return null;
  const o = JSON.parse(fs.readFileSync(file, 'utf8'));
  return typeof o.from === 'string' ? { from: o.from, to: typeof o.to === 'string' ? o.to : null, note: o.note, removedAndRunAgain: o.removedAndRunAgain } : null;
}

/**
 * Marks a run that ended inside the outage window as invalid, whatever it did and whatever its mode.
 * An invalid run is made again the next time the runner is started. The window itself is entered by hand
 * in runs/outage.json: the runner stops at the first refused call and says so.
 * @param {any} record a run record with `at` (the time the run ended), `valid` and `invalidReason`
 * @param {Outage | null} outage @returns {any} the same record, possibly marked invalid
 */
export function applyOutage(record, outage) {
  if (!outage || !record.at) return record;
  const inside = record.at >= outage.from && (outage.to === null || record.at < outage.to);
  if (inside && record.valid) return { ...record, valid: false, invalidReason: OUTAGE_REASON };
  return record;
}
