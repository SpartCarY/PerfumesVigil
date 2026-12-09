// Acceso a la base de datos — compartido por todas las funciones.
// En Netlify usa la base nativa (Netlify DB), que crea la variable NETLIFY_DATABASE_URL.
// Fuera de Netlify (por ejemplo tu .env local) acepta DATABASE_URL.
const { neon } = require("@neondatabase/serverless");
const productosIniciales = require("../../../scripts/productos-iniciales.json");

let client;
function db() {
  if (!client) {
    const url = process.env.NETLIFY_DATABASE_URL || process.env.DATABASE_URL;
    if (!url) throw new Error("Falta la variable NETLIFY_DATABASE_URL o DATABASE_URL");
    client = neon(url);
  }
  return client;
}

const CATEGORIAS = ["mujer", "hombre", "unisex"];

async function crearTabla() {
  const sql = db();
  await sql`
    CREATE TABLE IF NOT EXISTS products (
      id             TEXT PRIMARY KEY,
      nombre         TEXT NOT NULL,
      notas          TEXT NOT NULL DEFAULT '',
      categoria      TEXT NOT NULL CHECK (categoria IN ('mujer', 'hombre', 'unisex')),
      ml             INTEGER NOT NULL CHECK (ml > 0),
      precio         INTEGER NOT NULL CHECK (precio > 0),
      color          TEXT NOT NULL DEFAULT '#c8b89a',
      imagen         TEXT,
      activo         BOOLEAN NOT NULL DEFAULT TRUE,
      creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
      actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
}

// Prepara la base la primera vez: si la tabla no existe, la crea y carga el
// catálogo inicial. Si ya existe no toca nada (aunque esté vacía a propósito).
// Se ejecuta una sola vez por instancia de la función.
let esquemaListo;
function asegurarEsquema() {
  if (!esquemaListo) {
    esquemaListo = (async () => {
      const [{ existe }] = await db()`SELECT to_regclass('public.products') IS NOT NULL AS existe`;
      if (existe) return;
      await crearTabla();
      for (const raw of productosIniciales) {
        const { producto, error } = validar(raw);
        if (error) continue;
        producto.id = slug(raw.id || producto.nombre);
        await crear(producto);
      }
      console.log(`Base de datos inicializada con ${productosIniciales.length} productos`);
    })().catch((e) => {
      esquemaListo = null; // reintentar en la siguiente petición
      throw e;
    });
  }
  return esquemaListo;
}


async function listar({ incluirInactivos = false } = {}) {
  const sql = db();
  return incluirInactivos
    ? sql`SELECT id, nombre, notas, categoria, ml, precio, color, imagen, activo FROM products ORDER BY creado_en`
    : sql`SELECT id, nombre, notas, categoria, ml, precio, color, imagen, activo FROM products WHERE activo ORDER BY creado_en`;
}

async function obtener(id) {
  const [row] = await db()`SELECT id, nombre, notas, categoria, ml, precio, color, imagen, activo FROM products WHERE id = ${id}`;
  return row || null;
}

async function obtenerVarios(ids) {
  return db()`SELECT id, nombre, ml, precio FROM products WHERE id = ANY(${ids}) AND activo`;
}

async function crear(p) {
  const [row] = await db()`
    INSERT INTO products (id, nombre, notas, categoria, ml, precio, color, imagen, activo)
    VALUES (${p.id}, ${p.nombre}, ${p.notas}, ${p.categoria}, ${p.ml}, ${p.precio}, ${p.color}, ${p.imagen}, ${p.activo})
    ON CONFLICT (id) DO NOTHING
    RETURNING id, nombre, notas, categoria, ml, precio, color, imagen, activo`;
  return row || null; // null = ya existía
}

async function actualizar(id, p) {
  const [row] = await db()`
    UPDATE products SET
      nombre = ${p.nombre}, notas = ${p.notas}, categoria = ${p.categoria}, ml = ${p.ml},
      precio = ${p.precio}, color = ${p.color}, imagen = ${p.imagen}, activo = ${p.activo},
      actualizado_en = now()
    WHERE id = ${id}
    RETURNING id, nombre, notas, categoria, ml, precio, color, imagen, activo`;
  return row || null;
}

async function eliminar(id) {
  const rows = await db()`DELETE FROM products WHERE id = ${id} RETURNING id`;
  return rows.length > 0;
}

// Valida y normaliza los datos de un producto. Devuelve { producto } o { error }.
function validar(body) {
  const b = body || {};
  const nombre = String(b.nombre || "").trim();
  const notas = String(b.notas || "").trim();
  const ml = Number(b.ml);
  const precio = Number(b.precio);
  const color = String(b.color || "#c8b89a").trim();
  const imagen = b.imagen ? String(b.imagen).trim() : null;

  if (!nombre || nombre.length > 80) return { error: "El nombre es obligatorio (máx. 80 caracteres)" };
  if (notas.length > 200) return { error: "Las notas no pueden pasar de 200 caracteres" };
  if (!CATEGORIAS.includes(b.categoria)) return { error: "Categoría inválida" };
  if (!Number.isInteger(ml) || ml < 1 || ml > 1000) return { error: "Mililitros inválidos" };
  if (!Number.isInteger(precio) || precio < 1 || precio > 10_000_000) return { error: "Precio inválido" };
  if (!/^#[0-9a-f]{6}$/i.test(color)) return { error: "Color inválido (usa formato #RRGGBB)" };
  if (imagen && !/^(https:\/\/|\/)[^\s"'<>]+$/.test(imagen)) return { error: "La imagen debe ser una URL https:// o una ruta /img/..." };

  return {
    producto: { nombre, notas, categoria: b.categoria, ml, precio, color, imagen, activo: b.activo !== false },
  };
}

function slug(texto) {
  return texto
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    .slice(0, 60);
}

module.exports = { db, crearTabla, asegurarEsquema, listar, obtener, obtenerVarios, crear, actualizar, eliminar, validar, slug };
