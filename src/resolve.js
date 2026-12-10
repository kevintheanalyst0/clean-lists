// From prepared rows to the master list: merges the sure pairs, lists the doubtful ones, applies the person's decisions, writes the change log.
import { candidatePairs, classify, THRESHOLDS } from "./match.js";
import { formatPhone, nameKey } from "./normalize.js";

const pairKey = (a, b) => `${Math.min(a, b)}-${Math.max(a, b)}`;
class UF { constructor(n) { this.p = Array.from({ length: n }, (_, i) => i); } find(x) { while (this.p[x] !== x) { this.p[x] = this.p[this.p[x]]; x = this.p[x]; } return x; } union(a, b) { a = this.find(a); b = this.find(b); if (a !== b) this.p[Math.max(a, b)] = Math.min(a, b); } }

/** Everything that depends only on the rows (not on decisions): the classified pairs. Compute once, resolve many times. */
export function analyze(rows, T = THRESHOLDS) {
  const byId = new Map(rows.map((r) => [r.id, r])), auto = [], doubt = [];
  for (const [a, b] of candidatePairs(rows)) {
    const c = classify(byId.get(a), byId.get(b), T);
    if (c.kind === "auto") auto.push({ a, b, ...c }); else if (c.kind === "doubt") doubt.push({ a, b, key: pairKey(a, b), ...c });
  }
  doubt.sort((x, y) => y.sim - x.sim || x.a - y.a);
  return { rows, byId, auto, doubt };
}

const mostCommon = (vals) => { const m = new Map(); for (const v of vals) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""; };
const accents = (s) => /[^\u0000-\u007f]/.test(s), shout = (s) => s === s.toUpperCase() && s !== s.toLowerCase(), whisper = (s) => s === s.toLowerCase() && s !== s.toUpperCase();
/** Words that appear in many rows are probably spelled right; the name written with the most common words (then with accents, then not in capitals) is the one shown. */
const SMALL = new Set(["y", "de", "del", "la", "las", "los", "el", "e"]);
const fold = (w) => w.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
/** A name written all in capitals or all in lower case is shown in normal capitals, and a word missing its accent gets the accent other rows give it. */
function tidy(name, forms) {
  const words = name.split(" ");
  return words.map((w, i) => {
    let out = w;
    if (!accents(w)) { const f = forms.get(fold(w)); if (f && fold(f) === fold(w)) out = f; }
    if (shout(name) || whisper(name)) { out = out.toLowerCase(); out = i > 0 && SMALL.has(out) ? out : cap(out); }
    else if (out !== w) out = (w === w.toLowerCase() ? out.toLowerCase() : w === w.toUpperCase() && w.length > 1 ? out.toUpperCase() : cap(out.toLowerCase()));
    return out;
  }).join(" ");
}
function bestName(rows, freq, forms) {
  const count = new Map(); for (const r of rows) count.set(r.name, (count.get(r.name) || 0) + 1);
  const spell = (n) => nameKey(n).split(" ").reduce((s, w) => s + Math.log(1 + (freq.get(w) || 0)), 0);
  const best = [...count].sort((a, b) => spell(b[0]) - spell(a[0]) || +accents(b[0]) - +accents(a[0]) || +shout(a[0]) - +shout(b[0]) || +whisper(a[0]) - +whisper(b[0]) || b[1] - a[1] || b[0].length - a[0].length || (a[0] < b[0] ? -1 : 1))[0][0];
  return tidy(best, forms);
}

/**
 * decisions: {"<a>-<b>": "yes" | "no"} for doubtful pairs, {"g:<firstRowId>": "split"} to undo a sure merge.
 * Returns {master, pending, decided, log, stats}.
 */
