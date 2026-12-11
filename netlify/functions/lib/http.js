const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body),
});

// Verifica "Authorization: Bearer <contraseña>". Es asíncrona: la contraseña
// puede estar guardada (cifrada) en la base después de cambiarla en el admin.
async function esAdmin(event) {
  return require("./auth").esAdmin(event);
}

module.exports = { json, esAdmin };
