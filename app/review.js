// The pages: Revisar (the doubtful pairs, one at a time, side by side), Lista maestra, Cambios. Every decision can be undone.
import { h, clear, download, loadScript } from "../kit/src/ui/dom.js";
import { Button, KpiTile } from "../kit/src/ui/components.js";
import { fmt } from "../kit/src/core/format.js";
import { toCsv, toXlsx } from "../kit/src/core/exporters.js";
import { analyze, resolve } from "../src/index.js";

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const plural = (n, one, many) => (n === 1 ? one : many);
const MASTER_COLS = [{ key: "name", label: "Nombre" }, { key: "phone", label: "Teléfono" }, { key: "email", label: "Correo" }, { key: "otherPhones", label: "Otros teléfonos" }, { key: "otherEmails", label: "Otros correos" }, { key: "appears", label: "Aparece en" }, { key: "warn", label: "Avisos" }];
const LOG_COLS = [{ key: "action", label: "Qué pasó" }, { key: "name", label: "Cliente" }, { key: "rows", label: "Filas" }, { key: "reason", label: "Por qué" }, { key: "sources", label: "De dónde" }];

/** data: {rows (prepared), brand, source}. handlers: onChangeFiles, vendorBase. */
export function renderReview(root, { rows, brand = "", source = "", tab = null, handlers = {} }) {
  const analysis = analyze(rows), decisions = {}, ui = { tab: ["revisar", "maestra", "cambios"].includes(tab) ? tab : "revisar", search: "", filter: "all", open: new Set(), skipped: new Set() };
  let res = null, justDone = null;

  const header = h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" },
    brand && h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, `Listas limpias${source ? " · " + source : ""}`), h("span", { class: "kit-spacer" }),
    handlers.onChangeFiles && Button({ label: "Cambiar archivos", small: true, onClick: handlers.onChangeFiles })));
  const kpis = h("div", { class: "kit-grid" });
  const tiles = ["Filas leídas", "Clientes en tu lista", "Repetidos juntados solos", "Por revisar"].map((label) => KpiTile({ label, className: "span-3" }));
  tiles.forEach((t) => kpis.append(t.el));
  const tabs = h("div", { class: "kit-tabs cl-tabs", role: "tablist" }), body = h("div", { class: "cl-body" });

  const where = (s) => `${s.file.replace(/\.[a-z]+$/i, "")} (fila ${s.line})`;
  const warnText = (m) => [...m.badPhones.map((p) => `teléfono dudoso: ${p}`), ...m.badEmails.map((e) => `correo dudoso: ${e}`), ...(!m.phone && !m.email ? ["sin teléfono ni correo"] : [])].join("; ");
  const masterRows = () => res.master.map((m) => ({ ...m, appears: [...new Set(m.sources.map((s) => s.file.replace(/\.[a-z]+$/i, "")))].join(", "), otherPhones: m.otherPhones.join(", "), otherEmails: m.otherEmails.join(", "), warn: warnText(m) }));
  const undoEntry = (l) => { for (const k of l.undoKeys || []) { if (l.undoValue) decisions[k] = l.undoValue; else delete decisions[k]; } update(); };
  const decide = (p, v) => { decisions[p.key] = v; justDone = { key: p.key, v }; update(); };

  // ---------- Revisar
  const fiche = (r, mate) => {
    const m = res.master.find((x) => x.rowIds.includes(r.id)), others = m.sources.filter((s) => !(s.file === r.file && s.line === r.line));
    return h("div", { class: "cl-fiche" },
      h("div", { class: "cl-fiche-name" }, r.raw), h("dl", {},
        h("dt", {}, "Teléfono"), h("dd", { class: r.phone ? "" : "none" }, r.phone ? m.phone && r.phone === m.phone.replace(/\D/g, "") ? m.phone : r.phone.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3") : r.badPhone ? `${r.badPhone} (dudoso)` : "no tiene"),
        h("dt", {}, "Correo"), h("dd", { class: r.email ? "" : "none" }, r.email || (r.badEmail ? `${r.badEmail} (dudoso)` : "no tiene")),
        h("dt", {}, "Viene de"), h("dd", {}, where(r))),
      others.length ? h("p", { class: "cl-also" }, `Ya junté con este: ${others.slice(0, 3).map((s) => s.name).join(", ")}${others.length > 3 ? `, y ${others.length - 3} más` : ""}.`) : null);
  };
  function drawRevisar() {
    const queue = res.pending.filter((p) => !ui.skipped.has(p.key)), total = res.pending.length;
    const wrap = h("div", { class: "cl-review" });
    if (justDone) { const k = justDone; wrap.append(h("div", { class: "kit-banner ok cl-undo" }, k.v === "yes" ? "Los junté." : "Los dejé separados.", h("button", { type: "button", class: "cl-link", onclick: () => { delete decisions[k.key]; justDone = null; update(); } }, "Deshacer"))); }
    if (!total) { wrap.append(h("div", { class: "kit-empty" }, h("h2", {}, "No queda nada por revisar"), h("p", {}, `Tu lista tiene ${fmt.int(res.stats.master)} clientes. Puedes verla y bajarla en «Lista maestra».`), Button({ label: "Ver la lista maestra", kind: "primary", onClick: () => { ui.tab = "maestra"; draw(); } }))); return wrap; }
    if (!queue.length) { wrap.append(h("div", { class: "kit-empty" }, h("h2", {}, "Saltaste todo lo que quedaba"), Button({ label: "Volver a verlos", kind: "primary", onClick: () => { ui.skipped.clear(); draw(); } }))); return wrap; }
    const p = queue[0], a = analysis.byId.get(p.a), b = analysis.byId.get(p.b), done = res.decided.length;
    wrap.append(h("div", { class: "cl-progress" }, h("span", {}, `Por revisar: ${queue.length} ${plural(queue.length, "caso", "casos")}`), h("div", { class: "cl-bar" }, h("i", { style: `width:${Math.round((done / Math.max(1, done + total)) * 100)}%` }))));
    wrap.append(h("section", { class: "kit-card cl-pair", "data-key": p.key },
      h("h3", {}, "¿Son el mismo cliente?"), h("p", { class: "cl-why" }, p.why.charAt(0).toUpperCase() + p.why.slice(1) + (p.rowsInvolved > 1 ? ` (${p.rowsInvolved} filas lo sugieren)` : "") + "."),
      h("div", { class: "cl-sides" }, fiche(a), h("div", { class: "cl-vs" }, "o"), fiche(b)),
      h("div", { class: "cl-actions" }, Button({ label: "Sí, son el mismo", kind: "primary", onClick: () => decide(p, "yes") }), Button({ label: "No, son distintos", onClick: () => decide(p, "no") }), Button({ label: "Decidir después", kind: "ghost", onClick: () => { ui.skipped.add(p.key); justDone = null; draw(); } }))));
    return wrap;
  }

  // ---------- Lista maestra
  function drawMaestra() {
    let list = masterRows();
    if (ui.filter === "merged") list = list.filter((m) => m.merged); else if (ui.filter === "warn") list = list.filter((m) => m.warn);
    if (ui.search) list = list.filter((m) => norm(`${m.name} ${m.phone} ${m.email}`).includes(norm(ui.search)));
    const mk = (id, label, n) => h("button", { type: "button", class: `cl-chip ${ui.filter === id ? "on" : ""}`, onclick: () => { ui.filter = id; draw(); } }, `${label} (${n})`);
    const all = masterRows();
    const search = h("input", { type: "search", class: "kit-input", placeholder: "Buscar un cliente…", "aria-label": "Buscar un cliente", value: ui.search, oninput: (e) => { ui.search = e.target.value; const pos = e.target.selectionStart; draw(); const el = body.querySelector("input[type=search]"); el.focus(); el.setSelectionRange(pos, pos); } });
    const trs = list.slice(0, 200).flatMap((m) => {
      const open = ui.open.has(m.n);
      const main = h("tr", { class: `cl-row ${m.merged ? "merged" : ""}`, "data-n": String(m.n), onclick: () => { open ? ui.open.delete(m.n) : ui.open.add(m.n); draw(); } },
        h("td", { class: "name" }, m.name, m.merged ? h("span", { class: "cl-pill" }, `${m.sources.length} filas`) : null), h("td", {}, m.phone || "—"), h("td", { class: "cl-hide-sm" }, m.email || "—"), h("td", { class: "cl-hide-sm cl-warn-cell" }, m.warn ? "Revisar" : ""));
      if (!open) return [main];
      return [main, h("tr", { class: "cl-detail" }, h("td", { colspan: "4" }, h("div", { class: "cl-det" },
        h("b", {}, "De dónde sale"), h("ul", {}, m.sources.map((s) => h("li", {}, `${where(s)}: ${s.name}`))),
        m.otherPhones || m.otherEmails ? h("p", {}, `También tenía: ${[m.otherPhones, m.otherEmails].filter(Boolean).join(", ")}`) : null,
        m.warn ? h("p", { class: "cl-warn" }, m.warn) : null,
        m.merged && m.by === "auto" ? Button({ label: "Deshacer esta unión", small: true, onClick: (e) => { e.stopPropagation(); decisions["g:" + m.group] = "split"; ui.open.delete(m.n); update(); } }) : null)))];
    });
    return h("div", { class: "cl-master" },
      h("div", { class: "cl-tools" }, search, h("div", { class: "cl-chips" }, mk("all", "Todos", all.length), mk("merged", "Juntados", all.filter((m) => m.merged).length), mk("warn", "Con avisos", all.filter((m) => m.warn).length))),
      h("div", { class: "kit-card" }, h("div", { class: "kit-table-wrap" }, h("table", { class: "cl-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Nombre"), h("th", {}, "Teléfono"), h("th", { class: "cl-hide-sm" }, "Correo"), h("th", { class: "cl-hide-sm" }, ""))), h("tbody", {}, trs.length ? trs : h("tr", {}, h("td", { colspan: "4", class: "cl-none" }, "Nada con ese filtro."))))),
        list.length > 200 ? h("p", { class: "kit-hint" }, `Se muestran los primeros 200 de ${fmt.int(list.length)}; la descarga trae todos.`) : null,
        h("p", { class: "kit-hint" }, "Toca un cliente para ver de dónde sale cada dato.")),
      h("div", { class: "cl-downloads" },
        Button({ label: "Descargar lista (Excel)", small: true, kind: "primary", onClick: async () => { await loadScript(`${handlers.vendorBase || ""}sheetjs/xlsx.full.min.js`); download("lista-maestra.xlsx", toXlsx({ XLSX: window.XLSX, sheetName: "Clientes", columns: MASTER_COLS, rows: all }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); } }),
        Button({ label: "Descargar lista (CSV)", small: true, onClick: () => download("lista-maestra.csv", toCsv(MASTER_COLS, all), "text/csv;charset=utf-8") }),
        Button({ label: "Descargar cambios (CSV)", small: true, onClick: () => download("cambios.csv", toCsv(LOG_COLS, res.log), "text/csv;charset=utf-8") })));
  }

  // ---------- Cambios
  function drawCambios() {
    if (!res.log.length) return h("div", { class: "kit-empty" }, h("h2", {}, "Todavía no se juntó nada"), h("p", {}, "Cuando se junten o separen clientes, cada cambio aparece aquí con su motivo y se puede deshacer."));
    return h("div", { class: "kit-card" }, h("ul", { class: "cl-log" }, res.log.map((l) => h("li", { class: "cl-log-item", "data-action": l.action },
      h("div", { class: "cl-log-head" }, h("span", { class: `cl-tag ${l.action.startsWith("Juntado solo") ? "auto" : l.action.startsWith("Juntado") ? "manual" : "split"}` }, l.action), h("b", {}, l.name)),
      h("div", { class: "cl-log-why" }, `${l.rows} filas · ${l.reason}`), l.sources ? h("div", { class: "cl-log-src" }, l.sources) : null,
      h("button", { type: "button", class: "cl-link", onclick: () => undoEntry(l) }, l.action === "Unión deshecha por ti" || l.action === "Separados por ti" ? "Volver como estaba" : "Deshacer")))));
  }

  function draw() {
    clear(tabs);
    for (const [id, label] of [["revisar", `Revisar${res.pending.length ? ` (${res.pending.length})` : ""}`], ["maestra", "Lista maestra"], ["cambios", "Cambios"]]) tabs.append(h("button", { type: "button", role: "tab", class: `kit-tab ${ui.tab === id ? "active" : ""}`, "aria-selected": String(ui.tab === id), "data-page": id, onclick: () => { ui.tab = id; justDone = null; draw(); } }, label));
    clear(body); body.append(ui.tab === "revisar" ? drawRevisar() : ui.tab === "maestra" ? drawMaestra() : drawCambios());
  }
  function update() {
    res = resolve(analysis, decisions);
    tiles[0].update(fmt.int(res.stats.rows), `en ${fmt.int(new Set(rows.map((r) => r.file)).size)} ${plural(new Set(rows.map((r) => r.file)).size, "lista", "listas")}`);
    tiles[1].update(fmt.int(res.stats.master), `${fmt.int(res.stats.rows - res.stats.master)} filas eran repetidas`);
    tiles[2].update(fmt.int(res.stats.autoMerged), "sin preguntarte");
    tiles[3].update(fmt.int(res.pending.length), res.pending.length ? "esperan tu clic" : "todo resuelto", res.pending.length ? "warn" : "good", "");
    draw();
  }
  root.classList.add("kit"); document.body.classList.add("kit");
  clear(root);
  root.append(header, h("main", { class: "kit-main cl-main" }, kpis, tabs, body, h("p", { class: "kit-foot" }, "Tus archivos se procesan en tu navegador y no se suben a ningún servidor. Lo dudoso lo decides tú; nada se borra de tus archivos originales.")));
  update();
  return { get res() { return res; }, decisions, ui, redraw: draw };
}
