// Crea un link de pago de Square (Checkout API) a partir del carrito.
// Los precios se toman SIEMPRE de la base de datos, nunca del navegador.
const crypto = require("crypto");
const db = require("./lib/db");
const { json } = require("./lib/http");

const SQUARE_API = {
  sandbox: "https://connect.squareupsandbox.com",
  production: "https://connect.squareup.com",
};

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Método no permitido" });

  const {
    SQUARE_ACCESS_TOKEN,
    SQUARE_LOCATION_ID,
    SQUARE_ENV = "sandbox",
    CURRENCY = "USD",
  } = process.env;
  const siteUrl = process.env.SITE_URL || process.env.URL || "http://localhost:8888";

  if (!SQUARE_ACCESS_TOKEN || !SQUARE_LOCATION_ID) {
    return json(500, { error: "La tienda no está configurada (faltan credenciales de Square)" });
  }

  let items;
  try {
    ({ items } = JSON.parse(event.body || "{}"));
  } catch {
    return json(400, { error: "Solicitud inválida" });
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return json(400, { error: "El carrito está vacío o es inválido" });
  }

  let productos;
  try {
    await db.asegurarEsquema();
    productos = await db.obtenerVarios(items.map((i) => String(i.id)));
  } catch (e) {
    console.error(e);
    return json(500, { error: "Error del servidor" });
  }

  const lineItems = [];
  for (const { id, qty } of items) {
    const p = productos.find((x) => x.id === id);
    const q = Number(qty);
    if (!p) return json(400, { error: "Un producto del carrito ya no está disponible" });
    if (!Number.isInteger(q) || q < 1 || q > 10) return json(400, { error: "Cantidad inválida" });
    lineItems.push({
      name: `${p.nombre} ${p.ml} ml`,
      quantity: String(q),
      base_price_money: { amount: p.precio, currency: CURRENCY },
    });
  }

  const res = await fetch(`${SQUARE_API[SQUARE_ENV] || SQUARE_API.sandbox}/v2/online-checkout/payment-links`, {
    method: "POST",
    headers: {
      "Square-Version": "2024-11-20",
      Authorization: `Bearer ${SQUARE_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      order: { location_id: SQUARE_LOCATION_ID, line_items: lineItems },
      checkout_options: {
        redirect_url: `${siteUrl}/gracias.html`,
        ask_for_shipping_address: true,
      },
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    console.error("Square error:", JSON.stringify(data.errors));
    return json(502, { error: "No se pudo conectar con el procesador de pagos" });
  }
  return json(200, { url: data.payment_link.url });
};
