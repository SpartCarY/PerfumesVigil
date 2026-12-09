const crypto = require("crypto");

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body),
});

// Verifica "Authorization: Bearer <ADMIN_PASSWORD>" con comparación de tiempo constante.
function esAdmin(event) {
  const esperado = process.env.ADMIN_PASSWORD;
  if (!esperado) return false;
  const header = event.headers?.authorization || event.headers?.Authorization || "";
  const recibido = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = crypto.createHash("sha256").update(recibido).digest();
  const b = crypto.createHash("sha256").update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = { json, esAdmin };
