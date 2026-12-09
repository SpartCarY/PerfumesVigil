// Utilidades compartidas por la tienda y el panel admin.
// ===== Configuración de moneda (debe coincidir con tu cuenta Square) =====
const CURRENCY = "USD";
const LOCALE = "es-US";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const fmt = (cents) =>
  new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY }).format(cents / 100);

// Frasco ilustrado: la forma (4 estilos) se elige según el ID, así cada perfume
// conserva siempre el mismo frasco. Debe ir dentro de un contenedor cuadrado.
function bottleHTML(p, { label = true } = {}) {
  let h = 0;
  for (const ch of String(p.id || p.nombre || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : "#c8b89a";
  return `
    <div class="bottle s${h % 4}" style="--c:${color}" aria-hidden="true">
      <span class="cap"></span><span class="neck"></span>
      <span class="glass">${label ? `<span class="label"><small>VIGIL</small>${esc(p.nombre)}</span>` : ""}</span>
    </div>`;
}
