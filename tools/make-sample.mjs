// Builds five messy customer lists a small business really ends up with, from the sample customers in ../common (invented data):
//   data/clientes-mostrador.csv, clientes-facturacion.csv, clientes-whatsapp.csv, clientes-correos.csv, clientes-sucursales.csv
// Every customer appears in two or more lists, written differently each time (typos, accents, CAPITALS, "S.A. de C.V.", phone and
// e-mail written in many ways), a few customers changed phone, six look-alike businesses are NOT the same customer as the ones they
// resemble, and some values are simply wrong. tests/fixtures/truth.json says which row is really which customer, so the tests can
// check the result against the truth. A fixed seed makes the files identical every time.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords, toCsv } from "../kit/src/core/index.js";

const SRC = fileURLToPath(new URL("../../common/data/sample/customers.csv", import.meta.url));
const OUT = fileURLToPath(new URL("../data/", import.meta.url)), FIX = fileURLToPath(new URL("../tests/fixtures/", import.meta.url));
let seed = 20261117; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)], chance = (p) => rnd() < p;
const ascii = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const slug = (s) => ascii(s).toLowerCase().replace(/[^a-z0-9]+/g, "");

const base = [...new Set(toRecords(parseBuffer(readFileSync(SRC), "customers.csv").tables[0]).map((r) => r.customer_name))];
const LOOKALIKES = { "Papelería Ramírez": "Papelería Ramos", "Súper Sánchez": "Súper Sánchez Hermanos", "Comercial Vargas": "Comercial Vargas y Cía" };
const entities = base.map((name, i) => ({ id: `E${String(i + 1).padStart(3, "0")}`, name, phone: `443${String(1000000 + Math.floor(rnd() * 8999999))}`, email: chance(0.72) ? `${slug(name).slice(0, 14)}@${pick(["correo", "negocio", "mail"])}.example.com` : "" }));
let n = entities.length;
for (const [orig, look] of Object.entries(LOOKALIKES)) if (base.includes(orig)) { n++; entities.push({ id: `E${String(n).padStart(3, "0")}`, name: look, phone: `443${String(1000000 + Math.floor(rnd() * 8999999))}`, email: "", lookalikeOf: orig }); }
const SURNAME = { Ortiz: "Ortega", Morales: "Moreno", García: "Garza", Romero: "Romo", Torres: "Torre" };   // a different family with a similar name
let extra = 0;
for (const orig of base) { const w = orig.split(" ").pop(); if (!(orig in LOOKALIKES) && SURNAME[w] && extra < 3) { extra++; n++; entities.push({ id: `E${String(n).padStart(3, "0")}`, name: orig.replace(w, SURNAME[w]), phone: `443${String(1000000 + Math.floor(rnd() * 8999999))}`, email: "", lookalikeOf: orig }); } }
const CHANGED = new Set(entities.slice(10, 15).map((e) => e.id));   // these customers got a new number in one of the lists

// ---- the ways one value gets written
const SUFFIX = [" S.A. de C.V.", " SA DE CV", " S. de R.L.", ""];
function nameVariant(name) {
  let s = name; const r = rnd();
  if (r < 0.14) s = ascii(s);
  else if (r < 0.26) s = s.toUpperCase();
  else if (r < 0.36) s = s.toLowerCase();
  else if (r < 0.48) { const i = 1 + Math.floor(rnd() * (s.length - 2)); s = s.slice(0, i) + s.slice(i + 1); }                 // a missing letter
  else if (r < 0.58) { const i = 1 + Math.floor(rnd() * (s.length - 3)); s = s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2); }  // two letters swapped
  else if (r < 0.66) s = s.replace(" ", "  ");
  else if (r < 0.74) s = s + pick(SUFFIX.slice(0, 3));
  else if (r < 0.80) s = " " + s + " ";
  return s;
}
function phoneVariant(p) {
  const a = p.slice(0, 3), b = p.slice(3, 6), c = p.slice(6);
  return pick([p, `${a} ${b} ${c}`, `(${a}) ${b}-${c}`, `${a}-${b}-${c}`, `+52 ${a} ${b} ${c}`, `52${p}`, `044 ${a} ${b} ${c}`, `${a}.${b}.${c}`, p]);
}
const emailVariant = (e) => (!e ? "" : pick([e, e, e.toUpperCase(), ` ${e} `, e.replace(/^./, (m) => m.toUpperCase())]));

