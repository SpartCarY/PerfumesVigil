// Tienda: colecciones separadas, animaciones al bajar, ficha del perfume y carrito.
// CURRENCY, LOCALE, CATEGORIAS, esc(), fmt(), bottleHTML() y mediaHTML() vienen de shared.js
const CART_KEY = "vigil_cart";
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const conHover = window.matchMedia("(hover: hover)").matches;

let products = [];
let cart = loadCart(); // { [id]: qty }
const state = { query: "", sort: "destacados" };

function loadCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || {}; } catch { return {}; }
}
function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
}
const findProduct = (id) => products.find((p) => p.id === id);
// Máximo que se puede tener en el carrito: lo que haya en stock (tope 10 por pedido)
const maxQty = (p) => Math.min(10, Math.max(0, p.stock ?? 10));
const sinAcentos = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// ===== Inicio =====
async function init() {
  $("#year").textContent = new Date().getFullYear();
  crearDestellos();
  renderChips();
  if (window.innerWidth < 600) $("#search").placeholder = "Buscar…";
  $("#sections").innerHTML = CATEGORIAS.map((c) => `
    <section class="cat-section" id="${c.id}">
      <div class="grid">${Array(4).fill(`<div class="skeleton"><div class="sk-media"></div><div class="sk-line"></div><div class="sk-line short"></div></div>`).join("")}</div>
    </section>`).join("");

  const inicio = Date.now();
  try {
    const res = await fetch("/api/products");
    if (!res.ok) throw new Error();
    products = await res.json();
  } catch {
    $("#sections").innerHTML = `<p class="empty">No pudimos cargar el catálogo. Intenta de nuevo en un momento.</p>`;
    ocultarLoader(inicio);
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
  renderNotas();
  renderColecciones();
  renderSecciones();
  renderCraft();
  renderCart();
  ocultarLoader(inicio);
  // Si llegaron con #mujer, #nino, etc., baja a esa colección ya renderizada
  if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

function ocultarLoader(inicio) {
  const espera = Math.max(0, 900 - (Date.now() - inicio));
  setTimeout(() => {
    $("#loader").classList.add("done");
    document.body.classList.add("loaded");
  }, reduceMotion ? 0 : espera);
}

// ===== Portada =====
function renderHero() {
  // Un frasco por colección si hay; prefiere perfumes con stock
  const orden = [...products.filter((p) => maxQty(p) > 0), ...products.filter((p) => maxQty(p) === 0)];
  const picks = ["mujer", "hombre", "unisex"].map((c) => orden.find((p) => p.categoria === c)).filter(Boolean);
  for (const p of orden) if (picks.length < 3 && !picks.includes(p)) picks.push(p);
  $("#heroArt").innerHTML = picks.map((p, i) => `
    <button class="slot" data-open="${esc(p.id)}" data-depth="${[0.6, 1, 0.8][i]}" tabindex="-1" style="--d:${0.35 + i * 0.15}s">
      <span class="slot-float">${p.imagen ? `<img src="${esc(p.imagen)}" alt="">` : bottleHTML(p)}</span>
    </button>`).join("") + `<div class="hero-pedestal"></div>`;
}

function crearDestellos() {
  if (reduceMotion) return;
  $("#sparkles").innerHTML = Array.from({ length: 22 }, () => {
    const x = Math.random() * 100, y = 40 + Math.random() * 60, s = 2 + Math.random() * 4;
    return `<span style="left:${x}%;top:${y}%;width:${s}px;height:${s}px;animation-duration:${6 + Math.random() * 8}s;animation-delay:-${Math.random() * 10}s"></span>`;
  }).join("");
}

// ===== Cinta de notas =====
function notasUnicas() {
  const set = new Map();
  for (const p of products) for (const n of p.notas.split(",")) {
    const t = n.trim();
    if (t && !set.has(sinAcentos(t))) set.set(sinAcentos(t), t);
  }
  return [...set.values()];
}
function renderNotas() {
  const notas = notasUnicas().slice(0, 18);
  const fila = notas.map((n) => `<span>${esc(n)}</span><i>✦</i>`).join("");
  $("#notesTrack").innerHTML = fila + fila; // duplicado para un loop sin cortes
}

// ===== Colecciones =====
function renderColecciones() {
  $("#collectionGrid").innerHTML = CATEGORIAS.map((c, i) => {
    const lista = products.filter((p) => p.categoria === c.id);
    const muestra = lista.find((p) => maxQty(p) > 0) || lista[0];
    return `
      <a href="#${c.id}" class="collection c-${c.id}" data-reveal style="--d:${i * 0.1}s">
        <div class="collection-art">${muestra ? mediaHTML(muestra, { label: false }) : ""}</div>
        <div class="collection-text">
          <span class="collection-num">0${i + 1}</span>
          <h3>${esc(c.nombre)}</h3>
          <p>${lista.length} ${lista.length === 1 ? "fragancia" : "fragancias"}</p>
          <span class="collection-link">Ver colección →</span>
        </div>
      </a>`;
  }).join("");
  observarReveal();
}

function renderChips() {
  $("#chips").innerHTML = CATEGORIAS.map((c) => `<a href="#${c.id}" class="chip" data-chip="${c.id}">${esc(c.nombre)}</a>`).join("");
}

// ===== Catálogo por colección =====
function filtrar(lista) {
  const q = sinAcentos(state.query.trim());
  if (q) lista = lista.filter((p) => sinAcentos(`${p.nombre} ${p.notas} ${p.descripcion || ""} ${nombreCategoria(p.categoria)}`).includes(q));
  const sorters = {
    "precio-asc": (a, b) => a.precio - b.precio,
    "precio-desc": (a, b) => b.precio - a.precio,
    nombre: (a, b) => a.nombre.localeCompare(b.nombre, "es"),
  };
  return sorters[state.sort] ? [...lista].sort(sorters[state.sort]) : lista;
}

function cardHTML(p, i) {
  const agotado = maxQty(p) === 0;
  const pocas = !agotado && p.stock <= 3;
  return `
    <article class="card${agotado ? " sold-out" : ""}" data-open="${esc(p.id)}" data-reveal style="--d:${(i % 4) * 0.08}s" tabindex="0" aria-label="Ver ${esc(p.nombre)}">
      <div class="card-media" style="--c:${esc(colorValido(p.color))}">
        ${mediaHTML(p)}
        ${agotado ? `<span class="stock-tag out">Agotado</span>` : pocas ? `<span class="stock-tag low">¡Últimas ${p.stock}!</span>` : ""}
        <span class="card-view">Ver detalle</span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${esc(p.nombre)}</h3>
        <p class="card-notes">${esc(p.notas)}</p>
        <div class="card-foot">
          <span class="price">${fmt(p.precio)} <small>${p.ml} ml</small></span>
          ${agotado
            ? `<button class="add-btn" disabled>Agotado</button>`
            : `<button class="add-btn" data-add="${esc(p.id)}" aria-label="Agregar ${esc(p.nombre)} al carrito">
                 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
               </button>`}
        </div>
      </div>
    </article>`;
}

function renderSecciones() {
  let total = 0;
  $("#sections").innerHTML = CATEGORIAS.map((c, ci) => {
    const lista = filtrar(products.filter((p) => p.categoria === c.id));
    total += lista.length;
    if (!lista.length && state.query) return `<section class="cat-section" id="${c.id}" hidden></section>`;
    return `
      <section class="cat-section c-${c.id}" id="${c.id}">
        <header class="cat-head" data-reveal>
          <span class="cat-num">0${ci + 1}</span>
          <div>
            <p class="eyebrow">${esc(c.nombre)}</p>
            <h2>${esc(c.titulo)}</h2>
          </div>
          <p class="cat-lema">${esc(c.lema)}<br><span class="muted">${lista.length} ${lista.length === 1 ? "fragancia" : "fragancias"}</span></p>
        </header>
        <div class="grid">${lista.length ? lista.map(cardHTML).join("") : `<p class="empty">Muy pronto tendremos perfumes en esta colección.</p>`}</div>
      </section>`;
  }).join("");
  $("#noResults").hidden = !(state.query && total === 0);
  observarReveal();
  activarTilt();
  scrollSpy();
}

$("#search").addEventListener("input", (e) => {
  state.query = e.target.value;
  renderSecciones();
});
$("#sort").addEventListener("change", (e) => { state.sort = e.target.value; renderSecciones(); });

// Clicks en tarjetas, frascos de portada y botón rápido de agregar
document.addEventListener("click", (e) => {
  const add = e.target.closest("[data-add]");
  if (add) { e.stopPropagation(); agregar(add.dataset.add, 1, add); return; }
  const abrir = e.target.closest("[data-open]");
  if (abrir) abrirFicha(abrir.dataset.open, abrir);
});
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".card[data-open]")) {
    e.preventDefault();
    abrirFicha(e.target.dataset.open, e.target);
  }
});

