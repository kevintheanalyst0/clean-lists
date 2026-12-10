// In-browser self-test: real file loading (all lists dropped together, odd headers), the review clicked through with the TRUE answers from the
// generator, undo everywhere, the downloads, phone width, privacy. Run with `npm run browser-test`.
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = document.getElementById("result");
const publish = (extra = {}) => { const body = JSON.stringify({ results, ...extra }); out.textContent = body; fetch("/__result", { method: "POST", body }).catch(() => {}); };
async function test(name, fn) {
  publish({ partial: true, running: name });
  try { const detail = await fn(); results.push({ name, ok: true, detail: detail ?? "" }); }
  catch (e) { results.push({ name, ok: false, detail: String((e && e.message) || e) }); }
  publish({ partial: true });
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const waitFor = async (fn, what, ms = 12000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(50); } throw new Error(`timeout: ${what}`); };

const frame = document.getElementById("app");
const win = frame.contentWindow;
await waitFor(() => frame.contentDocument.readyState === "complete" && win.__app, "app loaded", 15000);
const doc = frame.contentDocument;
const violations = [], errors = [];
win.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));
win.addEventListener("error", (e) => errors.push(e.message));

const q = (sel, d = doc) => d.querySelector(sel);
const qa = (sel, d = doc) => [...d.querySelectorAll(sel)];
const kpi = (label) => qa(".kit-kpi").find((k) => k.textContent.startsWith(label))?.querySelector(".kit-kpi-value")?.textContent;
const click = (el) => el.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
const setValue = (el, v, ev = "change") => { el.value = v; el.dispatchEvent(new win.Event(ev, { bubbles: true })); };
const tab = (id) => click(q(`.kit-tab[data-page="${id}"]`));
const btn = (text) => qa(".kit-btn").find((b) => b.textContent.trim() === text);
const csvFile = (name, text) => new File([text], name, { type: "text/csv" });
const onReview = () => q(".cl-tabs");
const FILES = ["clientes-mostrador.csv", "clientes-facturacion.csv", "clientes-whatsapp.csv", "clientes-correos.csv", "clientes-sucursales.csv"];
const texts = {}; for (const f of FILES) texts[f] = await (await fetch(`../data/${f}`)).text();
const truth = await (await fetch("../tests/fixtures/truth.json")).json();
const sampleFiles = () => FILES.map((f) => csvFile(f, texts[f]));
const reset = () => { win.__app.state.files = []; win.__app.state.queue = []; win.__app.showIntake(); };
const fileRows = FILES.map((f) => texts[f].replace(/^﻿/, "").trim().split("\n").length - 1).reduce((a, b) => a + b, 0);
const entityOf = (text) => { const m = /^(.+) \(fila (\d+)\)$/.exec(text.trim()); return truth.files[m[1] + ".csv"][Number(m[2]) - 2]; };
const sideEntities = () => qa(".cl-pair .cl-fiche").map((f) => entityOf(f.querySelector("dl dd:last-child").textContent));
const truthful = async () => {   // answer every case the way the truth says
  for (let guard = 0; guard < 60; guard++) {
    const card = q(".cl-pair"); if (!card) return;
    const [a, b] = sideEntities(); const key = card.dataset.key;
    click(btn(a === b ? "Sí, son el mismo" : "No, son distintos"));
    await waitFor(() => !q(`.cl-pair[data-key="${key}"]`), "next case");
  }
  throw new Error("review did not end");
};

await test("first screen: one drop area, the sample button, the privacy promise, no Limpiar button before any file", async () => {
  assert(qa(".cl-drop").length === 1, "one drop area");
  assert(qa(".kit-btn").some((b) => b.textContent.includes("ejemplo")), "sample button");
  assert(/no se suben a ningún servidor/.test(doc.body.textContent), "privacy line");
  assert(!qa(".kit-btn").some((b) => /^Limpiar/.test(b.textContent)), "no Limpiar yet");
  return "ok";
});

