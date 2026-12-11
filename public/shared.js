// Utilidades compartidas por la tienda, el checkout y el panel admin.
// ===== Configuración de moneda (debe coincidir con tu cuenta Square) =====
const CURRENCY = "USD";
const LOCALE = "es-US";

// ===== Colecciones =====
// El id va sin acentos (así se guarda en la base); "nombre" es lo que se muestra.
const CATEGORIAS = [
  { id: "mujer", nombre: "Mujer", titulo: "Para Ella", lema: "Florales, empolvadas y gourmand. Fragancias que se recuerdan." },
  { id: "hombre", nombre: "Hombre", titulo: "Para Él", lema: "Maderas, especias y cuero para una presencia inolvidable." },
  { id: "nino", nombre: "Niño", titulo: "Pequeños", lema: "Aromas suaves y alegres, creados para los más pequeños." },
  { id: "unisex", nombre: "Unisex", titulo: "Sin Etiquetas", lema: "Fragancias que pertenecen a quien las lleva." },
];
const nombreCategoria = (id) => CATEGORIAS.find((c) => c.id === id)?.nombre || id;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const fmt = (cents) =>
  new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY }).format(cents / 100);

const colorValido = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#c8a27a");

// Frasco ilustrado (se usa mientras no subas la foto del producto).
// La forma se elige según el ID, así cada perfume conserva siempre el mismo frasco;
// los de niño usan un frasco redondito propio. Debe ir dentro de un contenedor.
function bottleHTML(p, { label = true } = {}) {
  let h = 0;
  for (const ch of String(p.id || p.nombre || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const forma = p.categoria === "nino" ? 4 : h % 4;
  return `
    <div class="bottle s${forma}" style="--c:${colorValido(p.color)}" aria-hidden="true">
      <span class="cap"></span><span class="neck"></span>
      <span class="glass">
        <span class="liquid"></span>
        <span class="shine"></span>
        ${label ? `<span class="label"><small>VIGIL</small>${esc(p.nombre)}</span>` : ""}
      </span>
    </div>`;
}

// Foto del producto, o el frasco ilustrado si no tiene.
function mediaHTML(p, opciones) {
  return p.imagen ? `<img src="${esc(p.imagen)}" alt="${esc(p.nombre)}" loading="lazy">` : bottleHTML(p, opciones);
}