function agregar(id, cantidad, boton) {
  const p = findProduct(id);
  if (!p) return false;
  const disponibles = maxQty(p) - (cart[id] || 0);
  if (disponibles <= 0) { toast(`Ya tienes todas las piezas disponibles de ${p.nombre}`); return false; }
  const q = Math.min(cantidad, disponibles);
  cart[id] = (cart[id] || 0) + q;
  saveCart();
  renderCart();
  if (boton?.classList.contains("add-btn")) {
    boton.classList.add("done");
    setTimeout(() => boton.classList.remove("done"), 1200);
  }
  const badge = $("#cartCount");
  badge.classList.remove("bump"); void badge.offsetWidth; badge.classList.add("bump");
  toast(q < cantidad ? `Solo quedaban ${q} más de ${p.nombre}; se agregaron al carrito` : `${p.nombre} se agregó al carrito`);
  return true;
}

// ===== Ficha del perfume =====
let fichaId = null;
let fichaQty = 1;
let focoPrevio = null;

function abrirFicha(id, origen) {
  const p = findProduct(id);
  if (!p) return;
  fichaId = id;
  fichaQty = 1;
  focoPrevio = origen || document.activeElement;
  const color = colorValido(p.color);
  $("#modal").style.setProperty("--c", color);
  $("#mMedia").innerHTML = `<div class="modal-halo"></div>${p.imagen ? `<img src="${esc(p.imagen)}" alt="${esc(p.nombre)}">` : `<div class="modal-bottle">${bottleHTML(p)}</div>`}`;
  $("#mCat").textContent = `Colección ${nombreCategoria(p.categoria)}`;
  $("#mTitle").textContent = p.nombre;
  $("#mNotes").innerHTML = p.notas.split(",").map((n) => n.trim()).filter(Boolean)
    .map((n, i) => `<li style="--d:${0.25 + i * 0.07}s">${esc(n)}</li>`).join("");
  $("#mDesc").textContent = p.descripcion || "Una fragancia de autor con carácter propio. Pregúntanos por ella y te contamos más.";
  $("#mMl").textContent = `${p.ml} ml`;
  $("#mPrice").textContent = fmt(p.precio);
  actualizarFicha();

  $("#modal").hidden = false;
  document.body.classList.add("no-scroll");
  requestAnimationFrame(() => $("#modal").classList.add("open"));
  $(".modal-close").focus({ preventScroll: true });
}

