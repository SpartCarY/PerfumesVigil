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

// "nino" se muestra como "Niño" en la tienda (el id va sin ñ para URLs y SQL)
const CATEGORIAS = ["mujer", "hombre", "nino", "unisex"];

async function crearTabla() {
  const sql = db();
  await sql`
    CREATE TABLE IF NOT EXISTS products (
      id             TEXT PRIMARY KEY,
      nombre         TEXT NOT NULL,
      notas          TEXT NOT NULL DEFAULT '',
      descripcion    TEXT NOT NULL DEFAULT '',
      categoria      TEXT NOT NULL CONSTRAINT products_categoria_check CHECK (categoria IN ('mujer', 'hombre', 'nino', 'unisex')),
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
  // Envío con Shippo: lo que eligió el cliente y la guía que compras desde el admin
  await sql`
    ALTER TABLE orders
      ADD COLUMN IF NOT EXISTS envio_costo     INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS envio_proveedor TEXT,
      ADD COLUMN IF NOT EXISTS envio_servicio  TEXT,
      ADD COLUMN IF NOT EXISTS envio_token     TEXT,
      ADD COLUMN IF NOT EXISTS envio_rate      TEXT,
      ADD COLUMN IF NOT EXISTS guia_url        TEXT,
      ADD COLUMN IF NOT EXISTS rastreo         TEXT,
      ADD COLUMN IF NOT EXISTS rastreo_url     TEXT`;
}

// Ajustes de la tienda (contraseña de admin, correo de recuperación, etc.)
async function crearTablaAjustes() {
  await db()`
    CREATE TABLE IF NOT EXISTS settings (
      clave          TEXT PRIMARY KEY,
      valor          TEXT NOT NULL,
      actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
}

async function obtenerAjuste(clave) {
  const [row] = await db()`SELECT valor FROM settings WHERE clave = ${clave}`;
  return row ? row.valor : null;
}

async function guardarAjuste(clave, valor) {
  await db()`
    INSERT INTO settings (clave, valor) VALUES (${clave}, ${valor})
    ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`;
}

async function borrarAjuste(clave) {
  await db()`DELETE FROM settings WHERE clave = ${clave}`;
}

// Prepara la base: crea las tablas que falten y, si la tabla de productos no
// existe, la crea y carga el catálogo inicial. Si ya existe solo aplica las
// migraciones (categoría Niño, descripción). Una vez por instancia de la función.
let esquemaListo;
function asegurarEsquema() {
  if (!esquemaListo) {
    esquemaListo = (async () => {
      await crearTablaPedidos();
      await crearTablaImagenes();
      await crearTablaAjustes();
      const [{ existe }] = await db()`SELECT to_regclass('public.products') IS NOT NULL AS existe`;
      if (existe) {
        await migrarProductos();
      } else {
        await crearTabla();
        for (const raw of productosIniciales) await insertarInicial(raw);
        await guardarAjuste("catalogo_v2", "1");
        console.log(`Base de datos inicializada con ${productosIniciales.length} productos`);
      }
    })().catch((e) => {
      esquemaListo = null; // reintentar en la siguiente petición
      throw e;
    });
  }
  return esquemaListo;
}

async function insertarInicial(raw) {
  const { producto, error } = validar(raw);
  if (error) return;
  producto.id = slug(raw.id || producto.nombre);
  await crear(producto);
}

async function migrarProductos() {
  const sql = db();
  // Stock (tablas anteriores al stock reciben 10 piezas por producto)
  await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS stock INTEGER NOT NULL DEFAULT 10 CHECK (stock >= 0)`;
  await sql`ALTER TABLE products ALTER COLUMN stock SET DEFAULT 0`;
  // Descripción larga para la ficha del producto
  await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS descripcion TEXT NOT NULL DEFAULT ''`;
  // Categoría "nino": reemplaza la regla CHECK vieja solo si todavía no la incluye
  const reglas = await sql`
    SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE conrelid = 'products'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%categoria%'`;
  if (!reglas.some((r) => r.def.includes("nino"))) {
    for (const r of reglas) await sql.query(`ALTER TABLE products DROP CONSTRAINT "${r.conname.replace(/"/g, "")}"`);
    await sql`ALTER TABLE products ADD CONSTRAINT products_categoria_check CHECK (categoria IN ('mujer', 'hombre', 'nino', 'unisex'))`;
  }
  // Una sola vez: agrega los perfumes de niño de ejemplo y las descripciones
  // de los perfumes iniciales (sin tocar lo que ya hayas editado).
  if (!(await obtenerAjuste("catalogo_v2"))) {
    for (const raw of productosIniciales.filter((p) => p.categoria === "nino")) await insertarInicial(raw);
    for (const raw of productosIniciales) {
      if (raw.descripcion) await sql`UPDATE products SET descripcion = ${raw.descripcion} WHERE id = ${raw.id} AND descripcion = ''`;
    }
    await guardarAjuste("catalogo_v2", "1");
  }
}


async function listar({ incluirInactivos = false } = {}) {
  const sql = db();
  return incluirInactivos
    ? sql`SELECT id, nombre, notas, descripcion, categoria, ml, precio, color, imagen, stock, activo FROM products ORDER BY creado_en`
    : sql`SELECT id, nombre, notas, descripcion, categoria, ml, precio, color, imagen, stock, activo FROM products WHERE activo ORDER BY creado_en`;
}

async function obtener(id) {
  const [row] = await db()`SELECT id, nombre, notas, descripcion, categoria, ml, precio, color, imagen, stock, activo FROM products WHERE id = ${id}`;
  return row || null;
}

async function obtenerVarios(ids) {
  return db()`SELECT id, nombre, ml, precio, stock FROM products WHERE id = ANY(${ids}) AND activo`;
}

async function crear(p) {
  const [row] = await db()`
    INSERT INTO products (id, nombre, notas, descripcion, categoria, ml, precio, color, imagen, stock, activo)
    VALUES (${p.id}, ${p.nombre}, ${p.notas}, ${p.descripcion ?? ''}, ${p.categoria}, ${p.ml}, ${p.precio}, ${p.color}, ${p.imagen}, ${p.stock}, ${p.activo})
    ON CONFLICT (id) DO NOTHING
    RETURNING id, nombre, notas, descripcion, categoria, ml, precio, color, imagen, stock, activo`;
  return row || null; // null = ya existía
}

async function actualizar(id, p) {
  const [row] = await db()`
    UPDATE products SET
      nombre = ${p.nombre}, notas = ${p.notas}, descripcion = ${p.descripcion}, categoria = ${p.categoria}, ml = ${p.ml},
      precio = ${p.precio}, color = ${p.color}, imagen = ${p.imagen}, stock = ${p.stock}, activo = ${p.activo},
      actualizado_en = now()
    WHERE id = ${id}
    RETURNING id, nombre, notas, descripcion, categoria, ml, precio, color, imagen, stock, activo`;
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
  const descripcion = String(b.descripcion || "").trim();
  const ml = Number(b.ml);
  const precio = Number(b.precio);
  const color = String(b.color || "#c8b89a").trim();
  const imagen = b.imagen ? String(b.imagen).trim() : null;
  const stock = b.stock === undefined || b.stock === null || b.stock === "" ? 0 : Number(b.stock);

  if (!nombre || nombre.length > 80) return { error: "El nombre es obligatorio (máx. 80 caracteres)" };
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) return { error: "El stock debe ser un número entero (0 o más)" };
  if (notas.length > 200) return { error: "Las notas no pueden pasar de 200 caracteres" };
  if (descripcion.length > 1200) return { error: "La descripción no puede pasar de 1200 caracteres" };
  if (!CATEGORIAS.includes(b.categoria)) return { error: "Categoría inválida" };
  if (!Number.isInteger(ml) || ml < 1 || ml > 1000) return { error: "Mililitros inválidos" };
  if (!Number.isInteger(precio) || precio < 1 || precio > 10_000_000) return { error: "Precio inválido" };
  if (!/^#[0-9a-f]{6}$/i.test(color)) return { error: "Color inválido (usa formato #RRGGBB)" };
  if (imagen && !/^(https:\/\/|\/)[^\s"'<>]+$/.test(imagen)) return { error: "La imagen debe ser una URL https:// o una ruta /img/..." };

  return {
    producto: { nombre, notas, descripcion, categoria: b.categoria, ml, precio, color, imagen, stock, activo: b.activo !== false },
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
    INSERT INTO orders (nombre, email, telefono, calle, colonia, ciudad, estado, cp, referencias, items, subtotal, moneda,
                        envio_costo, envio_proveedor, envio_servicio, envio_token, envio_rate)
    VALUES (${p.nombre}, ${p.email}, ${p.telefono}, ${p.calle}, ${p.colonia}, ${p.ciudad}, ${p.estado}, ${p.cp},
            ${p.referencias}, ${JSON.stringify(p.items)}::jsonb, ${p.subtotal}, ${p.moneda},
            ${p.envio_costo ?? 0}, ${p.envio_proveedor ?? null}, ${p.envio_servicio ?? null}, ${p.envio_token ?? null}, ${p.envio_rate ?? null})
    RETURNING *`;
  return row;
}

// Guarda la guía comprada en Shippo y marca el pedido como enviado (si no estaba entregado o cancelado).
async function guardarGuia(id, g) {
  const [row] = await db()`
    UPDATE orders SET
      guia_url = ${g.guia_url}, rastreo = ${g.rastreo}, rastreo_url = ${g.rastreo_url}, envio_rate = ${g.envio_rate},
      estatus = CASE WHEN estatus IN ('pendiente', 'pagado') THEN 'enviado' ELSE estatus END,
      actualizado_en = now()
    WHERE id = ${id} RETURNING *`;
  return row || null;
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
  CATEGORIAS, obtenerAjuste, guardarAjuste, borrarAjuste, crearTablaAjustes,
  db, crearTabla, crearTablaPedidos, asegurarEsquema, listar, obtener, obtenerVarios, crear, actualizar, eliminar, validar, slug,
  crearPedido, contarPedidosRecientes, guardarPagoUrl, marcarCorreoEnviado, listarPedidos, obtenerPedido, actualizarEstatus, guardarGuia,
  descontarStock, reponerStock, guardarImagen, obtenerImagen, eliminarImagen, crearTablaImagenes,
};
