import test from "node:test";
import assert from "node:assert/strict";
import { normPhone, normEmail, cleanName, nameKey, nameSim, classify, analyze, resolve, formatPhone, autoMap, mappingIsValid } from "../src/index.js";
import { sampleAnalysis, truth } from "./helpers.js";

const row = (id, name, phone = null, email = null) => ({ id, file: "f", line: id + 2, name: cleanName(name), raw: name, key: nameKey(name), phone, email, badPhone: "", badEmail: "" });

test("phones: every way of writing the same number gives the same ten digits", () => {
  for (const s of ["4431234567", "443 123 4567", "(443) 123-4567", "443-123-4567", "+52 443 123 4567", "524431234567", "5214431234567", "044 443 123 4567", "045 4431234567", "443.123.4567", " 443 123 4567 "])
    assert.deepEqual(normPhone(s), { value: "4431234567", bad: false }, s);
  assert.deepEqual(normPhone(""), { value: null, bad: false });
  for (const s of ["123-4567", "44312345", "00000000000", "1111111111", "no tiene", "443123456789012"]) assert.deepEqual(normPhone(s), { value: null, bad: true }, s);
  assert.equal(formatPhone("4431234567"), "443 123 4567");
});
test("e-mails: lower case, no spaces; wrong ones are flagged, never guessed", () => {
  assert.deepEqual(normEmail(" Ana@Correo.COM "), { value: "ana@correo.com", bad: false });
  assert.deepEqual(normEmail(""), { value: null, bad: false });
  for (const s of ["ana.correo.com", "ana@correo", "ana@", "@correo.com", "ana@@correo.com"]) assert.equal(normEmail(s).bad, true, s);
});
test("names: capitals, accents, spaces, legal suffixes and abbreviations do not matter for comparing, but display keeps accents", () => {
  assert.equal(cleanName("  Abarrotes   Pérez S.A. de C.V. "), "Abarrotes Pérez");
  assert.equal(cleanName("Ferretera Romero SA DE CV"), "Ferretera Romero");
  assert.equal(cleanName("Papelería Luna S. de R.L."), "Papelería Luna");
  assert.equal(nameKey("PAPELERÍA  LUNA S.A. DE C.V."), nameKey("papeleria luna"));
  assert.equal(nameKey("Com. Vargas"), nameKey("Comercial Vargas"));
  assert.equal(nameKey("Súper Sánchez"), "super sanchez");
});
test("name similarity: slips are close, other surnames are not, word order does not matter", () => {
  const s = (a, b) => nameSim(nameKey(a), nameKey(b));
  assert.ok(s("Tienda Flores", "Tiedna Flores") >= 0.9);          // neighbouring letters swapped
  assert.ok(s("Abarrotes Ortiz", "Abarrotes Ortis") >= 0.92);
  assert.ok(s("Sánchez Súper", "Súper Sánchez") === 1);
  assert.ok(s("Abarrotes Ruiz", "Abarrotes Ortiz") < 0.82);        // same kind of shop, other family
  assert.ok(s("Papelería Ramírez", "Papelería Ramos") < 0.82);
  assert.ok(s("Súper Sánchez", "Súper Sánchez Hermanos") < 0.82);
});
test("classify: sure, doubtful and different", () => {
  assert.equal(classify(row(0, "Súper Pérez", "4431111111"), row(1, "SUPER PEREZ", "4431111111")).kind, "auto");
  assert.equal(classify(row(0, "Súper Pérez", null, "a@b.mx"), row(1, "Super Perz", null, "a@b.mx")).kind, "auto");           // same e-mail, a slip in the name
  assert.equal(classify(row(0, "Súper Pérez", "4431111111"), row(1, "Tienda Lozano", "4431111111")).kind, "doubt");           // same phone, other name
  assert.equal(classify(row(0, "Súper Pérez", "4431111111"), row(1, "Súper Pérez", "4432222222")).kind, "doubt");             // same name, other phone
  assert.equal(classify(row(0, "Súper Pérez", "4431111111"), row(1, "Súper Pérez", null, "a@b.mx")).kind, "auto");            // nothing contradicts
  assert.equal(classify(row(0, "Abarrotes Ruiz", "4431111111"), row(1, "Abarrotes Ortiz", "4432222222")).kind, "no");
});
test("columns: other names are recognised, the name is the only must-have", () => {
  assert.deepEqual(autoMap(["Razón social", "Celular", "E-mail"]).mapping, { name: "Razón social", phone: "Celular", email: "E-mail" });
  assert.deepEqual(autoMap(["Cliente", "WhatsApp"]).mapping, { name: "Cliente", phone: "WhatsApp" });
  assert.equal(mappingIsValid(autoMap(["Edad", "Peso"]).mapping), false);
});