function actualizarFicha() {
  const p = findProduct(fichaId);
  if (!p) return;
  const enCarrito = cart[p.id] || 0;
  const libres = Math.max(0, maxQty(p) - enCarrito);
  fichaQty = Math.max(1, Math.min(fichaQty, libres || 1));

  const stock = Math.max(0, p.stock ?? 0);
  const nivel = stock === 0 ? "out" : stock <= 3 ? "low" : "ok";
  const texto = stock === 0 ? "Agotado por ahora"
    : stock === 1 ? "¡Queda solo 1 pieza!"
    : stock <= 3 ? `¡Quedan solo ${stock} piezas!`
    : `Quedan ${stock} piezas disponibles`;
  $("#mStock").className = `stock-meter ${nivel}`;
  $("#mStock").innerHTML = `
    <div class="stock-text"><span class="dot"></span>${texto}</div>
    <div class="stock-bar"><span style="width:${Math.min(100, (stock / 20) * 100)}%"></span></div>`;

  $("#mQty").textContent = fichaQty;
  $("#mDec").disabled = fichaQty <= 1;
  $("#mInc").disabled = fichaQty >= libres;
  $("#mAdd").disabled = libres === 0;
  $("#mAdd").textContent = stock === 0 ? "Agotado" : libres === 0 ? "Máximo en tu carrito" : `Agregar · ${fmt(p.precio * fichaQty)}`;
  $("#mInCart").innerHTML = enCarrito
    ? `Tienes ${enCarrito} en tu carrito · <button type="button" id="mVerCarrito">Ver carrito</button>`
    : "";
}

function cerrarFicha() {
  if ($("#modal").hidden) return false;
  $("#modal").classList.remove("open");
  setTimeout(() => { $("#modal").hidden = true; }, reduceMotion ? 0 : 350);
  if (!$("#drawer").classList.contains("open")) document.body.classList.remove("no-scroll");
  focoPrevio?.focus?.({ preventScroll: true });
  return true;
}

$("#modal").addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) cerrarFicha();
  if (e.target.id === "mVerCarrito") { cerrarFicha(); openCart(); }
});
$("#mDec").addEventListener("click", () => { fichaQty--; actualizarFicha(); });
$("#mInc").addEventListener("click", () => { fichaQty++; actualizarFicha(); });
$("#mAdd").addEventListener("click", () => {
  if (agregar(fichaId, fichaQty, $("#mAdd"))) {
    const btn = $("#mAdd");
    btn.classList.add("added");
    setTimeout(() => btn.classList.remove("added"), 900);
    fichaQty = 1;
    actualizarFicha();
  }
});