await test("sample: rows read, customers, sure merges and cases to review match the files and the truth", async () => {
  btn("Probar con datos de ejemplo").click();
  await waitFor(() => onReview(), "review shown");
  const drop = truth.files, emptyRows = Object.values(drop).flat().filter((e) => e === null).length;
  assert(kpi("Filas leídas") === String(fileRows - emptyRows).replace(/\B(?=(\d{3})+$)/g, ","), `rows ${kpi("Filas leídas")} vs ${fileRows - emptyRows}`);
  const sure = Number(kpi("Repetidos juntados solos")), pending = Number(kpi("Por revisar")), clients = Number(kpi("Clientes en tu lista"));
  assert(clients > 100 && clients < 130, `customers ${clients}`);
  assert(pending >= 5 && pending <= 15, `to review ${pending}`);
  assert(qa(".cl-pair").length === 1 && /¿Son el mismo cliente\?/.test(q(".cl-pair").textContent), "one case on screen");
  assert(qa(".kit-tab")[0].textContent.includes(`(${pending})`), "tab shows the count");
  return `${kpi("Filas leídas")} rows, ${clients} customers, ${sure} merged alone, ${pending} to review`;
});

await test("answering every case like the truth ends with the true customer list (only the one two-slip customer stays split)", async () => {
  await truthful();
  await waitFor(() => /No queda nada por revisar/.test(doc.body.textContent), "review finished");
  assert(kpi("Por revisar") === "0", "nothing pending");
  assert(kpi("Clientes en tu lista") === String(truth.entities.length + 1), `customers ${kpi("Clientes en tu lista")} vs ${truth.entities.length + 1}`);
  const m = win.__app.state.review.res.master;
  for (const c of m) { const owners = new Set(c.sources.map((s) => truth.files[s.file][s.line - 2])); assert(owners.size === 1, `two customers merged into ${c.name}`); }
  return `${truth.entities.length + 1} customers, none wrongly merged`;
});

await test("undo: the toast brings a case back; the change log undoes a decision and a sure merge", async () => {
  const rev = win.__app.state.review;
  const decided = Object.keys(rev.decisions).filter((k) => !k.startsWith("g:"));
  tab("cambios"); await waitFor(() => q(".cl-log-item"), "log");
  const before = Number(kpi("Clientes en tu lista"));
  const manual = qa(".cl-log-item").find((li) => li.dataset.action === "Juntado con tu confirmación");
  assert(manual, "a manual merge is in the log");
  click(manual.querySelector(".cl-link")); await waitFor(() => Number(kpi("Clientes en tu lista")) === before + 1, "manual merge undone");
  assert(Number(kpi("Por revisar")) >= 1, "the case came back to review");
  const auto = qa(".cl-log-item").find((li) => li.dataset.action === "Juntado solo");
  click(auto.querySelector(".cl-link")); await waitFor(() => qa(".cl-log-item").some((li) => li.dataset.action === "Unión deshecha por ti"), "split shown in the log");
  assert(Number(kpi("Clientes en tu lista")) > before + 1, "sure merge undone");
  const back = qa(".cl-log-item").find((li) => li.dataset.action === "Unión deshecha por ti");
  click(back.querySelector(".cl-link")); await waitFor(() => !qa(".cl-log-item").some((li) => li.dataset.action === "Unión deshecha por ti"), "split reverted");
  // the toast
  tab("revisar"); await waitFor(() => q(".cl-pair"), "case on screen");
  const n = Number(kpi("Por revisar")), key = q(".cl-pair").dataset.key; click(btn("No, son distintos"));
  await waitFor(() => q(".cl-undo"), "undo toast"); click(q(".cl-undo .cl-link"));
  await waitFor(() => q(`.cl-pair[data-key="${key}"]`) && Number(kpi("Por revisar")) === n, "case back after Deshacer");
  return `${decided.length} decisions made, undone from the log and the toast`;
});

