// Turning the many ways of writing a name, a phone or an e-mail into one comparable form.
const ABBR = { com: "comercial", dist: "distribuidora", abarr: "abarrotes", ferr: "ferreteria", pap: "papeleria", sup: "super", cia: "compania", hnos: "hermanos", hnas: "hermanas", y: "y" };
const LEGAL = /\b(s\.? ?a\.? ?p\.? ?i\.?( de c\.? ?v\.?)?|s\.? ?a\.? de c\.? ?v\.?|s\.? ?de r\.? ?l\.?( de c\.? ?v\.?)?|s\.? ?a\.?|s\.? ?c\.?|a\.? ?c\.?)\s*$/i;

/** Display clean-up: trim, collapse spaces, drop a trailing "S.A. de C.V." style suffix. Keeps accents and capitals. */
export function cleanName(s) {
  let t = String(s ?? "").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 2; i++) t = t.replace(LEGAL, "").trim();
  return t;
}
/** Comparison key: lower case, no accents, no punctuation, abbreviations spelled out. */
export function nameKey(s) {
  const t = cleanName(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
  return t.split(" ").map((w) => ABBR[w] || w).join(" ");
}
/** Mexican phone: 10 digits after dropping +52, 52, 521, 044, 045. Returns {value, bad}: value is the 10 digits or null, bad is true when something was written but is not a phone. */
export function normPhone(s) {
  const raw = String(s ?? "").trim();
  if (!raw) return { value: null, bad: false };
  let d = raw.replace(/\D+/g, "");
  if (/^0(44|45)/.test(d)) d = d.slice(3);
  else if (/^521\d{10}$/.test(d)) d = d.slice(3);
  else if (/^52\d{10}$/.test(d)) d = d.slice(2);
  if (/^\d{10}$/.test(d) && !/^(\d)\1{9}$/.test(d)) return { value: d, bad: false };
  return { value: null, bad: true };
}
export const formatPhone = (p) => (p ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : "");
/** E-mail: trimmed and lower case; must look like name@domain.tld. */
export function normEmail(s) {
  const raw = String(s ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (!raw) return { value: null, bad: false };
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(raw) ? { value: raw, bad: false } : { value: null, bad: true };
}
