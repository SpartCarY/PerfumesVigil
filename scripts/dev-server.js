// Servidor local para probar la tienda sin Netlify CLI.
//   npm run local   →  http://localhost:8888
//
// - Sirve public/ y ejecuta las funciones reales de netlify/functions (/api/*).
// - Si .env tiene NETLIFY_DATABASE_URL o DATABASE_URL, usa esa base real.
// - Si no, guarda los productos en .data/productos.json (solo para pruebas locales).
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT) || 8888;

if (fs.existsSync(path.join(ROOT, ".env"))) process.loadEnvFile(path.join(ROOT, ".env"));
if (!process.env.ADMIN_PASSWORD) process.env.ADMIN_PASSWORD = "admin123";
process.env.SITE_URL = process.env.SITE_URL || `http://localhost:${PORT}`;
process.env.VIGIL_LOCAL = "1"; // permite ver el link de recuperación en pantalla (solo local)

const urlDb = process.env.NETLIFY_DATABASE_URL || process.env.DATABASE_URL || "";
const usaNeon = /^postgres(ql)?:\/\//.test(urlDb);
if (!usaNeon) {
  if (urlDb) console.warn("  ⚠ DATABASE_URL en .env no parece una cadena de Neon válida (postgresql://...). Usando archivo local.");
  delete process.env.DATABASE_URL;
  delete process.env.NETLIFY_DATABASE_URL;
  instalarBaseLocal();
}

const funciones = {
  products: require(path.join(ROOT, "netlify/functions/products.js")).handler,
  checkout: require(path.join(ROOT, "netlify/functions/checkout.js")).handler,
  shipping: require(path.join(ROOT, "netlify/functions/shipping.js")).handler,
  orders: require(path.join(ROOT, "netlify/functions/orders.js")).handler,
  images: require(path.join(ROOT, "netlify/functions/images.js")).handler,
  admin: require(path.join(ROOT, "netlify/functions/admin.js")).handler,
};

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    const m = url.pathname.match(/^\/api\/(products|checkout|shipping|orders|images|admin)(\/.*)?$/);
    if (m) return await ejecutarFuncion(m[1], req, res, url);
    servirArchivo(url.pathname, res);
  } catch (e) {
    console.error(e);
    res.writeHead(500).end("Error del servidor");
  }
}).listen(PORT, () => {
  console.log(`\n  Tienda:  http://localhost:${PORT}`);
  console.log(`  Admin:   http://localhost:${PORT}/admin.html   (contraseña inicial: ${process.env.ADMIN_PASSWORD === "admin123" ? "admin123" : "la de tu .env"}; si la cambiaste, usa la nueva)`);
  console.log(`  Base:    ${usaNeon ? "Neon (DATABASE_URL)" : "archivo local .data/productos.json"}`);
  if (!process.env.SQUARE_ACCESS_TOKEN) console.log("  Pagos:   sin credenciales de Square — el botón de pagar mostrará un aviso");
  console.log(`  Envíos:  ${process.env.SHIPPO_API_KEY ? "Shippo" : "sin SHIPPO_API_KEY — el envío se confirma por correo"}`);
  console.log("");
});

async function ejecutarFuncion(nombre, req, res, url) {
  let body = "";
  for await (const chunk of req) body += chunk;
  const r = await funciones[nombre]({
    httpMethod: req.method,
    path: url.pathname,
    headers: req.headers, // Node ya los entrega en minúsculas
    queryStringParameters: Object.fromEntries(url.searchParams),
    body: body || null,
  });
  res.writeHead(r.statusCode, r.headers || {});
  res.end(r.isBase64Encoded ? Buffer.from(r.body, "base64") : r.body);
}

function servirArchivo(ruta, res) {
  const archivo = path.normalize(path.join(PUBLIC, decodeURIComponent(ruta === "/" ? "/index.html" : ruta)));
  if (!archivo.startsWith(PUBLIC)) return res.writeHead(403).end();
  fs.readFile(archivo, (err, buf) => {
    if (err) return res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("No encontrado");
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(archivo).toLowerCase()] || "application/octet-stream" });
    res.end(buf);
  });
}

