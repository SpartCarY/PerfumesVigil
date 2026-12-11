// Cotización de envío para el checkout (Shippo).
//   POST /api/shipping  { cliente: {calle, colonia, ciudad, estado, cp, ...}, items: [{id, qty}] }
//     → { activo: false }                       si Shippo no está configurado
//     → { activo: true, tarifas: [{ id, proveedor, servicio, dias, monto }] }
// El precio final del envío se vuelve a calcular en /api/checkout; esto solo es para mostrarlo.
const db = require("./lib/db");
const shippo = require("./lib/shippo");
const { json } = require("./lib/http");
const { validarDireccion, leerCantidades } = require("./lib/pedidos");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Método no permitido" });
  if (!shippo.activo()) return json(200, { activo: false });

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Solicitud inválida" });
  }
  const { direccion, error } = validarDireccion(body.cliente);
  if (error) return json(400, { error });
  const { cantidades, error: errItems } = leerCantidades(body.items);
  if (errItems) return json(400, { error: errItems });

  try {
    await db.asegurarEsquema();
    const productos = await db.obtenerVarios([...cantidades.keys()]);
    const lineas = productos.map((p) => ({ ml: p.ml, qty: cantidades.get(p.id) }));
    if (!lineas.length) return json(400, { error: "El carrito está vacío o es inválido" });

    const tarifas = await shippo.cotizar(direccion, lineas, process.env.CURRENCY || "USD");
    return json(200, { activo: true, tarifas: tarifas.map(({ rate, ...t }) => t) });
  } catch (e) {
    console.error("Cotización de envío:", e.message);
    return json(502, { error: "No pudimos calcular el envío. Revisa la dirección o intenta de nuevo." });
  }
};
