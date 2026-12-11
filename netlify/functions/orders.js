// API de pedidos (solo admin)
//   GET /api/orders        → lista de pedidos (más recientes primero)
//   PUT /api/orders/:id    → cambiar estatus  { "estatus": "enviado" }
// Al cancelar un pedido se devuelven sus piezas al stock; al reactivarlo se vuelven a apartar.
const db = require("./lib/db");
const { json, esAdmin } = require("./lib/http");
const { ESTATUS, folio } = require("./lib/pedidos");

exports.handler = async (event) => {
  if (!(await esAdmin(event))) return json(401, { error: "No autorizado" });

  const partes = (event.path || "").split("/").filter(Boolean);
  const i = partes.lastIndexOf("orders");
  const id = i >= 0 && partes[i + 1] ? Number(partes[i + 1]) : null;

  try {
    await db.asegurarEsquema();

    if (event.httpMethod === "GET" && !id) {
      const pedidos = await db.listarPedidos();
      return json(200, pedidos.map((p) => ({ ...p, folio: folio(p.id) })));
    }

    if (event.httpMethod === "PUT" && Number.isInteger(id)) {
      let body;
      try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "JSON inválido" }); }
      if (!ESTATUS.includes(body.estatus)) return json(400, { error: "Estatus inválido" });

      const actual = await db.obtenerPedido(id);
      if (!actual) return json(404, { error: "Pedido no encontrado" });

      const lineas = actual.items.map((l) => ({ id: l.id, qty: l.qty }));
      const cancela = body.estatus === "cancelado" && actual.estatus !== "cancelado";
      const reactiva = actual.estatus === "cancelado" && body.estatus !== "cancelado";

      if (reactiva && !(await db.descontarStock(lineas))) {
        return json(409, { error: "No hay stock suficiente para reactivar este pedido." });
      }
      const p = await db.actualizarEstatus(id, body.estatus);
      if (cancela) await db.reponerStock(lineas);
      return json(200, { ...p, folio: folio(p.id) });
    }

    return json(405, { error: "Método no permitido" });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Error del servidor" });
  }
};
