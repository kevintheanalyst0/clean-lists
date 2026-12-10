// Deciding which rows are the same customer. Everything that sets how sure we are is in THRESHOLDS and explained in the README.
export const THRESHOLDS = {
  autoName: 0.92,      // names this alike, with nothing contradicting, are merged without asking
  doubtName: 0.82,     // names this alike, but not enough, go to review
  contactName: 0.75,   // the same phone or e-mail merges only if the names are at least this alike; otherwise it goes to review
};

/** Edit distance where swapping two neighbouring letters ("Tiedna" for "Tienda") counts as one slip, not two. */
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}
const ratio = (a, b) => (!a.length && !b.length ? 1 : 1 - lev(a, b) / Math.max(a.length, b.length));
/**
 * 0..1 similarity of two comparison keys, word by word: every word is matched with its closest word in the other name (so word order does not
 * matter), and one clearly different word (a different surname) caps the result, because "Abarrotes Ruiz" and "Abarrotes Ortiz" share a lot of
 * letters and are still two businesses.
 */
export function nameSim(a, b) {
  if (a === b) return 1;
  const ta = a.split(" "), tb = b.split(" ");
  const side = (xs, ys) => xs.map((x) => ({ w: x.length, best: Math.max(...ys.map((y) => ratio(x, y))) }));
  const all = [...side(ta, tb), ...side(tb, ta)];
  const avg = all.reduce((s, t) => s + t.w * t.best, 0) / all.reduce((s, t) => s + t.w, 0);
  const worst = Math.min(...all.map((t) => t.best));
  return Math.min(avg, worst + 0.2);
}

/** How two rows relate: {kind: "auto" | "doubt" | "no", sim, why}. */
export function classify(a, b, T = THRESHOLDS) {
  const sim = nameSim(a.key, b.key);
  const samePhone = a.phone && a.phone === b.phone, sameEmail = a.email && a.email === b.email;
  const clash = (a.phone && b.phone && a.phone !== b.phone) || (a.email && b.email && a.email !== b.email);
  if (samePhone || sameEmail) {
    const what = samePhone && sameEmail ? "mismo teléfono y mismo correo" : samePhone ? "mismo teléfono" : "mismo correo";
    return sim >= T.contactName ? { kind: "auto", sim, why: `${what} y nombre parecido` } : { kind: "doubt", sim, why: `${what}, pero el nombre es distinto` };
  }
  if (sim >= T.autoName) return clash ? { kind: "doubt", sim, why: "casi el mismo nombre, pero teléfono o correo distinto" } : { kind: "auto", sim, why: "mismo nombre y nada que lo contradiga" };
  if (sim >= T.doubtName) return { kind: "doubt", sim, why: "nombres muy parecidos" };
  return { kind: "no", sim, why: "" };
}

/** Pairs worth comparing: rows sharing a phone, an e-mail, or the start of the name (so 100 000 rows never means 5 billion comparisons). */
export function candidatePairs(rows, maxBlock = 400) {
  const blocks = new Map(), add = (k, r) => { if (!k) return; (blocks.get(k) || blocks.set(k, []).get(k)).push(r.id); };
  for (const r of rows) {
    add(r.phone && "p" + r.phone, r); add(r.email && "e" + r.email, r);
    const toks = r.key.split(" "); add("n" + r.key.slice(0, 5), r); add("l" + toks[toks.length - 1].slice(0, 4) + toks.length, r); add("f" + toks.slice().sort().join(" ").slice(0, 5), r);
  }
  const seen = new Set(), out = [];
  for (const ids of blocks.values()) {
    if (ids.length < 2 || ids.length > maxBlock) continue;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = Math.min(ids[i], ids[j]), b = Math.max(ids[i], ids[j]), k = a * 4294967296 + b;
      if (!seen.has(k)) { seen.add(k); out.push([a, b]); }
    }
  }
  return out;
}
