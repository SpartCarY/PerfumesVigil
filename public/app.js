// Tienda: catálogo, filtros, búsqueda, carrito y checkout.
// CURRENCY, LOCALE, esc(), fmt() y bottleHTML() vienen de shared.js
const CART_KEY = "vigil_cart";
const $ = (sel) => document.querySelector(sel);

let products = [];
let cart = loadCart(); // { [id]: qty }
const state = { filter: "todos", query: "", sort: "destacados" };

function loadCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || {}; } catch { return {}; }
}
function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
}
const findProduct = (id) => products.find((p) => p.id === id);
// Máximo que se puede tener en el carrito: lo que haya en stock (tope 10 por pedido)
const maxQty = (p) => Math.min(10, Math.max(0, p.stock ?? 10));

// ===== Inicio =====
async function init() {
  $("#year").textContent = new Date().getFullYear();
  $("#grid").innerHTML = Array(6).fill(
    `<div class="skeleton"><div class="sk-media"></div><div class="sk-line"></div><div class="sk-line short"></div></div>`
  ).join("");

  try {
    const res = await fetch("/api/products");
    if (!res.ok) throw new Error();
    products = await res.json();
  } catch {
    $("#grid").innerHTML = `<p class="empty">No pudimos cargar el catálogo. Intenta de nuevo en un momento.</p>`;
    return;
  }
  // Ajusta el carrito guardado: quita productos que ya no existen o se agotaron
  for (const id of Object.keys(cart)) {
    const p = findProduct(id);
    if (!p || maxQty(p) === 0) delete cart[id];
    else cart[id] = Math.min(cart[id], maxQty(p));
  }
  saveCart();
  renderHero();
  renderGrid();
  renderCart();
}

function renderHero() {
  // Muestra 3 perfumes del catálogo en la portada (uno de cada categoría si hay)
  // Prefiere perfumes con stock para la portada
  const orden = [...products.filter((p) => maxQty(p) > 0), ...products.filter((p) => maxQty(p) === 0)];
  const picks = ["mujer", "hombre", "unisex"].map((c) => orden.find((p) => p.categoria === c)).filter(Boolean);
  for (const p of orden) if (picks.length < 3 && !picks.includes(p)) picks.push(p);
  // El primero va al centro (más grande), los otros dos a los lados
  $("#heroArt").innerHTML = picks.map((p) => `<div class="slot">${bottleHTML(p)}</div>`).join("");
}

// ===== Catálogo =====
function media(p) {
  return p.imagen ? `<img src="${esc(p.imagen)}" alt="${esc(p.nombre)}" loading="lazy">` : bottleHTML(p);
}

