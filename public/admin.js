// Panel admin. CURRENCY, LOCALE, CATEGORIAS, esc(), fmt() y bottleHTML() vienen de shared.js
const PASS_KEY = "vigil_admin";
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

let password = "";
try { password = sessionStorage.getItem(PASS_KEY) || ""; } catch {}
let productos = [];
let editandoId = null;
const vista = { query: "", filtro: "todos", categoria: "todas" };

function guardarSesion(pass) {
  password = pass;
  try { sessionStorage.setItem(PASS_KEY, pass); } catch {}
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${password}`, ...opts.headers },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !opts.sinSalir) { salir(); throw new Error("Sesión expirada o contraseña incorrecta"); }
  if (!res.ok) throw new Error(data.error || "Error inesperado");
  return data;
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>`;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

// ===== Acceso =====
function mostrarAcceso(cual) {
  for (const id of ["loginForm", "recoverForm", "resetForm"]) $(`#${id}`).hidden = id !== cual;
  $(`#${cual} input`)?.focus();
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pass = $("#password").value;
  const btn = $("#loginBtn");
  $("#loginError").textContent = "";
  btn.disabled = true;
  btn.textContent = "Verificando…";
  try {
    await api("/api/admin/login", { method: "POST", body: JSON.stringify({ password: pass }), sinSalir: true });
    guardarSesion(pass);
    $("#password").value = "";
    await cargar();
    mostrarPanel();
  } catch (err) {
    $("#loginError").textContent = err.message;
    $("#loginForm").classList.remove("shake"); void $("#loginForm").offsetWidth; $("#loginForm").classList.add("shake");
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

$("#forgotLink").addEventListener("click", () => { $("#recoverMsg").innerHTML = ""; mostrarAcceso("recoverForm"); });
$$("[data-back]").forEach((b) => b.addEventListener("click", () => mostrarAcceso("loginForm")));

$("#recoverForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#recoverBtn");
  btn.disabled = true;
  btn.textContent = "Enviando…";
  try {
    const r = await api("/api/admin/recuperar", { method: "POST", body: JSON.stringify({ email: $("#recoverEmail").value }), sinSalir: true });
    $("#recoverMsg").innerHTML = esc(r.mensaje) +
      (r.linkLocal ? `<br><br><strong>Modo local (sin Resend):</strong> <a href="${esc(r.linkLocal)}">abrir el link de recuperación</a>` : "");
  } catch (err) {
    $("#recoverMsg").textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Enviar link";
  }
});

// Link del correo: /admin.html?reset=<token>
const tokenReset = new URLSearchParams(location.search).get("reset");
$("#resetForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nueva = $("#resetPass").value;
  $("#resetError").textContent = "";
  if (nueva !== $("#resetPass2").value) { $("#resetError").textContent = "Las contraseñas no coinciden"; return; }
  const btn = $("#resetBtn");
  btn.disabled = true;
  try {
    await api("/api/admin/restablecer", { method: "POST", body: JSON.stringify({ token: tokenReset, nueva }), sinSalir: true });
    history.replaceState(null, "", "/admin.html");
    mostrarAcceso("loginForm");
    $("#loginError").innerHTML = `<span class="ok-inline">✓ Contraseña guardada. Ya puedes entrar con la nueva.</span>`;
  } catch (err) {
    $("#resetError").textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// Mostrar / ocultar contraseñas
$$("[data-eye]").forEach((b) => b.addEventListener("click", () => {
  const input = document.getElementById(b.dataset.eye);
  const ver = input.type === "password";
  input.type = ver ? "text" : "password";
  b.textContent = ver ? "Ocultar" : "Ver";
}));

// Medidor de seguridad de la contraseña
function fuerza(p) {
  let n = 0;
  if (p.length >= 8) n++;
  if (p.length >= 12) n++;
  if (/[a-záéíóúñ]/.test(p) && /[A-ZÁÉÍÓÚÑ]/.test(p)) n++;
  if (/\d/.test(p)) n++;
  if (/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/.test(p)) n++;
  return Math.min(4, n);
}
$$(".strength").forEach((m) => {
  const input = document.getElementById(m.dataset.for);
  const nombres = ["", "Débil", "Regular", "Buena", "Excelente"];
  input.addEventListener("input", () => {
    const n = input.value ? Math.max(1, fuerza(input.value)) : 0;
    m.dataset.level = n;
    m.dataset.label = nombres[n];
  });
});

function mostrarPanel() {
  $("#loginView").hidden = true;
  $("#adminView").hidden = false;
  $("#logoutBtn").hidden = false;
  cargarPedidos(); // para el contador de pendientes en la pestaña
  cargarCuenta();
}

function salir() {
  password = "";
  try { sessionStorage.removeItem(PASS_KEY); } catch {}
  $("#loginView").hidden = false;
  $("#adminView").hidden = true;
  $("#logoutBtn").hidden = true;
  mostrarAcceso("loginForm");
}
$("#logoutBtn").addEventListener("click", salir);

// ===== Mercancía =====
async function cargar() {
  productos = await api("/api/products?all=1");
  render();
}

function stockBadge(n) {
  if (n === 0) return `<span class="stock-badge out">Agotado</span>`;
  if (n <= 3) return `<span class="stock-badge low">${n} pzas</span>`;
  return `<span class="stock-badge">${n} pzas</span>`;
}

function filaHTML(p) {
  return `
    <tr class="${p.activo ? "" : "hidden-row"}">
      <td class="td-thumb"><div class="thumb" style="--c:${esc(colorValido(p.color))}">${
        p.imagen ? `<img src="${esc(p.imagen)}" alt="">` : bottleHTML(p, { label: false })
      }</div></td>
      <td class="td-name"><div class="p-name">${esc(p.nombre)}</div><div class="p-notes">${esc(p.notas)}</div></td>
      <td class="td-cat"><span class="pill">${p.ml} ml</span><span class="stock-inline">${stockBadge(p.stock)}</span></td>
      <td class="td-price"><strong>${fmt(p.precio)}</strong></td>
      <td class="td-stock">
        <div class="quick-stock">
          <button class="qs" data-qs="-1" data-id="${esc(p.id)}" aria-label="Quitar una pieza" ${p.stock <= 0 ? "disabled" : ""}>−</button>
          ${stockBadge(p.stock)}
          <button class="qs" data-qs="1" data-id="${esc(p.id)}" aria-label="Agregar una pieza">+</button>
        </div>
      </td>
      <td class="td-status"><span class="status ${p.activo ? "" : "off"}">${p.activo ? "Visible" : "Oculto"}</span></td>
      <td class="td-act"><div class="actions">
        <button class="act" data-edit="${esc(p.id)}">Editar</button>
        <button class="act danger" data-del="${esc(p.id)}">Eliminar</button>
      </div></td>
    </tr>`;
}

function render() {
  const visibles = productos.filter((p) => p.activo).length;
  const agotados = productos.filter((p) => p.stock === 0).length;
  const piezas = productos.reduce((s, p) => s + (p.stock || 0), 0);
  $("#stats").innerHTML = `
    <div class="stat"><span>Productos</span><strong>${productos.length}</strong></div>
    <div class="stat"><span>Visibles</span><strong>${visibles}</strong></div>
    <div class="stat"><span>Piezas en stock</span><strong>${piezas}</strong></div>
    <div class="stat"><span>Agotados</span><strong class="${agotados ? "warn" : ""}">${agotados}</strong></div>`;

  $("#catSeg").innerHTML = [{ id: "todas", nombre: "Todas" }, ...CATEGORIAS].map((c) => {
    const n = c.id === "todas" ? productos.length : productos.filter((p) => p.categoria === c.id).length;
    return `<button class="seg-btn ${vista.categoria === c.id ? "active" : ""}" data-cat="${c.id}" role="tab">${esc(c.nombre)} <span>${n}</span></button>`;
  }).join("");

  const q = vista.query.trim().toLowerCase();
  const pasa = (p) =>
    (vista.filtro === "todos" ||
      (vista.filtro === "visibles" && p.activo) ||
      (vista.filtro === "ocultos" && !p.activo) ||
      (vista.filtro === "agotados" && p.stock === 0) ||
      (vista.filtro === "pocos" && p.stock > 0 && p.stock <= 3)) &&
    (!q || `${p.nombre} ${p.notas} ${p.descripcion || ""}`.toLowerCase().includes(q));

  const grupos = CATEGORIAS.filter((c) => vista.categoria === "todas" || vista.categoria === c.id);
  $("#groups").innerHTML = grupos.map((c) => {
    const todos = productos.filter((p) => p.categoria === c.id);
    const lista = todos.filter(pasa);
    return `
      <section class="group g-${c.id}">
        <header class="group-head">
          <div>
            <h2>${esc(c.nombre)}</h2>
            <p class="muted">${todos.length} ${todos.length === 1 ? "producto" : "productos"} · ${todos.reduce((s, p) => s + (p.stock || 0), 0)} piezas</p>
          </div>
          <button class="btn btn-small" data-new="${c.id}">+ Añadir a ${esc(c.nombre)}</button>
        </header>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th></th><th>Producto</th><th>Tamaño</th><th>Precio</th><th>Stock</th><th>Estado</th><th></th></tr></thead>
            <tbody>${lista.length
              ? lista.map(filaHTML).join("")
              : `<tr><td colspan="7" class="cart-empty">${todos.length ? "Ningún producto coincide con el filtro." : `Aún no hay productos en ${esc(c.nombre)}.`}</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>`;
  }).join("");
}

$("#adminSearch").addEventListener("input", (e) => { vista.query = e.target.value; render(); });
$("#adminFilter").addEventListener("change", (e) => { vista.filtro = e.target.value; render(); });
$("#catSeg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-cat]");
  if (b) { vista.categoria = b.dataset.cat; render(); }
});

$("#groups").addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  const { edit, del, qs, id } = t.dataset;
  if (t.dataset.new) return abrirForm(null, t.dataset.new);
  if (edit) abrirForm(productos.find((p) => p.id === edit));
  if (qs) return cambiarStock(id, Number(qs), t);
  if (del) {
    const p = productos.find((x) => x.id === del);
    if (!confirm(`¿Eliminar "${p.nombre}"? Esta acción no se puede deshacer.\n\nTip: si solo quieres ocultarlo, edítalo y desmarca "Visible".`)) return;
    try {
      await api(`/api/products/${encodeURIComponent(del)}`, { method: "DELETE" });
      await cargar();
      toast(`${p.nombre} se eliminó`);
    } catch (err) {
      $("#listError").textContent = err.message;
    }
  }
});

// Ajuste rápido de stock (+/−) sin abrir el formulario
async function cambiarStock(id, delta, boton) {
  const p = productos.find((x) => x.id === id);
  if (!p) return;
  const nuevo = Math.max(0, (p.stock || 0) + delta);
  boton.disabled = true;
  try {
    const actualizado = await api(`/api/products/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ ...p, stock: nuevo }),
    });
    productos = productos.map((x) => (x.id === id ? actualizado : x));
    render();
  } catch (err) {
    $("#listError").textContent = err.message;
    boton.disabled = false;
  }
}

