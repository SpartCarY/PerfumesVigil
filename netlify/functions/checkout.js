// Recibe el formulario de compra: valida los datos de envío, guarda el pedido,
// crea el link de pago de Square (si está configurado) y manda los correos.
// Los precios se toman SIEMPRE de la base de datos, nunca del navegador.
const crypto = require("crypto");
const db = require("./lib/db");
const { json } = require("./lib/http");
const { validarCliente, folio } = require("./lib/pedidos");
const { notificarPedido } = require("./lib/email");

const SQUARE_API = {
  sandbox: "https://connect.squareupsandbox.com",
  production: "https://connect.squareup.com",
};
const MAX_PEDIDOS_POR_HORA = 5;

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Método no permitido" });

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Solicitud inválida" });
  }

  // Campo trampa para bots: los humanos no lo ven, así que debe llegar vacío.
  if (body.empresa) return json(200, { pedido: "VG-00000" });

  const { items } = body;
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return json(400, { error: "El carrito está vacío o es inválido" });
  }
  const { cliente, error } = validarCliente(body.cliente);
  if (error) return json(400, { error });

  const moneda = process.env.CURRENCY || "USD";
  let pedido;
  try {
    await db.asegurarEsquema();

    // Junta cantidades si el mismo producto viene repetido
    const cantidades = new Map();
    for (const { id, qty } of items) {
      const q = Number(qty);
      if (!Number.isInteger(q) || q < 1 || q > 10) return json(400, { error: "Cantidad inválida" });
      cantidades.set(String(id), (cantidades.get(String(id)) || 0) + q);
    }

    const productos = await db.obtenerVarios([...cantidades.keys()]);
    const lineas = [];
    for (const [id, q] of cantidades) {
      const p = productos.find((x) => x.id === id);
      if (!p) return json(400, { error: "Un producto del carrito ya no está disponible. Revisa tu carrito." });
      if (p.stock === 0) return json(409, { error: `${p.nombre} está agotado. Quítalo del carrito para continuar.` });
      if (p.stock < q) return json(409, { error: `Solo quedan ${p.stock} de ${p.nombre}. Ajusta la cantidad en tu carrito.` });
      lineas.push({ id: p.id, nombre: p.nombre, ml: p.ml, precio: p.precio, qty: q });
    }

    if ((await db.contarPedidosRecientes(cliente.email)) >= MAX_PEDIDOS_POR_HORA) {
      return json(429, { error: "Recibimos muchos pedidos con este correo. Intenta de nuevo en una hora." });
    }

    // Aparta las piezas (todas o ninguna) antes de registrar el pedido
    if (!(await db.descontarStock(lineas))) {
      return json(409, { error: "Uno de los productos se agotó mientras comprabas. Revisa tu carrito." });
    }

    try {
      pedido = await db.crearPedido({
        ...cliente,
        items: lineas,
        subtotal: lineas.reduce((s, l) => s + l.precio * l.qty, 0),
        moneda,
      });
    } catch (e) {
      await db.reponerStock(lineas).catch((err) => console.error("No se pudo reponer stock:", err));
      throw e;
    }
  } catch (e) {
    console.error(e);
    return json(500, { error: "No pudimos registrar tu pedido. Intenta de nuevo." });
  }

  // Pago con Square (opcional): si no hay credenciales, el pedido queda "pendiente"
  // y tú acuerdas el pago con el cliente.
  const pagoUrl = await crearLinkSquare(pedido, moneda).catch((e) => {
    console.error("Square:", e.message);
    return null;
  });
  if (pagoUrl) {
    pedido.pago_url = pagoUrl;
    await db.guardarPagoUrl(pedido.id, pagoUrl).catch((e) => console.error(e));
  }

  if (await notificarPedido(pedido)) await db.marcarCorreoEnviado(pedido.id).catch((e) => console.error(e));

  return json(201, { pedido: folio(pedido.id), url: pagoUrl });
};

async function crearLinkSquare(pedido, moneda) {
  const { SQUARE_ACCESS_TOKEN, SQUARE_LOCATION_ID, SQUARE_ENV = "sandbox" } = process.env;
  if (!SQUARE_ACCESS_TOKEN || !SQUARE_LOCATION_ID) return null;
  const siteUrl = process.env.SITE_URL || process.env.URL || "http://localhost:8888";

  const res = await fetch(`${SQUARE_API[SQUARE_ENV] || SQUARE_API.sandbox}/v2/online-checkout/payment-links`, {
    method: "POST",
    headers: {
      "Square-Version": "2024-11-20",
      Authorization: `Bearer ${SQUARE_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      order: {
        location_id: SQUARE_LOCATION_ID,
        reference_id: folio(pedido.id),
        line_items: pedido.items.map((l) => ({
          name: `${l.nombre} ${l.ml} ml`,
          quantity: String(l.qty),
          base_price_money: { amount: l.precio, currency: moneda },
        })),
      },
      checkout_options: { redirect_url: `${siteUrl}/gracias.html?pedido=${folio(pedido.id)}` },
      pre_populated_data: { buyer_email: pedido.email },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data.errors));
  return data.payment_link.url;
}
