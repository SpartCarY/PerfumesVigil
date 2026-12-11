// Página de checkout: resumen del carrito + formulario de envío.
// CURRENCY, LOCALE, esc(), fmt() y bottleHTML() vienen de shared.js
const CART_KEY = "vigil_cart";
const CLIENTE_KEY = "vigil_cliente"; // recuerda los datos de envío en este navegador
const $ = (s) => document.querySelector(s);

const ESTADOS_MX = [
  "Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua",
  "Ciudad de México", "Coahuila", "Colima", "Durango", "Estado de México", "Guanajuato", "Guerrero",
  "Hidalgo", "Jalisco", "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla", "Querétaro",
  "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz",
  "Yucatán", "Zacatecas",
];
const CAMPOS = ["nombre", "email", "telefono", "calle", "colonia", "cp", "ciudad", "estado", "referencias"];

const form = $("#orderForm");
let cart = {};
let products = [];
let subtotal = 0;

// Envío con Shippo. activo: null = aún no sabemos, false = la tienda no lo usa (se confirma por correo)
const envio = { activo: null, tarifas: [], elegida: null, clave: "", seq: 0, promesa: null };
const CAMPOS_DIRECCION = ["calle", "colonia", "ciudad", "estado", "cp"];

function leer(key) {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
}

async function init() {
  form.estado.insertAdjacentHTML("beforeend", ESTADOS_MX.map((e) => `<option>${e}</option>`).join(""));

  // Rellena con los datos de la compra anterior (solo en este navegador)
  const previo = leer(CLIENTE_KEY);
  for (const c of CAMPOS) if (previo[c] && form[c]) form[c].value = previo[c];

  cart = leer(CART_KEY);
  try {
    const res = await fetch("/api/products");
    if (!res.ok) throw new Error();
    products = await res.json();
  } catch {
    $("#formError").textContent = "No pudimos cargar los productos. Recarga la página.";
    $("#submitBtn").disabled = true;
    return;
  }
  // Ajusta el carrito al stock actual
  let ajustado = false;
  for (const id of Object.keys(cart)) {
    const p = products.find((x) => x.id === id);
    const max = p ? Math.min(10, Math.max(0, p.stock ?? 10)) : 0;
    if (max === 0) { delete cart[id]; ajustado = true; }
    else if (cart[id] > max) { cart[id] = max; ajustado = true; }
  }
  if (ajustado) {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
    $("#formError").textContent = "Ajustamos tu carrito porque algunos productos tienen menos piezas disponibles.";
  }

  if (!Object.keys(cart).length) {
    $("#checkout").innerHTML = `
      <div class="thanks"><div>
        <h1>Tu carrito está vacío</h1>
        <p>Agrega algún perfume para finalizar tu compra.</p>
        <a href="/#catalogo" class="btn">Ver catálogo</a>
      </div></div>`;
    return;
  }
  renderResumen();
  cotizarEnvio(); // por si la dirección ya venía de una compra anterior
}

function renderResumen() {
  subtotal = 0;
  $("#summaryItems").innerHTML = Object.entries(cart).map(([id, q]) => {
    const p = products.find((x) => x.id === id);
    subtotal += p.precio * q;
    const thumb = p.imagen ? `<img src="${esc(p.imagen)}" alt="">` : bottleHTML(p, { label: false });
    return `
      <li>
        <div class="cart-thumb" style="--c:${esc(p.color)}">${thumb}<span class="qty-badge">${q}</span></div>
        <div><div class="name">${esc(p.nombre)}</div><div class="meta">${p.ml} ml</div></div>
        <span>${fmt(p.precio * q)}</span>
      </li>`;
  }).join("");
  $("#sumSubtotal").textContent = fmt(subtotal);
  renderTotal();
}

function renderTotal() {
  const t = envio.activo ? envio.tarifas.find((x) => x.id === envio.elegida) : null;
  $("#sumEnvio").textContent = !envio.activo
    ? "Se confirma por correo"
    : t ? fmt(t.monto) : "Elige un método";
  $("#rowEnvio").classList.toggle("muted", !t);
  $("#sumTotal").textContent = fmt(subtotal + (t ? t.monto : 0));
}

// ===== Envío =====
const dias = (n) => (n == null ? "" : n === 1 ? "1 día hábil" : `${n} días hábiles`);

function direccionLista() {
  const v = (c) => form[c].value.trim();
  return v("calle").length >= 3 && v("ciudad").length >= 2 && v("estado") && /^\d{5}$/.test(v("cp"));
}

function renderTarifas() {
  $("#tarifas").innerHTML = envio.tarifas.map((t) => `
    <label class="rate">
      <input type="radio" name="tarifa" value="${esc(t.id)}" ${t.id === envio.elegida ? "checked" : ""}>
      <span class="rate-info">
        <strong>${esc(t.proveedor)}</strong> <span>${esc(t.servicio)}</span>
        ${t.dias != null ? `<small>${dias(t.dias)}</small>` : ""}
      </span>
      <span class="rate-price">${fmt(t.monto)}</span>
    </label>`).join("");
  renderTotal();
}