export function resolve(analysis, decisions = {}) {
  const { rows, byId, auto, doubt } = analysis, uf = new UF(rows.length === 0 ? 0 : Math.max(...rows.map((r) => r.id)) + 1);
  // sure merges first, grouped so one whole group can be undone
  const g = new UF(uf.p.length); for (const e of auto) g.union(e.a, e.b);
  const split = new Set(); for (const r of rows) if (decisions["g:" + g.find(r.id)] === "split") split.add(g.find(r.id));
  const autoEdges = auto.filter((e) => !split.has(g.find(e.a)));
  for (const e of autoEdges) uf.union(e.a, e.b);
  const autoRoot = new Map(rows.map((r) => [r.id, uf.find(r.id)]));
  const decided = [], pending = [];
  for (const d of doubt) {
    const v = decisions[d.key];
    if (v === "yes") { uf.union(d.a, d.b); decided.push({ ...d, answer: "yes" }); }
    else if (v === "no") decided.push({ ...d, answer: "no" });
  }
  const clusters = new Map(); for (const r of rows) { const k = uf.find(r.id); (clusters.get(k) || clusters.set(k, []).get(k)).push(r); }
  // one review item per pair of customers, however many rows say so: the strongest row pair speaks for them; a "no" silences the whole pair
  const rp = (a, b) => { const x = uf.find(a), y = uf.find(b); return x < y ? `${x}|${y}` : `${y}|${x}`; };
  const blocked = new Set(decided.filter((d) => d.answer === "no").map((d) => rp(d.a, d.b)));
  const groups = new Map();
  for (const d of doubt) {
    if (decisions[d.key] || uf.find(d.a) === uf.find(d.b)) continue;
    const k = rp(d.a, d.b); if (blocked.has(k)) continue;
    const cur = groups.get(k); if (cur) cur.rowsInvolved++; else groups.set(k, { ...d, rowsInvolved: 1 });
  }
  pending.push(...groups.values());

  const freq = new Map(); for (const r of rows) for (const w of r.key.split(" ")) freq.set(w, (freq.get(w) || 0) + 1);
  const forms = new Map(); { const cnt = new Map(); for (const r of rows) for (const w of r.name.split(" ")) if (accents(w)) { const k = fold(w); const m = cnt.get(k) || cnt.set(k, new Map()).get(k); const lw = w.toLowerCase(); m.set(lw, (m.get(lw) || 0) + 1); } for (const [k, m] of cnt) forms.set(k, [...m].sort((a, b) => b[1] - a[1])[0][0]); }
  const master = [...clusters.values()].sort((x, y) => x[0].id - y[0].id).map((rs, i) => {
    const phones = rs.map((r) => r.phone).filter(Boolean), emails = rs.map((r) => r.email).filter(Boolean);
    const phone = mostCommon(phones), email = mostCommon(emails);
    return {
      n: i + 1, name: bestName(rs, freq, forms), phone: formatPhone(phone), email,
      otherPhones: [...new Set(phones.filter((p) => p !== phone))].map(formatPhone), otherEmails: [...new Set(emails.filter((e) => e !== email))],
      badPhones: [...new Set(rs.map((r) => r.badPhone).filter(Boolean))], badEmails: [...new Set(rs.map((r) => r.badEmail).filter(Boolean))],
      sources: rs.map((r) => ({ file: r.file, line: r.line, name: r.raw })), rowIds: rs.map((r) => r.id), merged: rs.length > 1,
      group: g.find(rs[0].id), by: rs.length > 1 ? (rs.every((r) => autoRoot.get(r.id) === autoRoot.get(rs[0].id)) ? "auto" : "manual") : "none",
    };
  });
  const why = new Map(); for (const e of auto) why.set(pairKey(e.a, e.b), e.why);
  const log = [];
  for (const m of master) if (m.merged) {
    const reasons = new Set(); for (const e of autoEdges) if (m.rowIds.includes(e.a) && m.rowIds.includes(e.b)) reasons.add(e.why);
    const yes = decided.filter((d) => d.answer === "yes" && m.rowIds.includes(d.a) && m.rowIds.includes(d.b)), manual = yes.map((d) => `confirmado por ti (${d.why})`);
    log.push({ master: m.n, name: m.name, action: m.by === "auto" ? "Juntado solo" : "Juntado con tu confirmación", rows: m.sources.length, reason: [...reasons, ...manual].join("; "), sources: m.sources.map((s) => `${s.file} fila ${s.line}: ${s.name}`).join(" | "), group: m.group, undoKeys: m.by === "auto" ? ["g:" + m.group] : yes.map((d) => d.key), undoValue: m.by === "auto" ? "split" : null });
  }
  for (const d of decided) if (d.answer === "no") log.push({ master: "", name: `${byId.get(d.a).raw} / ${byId.get(d.b).raw}`, action: "Separados por ti", rows: 2, reason: d.why, sources: "", group: "", undoKeys: [d.key], undoValue: null });
  for (const grp of split) { const members = rows.filter((r) => g.find(r.id) === grp); log.push({ master: "", name: members.map((r) => r.raw).join(" / "), action: "Unión deshecha por ti", rows: members.length, reason: "Estas filas se habían juntado solas y las separaste", sources: members.map((r) => `${r.file} fila ${r.line}`).join(" | "), group: grp, undoKeys: ["g:" + grp], undoValue: null }); }
  const stats = {
    rows: rows.length, master: master.length, autoMerged: master.filter((m) => m.by === "auto").length, groupsSplit: split.size,
    pending: pending.length, decided: decided.length, badPhones: master.reduce((s, m) => s + m.badPhones.length, 0), badEmails: master.reduce((s, m) => s + m.badEmails.length, 0),
    noPhone: master.filter((m) => !m.phone).length, noEmail: master.filter((m) => !m.email).length,
  };
  return { master, pending, decided, log, stats, splitGroups: [...split] };
}
export const keyOf = pairKey;
