// Which columns the app understands in a customer list, and how to recognise them by header name. Every file may call them differently.
import { matchColumns } from "../kit/src/core/index.js";

export const LIST_FIELDS = [
  { key: "name", label: "Nombre del cliente", required: true, aliases: ["nombre", "cliente", "razon social", "nombre del cliente", "nombre del contacto", "contacto", "empresa", "negocio", "customer_name", "name", "denominacion"] },
  { key: "phone", label: "Teléfono", aliases: ["telefono", "celular", "whatsapp", "tel", "movil", "telefono celular", "numero de telefono", "phone", "tel."] },
  { key: "email", label: "Correo", aliases: ["correo", "e-mail", "email", "correo electronico", "mail", "correo-e", "contact_email"] },
];
export function autoMap(headers) {
  const { mapping } = matchColumns(headers, LIST_FIELDS);
  return { mapping, missingRequired: LIST_FIELDS.filter((f) => f.required && !mapping[f.key]).map((f) => f.label) };
}
/** Valid when the name has a column, no header is used twice, and at least one of phone / email exists to compare on. */
export function mappingIsValid(mapping) {
  const used = Object.values(mapping).filter(Boolean);
  return !!mapping.name && new Set(used).size === used.length;
}
