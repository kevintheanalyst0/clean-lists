import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords } from "../kit/src/core/index.js";
import { autoMap, prepareList, analyze } from "../src/index.js";

const DATA = fileURLToPath(new URL("../data/", import.meta.url));
export const FILES = ["clientes-mostrador.csv", "clientes-facturacion.csv", "clientes-whatsapp.csv", "clientes-correos.csv", "clientes-sucursales.csv"];
export const truth = JSON.parse(readFileSync(new URL("./fixtures/truth.json", import.meta.url)));
/** The sample lists as prepared rows (ids run across files in the order of FILES), plus the true customer of every row. */
export function sampleRows() {
  const rows = [], owner = []; let dropped = 0;
  for (const f of FILES) {
    const recs = toRecords(parseBuffer(readFileSync(DATA + f), f).tables[0]);
    const { rows: rs, dropped: d } = prepareList(recs, autoMap(Object.keys(recs[0])).mapping, f, rows.length);
    // map prepared rows back to the truth: a dropped row (empty name) has truth null and is skipped in order
    const t = truth.files[f], kept = [];
    recs.forEach((rec, i) => { const nm = Object.values(rec)[0]; if (String(nm).trim()) kept.push(t[i]); });
    rs.forEach((r, i) => { owner[r.id] = kept[i]; }); rows.push(...rs); dropped += d;
  }
  return { rows, owner, dropped };
}
export const sampleAnalysis = () => { const s = sampleRows(); return { ...s, analysis: analyze(s.rows) }; };
