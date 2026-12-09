// Panel admin. CURRENCY, LOCALE, esc(), fmt() y bottleHTML() vienen de shared.js
const PASS_KEY = "vigil_admin";
const $ = (s) => document.querySelector(s);

let password = "";
try { password = sessionStorage.getItem(PASS_KEY) || ""; } catch {}
let productos = [];
let editandoId = null;
const vista = { query: "", filtro: "todos" };

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${password}`, ...opts.headers },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { salir(); throw new Error("Sesión expirada o contraseña incorrecta"); }
  if (!res.ok) throw new Error(data.error || "Error inesperado");
  return data;
}

// ===== Sesión =====
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  password = $("#password").value;
  $("#loginError").textContent = "";
  try {
    await cargar();
    try { sessionStorage.setItem(PASS_KEY, password); } catch {}
    mostrarPanel();
  } catch (err) {
    $("#loginError").textContent = err.message;
  }
});

function mostrarPanel() {
  $("#loginView").hidden = true;
  $("#adminView").hidden = false;
  $("#logoutBtn").hidden = false;
  cargarPedidos(); // para el contador de pendientes en la pestaña
}

function salir() {
  password = "";
  try { sessionStorage.removeItem(PASS_KEY); } catch {}
  $("#loginView").hidden = false;
  $("#adminView").hidden = true;
  $("#logoutBtn").hidden = true;
}
$("#logoutBtn").addEventListener("click", salir);

// ===== Listado =====
async function cargar() {
  productos = await api("/api/products?all=1");
  render();
}

function render() {
  const visibles = productos.filter((p) => p.activo).length;
  const agotados = productos.filter((p) => p.stock === 0).length;
  const promedio = productos.length ? productos.reduce((s, p) => s + p.precio, 0) / productos.length : 0;
  $("#stats").innerHTML = `
    <div class="stat"><span>Total</span><strong>${productos.length}</strong></div>
    <div class="stat"><span>Visibles</span><strong>${visibles}</strong></div>
    <div class="stat"><span>Agotados</span><strong class="${agotados ? "warn" : ""}">${agotados}</strong></div>
    <div class="stat"><span>Precio promedio</span><strong>${fmt(Math.round(promedio))}</strong></div>`;

  const q = vista.query.trim().toLowerCase();
  const lista = productos.filter((p) =>
    (vista.filtro === "todos" ||
      (vista.filtro === "ocultos" ? !p.activo : vista.filtro === "agotados" ? p.stock === 0 : p.categoria === vista.filtro)) &&
    (!q || `${p.nombre} ${p.notas}`.toLowerCase().includes(q))
  );

  $("#rows").innerHTML = lista.length
    ? lista.map((p) => `
      <tr class="${p.activo ? "" : "hidden-row"}">
        <td class="td-thumb"><div class="thumb" style="--c:${esc(p.color)}">${
          p.imagen ? `<img src="${esc(p.imagen)}" alt="">` : bottleHTML(p, { label: false })
        }</div></td>
        <td class="td-name"><div class="p-name">${esc(p.nombre)}</div><div class="p-notes">${esc(p.notas)}</div></td>
        <td class="td-cat"><span class="pill">${esc(p.categoria)}</span><span class="ml-inline">${p.ml} ml</span><span class="stock-inline">${stockBadge(p.stock)}</span></td>
        <td class="td-ml">${p.ml} ml</td>
        <td class="td-price"><strong>${fmt(p.precio)}</strong></td>
        <td class="td-stock">${stockBadge(p.stock)}</td>
        <td class="td-status"><span class="status ${p.activo ? "" : "off"}">${p.activo ? "Visible" : "Oculto"}</span></td>
        <td class="td-act"><div class="actions">
          <button class="act" data-edit="${esc(p.id)}">Editar</button>
          <button class="act danger" data-del="${esc(p.id)}">Eliminar</button>
        </div></td>
      </tr>`).join("")
    : `<tr><td colspan="8" class="cart-empty">${productos.length ? "Ningún producto coincide." : "Aún no hay productos."}</td></tr>`;
}

function stockBadge(n) {
  if (n === 0) return `<span class="stock-badge out">Agotado</span>`;
  if (n <= 3) return `<span class="stock-badge low">${n} pzas</span>`;
  return `<span class="stock-badge">${n} pzas</span>`;
}

$("#adminSearch").addEventListener("input", (e) => { vista.query = e.target.value; render(); });
$("#adminFilter").addEventListener("change", (e) => { vista.filtro = e.target.value; render(); });

$("#rows").addEventListener("click", async (e) => {
  const { edit, del } = e.target.dataset;
  if (edit) abrirForm(productos.find((p) => p.id === edit));
  if (del) {
    const p = productos.find((x) => x.id === del);
    if (!confirm(`¿Eliminar "${p.nombre}"? Esta acción no se puede deshacer.\n\nTip: si solo quieres ocultarlo, edítalo y desmarca "Visible".`)) return;
    try {
      await api(`/api/products/${encodeURIComponent(del)}`, { method: "DELETE" });
      await cargar();
    } catch (err) {
      $("#listError").textContent = err.message;
    }
  }
});

// ===== Formulario =====
const form = $("#productForm");

function actualizarPreview() {
  const img = form.imagen.value.trim();
  const p = { id: editandoId || form.nombre.value, nombre: form.nombre.value || "Nuevo perfume", color: form.color.value };
  $("#preview").style.setProperty("--c", form.color.value);
  $("#preview").innerHTML = /^(https:\/\/|\/)\S+$/.test(img)
    ? `<img src="${esc(img)}" alt="">`
    : `<div class="slot">${bottleHTML(p)}</div>`;
}
["input", "change"].forEach((ev) => form.addEventListener(ev, actualizarPreview));

// ===== Subir foto =====
// Se reduce a máx. 1200 px y se convierte a JPG en el navegador antes de subirla.
function aJpg(file, maxLado = 1200) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff"; // fondo blanco para PNG transparentes
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const intentar = (calidad) => {
        const dataUrl = canvas.toDataURL("image/jpeg", calidad);
        const bytes = Math.ceil((dataUrl.length - 23) * 3 / 4);
        if (bytes > 1.8 * 1024 * 1024 && calidad > 0.5) return intentar(calidad - 0.1);
        resolve(dataUrl);
      };
      intentar(0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen")); };
    img.src = url;
  });
}

function estadoImagen() {
  $("#removeImage").hidden = !form.imagen.value;
  $("#uploadText").textContent = form.imagen.value ? "📷 Cambiar foto" : "📷 Subir foto";
}

$("#imageFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    $("#imageStatus").textContent = "Formato no permitido. Usa JPG, PNG o WebP.";
    return;
  }
  $("#saveBtn").disabled = true;
  $("#imageStatus").textContent = "Optimizando y subiendo…";
  try {
    const datos = await aJpg(file);
    const { url } = await api("/api/images", { method: "POST", body: JSON.stringify({ tipo: "image/jpeg", datos }) });
    form.imagen.value = url;
    $("#imageStatus").textContent = "✓ Foto lista. Guarda el producto para aplicarla.";
    actualizarPreview();
    estadoImagen();
  } catch (err) {
    $("#imageStatus").textContent = err.message;
  } finally {
    $("#saveBtn").disabled = false;
  }
});

$("#removeImage").addEventListener("click", () => {
  form.imagen.value = "";
  $("#imageStatus").textContent = "Se usará el frasco ilustrado. Guarda para aplicar.";
  actualizarPreview();
  estadoImagen();
});

function abrirForm(p = null) {
  editandoId = p?.id || null;
  $("#formTitle").textContent = p ? "Editar producto" : "Nuevo producto";
  $("#formError").textContent = "";
  form.reset();
  form.imagen.value = "";
  form.stock.value = 0;
  $("#imageStatus").textContent = "JPG, PNG o WebP. Se optimiza automáticamente.";
  if (p) {
    form.nombre.value = p.nombre;
    form.notas.value = p.notas;
    form.categoria.value = p.categoria;
    form.ml.value = p.ml;
    form.precio.value = (p.precio / 100).toFixed(2);
    form.color.value = p.color;
    form.imagen.value = p.imagen || "";
    form.stock.value = p.stock ?? 0;
    form.activo.checked = p.activo;
  }
  actualizarPreview();
  estadoImagen();
  $("#formDrawer").classList.add("open");
  $("#formDrawer").setAttribute("aria-hidden", "false");
  $("#formOverlay").hidden = false;
  document.body.classList.add("no-scroll");
  // En celular no abrimos el teclado de golpe: tapa la vista previa
  if (window.matchMedia("(hover: hover)").matches) form.nombre.focus();
}

function cerrarForm() {
  $("#formDrawer").classList.remove("open");
  $("#formDrawer").setAttribute("aria-hidden", "true");
  $("#formOverlay").hidden = true;
  document.body.classList.remove("no-scroll");
}

$("#newBtn").addEventListener("click", () => abrirForm());
$("#closeForm").addEventListener("click", cerrarForm);
$("#formOverlay").addEventListener("click", cerrarForm);
document.addEventListener("keydown", (e) => e.key === "Escape" && cerrarForm());

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const datos = {
    nombre: form.nombre.value,
    notas: form.notas.value,
    categoria: form.categoria.value,
    ml: Number(form.ml.value),
    precio: Math.round(Number(form.precio.value) * 100), // a centavos
    color: form.color.value,
    imagen: form.imagen.value || null,
    stock: Number(form.stock.value),
    activo: form.activo.checked,
  };
  $("#saveBtn").disabled = true;
  $("#formError").textContent = "";
  try {
    if (editandoId) {
      await api(`/api/products/${encodeURIComponent(editandoId)}`, { method: "PUT", body: JSON.stringify(datos) });
    } else {
      await api("/api/products", { method: "POST", body: JSON.stringify(datos) });
    }
    cerrarForm();
    await cargar();
  } catch (err) {
    $("#formError").textContent = err.message;
  } finally {
    $("#saveBtn").disabled = false;
  }
});

// ===== Pestañas =====
document.querySelectorAll(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    $("#tabProductos").hidden = t.dataset.tab !== "productos";
    $("#tabPedidos").hidden = t.dataset.tab !== "pedidos";
    if (t.dataset.tab === "pedidos") cargarPedidos();
  })
);

// ===== Pedidos =====
const ESTATUS = ["pendiente", "pagado", "enviado", "entregado", "cancelado"];
let pedidos = [];
const vistaPedidos = { query: "", filtro: "todos" };

async function cargarPedidos() {
  $("#ordersError").textContent = "";
  try {
    pedidos = await api("/api/orders");
    renderPedidos();
  } catch (err) {
    $("#ordersError").textContent = err.message;
  }
}

function renderPedidos() {
  const pendientes = pedidos.filter((p) => p.estatus === "pendiente").length;
  $("#pendBadge").textContent = pendientes;
  $("#pendBadge").hidden = pendientes === 0;

  const q = vistaPedidos.query.trim().toLowerCase();
  const lista = pedidos.filter((p) =>
    (vistaPedidos.filtro === "todos" || p.estatus === vistaPedidos.filtro) &&
    (!q || `${p.folio} ${p.nombre} ${p.email} ${p.telefono}`.toLowerCase().includes(q))
  );

  const fecha = (s) => new Date(s).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
  const money = (c, m) => new Intl.NumberFormat("es-MX", { style: "currency", currency: m }).format(c / 100);

  $("#ordersList").innerHTML = lista.length
    ? lista.map((p) => `
      <details class="order">
        <summary>
          <div class="order-main">
            <strong>${esc(p.folio)}</strong>
            <span class="muted">${fecha(p.creado_en)}</span>
          </div>
          <div class="order-client">${esc(p.nombre)}<br><span class="muted">${esc(p.email)}</span></div>
          <strong class="order-total">${money(p.subtotal, p.moneda)}</strong>
          <span class="estatus e-${esc(p.estatus)}">${esc(p.estatus)}</span>
        </summary>
        <div class="order-body">
          <div>
            <h4>Productos</h4>
            <ul class="order-items">${p.items.map((i) =>
              `<li><span>${i.qty} × ${esc(i.nombre)} <span class="muted">${i.ml} ml</span></span><span>${money(i.precio * i.qty, p.moneda)}</span></li>`
            ).join("")}</ul>
          </div>
          <div>
            <h4>Enviar a</h4>
            <p>${esc(p.nombre)}<br>${esc(p.calle)}<br>Col. ${esc(p.colonia)}, C.P. ${esc(p.cp)}<br>${esc(p.ciudad)}, ${esc(p.estado)}</p>
            ${p.referencias ? `<p class="muted">Ref: ${esc(p.referencias)}</p>` : ""}
            <p><a href="tel:${esc(p.telefono.replace(/[^\d+]/g, ""))}">${esc(p.telefono)}</a> ·
               <a href="mailto:${esc(p.email)}">${esc(p.email)}</a></p>
            <p class="muted small">${p.correo_enviado ? "✓ Correo de confirmación enviado" : "✗ Correo de confirmación no enviado"}</p>
          </div>
          <label class="order-status">Estatus
            <select data-order="${p.id}">
              ${ESTATUS.map((e) => `<option value="${e}" ${e === p.estatus ? "selected" : ""}>${e[0].toUpperCase() + e.slice(1)}</option>`).join("")}
            </select>
          </label>
        </div>
      </details>`).join("")
    : `<p class="cart-empty">${pedidos.length ? "Ningún pedido coincide." : "Aún no hay pedidos."}</p>`;
}

$("#ordersList").addEventListener("change", async (e) => {
  const id = e.target.dataset.order;
  if (!id) return;
  e.target.disabled = true;
  try {
    const actualizado = await api(`/api/orders/${id}`, { method: "PUT", body: JSON.stringify({ estatus: e.target.value }) });
    pedidos = pedidos.map((p) => (p.id === actualizado.id ? actualizado : p));
    const abierto = e.target.closest("details").open;
    renderPedidos();
    if (abierto) document.querySelector(`[data-order="${id}"]`)?.closest("details")?.setAttribute("open", "");
  } catch (err) {
    $("#ordersError").textContent = err.message;
    e.target.disabled = false;
  }
});
$("#reloadOrders").addEventListener("click", cargarPedidos);
$("#orderSearch").addEventListener("input", (e) => { vistaPedidos.query = e.target.value; renderPedidos(); });
$("#orderFilter").addEventListener("change", (e) => { vistaPedidos.filtro = e.target.value; renderPedidos(); });

// Sesión guardada en esta pestaña
if (password) cargar().then(mostrarPanel).catch(() => salir());