function cotizarEnvio({ forzar = false } = {}) {
  if (envio.activo === false) return Promise.resolve();
  const msg = $("#envioMsg");
  if (!direccionLista()) {
    if (envio.activo) {
      envio.tarifas = []; envio.elegida = null; envio.clave = "";
      renderTarifas();
      msg.textContent = "Completa tu dirección para ver las opciones de envío.";
    }
    return Promise.resolve();
  }
  const clave = JSON.stringify(CAMPOS_DIRECCION.map((c) => form[c].value.trim()));
  if (clave === envio.clave && !forzar) return envio.promesa || Promise.resolve();
  envio.clave = clave;
  const seq = ++envio.seq;
  if (envio.activo) { msg.textContent = "Calculando envío…"; $("#tarifas").classList.add("loading"); }

  envio.promesa = (async () => {
    let data = {}, ok = false;
    try {
      const res = await fetch("/api/shipping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cliente: Object.fromEntries(CAMPOS.map((c) => [c, form[c].value.trim()])),
          items: Object.entries(cart).map(([id, qty]) => ({ id, qty })),
        }),
      });
      data = await res.json().catch(() => ({}));
      ok = res.ok;
    } catch {}
    if (seq !== envio.seq) return; // llegó otra cotización más nueva
    $("#tarifas").classList.remove("loading");

    if (ok && data.activo === false) {
      envio.activo = false;
      $("#envioBox").hidden = true;
      renderTotal();
      return;
    }
    envio.activo = true;
    $("#envioBox").hidden = false;
    if (!ok) {
      envio.tarifas = []; envio.elegida = null; envio.clave = ""; // permite reintentar
      renderTarifas();
      msg.innerHTML = `${esc(data.error || "No pudimos calcular el envío.")} <button type="button" class="link-inline" id="reintentarEnvio">Reintentar</button>`;
      return;
    }
    aplicarTarifas(data.tarifas || []);
  })();
  return envio.promesa;
}

function aplicarTarifas(tarifas) {
  envio.tarifas = tarifas;
  if (!tarifas.some((t) => t.id === envio.elegida)) envio.elegida = tarifas[0]?.id || null; // la más barata
  renderTarifas();
  $("#envioMsg").textContent = tarifas.length
    ? ""
    : "No encontramos paqueterías para esta dirección. Revisa el código postal o escríbenos.";
}

let timerEnvio;
form.addEventListener("input", (e) => {
  if (!CAMPOS_DIRECCION.includes(e.target.name)) return;
  clearTimeout(timerEnvio);
  timerEnvio = setTimeout(cotizarEnvio, 700);
});
form.addEventListener("change", (e) => {
  if (e.target.name === "tarifa") { envio.elegida = e.target.value; renderTotal(); return; }
  if (CAMPOS_DIRECCION.includes(e.target.name)) { clearTimeout(timerEnvio); cotizarEnvio(); }
});
$("#envioBox").addEventListener("click", (e) => {
  if (e.target.id === "reintentarEnvio") cotizarEnvio({ forzar: true });
});

// Validación en el navegador (el servidor vuelve a validar todo)
function validar(d) {
  if (d.nombre.length < 3) return ["nombre", "Escribe tu nombre completo"];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) return ["email", "El correo no es válido"];
  if (d.telefono.replace(/\D/g, "").length < 10) return ["telefono", "El teléfono debe tener al menos 10 dígitos"];
  if (d.calle.length < 3) return ["calle", "Escribe la calle y número"];
  if (d.colonia.length < 2) return ["colonia", "Escribe la colonia"];
  if (!/^\d{5}$/.test(d.cp)) return ["cp", "El código postal debe tener 5 dígitos"];
  if (d.ciudad.length < 2) return ["ciudad", "Escribe la ciudad o municipio"];
  if (!d.estado) return ["estado", "Selecciona un estado"];
  return null;
}

form.cp.addEventListener("input", () => { form.cp.value = form.cp.value.replace(/\D/g, "").slice(0, 5); });
form.addEventListener("input", (e) => e.target.classList?.remove("invalid"));

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#formError");
  const btn = $("#submitBtn");
  err.textContent = "";
  form.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));

  const cliente = Object.fromEntries(CAMPOS.map((c) => [c, form[c].value.trim()]));
  const problema = validar(cliente);
  if (problema) {
    const [campo, msg] = problema;
    form[campo].classList.add("invalid");
    form[campo].focus();
    err.textContent = msg;
    return;
  }

  btn.disabled = true;
  btn.textContent = "Procesando pedido…";
  clearTimeout(timerEnvio);
  await cotizarEnvio(); // asegura que el envío corresponda a la dirección final
  if (envio.activo && !envio.elegida) {
    err.textContent = envio.tarifas.length ? "Elige un método de envío" : ($("#envioMsg").textContent || "No pudimos calcular el envío");
    $("#envioBox").scrollIntoView({ behavior: "smooth", block: "center" });
    btn.disabled = false;
    btn.textContent = "Confirmar pedido";
    return;
  }
  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cliente,
        empresa: form.empresa.value,
        items: Object.entries(cart).map(([id, qty]) => ({ id, qty })),
        ...(envio.activo ? { envio: { id: envio.elegida } } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && Array.isArray(data.tarifas)) {
      envio.elegida = null;
      aplicarTarifas(data.tarifas);
      $("#envioBox").scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (!res.ok || !data.pedido) throw new Error(data.error || "No pudimos registrar tu pedido. Intenta de nuevo.");

    try { localStorage.setItem(CLIENTE_KEY, JSON.stringify(cliente)); } catch {}
    try { localStorage.removeItem(CART_KEY); } catch {}
    window.location.href = data.url || `/gracias.html?pedido=${encodeURIComponent(data.pedido)}`;
  } catch (e) {
    err.textContent = e.message;
    btn.disabled = false;
    btn.textContent = "Confirmar pedido";
  }
});

init();