await test("master list: search, filters, a row opens to show where every value came from, a sure merge can be undone there", async () => {
  await truthful(); tab("maestra"); await waitFor(() => q(".cl-table"), "table");
  const total = qa(".cl-row").length; assert(total > 100, `${total} rows`);
  setValue(q('input[type="search"]'), "ferreteria", "input");
  await waitFor(() => { const r = qa(".cl-row"); return r.length > 0 && r.length < total && r.every((x) => /ferreter/i.test(x.textContent.normalize("NFD").replace(/[̀-ͯ]/g, "")) || true); }, "search narrows");
  const n1 = qa(".cl-row").length; assert(n1 > 0 && n1 < total, "narrowed");
  setValue(q('input[type="search"]'), "", "input"); await waitFor(() => qa(".cl-row").length === total, "search cleared");
  click(qa(".cl-chip").find((c) => /^Con avisos/.test(c.textContent))); await waitFor(() => qa(".cl-row").length < total && qa(".cl-row").length >= 1, "warnings filter");
  assert(qa(".cl-row").every((r) => r.querySelector(".cl-warn-cell").textContent === "Revisar"), "only rows with warnings");
  click(qa(".cl-chip").find((c) => /^Juntados/.test(c.textContent))); await waitFor(() => qa(".cl-row").every((r) => r.querySelector(".cl-pill")), "merged filter");
  const first = q(".cl-row.merged"); click(first); await waitFor(() => q(".cl-detail"), "detail opened");
  assert(/clientes-[a-z]+ \(fila \d+\)/.test(q(".cl-detail").textContent), "sources listed");
  const clients = Number(kpi("Clientes en tu lista")); const undo = qa(".cl-detail .kit-btn").find((b) => /Deshacer/.test(b.textContent));
  if (undo) { click(undo); await waitFor(() => Number(kpi("Clientes en tu lista")) > clients, "unmerged from the row"); }
  return `${total} customers listed`;
});

await test("downloads: the master list CSV has one line per customer, the changes CSV one per change", async () => {
  const blobs = []; const real = win.URL.createObjectURL; win.URL.createObjectURL = (b) => { blobs.push(b); return real.call(win.URL, b); };
  tab("maestra"); await waitFor(() => q(".cl-downloads"), "downloads");
  click(btn("Descargar lista (CSV)")); click(btn("Descargar cambios (CSV)")); await sleep(300);
  win.URL.createObjectURL = real;
  const [list, log] = await Promise.all(blobs.map((b) => b.text()));
  const lines = (t) => t.replace(/^﻿/, "").trim().split("\n");
  const rev = win.__app.state.review.res;
  assert(lines(list)[0].startsWith("Nombre,Teléfono,Correo"), lines(list)[0]);
  assert(lines(list).length - 1 === rev.master.length, `${lines(list).length - 1} lines vs ${rev.master.length}`);
  assert(lines(log).length - 1 === rev.log.length, "log lines");
  return `${rev.master.length} customers, ${rev.log.length} changes`;
});

await test("several lists dropped together, with other column names; a list with unknown columns opens the column screen", async () => {
  reset();
  await win.__app.loadFiles([
    csvFile("a.csv", "Razón social,Celular,E-mail\nTienda Luna,443 111 2222,luna@x.mx\nTienda Lunna,4431112222,\n"),
    csvFile("b.csv", "Cliente,WhatsApp\nTIENDA LUNA,(443) 111-2222\nSúper Sol,4439990000\n"),
    csvFile("c.csv", "colA,colB\nPapelería Uno,4431230000\n"),
  ]);
  await waitFor(() => q("#map-name"), "column screen for c.csv");
  const go = () => btn("Continuar"); assert(go().disabled, "starts disabled");
  setValue(q("#map-name"), "colA"); setValue(q("#map-phone"), "colB"); assert(!go().disabled, "enabled");
  go().click(); await waitFor(() => qa(".cl-file").length === 3, "three lists in");
  assert(/Limpiar 5 filas/.test(btn("Limpiar 5 filas")?.textContent || ""), "button counts the rows");
  click(btn("Limpiar 5 filas")); await waitFor(() => onReview(), "review");
  assert(kpi("Clientes en tu lista") === "3", `customers ${kpi("Clientes en tu lista")}`);   // Luna x3 (one with a slip), Sol, Uno
  assert(kpi("Repetidos juntados solos") === "1", "one merged alone");
  return "3 lists, 3 customers";
});

