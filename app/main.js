// Listas limpias: drop several customer lists, get one master list; the doubtful pairs are decided by a person, one click each. All in the browser.
import { clear, Loading, parseFile } from "../kit/src/ui/index.js";
import { parseBuffer, toRecords, IntakeError } from "../kit/src/core/index.js";
import { autoMap, mappingIsValid, prepareList } from "../src/index.js";
import { renderIntake, renderMapping } from "./view.js";
import { renderReview } from "./review.js";

const BRAND = "Cuadra"; // commercial brand (site and demos only), one line to change
const VENDOR = "kit/vendor/";
const app = document.getElementById("app");
const SAMPLE = ["clientes-mostrador.csv", "clientes-facturacion.csv", "clientes-whatsapp.csv", "clientes-correos.csv", "clientes-sucursales.csv"];
const state = { files: [], queue: [], pending: null, flash: null, notes: [], source: "", review: null };
const plural = (n, one, many) => (n === 1 ? one : many);
const query = (k) => new URLSearchParams(location.search).get(k);
const rowsOf = () => { const out = []; for (const f of state.files) out.push(...prepareList(f.records, f.mapping, f.name, out.length).rows.map((r) => ({ ...r }))); return out; };

function summarize(f) { const { rows, dropped } = prepareList(f.records, f.mapping, f.name, 0); return { name: f.name, rows: rows.length, dropped }; }
function showIntake(message) {
  state.review = null; state.pending = null;
  renderIntake(app, { brand: BRAND, message: message || state.flash, files: state.files.map(summarize), onFiles: loadMany, onRemove: (i) => { state.files.splice(i, 1); showIntake(); }, onSample: loadSample, onGo: showReview });
  state.flash = null;
}

async function loadMany(files) {
  clear(app); app.append(Loading(files.length > 1 ? "Leyendo tus archivos…" : "Leyendo tu archivo…"));
  state.queue = []; state.notes = [];
  for (const file of files) {
    try {
      const parsed = await parseFile(file, { vendorBase: VENDOR });
      const table = [...parsed.tables].sort((a, b) => autoMap(a.headers).missingRequired.length - autoMap(b.headers).missingRequired.length)[0];
      state.queue.push({ name: file.name, table, mapping: autoMap(table.headers).mapping });
    } catch (err) { state.notes.push(`${file.name}: ${err instanceof IntakeError ? err.message : "no pudimos leerlo."}`); }
  }
  next();
}
function next() {
  while (state.queue.length) {
    const item = state.queue.shift();
    if (mappingIsValid(item.mapping) && !query("mapping")) { accept(item); continue; }
    state.pending = item; showMapping(); return;
  }
  if (state.notes.length) state.flash = { kind: "error", text: state.notes.join(" ") };
  showIntake();
}
function accept({ name, table, mapping }) {
  const records = toRecords(table), { rows } = prepareList(records, mapping, name, 0);
  state.pending = null;
  if (!rows.length) { state.notes.push(`${name}: no encontramos clientes con nombre. Revisa que elegiste bien la columna.`); return; }
  state.files = state.files.filter((f) => f.name !== name); state.files.push({ name, records, mapping });
}
function showMapping() {
  const { name, table, mapping } = state.pending;
  renderMapping(app, { brand: BRAND, title: `«${name}»`, headers: table.headers, mapping, previewRows: table.rows.slice(0, 4), onConfirm: (m) => { accept({ ...state.pending, mapping: m }); next(); }, onCancel: () => { state.pending = null; next(); } });
}
async function loadSample() {
  clear(app); app.append(Loading("Cargando datos de ejemplo…"));
  try {
    state.files = [];
    for (const f of SAMPLE) { const t = parseBuffer(new Uint8Array(await (await fetch(`data/${f}`)).arrayBuffer()), f).tables[0]; state.files.push({ name: f, records: toRecords(t), mapping: autoMap(t.headers).mapping }); }
    state.source = "datos de ejemplo"; state.flash = null; showReview();
  } catch { showIntake({ kind: "error", text: "No se pudieron cargar los datos de ejemplo." }); }
}
function showReview() {
  if (!state.files.length) return;
  clear(app);
  state.review = renderReview(app, { rows: rowsOf(), brand: BRAND, source: state.source, tab: query("tab"), handlers: { vendorBase: VENDOR, onChangeFiles: () => { state.files = []; state.source = ""; showIntake(); } } });
}
window.__app = { state, loadFiles: loadMany, showReview, showIntake };
showIntake();
if (query("sample") !== null) loadSample();