// ===== Toast =====
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span><button type="button">Ver carrito</button>`;
  t.querySelector("button").onclick = () => { t.classList.remove("show"); cerrarFicha(); openCart(); };
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

// ===== Carrito =====
function renderCart() {
  const entries = Object.entries(cart).filter(([id]) => findProduct(id));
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
          <div class="cart-thumb" style="--c:${esc(colorValido(p.color))}">${thumb}</div>
          <div><div class="name">${esc(p.nombre)}</div><div class="meta">${nombreCategoria(p.categoria)} · ${p.ml} ml · ${fmt(p.precio)}</div></div>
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
    : `<li class="cart-empty"><div class="cart-empty-bottle">${bottleHTML({ id: "vacio", nombre: "", color: "#c39363" }, { label: false })}</div>Tu carrito está vacío.<br><br><button class="btn btn-line-dark" id="keepShopping">Seguir comprando</button></li>`;
  if (!$("#modal").hidden) actualizarFicha();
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
  if ($("#modal").hidden) document.body.classList.remove("no-scroll");
}
$("#openCart").addEventListener("click", openCart);
$("#closeCart").addEventListener("click", closeCart);
$("#overlay").addEventListener("click", closeCart);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if ($("#drawer").classList.contains("open")) closeCart();
  else cerrarFicha();
});

// ===== El arte del embotellado =====
function renderCraft() {
  const muestra = products.find((p) => p.id === "ambar-solar") || products.find((p) => maxQty(p) > 0) || products[0];
  $("#craftBottle").innerHTML = bottleHTML(muestra || { id: "vigil", nombre: "Vigil", color: "#c39363" });
  $("#cntPerfumes").dataset.count = products.length;
  $("#cntNotas").dataset.count = notasUnicas().length;
}

function contar(el) {
  const fin = Number(el.dataset.count) || 0;
  if (reduceMotion) { el.textContent = fin; return; }
  const inicio = performance.now();
  const paso = (t) => {
    const k = Math.min(1, (t - inicio) / 1400);
    el.textContent = Math.round(fin * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

// ===== Animaciones al bajar =====
const revealer = "IntersectionObserver" in window
  ? new IntersectionObserver((entradas) => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("in");
        e.target.querySelectorAll("[data-count]").forEach(contar);
        revealer.unobserve(e.target);
      }
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" })
  : null;

function observarReveal() {
  $$("[data-reveal]:not(.in)").forEach((el) => (revealer ? revealer.observe(el) : el.classList.add("in")));
}

// La botella del taller se llena cuando aparece en pantalla
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([e], obs) => {
    if (e.isIntersecting) { $("#craft").classList.add("filling"); obs.disconnect(); }
  }, { threshold: 0.35 }).observe($("#craft"));
} else $("#craft").classList.add("filling");

// Parallax de la portada + barra superior sólida al bajar
let ticking = false;
let mouse = { x: 0, y: 0 };
function enScroll() {
  const y = window.scrollY;
  $("#topbar").classList.toggle("scrolled", y > 40);
  if (!reduceMotion && y < window.innerHeight * 1.2) {
    $$("#heroArt .slot").forEach((s) => {
      const d = Number(s.dataset.depth) || 1;
      s.style.transform = `translate3d(${mouse.x * 14 * d}px, ${y * -0.18 * d + mouse.y * 10 * d}px, 0)`;
    });
    const texto = $(".hero-text");
    if (texto) { texto.style.transform = `translateY(${y * 0.22}px)`; texto.style.opacity = String(Math.max(0, 1 - y / 600)); }
  }
  ticking = false;
}
window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(enScroll); } }, { passive: true });
if (conHover && !reduceMotion) {
  $("#hero").addEventListener("mousemove", (e) => {
    mouse = { x: e.clientX / window.innerWidth - 0.5, y: e.clientY / window.innerHeight - 0.5 };
    if (!ticking) { ticking = true; requestAnimationFrame(enScroll); }
  });
}

// Inclinación 3D suave de las tarjetas (solo con mouse)
function activarTilt() {
  if (!conHover || reduceMotion) return;
  $$(".card:not([data-tilt])").forEach((card) => {
    card.dataset.tilt = "1";
    card.addEventListener("mousemove", (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.setProperty("--rx", `${(-y * 6).toFixed(2)}deg`);
      card.style.setProperty("--ry", `${(x * 8).toFixed(2)}deg`);
      card.style.setProperty("--mx", `${(x + 0.5) * 100}%`);
      card.style.setProperty("--my", `${(y + 0.5) * 100}%`);
    });
    card.addEventListener("mouseleave", () => { card.style.setProperty("--rx", "0deg"); card.style.setProperty("--ry", "0deg"); });
  });
}

// Marca en la barra la colección que se está viendo
let spy;
function scrollSpy() {
  spy?.disconnect();
  if (!("IntersectionObserver" in window)) return;
  spy = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (e.isIntersecting) $$("[data-chip]").forEach((c) => c.classList.toggle("active", c.dataset.chip === e.target.id));
    }
  }, { rootMargin: "-45% 0px -50% 0px" });
  $$(".cat-section:not([hidden])").forEach((s) => spy.observe(s));
}

init();