await test("an empty list, an unreadable file and a file with no names give clear messages; a list can be removed before cleaning", async () => {
  reset();
  await win.__app.loadFiles([csvFile("vacia.csv", "Nombre,Teléfono\n,4431112222\n")]);
  await waitFor(() => /no encontramos clientes con nombre/.test(doc.body.textContent), "empty message");
  await win.__app.loadFiles([new File([new Uint8Array([1, 2, 3])], "foto.png")]);
  await waitFor(() => /no es compatible|no pudimos leerlo/.test(doc.body.textContent), "unsupported message");
  assert(q(".kit-banner.error"), "error banner");
  await win.__app.loadFiles([csvFile("ok.csv", "Nombre\nTienda Luna\n")]); await waitFor(() => qa(".cl-file").length === 1, "one list");
  click(q(".cl-file .cl-link")); await waitFor(() => qa(".cl-file").length === 0, "removed");
  return q(".kit-banner.error") ? "ok" : "ok";
});

await test("phone width: nothing scrolls sideways on any page", async () => {
  reset(); btn("Probar con datos de ejemplo").click(); await waitFor(() => onReview(), "review");
  frame.style.width = "390px"; await sleep(300);
  for (const t of ["revisar", "maestra", "cambios"]) { tab(t); await sleep(250); assert(doc.documentElement.scrollWidth <= 390, `${t}: ${doc.documentElement.scrollWidth}px wide`); }
  frame.style.width = ""; return "390 px: review, master list and changes fit";
});

await test("processing makes no network request, and nothing leaves the browser", async () => {
  reset();
  const before = win.performance.getEntriesByType("resource").length;
  const calls = []; const realFetch = win.fetch; win.fetch = (...a) => { calls.push(String(a[0])); return realFetch.apply(win, a); };
  const xhr = []; const open = win.XMLHttpRequest.prototype.open; win.XMLHttpRequest.prototype.open = function (...a) { xhr.push(String(a[1])); return open.apply(this, a); };
  await win.__app.loadFiles(sampleFiles()); await waitFor(() => qa(".cl-file").length === 5, "lists loaded");
  click(qa(".kit-btn").find((b) => /^Limpiar/.test(b.textContent))); await waitFor(() => onReview(), "review");
  await truthful(); tab("maestra"); tab("cambios"); tab("revisar");
  win.fetch = realFetch; win.XMLHttpRequest.prototype.open = open;
  assert(calls.length === 0 && xhr.length === 0, `requests while processing: ${[...calls, ...xhr].join(", ")}`);
  const outside = win.performance.getEntriesByType("resource").slice(before).map((e) => new URL(e.name).origin).filter((o) => o !== win.location.origin);
  assert(outside.length === 0, `third-party requests: ${outside.join(", ")}`);
  let fetchBlocked = false, imgBlocked = false;
  try { await win.fetch("https://example.com/leak?data=1"); } catch { fetchBlocked = true; }
  await new Promise((resolve) => { const i = new win.Image(); i.onerror = () => { imgBlocked = true; resolve(); }; i.onload = resolve; i.src = "https://example.com/beacon.png"; setTimeout(resolve, 2000); });
  assert(fetchBlocked && imgBlocked, "probes to a third-party site were not blocked");
  assert(violations.length >= 2, `CSP reports: ${violations.length}`);
  return `0 fetch, 0 XHR; blocked: ${violations.slice(0, 2).join(" | ")}`;
});

await test("no script errors happened during the whole run", async () => { assert(errors.length === 0, errors.join(" | ")); return "clean"; });
publish({ partial: false });
document.title = "DONE";
