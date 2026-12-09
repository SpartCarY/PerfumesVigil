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
}

function renderResumen() {
  let subtotal = 0;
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
  $("#sumTotal").textContent = fmt(subtotal);
}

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
  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cliente,
        empresa: form.empresa.value,
        items: Object.entries(cart).map(([id, qty]) => ({ id, qty })),
      }),
    });
    const data = await res.json().catch(() => ({}));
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