const LISTS = [
  { file: "clientes-mostrador.csv", share: 0.7, cols: ["Nombre", "Teléfono", "Correo"], row: (e, v) => [v.name, v.phone, v.email] },
  { file: "clientes-facturacion.csv", share: 0.6, cols: ["Razón social", "Celular", "E-mail"], row: (e, v) => [v.name, v.phone, v.email] },
  { file: "clientes-whatsapp.csv", share: 0.5, cols: ["Cliente", "WhatsApp"], row: (e, v) => [v.name, v.phone] },
  { file: "clientes-correos.csv", share: 0.4, cols: ["Nombre del contacto", "Correo electrónico"], row: (e, v) => [v.name, v.email] },
  { file: "clientes-sucursales.csv", share: 0.5, cols: ["Nombre", "Teléfono", "Ciudad"], row: (e, v) => [v.name, v.phone, pick(["Morelia", "Uruapan", "Zamora", "Pátzcuaro"])] },
];
const truth = {}, tables = LISTS.map((l) => ({ ...l, rows: [] }));
const appear = new Map(entities.map((e) => [e.id, new Set()]));
for (const e of entities) for (const [i, l] of tables.entries()) {
  const needsEmail = l.cols.includes("Correo electrónico"), needsPhone = !needsEmail;
  if (needsEmail && !e.email) continue;
  if (chance(l.share)) appear.get(e.id).add(i);
}
for (const e of entities) { const set = appear.get(e.id); let guard = 0; while (set.size < (e.lookalikeOf ? 1 : 2) && guard++ < 20) { const i = Math.floor(rnd() * tables.length); if (tables[i].cols.includes("Correo electrónico") && !e.email) continue; set.add(i); } }
const WRONG_PHONE = new Set([entities[20].id, entities[21].id]);
for (const e of entities) for (const i of appear.get(e.id)) {
  const l = tables[i], first = [...appear.get(e.id)][0] === i;
  const v = { name: nameVariant(e.name), phone: phoneVariant(e.phone), email: emailVariant(e.email) };
  if (CHANGED.has(e.id) && !first) v.phone = phoneVariant(`443${String(1000000 + Math.floor(rnd() * 8999999))}`);
  if (WRONG_PHONE.has(e.id) && !first) v.phone = "123-4567";
  l.rows.push({ e: e.id, cells: l.row(e, v) });
}
// two e-mails missing the @, one empty-name row (dropped by the app)
const bad = tables[0].rows.find((r) => r.cells[2]); if (bad) bad.cells[2] = bad.cells[2].replace("@", "");
tables[1].rows.push({ e: null, cells: ["", phoneVariant("4431234567"), ""] });
mkdirSync(OUT, { recursive: true }); mkdirSync(FIX, { recursive: true });
for (const l of tables) {
  // shuffle so duplicates are not next to each other
  l.rows.sort(() => rnd() - 0.5);
  const cols = l.cols.map((k) => ({ key: k, label: k })), records = l.rows.map((r) => Object.fromEntries(l.cols.map((c, i) => [c, r.cells[i]])));
  writeFileSync(OUT + l.file, toCsv(cols, records));
  truth[l.file] = l.rows.map((r) => r.e);
}
writeFileSync(FIX + "truth.json", JSON.stringify({ entities: entities.map(({ id, name, lookalikeOf }) => ({ id, name, lookalikeOf: lookalikeOf || null })), files: truth }, null, 1));
console.log(entities.length, "customers;", tables.map((l) => `${l.file} ${l.rows.length}`).join(", "));