// ===== Formulario de producto =====
const form = $("#productForm");

function actualizarPreview() {
  const img = form.imagen.value.trim();
  const p = { id: editandoId || form.nombre.value, nombre: form.nombre.value || "Nuevo perfume", color: form.color.value, categoria: form.categoria.value };
  $("#preview").style.setProperty("--c", form.color.value);
  $("#preview").innerHTML = /^(https:\/\/|\/)\S+$/.test(img)
    ? `<img src="${esc(img)}" alt="">`
    : `<div class="slot">${bottleHTML(p)}</div>`;
  $("#descCount").textContent = `${form.descripcion.value.length}/1200`;
}
["input", "change"].forEach((ev) => form.addEventListener(ev, actualizarPreview));

form.addEventListener("click", (e) => {
  const b = e.target.closest("[data-step]");
  if (!b) return;
  form.stock.value = Math.max(0, (Number(form.stock.value) || 0) + Number(b.dataset.step));
});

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

function abrirForm(p = null, categoria = null) {
  editandoId = p?.id || null;
  const cat = p?.categoria || categoria || (vista.categoria !== "todas" ? vista.categoria : "mujer");
  $("#formTitle").textContent = p ? "Editar producto" : `Nuevo en ${nombreCategoria(cat)}`;
  $("#formError").textContent = "";
  form.reset();
  form.imagen.value = "";
  form.stock.value = 0;
  form.categoria.value = cat;
  $("#imageStatus").textContent = "JPG, PNG o WebP. Se optimiza automáticamente.";
  if (p) {
    form.nombre.value = p.nombre;
    form.notas.value = p.notas;
    form.descripcion.value = p.descripcion || "";
    form.ml.value = p.ml;
    form.precio.value = (p.precio / 100).toFixed(2);
    form.color.value = colorValido(p.color);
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
    descripcion: form.descripcion.value,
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
    toast(`${datos.nombre} se guardó en ${nombreCategoria(datos.categoria)}`);
  } catch (err) {
    $("#formError").textContent = err.message;
  } finally {
    $("#saveBtn").disabled = false;
  }
});