test("sample: only the empty-name row is dropped; the five lists give 316 rows", () => {
  const { rows, dropped } = sampleAnalysis(); assert.equal(rows.length, 316); assert.equal(dropped, 1);
});
test("sample: no sure merge ever joins two different customers", () => {
  const { analysis, owner } = sampleAnalysis();
  const wrong = analysis.auto.filter((e) => owner[e.a] !== owner[e.b]);
  assert.equal(wrong.length, 0, wrong.map((e) => `${analysis.byId.get(e.a).raw} | ${analysis.byId.get(e.b).raw}`).join("; "));
  assert.ok(analysis.auto.length > 100);
});
test("sample: the review list is short and the look-alikes are in it, never merged without a yes", () => {
  const { analysis, owner } = sampleAnalysis(), r = resolve(analysis);
  assert.ok(r.pending.length >= 5 && r.pending.length <= 15, `${r.pending.length} to review`);
  const looks = new Set(truth.entities.filter((e) => e.lookalikeOf).map((e) => e.id));
  for (const m of r.master) assert.ok(new Set(m.rowIds.map((id) => owner[id])).size === 1, `merged two customers: ${m.name}`);
  assert.ok(r.pending.some((p) => looks.has(owner[p.a]) || looks.has(owner[p.b])), "a look-alike pair is offered for review");
});
test("sample: after a reviewer who answers correctly, the master list is the true customer list (one customer with two slips and nothing in common stays split)", () => {
  const { analysis, owner } = sampleAnalysis(); const dec = {}; let r = resolve(analysis, dec);
  for (let i = 0; i < 5 && r.pending.length; i++) { for (const p of r.pending) dec[p.key] = owner[p.a] === owner[p.b] ? "yes" : "no"; r = resolve(analysis, dec); }
  assert.equal(r.pending.length, 0);
  const by = new Map(); for (const m of r.master) for (const id of m.rowIds) { const o = owner[id]; by.set(o, (by.get(o) || new Set()).add(m.n)); }
  const split = [...by].filter(([, s]) => s.size > 1).map(([o]) => o);
  assert.deepEqual(split, ["E003"]);
  assert.equal(r.master.length, truth.entities.length + 1);
  for (const m of r.master) assert.ok(new Set(m.rowIds.map((id) => owner[id])).size === 1, "never two customers in one");
});
test("decisions: yes joins, no silences the pair for good, removing a decision brings it back", () => {
  const { analysis } = sampleAnalysis(), base = resolve(analysis), p = base.pending[0];
  const yes = resolve(analysis, { [p.key]: "yes" });
  assert.equal(yes.master.length, base.master.length - 1); assert.ok(yes.pending.length <= base.pending.length - 1);   // joining can also fold two review items into one
  const no = resolve(analysis, { [p.key]: "no" });
  assert.equal(no.master.length, base.master.length); assert.equal(no.pending.length, base.pending.length - 1); assert.ok(no.decided.length === 1);
  assert.ok(no.log.some((l) => l.action === "Separados por ti"));
  const back = resolve(analysis, {}); assert.equal(back.pending.length, base.pending.length);
});
test("undo a sure merge: the group falls apart into its rows and comes back when the undo is removed", () => {
  const { analysis } = sampleAnalysis(), base = resolve(analysis);
  const big = base.master.filter((m) => m.by === "auto").sort((a, b) => b.rowIds.length - a.rowIds.length)[0];
  const split = resolve(analysis, { ["g:" + big.group]: "split" });
  assert.equal(split.master.length, base.master.length + big.rowIds.length - 1);
  assert.equal(split.stats.groupsSplit, 1);
  assert.equal(resolve(analysis, {}).master.length, base.master.length);
});
test("master record: most common values win, the rest are kept, wrong values are flagged", () => {
  const rows = [row(0, "Tienda Luna", "4431112222", "luna@x.mx"), row(1, "TIENDA LUNA", "4431112222"), row(2, "Tienda Luna", "4439998888", "luna@x.mx")];
  rows[2].badPhone = "12-34"; const r = resolve(analyze(rows));
  assert.equal(r.master.length, 1);
  const m = r.master[0]; assert.equal(m.name, "Tienda Luna"); assert.equal(m.phone, "443 111 2222"); assert.deepEqual(m.otherPhones, ["443 999 8888"]); assert.equal(m.email, "luna@x.mx"); assert.deepEqual(m.badPhones, ["12-34"]);
  assert.equal(m.sources.length, 3);
});
test("change log: every merged customer has an entry with its reason and where each row came from", () => {
  const { analysis } = sampleAnalysis(), r = resolve(analysis);
  const merged = r.master.filter((m) => m.merged);
  assert.equal(r.log.filter((l) => l.action.startsWith("Juntado")).length, merged.length);
  for (const l of r.log.filter((l) => l.action === "Juntado solo")) { assert.ok(l.reason.length > 5 && l.sources.includes("fila")); }
});
test("no network request while a file is processed", () => {
  const saved = globalThis.fetch, calls = []; globalThis.fetch = (...a) => { calls.push(a); throw new Error("network"); };
  try { resolve(sampleAnalysis().analysis); } finally { globalThis.fetch = saved; }
  assert.equal(calls.length, 0);
});
test("20 000 rows are matched in a few seconds", () => {
  const rows = []; const kinds = ["Abarrotes", "Papelería", "Súper", "Ferretería", "Miscelánea", "Tienda"];
  for (let i = 0; i < 20000; i++) { const base = i % 14000; rows.push(row(i, `${kinds[base % 6]} Familia${base}x`, `443${String(1000000 + base).padStart(7, "0")}`, base % 3 ? `c${base}@x.mx` : null)); }
  const t0 = Date.now(); const r = resolve(analyze(rows)); const ms = Date.now() - t0;
  assert.equal(r.master.length, 14000); assert.ok(ms < 8000, `${ms} ms`);
});
test("master name: the spelling most other rows use wins over a slip, even when the slip appears as often", () => {
  const rows = [row(0, "Ferretería Romero", "4431112222"), row(1, "Feretería Romero", "4431112222"), row(2, "Ferretería Lozano", "4439990000"), row(3, "Ferretería Pérez", "4438880000"), row(4, "Ferretería Ruiz", "4437770000")];
  const r = resolve(analyze(rows)); assert.equal(r.master.find((m) => m.rowIds.includes(0)).name, "Ferretería Romero");
});
test("sample: the shown names are the correctly spelled ones (what is left wrong is a slip written in every row of that customer)", () => {
  const { analysis, owner } = sampleAnalysis(), r = resolve(analysis), names = new Set(truth.entities.map((e) => e.name));
  const wrong = r.master.filter((m) => !names.has(m.name));
  assert.ok(wrong.length <= 8, wrong.map((m) => m.name).join(", "));
  for (const m of wrong) assert.ok([...names].some((n) => nameSim(nameKey(n), nameKey(m.name)) >= 0.8 || nameSim(nameKey(n).replace(/ /g, ""), nameKey(m.name).replace(/ /g, "")) >= 0.9), `${m.name} is not even close to a true name`);   // what is left are slips present in every row of that customer
});
