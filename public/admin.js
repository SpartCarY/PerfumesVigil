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
  const promedio = productos.length ? productos.reduce((s, p) => s + p.precio, 0) / productos.length : 0;
  $("#stats").innerHTML = `
    <div class="stat"><span>Total</span><strong>${productos.length}</strong></div>
    <div class="stat"><span>Visibles</span><strong>${visibles}</strong></div>
    <div class="stat"><span>Ocultos</span><strong>${productos.length - visibles}</strong></div>
    <div class="stat"><span>Precio promedio</span><strong>${fmt(Math.round(promedio))}</strong></div>`;

  const q = vista.query.trim().toLowerCase();
  const lista = productos.filter((p) =>
    (vista.filtro === "todos" || (vista.filtro === "ocultos" ? !p.activo : p.categoria === vista.filtro)) &&
    (!q || `${p.nombre} ${p.notas}`.toLowerCase().includes(q))
  );

  $("#rows").innerHTML = lista.length
    ? lista.map((p) => `
      <tr class="${p.activo ? "" : "hidden-row"}">
        <td class="td-thumb"><div class="thumb" style="--c:${esc(p.color)}">${
          p.imagen ? `<img src="${esc(p.imagen)}" alt="">` : bottleHTML(p, { label: false })
        }</div></td>
        <td class="td-name"><div class="p-name">${esc(p.nombre)}</div><div class="p-notes">${esc(p.notas)}</div></td>
        <td class="td-cat"><span class="pill">${esc(p.categoria)}</span><span class="ml-inline">${p.ml} ml</span></td>
        <td class="td-ml">${p.ml} ml</td>
        <td class="td-price"><strong>${fmt(p.precio)}</strong></td>
        <td class="td-status"><span class="status ${p.activo ? "" : "off"}">${p.activo ? "Visible" : "Oculto"}</span></td>
        <td class="td-act"><div class="actions">
          <button class="act" data-edit="${esc(p.id)}">Editar</button>
          <button class="act danger" data-del="${esc(p.id)}">Eliminar</button>
        </div></td>
      </tr>`).join("")
    : `<tr><td colspan="7" class="cart-empty">${productos.length ? "Ningún producto coincide." : "Aún no hay productos."}</td></tr>`;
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

function abrirForm(p = null) {
  editandoId = p?.id || null;
  $("#formTitle").textContent = p ? "Editar producto" : "Nuevo producto";
  $("#formError").textContent = "";
  form.reset();
  if (p) {
    form.nombre.value = p.nombre;
    form.notas.value = p.notas;
    form.categoria.value = p.categoria;
    form.ml.value = p.ml;
    form.precio.value = (p.precio / 100).toFixed(2);
    form.color.value = p.color;
    form.imagen.value = p.imagen || "";
    form.activo.checked = p.activo;
  }
  actualizarPreview();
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

// Sesión guardada en esta pestaña
if (password) cargar().then(mostrarPanel).catch(() => salir());
