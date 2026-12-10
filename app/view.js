// Screens before the review: the first screen (drop several lists, see which are in) and the column matching screen.
import { h, clear, Button, Banner } from "../kit/src/ui/index.js";
import { LIST_FIELDS } from "../src/index.js";

const header = (brand) => h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" }, h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, "Listas limpias")));
const num = (n) => n.toLocaleString("es-MX");

/** files: [{name, rows (count), dropped}]. onFiles(File[]), onRemove(i), onSample, onGo. */
export function renderIntake(root, { brand, message, files, onFiles, onRemove, onSample, onGo }) {
  clear(root);
  const input = h("input", { type: "file", multiple: true, accept: ".xlsx,.xls,.csv,.txt", class: "kit-sr", "aria-label": "Elegir archivos" });
  input.addEventListener("change", () => { const f = [...input.files]; input.value = ""; if (f.length) onFiles(f); });
  const zone = h("div", { class: "kit-drop cl-drop", role: "button", tabindex: "0", "aria-label": "Soltar tus listas aquí" },
    h("h2", {}, files.length ? "Agrega otra lista" : "Suelta aquí tus listas"), h("p", {}, "Las que tengas: de mostrador, de facturación, de WhatsApp… cada una puede traer columnas distintas."),
    h("div", { class: "actions" }, Button({ label: "Elegir archivos", kind: "primary", onClick: (e) => { e.stopPropagation(); input.click(); } }), !files.length && Button({ label: "Probar con datos de ejemplo", onClick: (e) => { e.stopPropagation(); onSample(); } })),
    h("div", { class: "kit-privacy" }, h("span", {}, "Tus archivos se procesan en tu navegador y no se suben a ningún servidor.")));
  zone.addEventListener("click", () => input.click());
  zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  for (const ev of ["dragenter", "dragover"]) zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("over"); });
  for (const ev of ["dragleave", "drop"]) zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("over"); });
  zone.addEventListener("drop", (e) => { const f = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (f.length) onFiles(f); });
  const total = files.reduce((s, f) => s + f.rows, 0);
  root.append(header(brand), h("main", { class: "kit-main cl-narrow" },
    h("div", { class: "cl-hero" }, h("h1", {}, "Una sola lista de clientes, sin repetidos"),
      h("p", {}, "Junta tus listas aunque estén escritas distinto. Lo repetido obvio se junta solo; lo dudoso lo decides tú con un clic.")),
    message ? Banner({ kind: message.kind, text: message.text }) : null, zone, input,
    files.length ? h("ul", { class: "cl-files" }, files.map((f, i) => h("li", { class: "cl-file", "data-file": f.name }, h("div", { class: "cl-file-text" }, h("b", {}, f.name), h("span", {}, `${num(f.rows)} ${f.rows === 1 ? "cliente" : "clientes"}${f.dropped ? ` · ${f.dropped} sin nombre, omitido` : ""}`)), h("button", { type: "button", class: "cl-link", "aria-label": `Quitar ${f.name}`, onclick: () => onRemove(i) }, "Quitar")))) : null,
    files.length ? h("div", { class: "cl-go" }, Button({ label: `Limpiar ${num(total)} filas`, kind: "primary", onClick: onGo })) : null));
}

export function renderMapping(root, { brand, title, headers, mapping, previewRows, onConfirm, onCancel, message }) {
  clear(root);
  const fields = LIST_FIELDS, selects = new Map(), required = new Set(fields.filter((f) => f.required).map((f) => f.key));
  const confirm = Button({ label: "Continuar", kind: "primary", onClick: () => onConfirm(Object.fromEntries([...selects].map(([k, el]) => [k, el.value || null]).filter(([, v]) => v))) });
  const hint = h("p", { class: "kit-hint", role: "status" });
  const validate = () => {
    const used = [...selects.values()].map((el) => el.value).filter(Boolean);
    const ok = [...required].every((k) => selects.get(k).value), unique = new Set(used).size === used.length;
    confirm.disabled = !(ok && unique);
    hint.textContent = !ok ? "Elige al menos la columna con el nombre del cliente." : !unique ? "Cada columna solo puede usarse una vez." : "";
  };
  const rows = fields.map((f) => {
    const select = h("select", { class: "cl-select", id: `map-${f.key}`, onchange: validate },
      h("option", { value: "" }, required.has(f.key) ? "— elige una columna —" : "— no tengo esta columna —"), headers.map((hd) => h("option", { value: hd, selected: mapping[f.key] === hd }, hd)));
    selects.set(f.key, select);
    return h("div", { class: "cl-map-row" }, h("label", { for: `map-${f.key}` }, f.label, required.has(f.key) ? h("span", { class: "req" }, "*") : null), select);
  });
  const preview = h("div", { class: "cl-preview kit-card" }, h("div", { class: "kit-card-title", style: "margin-bottom:8px" }, "Así se ve tu archivo"),
    h("div", { class: "cl-scroll" }, h("table", {}, h("thead", {}, h("tr", {}, headers.map((x) => h("th", {}, x)))), h("tbody", {}, previewRows.map((r) => h("tr", {}, r.map((v) => h("td", {}, v === null || v === undefined ? "" : String(v)))))))));
  root.append(header(brand), h("main", { class: "kit-main cl-narrow" },
    h("div", { class: "cl-hero" }, h("h1", {}, "Revisemos tus columnas"), h("p", {}, `No reconocimos cuál es el nombre del cliente en ${title}. Dinos cuál es cuál.`)),
    message ? Banner({ kind: message.kind, text: message.text }) : null, h("div", { class: "cl-map" }, rows), hint,
    h("div", { style: "display:flex;gap:10px;flex-wrap:wrap" }, confirm, Button({ label: "Omitir este archivo", onClick: onCancel })), preview));
  validate();
}
