// API de pedidos (solo admin)
//   GET  /api/orders              → lista de pedidos (más recientes primero)
//   PUT  /api/orders/:id          → cambiar estatus  { "estatus": "enviado" }
//   GET  /api/orders/:id/tarifas  → cotiza de nuevo el envío en Shippo (para elegir otra tarifa)
//   POST /api/orders/:id/guia     → compra la guía en Shippo  { "rate": "..." } (sin rate usa la que eligió el cliente)
// Al cancelar un pedido se devuelven sus piezas al stock; al reactivarlo se vuelven a apartar.
const db = require("./lib/db");
const shippo = require("./lib/shippo");
const { json, esAdmin } = require("./lib/http");
const { ESTATUS, folio } = require("./lib/pedidos");
const { notificarEnvio } = require("./lib/email");

const salida = (p) => ({ ...p, folio: folio(p.id), shippo: shippo.activo() });

exports.handler = async (event) => {
  if (!(await esAdmin(event))) return json(401, { error: "No autorizado" });

  const partes = (event.path || "").split("/").filter(Boolean);
  const i = partes.lastIndexOf("orders");
  const id = i >= 0 && partes[i + 1] ? Number(partes[i + 1]) : null;
  const accion = i >= 0 ? partes[i + 2] || null : null;

  try {
    await db.asegurarEsquema();

    if (event.httpMethod === "GET" && !id) {
      const pedidos = await db.listarPedidos();
      return json(200, pedidos.map(salida));
    }

    if (!Number.isInteger(id)) return json(405, { error: "Método no permitido" });

    if (event.httpMethod === "PUT" && !accion) {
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
      return json(200, salida(p));
    }

    if (accion === "tarifas" || accion === "guia") {
      if (!shippo.activo()) return json(400, { error: "Shippo no está configurado (falta SHIPPO_API_KEY o la dirección de origen)." });
      const pedido = await db.obtenerPedido(id);
      if (!pedido) return json(404, { error: "Pedido no encontrado" });

      if (event.httpMethod === "GET" && accion === "tarifas") {
        try {
          const tarifas = await shippo.cotizar(pedido, pedido.items, pedido.moneda);
          return json(200, tarifas.map((t) => ({ ...t, elegida: t.id === pedido.envio_token })));
        } catch (e) {
          console.error("Shippo tarifas:", e.message);
          return json(502, { error: "Shippo no pudo cotizar este envío. Revisa la dirección del pedido." });
        }
      }

      if (event.httpMethod === "POST" && accion === "guia") {
        if (pedido.rastreo) return json(409, { error: "Este pedido ya tiene guía." });
        if (pedido.estatus === "cancelado") return json(409, { error: "El pedido está cancelado." });
        let body;
        try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "JSON inválido" }); }
        const rate = String(body.rate || pedido.envio_rate || "");
        if (!rate) return json(400, { error: "Elige una tarifa", recotizar: true });

        let guia;
        try {
          guia = await shippo.comprarGuia(rate);
        } catch (e) {
          console.error("Shippo guía:", e.message);
          // La tarifa pudo haber expirado: el panel muestra tarifas nuevas para elegir.
          return json(502, { error: `Shippo no pudo generar la guía: ${e.message.slice(0, 200)}`, recotizar: true });
        }
        const p = await db.guardarGuia(id, { ...guia, envio_rate: rate });
        await notificarEnvio(p).catch((e) => console.warn("Correo de envío no enviado:", e.message));
        return json(200, salida(p));
      }
    }

    return json(405, { error: "Método no permitido" });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Error del servidor" });
  }
};
