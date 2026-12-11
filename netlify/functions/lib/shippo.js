// Envíos con Shippo (https://goshippo.com) usando su API HTTP.
// Variables:
//   SHIPPO_API_KEY        token de Shippo (shippo_test_... o shippo_live_...). Sin él, el envío
//                         se sigue confirmando por correo como antes.
//   SHIPPO_FROM_NAME, SHIPPO_FROM_STREET, SHIPPO_FROM_STREET2 (colonia), SHIPPO_FROM_CITY,
//   SHIPPO_FROM_STATE, SHIPPO_FROM_ZIP, SHIPPO_FROM_COUNTRY (MX), SHIPPO_FROM_PHONE, SHIPPO_FROM_EMAIL
//                         dirección desde donde mandas los paquetes
//   SHIPPO_CAJA_CM        medidas de la caja en cm, "largo x ancho x alto" (default 25x20x15)
//   SHIPPO_PESO_BASE_G    peso de la caja y el relleno en gramos (default 250)
//   SHIPPO_PESO_POR_ML_G  gramos por ml de cada perfume, frasco y estuche incluidos (default 3)
const API = "https://api.goshippo.com";

function activo() {
  const e = process.env;
  return Boolean(e.SHIPPO_API_KEY && e.SHIPPO_FROM_STREET && e.SHIPPO_FROM_ZIP && e.SHIPPO_FROM_CITY);
}

async function llamar(ruta, { method = "GET", body } = {}) {
  const res = await fetch(`${API}${ruta}`, {
    method,
    headers: { Authorization: `ShippoToken ${process.env.SHIPPO_API_KEY}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Shippo ${res.status}: ${JSON.stringify(data).slice(0, 500)}`);
  return data;
}

function origen() {
  const e = process.env;
  return {
    name: e.SHIPPO_FROM_NAME || e.STORE_NAME || "Vigil Parfums",
    street1: e.SHIPPO_FROM_STREET,
    street2: e.SHIPPO_FROM_STREET2 || "",
    city: e.SHIPPO_FROM_CITY,
    state: e.SHIPPO_FROM_STATE || "",
    zip: e.SHIPPO_FROM_ZIP,
    country: e.SHIPPO_FROM_COUNTRY || "MX",
    phone: e.SHIPPO_FROM_PHONE || "",
    email: e.SHIPPO_FROM_EMAIL || e.STORE_EMAIL || "",
  };
}

function destino(c) {
  return {
    name: c.nombre || "Cliente",
    street1: c.calle,
    street2: c.colonia || "",
    city: c.ciudad,
    state: c.estado,
    zip: c.cp,
    country: "MX",
    phone: c.telefono || "",
    email: c.email || "",
  };
}

// Una caja con todos los perfumes; el peso se calcula con los ml de cada uno.
function paquete(lineas) {
  const e = process.env;
  const [largo, ancho, alto] = String(e.SHIPPO_CAJA_CM || "25x20x15").split(/x/i).map((n) => Number(n) || 15);
  const base = Number(e.SHIPPO_PESO_BASE_G) || 250;
  const porMl = Number(e.SHIPPO_PESO_POR_ML_G) || 3;
  const peso = base + lineas.reduce((s, l) => s + l.qty * l.ml * porMl, 0);
  return { length: largo, width: ancho, height: alto, distance_unit: "cm", weight: Math.round(peso), mass_unit: "g" };
}

// Precio de la tarifa en centavos de la moneda de la tienda (null si Shippo la da en otra moneda).
function centavos(rate, moneda) {
  if (rate.currency === moneda) return Math.round(Number(rate.amount) * 100);
  if (rate.currency_local === moneda) return Math.round(Number(rate.amount_local) * 100);
  return null;
}

// Cotiza el envío a la dirección del cliente. Devuelve las tarifas ordenadas de la más barata
// a la más cara. "id" identifica el servicio (paquetería + servicio) y sirve para volver a
// encontrarlo en otra cotización; "rate" es la tarifa concreta de Shippo para comprar la guía.
async function cotizar(cliente, lineas, moneda) {
  const envio = await llamar("/shipments/", {
    method: "POST",
    body: { address_from: origen(), address_to: destino(cliente), parcels: [paquete(lineas)], async: false },
  });
  const tarifas = (envio.rates || [])
    .map((r) => ({
      id: `${r.provider}|${r.servicelevel?.token || r.servicelevel?.name}`,
      rate: r.object_id,
      proveedor: r.provider,
      servicio: r.servicelevel?.name || "",
      dias: r.estimated_days ?? null,
      monto: centavos(r, moneda),
    }))
    .filter((t) => t.monto !== null && t.monto > 0)
    .sort((a, b) => a.monto - b.monto);
  if (!tarifas.length && envio.rates?.length) {
    console.warn(`Shippo devolvió tarifas, pero ninguna en ${moneda}:`, envio.rates.map((r) => r.currency).join(", "));
  }
  if (!envio.rates?.length && envio.messages?.length) {
    console.warn("Shippo sin tarifas:", envio.messages.map((m) => m.text).join(" | "));
  }
  return tarifas;
}

// Compra la guía de una tarifa. Devuelve { guia_url, rastreo, rastreo_url } o lanza error.
async function comprarGuia(rate) {
  const t = await llamar("/transactions/", {
    method: "POST",
    body: { rate, label_file_type: "PDF", async: false },
  });
  if (t.status !== "SUCCESS") {
    const msg = (t.messages || []).map((m) => m.text).filter(Boolean).join(" | ");
    throw new Error(msg || `La guía quedó en estado ${t.status}`);
  }
  return { guia_url: t.label_url, rastreo: t.tracking_number, rastreo_url: t.tracking_url_provider || null };
}

module.exports = { activo, cotizar, comprarGuia, paquete };