function visibleProducts() {
  const q = state.query.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  let list = products.filter((p) => state.filter === "todos" || p.categoria === state.filter);
  if (q) {
    list = list.filter((p) =>
      `${p.nombre} ${p.notas} ${p.categoria}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q)
    );
  }
  const sorters = {
    "precio-asc": (a, b) => a.precio - b.precio,
    "precio-desc": (a, b) => b.precio - a.precio,
    nombre: (a, b) => a.nombre.localeCompare(b.nombre, "es"),
  };
  return sorters[state.sort] ? [...list].sort(sorters[state.sort]) : list;
}

function renderGrid() {
  const list = visibleProducts();
  $("#resultCount").textContent = `${list.length} ${list.length === 1 ? "perfume" : "perfumes"}`;
  $("#grid").innerHTML = list.length
    ? list.map((p, i) => {
      const agotado = maxQty(p) === 0;
      const pocas = !agotado && p.stock <= 3;
      return `
      <article class="card${agotado ? " sold-out" : ""}" style="animation-delay:${Math.min(i, 8) * 40}ms">
        <div class="card-media" style="--c:${esc(p.color)}">
          ${media(p)}
          <span class="tag">${esc(p.categoria)}</span>
          ${agotado ? `<span class="stock-tag out">Agotado</span>` : pocas ? `<span class="stock-tag low">¡Últimas ${p.stock}!</span>` : ""}
        </div>
        <div class="card-body">
          <h3 class="card-title">${esc(p.nombre)}</h3>
          <p class="card-notes">${esc(p.notas)}</p>
          <div class="card-foot">
            <span class="price">${fmt(p.precio)} <small>${p.ml} ml</small></span>
            ${agotado
              ? `<button class="add-btn" disabled>Agotado</button>`
              : `<button class="add-btn" data-add="${esc(p.id)}">Agregar</button>`}
          </div>
        </div>
      </article>`;
    }).join("")
    : `<p class="empty">No encontramos perfumes con esa búsqueda.</p>`;
}

function setFilter(filter) {
  state.filter = filter;
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c.dataset.filter === filter));
  renderGrid();
}

document.querySelectorAll(".chip").forEach((chip) => chip.addEventListener("click", () => setFilter(chip.dataset.filter)));
document.querySelectorAll("[data-goto]").forEach((a) => a.addEventListener("click", () => setFilter(a.dataset.goto)));
$("#search").addEventListener("input", (e) => { state.query = e.target.value; renderGrid(); });
$("#sort").addEventListener("change", (e) => { state.sort = e.target.value; renderGrid(); });

$("#grid").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  const p = findProduct(btn.dataset.add);
  if ((cart[p.id] || 0) >= maxQty(p)) {
    toast(`Solo hay ${maxQty(p)} disponibles de ${p.nombre}`);
    return;
  }
  cart[p.id] = (cart[p.id] || 0) + 1;
  saveCart();
  renderCart();

  btn.textContent = "✓ Agregado";
  btn.classList.add("done");
  setTimeout(() => { btn.textContent = "Agregar"; btn.classList.remove("done"); }, 1200);
  const badge = $("#cartCount");
  badge.classList.remove("bump"); void badge.offsetWidth; badge.classList.add("bump");
  toast(`${p.nombre} se agregó al carrito`);
});

// ===== Toast =====
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span><button type="button">Ver carrito</button>`;
  t.querySelector("button").onclick = () => { t.classList.remove("show"); openCart(); };
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

// ===== Carrito =====
function renderCart() {
  const entries = Object.entries(cart);
  const count = entries.reduce((n, [, q]) => n + q, 0);
  const total = entries.reduce((s, [id, q]) => s + findProduct(id).precio * q, 0);

  $("#cartCount").textContent = count;
  $("#cartTotal").textContent = fmt(total);
  $("#checkoutBtn").setAttribute("aria-disabled", String(count === 0));

  $("#cartItems").innerHTML = entries.length
    ? entries.map(([id, q]) => {
        const p = findProduct(id);
        const thumb = p.imagen ? `<img src="${esc(p.imagen)}" alt="">` : bottleHTML(p, { label: false });
        return `
        <li class="cart-item">
          <div class="cart-thumb" style="--c:${esc(p.color)}">${thumb}</div>
          <div><div class="name">${esc(p.nombre)}</div><div class="meta">${p.ml} ml · ${fmt(p.precio)}</div></div>
          <span class="line-total">${fmt(p.precio * q)}</span>
          <div class="controls">
            <div class="qty">
              <button data-dec="${esc(id)}" aria-label="Quitar uno">−</button><span>${q}</span>
              <button data-inc="${esc(id)}" aria-label="Agregar uno" ${q >= maxQty(p) ? "disabled" : ""}>+</button>
            </div>
            ${q >= maxQty(p) && p.stock <= 10 ? `<span class="stock-note">Máx. disponible</span>` : ""}
            <button class="remove" data-del="${esc(id)}">Eliminar</button>
          </div>
        </li>`;
      }).join("")
    : `<li class="cart-empty">Tu carrito está vacío.<br><br><button class="btn btn-ghost" id="keepShopping">Seguir comprando</button></li>`;
}

$("#cartItems").addEventListener("click", (e) => {
  if (e.target.id === "keepShopping") return closeCart();
  const { inc, dec, del } = e.target.dataset;
  if (!inc && !dec && !del) return;
  if (inc) cart[inc] = Math.min(cart[inc] + 1, maxQty(findProduct(inc)));
  if (dec) cart[dec] > 1 ? cart[dec]-- : delete cart[dec];
  if (del) delete cart[del];
  saveCart();
  renderCart();
});

function openCart() {
  $("#drawer").classList.add("open");
  $("#drawer").setAttribute("aria-hidden", "false");
  $("#overlay").hidden = false;
  document.body.classList.add("no-scroll");
}
function closeCart() {
  $("#drawer").classList.remove("open");
  $("#drawer").setAttribute("aria-hidden", "true");
  $("#overlay").hidden = true;
  document.body.classList.remove("no-scroll");
}
$("#openCart").addEventListener("click", openCart);
$("#closeCart").addEventListener("click", closeCart);
$("#overlay").addEventListener("click", closeCart);
document.addEventListener("keydown", (e) => e.key === "Escape" && closeCart());

init();
