// Contraseña del panel admin y recuperación por correo.
//
// - Al principio la contraseña es la variable ADMIN_PASSWORD.
// - Cuando la cambias desde Admin → Mi cuenta, se guarda cifrada (scrypt) en la
//   tabla settings y desde ese momento ADMIN_PASSWORD ya no se usa.
// - El correo de recuperación se guarda en settings (o se toma de ADMIN_EMAIL).
const crypto = require("crypto");
const db = require("./db");

const CLAVE_PASS = "admin_password";
const CLAVE_EMAIL = "admin_email";
const CLAVE_TOKEN = "admin_reset";
const MIN_LARGO = 8;

// ===== Hash de contraseñas =====
function hashear(pass) {
  const sal = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(pass), sal, 64).toString("hex");
  return `scrypt$${sal}$${hash}`;
}

// Recuerda contraseñas ya verificadas para no recalcular scrypt en cada petición.
// La clave incluye el hash guardado: si la contraseña cambia, el caché ya no aplica.
const verificadas = new Map();
function coincide(pass, guardado) {
  const [tipo, sal, hash] = String(guardado).split("$");
  if (tipo !== "scrypt" || !sal || !hash) return false;
  const llave = crypto.createHash("sha256").update(`${guardado}|${pass}`).digest("hex");
  if (verificadas.has(llave)) return true;
  const calculado = crypto.scryptSync(String(pass), sal, 64);
  const esperado = Buffer.from(hash, "hex");
  const ok = esperado.length === calculado.length && crypto.timingSafeEqual(calculado, esperado);
  if (ok) {
    if (verificadas.size > 50) verificadas.clear();
    verificadas.set(llave, true);
  }
  return ok;
}

function igualSeguro(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

async function passwordCorrecta(pass) {
  if (!pass) return false;
  await db.asegurarEsquema();
  const guardado = await db.obtenerAjuste(CLAVE_PASS);
  if (guardado) return coincide(pass, guardado);
  const env = process.env.ADMIN_PASSWORD;
  return Boolean(env) && igualSeguro(pass, env);
}

// Lee "Authorization: Bearer <contraseña>" y la verifica.
async function esAdmin(event) {
  const header = event.headers?.authorization || event.headers?.Authorization || "";
  const recibido = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    return await passwordCorrecta(recibido);
  } catch (e) {
    console.error("No se pudo verificar la contraseña:", e.message);
    return false;
  }
}

function validarNueva(pass) {
  const p = String(pass || "");
  if (p.length < MIN_LARGO) return `La contraseña debe tener al menos ${MIN_LARGO} caracteres`;
  if (p.length > 200) return "La contraseña es demasiado larga";
  if (!/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(p) || !/\d/.test(p)) return "Usa letras y al menos un número";
  return null;
}

async function cambiarPassword(nueva) {
  await db.guardarAjuste(CLAVE_PASS, hashear(nueva));
  await db.borrarAjuste(CLAVE_TOKEN); // invalida cualquier link de recuperación pendiente
}

// ===== Correo del administrador =====
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;

async function obtenerEmail() {
  return (await db.obtenerAjuste(CLAVE_EMAIL)) || (process.env.ADMIN_EMAIL || "").trim().toLowerCase() || null;
}

async function guardarEmail(email) {
  await db.guardarAjuste(CLAVE_EMAIL, email.trim().toLowerCase());
}

// ===== Recuperación =====
// Se guarda solo el SHA-256 del token, nunca el token en sí.
const MINUTOS_VALIDEZ = 30;
const sha = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

async function crearTokenRecuperacion() {
  const previo = await db.obtenerAjuste(CLAVE_TOKEN);
  if (previo) {
    const creado = Number(previo.split("|")[2] || 0);
    if (Date.now() - creado < 60_000) return null; // máx. un correo por minuto
  }
  const token = crypto.randomBytes(32).toString("hex");
  const expira = Date.now() + MINUTOS_VALIDEZ * 60_000;
  await db.guardarAjuste(CLAVE_TOKEN, `${sha(token)}|${expira}|${Date.now()}`);
  return token;
}

async function tokenValido(token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ""))) return false;
  const guardado = await db.obtenerAjuste(CLAVE_TOKEN);
  if (!guardado) return false;
  const [hash, expira] = guardado.split("|");
  return Date.now() < Number(expira) && igualSeguro(hash, sha(token));
}

module.exports = {
  esAdmin, passwordCorrecta, validarNueva, cambiarPassword,
  obtenerEmail, guardarEmail, emailValido,
  crearTokenRecuperacion, tokenValido, MINUTOS_VALIDEZ,
};