// ===== Pestañas =====
$$(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    $$(".tab").forEach((x) => x.classList.toggle("active", x === t));
    $("#tabProductos").hidden = t.dataset.tab !== "productos";
    $("#tabPedidos").hidden = t.dataset.tab !== "pedidos";
    $("#tabCuenta").hidden = t.dataset.tab !== "cuenta";
    if (t.dataset.tab === "pedidos") cargarPedidos();
    if (t.dataset.tab === "cuenta") cargarCuenta();
  })
);

// ===== Mi cuenta =====
async function cargarCuenta() {
  try {
    const c = await api("/api/admin/cuenta");
    $("#currentEmail").innerHTML = c.email
      ? `<span>Correo actual</span><strong>${esc(c.email)}</strong>`
      : `<span>Correo actual</span><strong class="warn">Sin correo registrado</strong>`;
    const avisos = [];
    if (!c.email) avisos.push("Registra un correo: sin él no podrás recuperar el acceso si olvidas la contraseña.");
    if (c.desdeEnv) avisos.push("Estás usando la contraseña inicial (la variable <code>ADMIN_PASSWORD</code>). Cuando la cambies aquí, se guardará cifrada y esa variable dejará de usarse.");
    $("#envNotice").innerHTML = avisos.map((a) => `<p>${a}</p>`).join("");
    $("#envNotice").hidden = avisos.length === 0;
    $("#accountDot").hidden = Boolean(c.email);
  } catch {}
}