// Reemplaza las consultas SQL por un archivo JSON con la misma interfaz que lib/db.js.
function instalarBaseLocal() {
  const dbPath = path.join(ROOT, "netlify/functions/lib/db.js");
  const real = require(dbPath);
  const archivo = path.join(ROOT, ".data/productos.json");

  if (!fs.existsSync(archivo)) {
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    const iniciales = require("./productos-iniciales.json").map((raw) => {
      const { producto } = real.validar(raw);
      return { id: real.slug(raw.id || producto.nombre), ...producto };
    });
    fs.writeFileSync(archivo, JSON.stringify(iniciales, null, 2));
  }
  const leer = () => JSON.parse(fs.readFileSync(archivo, "utf8"));
  const guardar = (lista) => fs.writeFileSync(archivo, JSON.stringify(lista, null, 2));
  const publico = ({ id, nombre, notas, descripcion = "", categoria, ml, precio, color, imagen, stock = 0, activo }) =>
    ({ id, nombre, notas, descripcion, categoria, ml, precio, color, imagen, stock, activo });

  // Ajustes (contraseña cifrada, correo del admin…) en .data/ajustes.json
  const archivoAjustes = path.join(ROOT, ".data/ajustes.json");
  const leerAjustes = () => (fs.existsSync(archivoAjustes) ? JSON.parse(fs.readFileSync(archivoAjustes, "utf8")) : {});
  const guardarAjustes = (a) => fs.writeFileSync(archivoAjustes, JSON.stringify(a, null, 2));

  // Migración local (una vez): perfumes de niño y descripciones del catálogo inicial
  const migrar = () => {
    const a = leerAjustes();
    if (a.catalogo_v2) return;
    const lista = leer();
    for (const raw of require("./productos-iniciales.json")) {
      const actual = lista.find((p) => p.id === raw.id);
      if (actual) { if (!actual.descripcion && raw.descripcion) actual.descripcion = raw.descripcion; }
      else if (raw.categoria === "nino") {
        const { producto } = real.validar(raw);
        lista.push(publico({ id: raw.id, ...producto }));
      }
    }
    guardar(lista);
    guardarAjustes({ ...a, catalogo_v2: "1" });
  };

  const local = {
    ...real,
    crearTabla: async () => {},
    asegurarEsquema: async () => migrar(),
    obtenerAjuste: async (clave) => leerAjustes()[clave] ?? null,
    guardarAjuste: async (clave, valor) => guardarAjustes({ ...leerAjustes(), [clave]: valor }),
    borrarAjuste: async (clave) => { const a = leerAjustes(); delete a[clave]; guardarAjustes(a); },
    descontarStock: async (lineas) => {
      const lista = leer();
      const ok = lineas.every((l) => { const p = lista.find((x) => x.id === l.id); return p && p.activo && (p.stock ?? 0) >= l.qty; });
      if (!ok) return false;
      for (const l of lineas) lista.find((x) => x.id === l.id).stock -= l.qty;
      guardar(lista); return true;
    },
    reponerStock: async (lineas) => {
      const lista = leer();
      for (const l of lineas) { const p = lista.find((x) => x.id === l.id); if (p) p.stock = (p.stock ?? 0) + l.qty; }
      guardar(lista);
    },
    guardarImagen: async (id, tipo, base64) => {
      fs.mkdirSync(path.join(ROOT, ".data/images"), { recursive: true });
      fs.writeFileSync(path.join(ROOT, ".data/images", id), JSON.stringify({ tipo, base64 }));
    },
    obtenerImagen: async (id) => {
      const f = path.join(ROOT, ".data/images", id);
      return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
    },
    eliminarImagen: async (id) => { fs.rmSync(path.join(ROOT, ".data/images", id), { force: true }); },
    listar: async ({ incluirInactivos = false } = {}) => leer().filter((p) => incluirInactivos || p.activo).map(publico),
    obtener: async (id) => { const p = leer().find((x) => x.id === id); return p ? publico(p) : null; },
    obtenerVarios: async (ids) => leer().filter((p) => ids.includes(p.id) && p.activo),
    crear: async (p) => {
      const lista = leer();
      if (lista.some((x) => x.id === p.id)) return null;
      lista.push(publico(p)); guardar(lista); return publico(p);
    },
    actualizar: async (id, p) => {
      const lista = leer(); const i = lista.findIndex((x) => x.id === id);
      if (i < 0) return null;
      lista[i] = publico({ ...p, id }); guardar(lista); return lista[i];
    },
    eliminar: async (id) => {
      const lista = leer(); const nueva = lista.filter((x) => x.id !== id);
      guardar(nueva); return nueva.length < lista.length;
    },
    // Pedidos en .data/pedidos.json
    ...pedidosLocales(path.join(ROOT, ".data/pedidos.json")),
  };
  require.cache[require.resolve(dbPath)].exports = local;
}

function pedidosLocales(archivo) {
  const leer = () => (fs.existsSync(archivo) ? JSON.parse(fs.readFileSync(archivo, "utf8")) : []);
  const guardar = (l) => fs.writeFileSync(archivo, JSON.stringify(l, null, 2));
  const cambiar = (id, cambios) => {
    const l = leer(); const p = l.find((x) => x.id === id);
    if (!p) return null;
    Object.assign(p, cambios, { actualizado_en: new Date().toISOString() }); guardar(l); return p;
  };
  return {
    crearPedido: async (p) => {
      const l = leer();
      const ahora = new Date().toISOString();
      const nuevo = {
        id: (l.at(-1)?.id || 0) + 1, estatus: "pendiente", pago_url: null, correo_enviado: false,
        envio_costo: 0, envio_proveedor: null, envio_servicio: null, envio_token: null, envio_rate: null,
        guia_url: null, rastreo: null, rastreo_url: null,
        ...p, creado_en: ahora, actualizado_en: ahora,
      };
      l.push(nuevo); guardar(l); return { ...nuevo };
    },
    contarPedidosRecientes: async (email) =>
      leer().filter((p) => p.email.toLowerCase() === email.toLowerCase() && Date.now() - new Date(p.creado_en) < 3600e3).length,
    guardarPagoUrl: async (id, url) => { cambiar(id, { pago_url: url }); },
    marcarCorreoEnviado: async (id) => { cambiar(id, { correo_enviado: true }); },
    listarPedidos: async () => leer().reverse(),
    actualizarEstatus: async (id, estatus) => cambiar(id, { estatus }),
    obtenerPedido: async (id) => leer().find((p) => p.id === id) || null,
    guardarGuia: async (id, g) => {
      const p = leer().find((x) => x.id === id);
      if (!p) return null;
      return cambiar(id, { ...g, estatus: ["pendiente", "pagado"].includes(p.estatus) ? "enviado" : p.estatus });
    },
  };
}
