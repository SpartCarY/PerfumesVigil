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
      stock          INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      activo         BOOLEAN NOT NULL DEFAULT TRUE,
      creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
      actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
}

// Imágenes de productos (JPG subidos desde el admin), guardadas en la base.
async function crearTablaImagenes() {
  await db()`
    CREATE TABLE IF NOT EXISTS images (
      id        TEXT PRIMARY KEY,
      tipo      TEXT NOT NULL,
      datos     BYTEA NOT NULL,
      creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
}

async function crearTablaPedidos() {
  const sql = db();
  await sql`
    CREATE TABLE IF NOT EXISTS orders (
      id             SERIAL PRIMARY KEY,
      estatus        TEXT NOT NULL DEFAULT 'pendiente'
                     CHECK (estatus IN ('pendiente', 'pagado', 'enviado', 'entregado', 'cancelado')),
      nombre         TEXT NOT NULL,
      email          TEXT NOT NULL,
      telefono       TEXT NOT NULL,
      calle          TEXT NOT NULL,
      colonia        TEXT NOT NULL,
      ciudad         TEXT NOT NULL,
      estado         TEXT NOT NULL,
      cp             TEXT NOT NULL,
      referencias    TEXT NOT NULL DEFAULT '',
      items          JSONB NOT NULL,
      subtotal       INTEGER NOT NULL,
      moneda         TEXT NOT NULL,
      pago_url       TEXT,
      correo_enviado BOOLEAN NOT NULL DEFAULT FALSE,
      creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
      actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  await sql`CREATE INDEX IF NOT EXISTS orders_email_fecha ON orders (lower(email), creado_en)`;
}

// Prepara la base: crea la tabla de pedidos si falta y, si la tabla de
// productos no existe, la crea y carga el catálogo inicial. Si ya existe no
// toca nada (aunque esté vacía a propósito). Una vez por instancia de la función.
let esquemaListo;
function asegurarEsquema() {
  if (!esquemaListo) {
    esquemaListo = (async () => {
      await crearTablaPedidos();
      await crearTablaImagenes();
      const [{ existe }] = await db()`SELECT to_regclass('public.products') IS NOT NULL AS existe`;
      if (existe) {
        // Migración: tablas creadas antes de existir el stock reciben 10 piezas
        // por producto; los productos nuevos empiezan en 0.
        await db()`ALTER TABLE products ADD COLUMN IF NOT EXISTS stock INTEGER NOT NULL DEFAULT 10 CHECK (stock >= 0)`;
        await db()`ALTER TABLE products ALTER COLUMN stock SET DEFAULT 0`;
        return;
      }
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
    ? sql`SELECT id, nombre, notas, categoria, ml, precio, color, imagen, stock, activo FROM products ORDER BY creado_en`
    : sql`SELECT id, nombre, notas, categoria, ml, precio, color, imagen, stock, activo FROM products WHERE activo ORDER BY creado_en`;
}

async function obtener(id) {
  const [row] = await db()`SELECT id, nombre, notas, categoria, ml, precio, color, imagen, stock, activo FROM products WHERE id = ${id}`;
  return row || null;
}

async function obtenerVarios(ids) {
  return db()`SELECT id, nombre, ml, precio, stock FROM products WHERE id = ANY(${ids}) AND activo`;
}

async function crear(p) {
  const [row] = await db()`
    INSERT INTO products (id, nombre, notas, categoria, ml, precio, color, imagen, stock, activo)
    VALUES (${p.id}, ${p.nombre}, ${p.notas}, ${p.categoria}, ${p.ml}, ${p.precio}, ${p.color}, ${p.imagen}, ${p.stock}, ${p.activo})
    ON CONFLICT (id) DO NOTHING
    RETURNING id, nombre, notas, categoria, ml, precio, color, imagen, stock, activo`;
  return row || null; // null = ya existía
}

async function actualizar(id, p) {
  const [row] = await db()`
    UPDATE products SET
      nombre = ${p.nombre}, notas = ${p.notas}, categoria = ${p.categoria}, ml = ${p.ml},
      precio = ${p.precio}, color = ${p.color}, imagen = ${p.imagen}, stock = ${p.stock}, activo = ${p.activo},
      actualizado_en = now()
    WHERE id = ${id}
    RETURNING id, nombre, notas, categoria, ml, precio, color, imagen, stock, activo`;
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
  const stock = b.stock === undefined || b.stock === null || b.stock === "" ? 0 : Number(b.stock);

  if (!nombre || nombre.length > 80) return { error: "El nombre es obligatorio (máx. 80 caracteres)" };
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) return { error: "El stock debe ser un número entero (0 o más)" };
  if (notas.length > 200) return { error: "Las notas no pueden pasar de 200 caracteres" };
  if (!CATEGORIAS.includes(b.categoria)) return { error: "Categoría inválida" };
  if (!Number.isInteger(ml) || ml < 1 || ml > 1000) return { error: "Mililitros inválidos" };
  if (!Number.isInteger(precio) || precio < 1 || precio > 10_000_000) return { error: "Precio inválido" };
  if (!/^#[0-9a-f]{6}$/i.test(color)) return { error: "Color inválido (usa formato #RRGGBB)" };
  if (imagen && !/^(https:\/\/|\/)[^\s"'<>]+$/.test(imagen)) return { error: "La imagen debe ser una URL https:// o una ruta /img/..." };

  return {
    producto: { nombre, notas, categoria: b.categoria, ml, precio, color, imagen, stock, activo: b.activo !== false },
  };
}

// ===== Stock =====
// Descuenta todas las piezas de un pedido en UNA sola sentencia: o se descuentan
// todas o ninguna. Si dos clientes compran la última pieza a la vez, la regla
// CHECK (stock >= 0) hace fallar a uno de los dos en vez de vender de más.
async function descontarStock(lineas) {
  const ids = lineas.map((l) => l.id);
  const qtys = lineas.map((l) => l.qty);
  try {
    const rows = await db()`
      WITH pedido AS (
        SELECT * FROM unnest(${ids}::text[], ${qtys}::int[]) AS t(id, qty)
      ), alcanza AS (
        SELECT count(*) = ${lineas.length} AS ok
        FROM products p JOIN pedido ON p.id = pedido.id
        WHERE p.activo AND p.stock >= pedido.qty
      )
      UPDATE products p SET stock = p.stock - pedido.qty, actualizado_en = now()
      FROM pedido, alcanza
      WHERE p.id = pedido.id AND alcanza.ok
      RETURNING p.id`;
    return rows.length === lineas.length;
  } catch (e) {
    if (/check|violates/i.test(e.message)) return false; // otro cliente se llevó la última pieza
    throw e;
  }
}

async function reponerStock(lineas) {
  const ids = lineas.map((l) => l.id);
  const qtys = lineas.map((l) => l.qty);
  await db()`
    UPDATE products p SET stock = p.stock + t.qty, actualizado_en = now()
    FROM unnest(${ids}::text[], ${qtys}::int[]) AS t(id, qty)
    WHERE p.id = t.id`;
}

// ===== Imágenes =====
async function guardarImagen(id, tipo, base64) {
  await db()`INSERT INTO images (id, tipo, datos) VALUES (${id}, ${tipo}, decode(${base64}, 'base64'))`;
}

async function obtenerImagen(id) {
  const [row] = await db()`SELECT tipo, encode(datos, 'base64') AS base64 FROM images WHERE id = ${id}`;
  return row || null;
}

async function eliminarImagen(id) {
  await db()`DELETE FROM images WHERE id = ${id}`;
}

function slug(texto) {
  return texto
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    .slice(0, 60);
}

// ===== Pedidos =====
async function crearPedido(p) {
  const [row] = await db()`
    INSERT INTO orders (nombre, email, telefono, calle, colonia, ciudad, estado, cp, referencias, items, subtotal, moneda)
    VALUES (${p.nombre}, ${p.email}, ${p.telefono}, ${p.calle}, ${p.colonia}, ${p.ciudad}, ${p.estado}, ${p.cp},
            ${p.referencias}, ${JSON.stringify(p.items)}::jsonb, ${p.subtotal}, ${p.moneda})
    RETURNING *`;
  return row;
}

async function contarPedidosRecientes(email) {
  const [{ n }] = await db()`
    SELECT count(*)::int AS n FROM orders
    WHERE lower(email) = lower(${email}) AND creado_en > now() - interval '1 hour'`;
  return n;
}

async function guardarPagoUrl(id, url) {
  await db()`UPDATE orders SET pago_url = ${url}, actualizado_en = now() WHERE id = ${id}`;
}

async function marcarCorreoEnviado(id) {
  await db()`UPDATE orders SET correo_enviado = TRUE WHERE id = ${id}`;
}

async function listarPedidos() {
  return db()`SELECT * FROM orders ORDER BY id DESC LIMIT 500`;
}

async function obtenerPedido(id) {
  const [row] = await db()`SELECT * FROM orders WHERE id = ${id}`;
  return row || null;
}

async function actualizarEstatus(id, estatus) {
  const [row] = await db()`
    UPDATE orders SET estatus = ${estatus}, actualizado_en = now() WHERE id = ${id} RETURNING *`;
  return row || null;
}

module.exports = {
  db, crearTabla, crearTablaPedidos, asegurarEsquema, listar, obtener, obtenerVarios, crear, actualizar, eliminar, validar, slug,
  crearPedido, contarPedidosRecientes, guardarPagoUrl, marcarCorreoEnviado, listarPedidos, obtenerPedido, actualizarEstatus,
  descontarStock, reponerStock, guardarImagen, obtenerImagen, eliminarImagen, crearTablaImagenes,
};
