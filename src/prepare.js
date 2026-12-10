// From raw records (keyed by each file's own headers) to comparable rows. Rows without a name are dropped and counted.
import { cleanName, nameKey, normPhone, normEmail } from "./normalize.js";
const text = (v) => (v === null || v === undefined ? "" : String(v));

/** One row per line: {id, file, line, name (clean), raw (name as written), key, phone, email, badPhone (raw), badEmail (raw)}. `start` keeps ids unique across files. */
export function prepareList(records, mapping, file, start = 0) {
  const rows = []; let dropped = 0;
  records.forEach((rec, i) => {
    const raw = text(rec[mapping.name]), name = cleanName(raw), key = nameKey(raw);
    if (!key) { dropped++; return; }
    const p = mapping.phone ? normPhone(rec[mapping.phone]) : { value: null, bad: false }, e = mapping.email ? normEmail(rec[mapping.email]) : { value: null, bad: false };
    rows.push({ id: start + rows.length, file, line: i + 2, name, raw: raw.trim(), key, phone: p.value, email: e.value, badPhone: p.bad ? text(rec[mapping.phone]).trim() : "", badEmail: e.bad ? text(rec[mapping.email]).trim() : "" });
  });
  return { rows, dropped };
}