$("#emailForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#emailError").textContent = "";
  $("#emailOk").textContent = "";
  const btn = $("#emailBtn");
  btn.disabled = true;
  try {
    const r = await api("/api/admin/email", { method: "PUT", body: JSON.stringify({ email: $("#newEmail").value, password: $("#emailPass").value }) });
    $("#emailForm").reset();
    $("#emailOk").textContent = `✓ Listo. Los links de recuperación llegarán a ${r.email}`;
    cargarCuenta();
  } catch (err) {
    $("#emailError").textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

$("#passForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#passError").textContent = "";
  $("#passOk").textContent = "";
  const actual = $("#passActual").value;
  const nueva = $("#passNueva").value;
  if (nueva !== $("#passNueva2").value) { $("#passError").textContent = "Las contraseñas nuevas no coinciden"; return; }
  const btn = $("#passBtn");
  btn.disabled = true;
  try {
    await api("/api/admin/password", { method: "PUT", body: JSON.stringify({ actual, nueva }) });
    guardarSesion(nueva); // sigue con la sesión abierta usando la nueva
    $("#passForm").reset();
    $$(".strength").forEach((m) => { m.dataset.level = 0; m.dataset.label = ""; });
    $("#passOk").textContent = "✓ Contraseña cambiada. Úsala la próxima vez que entres.";
    cargarCuenta();
  } catch (err) {
    $("#passError").textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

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
          <strong class="order-total">${money(p.subtotal + (p.envio_costo || 0), p.moneda)}</strong>
          <span class="estatus e-${esc(p.estatus)}">${esc(p.estatus)}</span>
        </summary>
        <div class="order-body">
          <div>
            <h4>Productos</h4>
            <ul class="order-items">${p.items.map((i) =>
              `<li><span>${i.qty} × ${esc(i.nombre)} <span class="muted">${i.ml} ml</span></span><span>${money(i.precio * i.qty, p.moneda)}</span></li>`
            ).join("")}</ul>
            <ul class="order-items order-sums">
              <li><span>Subtotal</span><span>${money(p.subtotal, p.moneda)}</span></li>
              <li><span>Envío${p.envio_servicio ? ` <span class="muted">${esc([p.envio_proveedor, p.envio_servicio].filter(Boolean).join(" "))}</span>` : ""}</span>
                  <span>${p.envio_costo > 0 ? money(p.envio_costo, p.moneda) : "—"}</span></li>
              <li><strong>Total</strong><strong>${money(p.subtotal + (p.envio_costo || 0), p.moneda)}</strong></li>
            </ul>
          </div>
          <div>
            <h4>Enviar a</h4>
            <p>${esc(p.nombre)}<br>${esc(p.calle)}<br>Col. ${esc(p.colonia)}, C.P. ${esc(p.cp)}<br>${esc(p.ciudad)}, ${esc(p.estado)}</p>
            ${p.referencias ? `<p class="muted">Ref: ${esc(p.referencias)}</p>` : ""}
            <p><a href="tel:${esc(p.telefono.replace(/[^\d+]/g, ""))}">${esc(p.telefono)}</a> ·
               <a href="mailto:${esc(p.email)}">${esc(p.email)}</a></p>
            <p class="muted small">${p.correo_enviado ? "✓ Correo de confirmación enviado" : "✗ Correo de confirmación no enviado"}</p>
            ${htmlGuia(p)}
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

// Guía de envío (Shippo)
function htmlGuia(p) {
  if (p.rastreo) {
    return `
      <div class="ship">
        <h4>Guía de envío</h4>
        <p>Rastreo: ${p.rastreo_url ? `<a href="${esc(p.rastreo_url)}" target="_blank" rel="noopener">${esc(p.rastreo)}</a>` : esc(p.rastreo)}</p>
        ${p.guia_url ? `<p><a class="act" href="${esc(p.guia_url)}" target="_blank" rel="noopener">📄 Descargar guía (PDF)</a></p>` : ""}
      </div>`;
  }
  if (!p.shippo || p.estatus === "cancelado") return "";
  const elegida = [p.envio_proveedor, p.envio_servicio].filter(Boolean).join(" ");
  return `
    <div class="ship" data-ship="${p.id}">
      <h4>Guía de envío</h4>
      <p class="ship-actions">
        ${p.envio_rate ? `<button type="button" class="act" data-guia="${p.id}">Comprar guía · ${esc(elegida)}</button>` : ""}
        <button type="button" class="act" data-tarifas="${p.id}">${p.envio_rate ? "Otras tarifas" : "Cotizar guía"}</button>
      </p>
      <div class="ship-rates"></div>
      <p class="error ship-error"></p>
    </div>`;
}

function reemplazarPedido(actualizado) {
  pedidos = pedidos.map((p) => (p.id === actualizado.id ? actualizado : p));
  renderPedidos();
  document.querySelector(`[data-order="${actualizado.id}"]`)?.closest("details")?.setAttribute("open", "");
}

async function mostrarTarifas(id, caja) {
  const lista = caja.querySelector(".ship-rates");
  caja.querySelector(".ship-error").textContent = "";
  lista.innerHTML = `<p class="muted small">Cotizando en Shippo…</p>`;
  try {
    const tarifas = await api(`/api/orders/${id}/tarifas`);
    const p = pedidos.find((x) => x.id === Number(id));
    lista.innerHTML = tarifas.length
      ? tarifas.map((t) => `
          <button type="button" class="ship-rate${t.elegida ? " chosen" : ""}" data-comprar="${esc(t.rate)}" data-id="${id}">
            <span><strong>${esc(t.proveedor)}</strong> ${esc(t.servicio)}${t.dias != null ? ` <span class="muted">· ${t.dias} d</span>` : ""}
            ${t.elegida ? `<span class="muted"> · la que eligió el cliente</span>` : ""}</span>
            <span>${new Intl.NumberFormat("es-MX", { style: "currency", currency: p.moneda }).format(t.monto / 100)}</span>
          </button>`).join("")
      : `<p class="muted small">Shippo no devolvió tarifas para esta dirección.</p>`;
  } catch (err) {
    lista.innerHTML = "";
    caja.querySelector(".ship-error").textContent = err.message;
  }
}

async function comprarGuia(id, rate, caja, boton) {
  const p = pedidos.find((x) => x.id === Number(id));
  if (p.estatus === "pendiente" && !confirm(`El pedido ${p.folio} sigue como "pendiente" (sin pago confirmado). ¿Comprar la guía de todos modos?`)) return;
  const texto = boton.innerHTML;
  caja.querySelectorAll("button").forEach((b) => (b.disabled = true));
  boton.textContent = "Comprando guía…";
  caja.querySelector(".ship-error").textContent = "";
  try {
    const actualizado = await api(`/api/orders/${id}/guia`, { method: "POST", body: JSON.stringify(rate ? { rate } : {}) });
    reemplazarPedido(actualizado);
    toast(`Guía creada: ${actualizado.rastreo}`);
  } catch (err) {
    caja.querySelectorAll("button").forEach((b) => (b.disabled = false));
    boton.innerHTML = texto;
    caja.querySelector(".ship-error").textContent = err.message;
    if (!rate) mostrarTarifas(id, caja); // la tarifa original pudo expirar: muestra tarifas nuevas
  }
}

$("#ordersList").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const caja = b.closest(".ship");
  if (!caja) return;
  if (b.dataset.tarifas) mostrarTarifas(b.dataset.tarifas, caja);
  else if (b.dataset.guia) comprarGuia(b.dataset.guia, null, caja, b);
  else if (b.dataset.comprar) comprarGuia(b.dataset.id, b.dataset.comprar, caja, b);
});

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
    cargar().catch(() => {}); // el stock cambia al cancelar / reactivar
  } catch (err) {
    $("#ordersError").textContent = err.message;
    e.target.disabled = false;
  }
});
$("#reloadOrders").addEventListener("click", cargarPedidos);
$("#orderSearch").addEventListener("input", (e) => { vistaPedidos.query = e.target.value; renderPedidos(); });
$("#orderFilter").addEventListener("change", (e) => { vistaPedidos.filtro = e.target.value; renderPedidos(); });

// ===== Arranque =====
if (tokenReset) {
  mostrarAcceso("resetForm");
} else if (password) {
  cargar().then(mostrarPanel).catch(() => salir());
}
