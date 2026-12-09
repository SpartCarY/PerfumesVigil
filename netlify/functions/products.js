// API de productos
//   GET    /api/products            → lista pública (solo activos)
//   GET    /api/products?all=1      → todos (admin)
//   GET    /api/products/:id        → uno
//   POST   /api/products            → crear (admin)
//   PUT    /api/products/:id        → editar (admin)
//   DELETE /api/products/:id        → eliminar (admin)
const db = require("./lib/db");
const { json, esAdmin } = require("./lib/http");

function idDeRuta(path = "") {
  const partes = path.split("/").filter(Boolean);
  const i = partes.lastIndexOf("products");
  return i >= 0 && partes[i + 1] ? decodeURIComponent(partes[i + 1]) : null;
}

exports.handler = async (event) => {
  const id = idDeRuta(event.path);
  const metodo = event.httpMethod;

  try {
    await db.asegurarEsquema();
    if (metodo === "GET") {
      if (id) {
        const p = await db.obtener(id);
        if (!p || (!p.activo && !esAdmin(event))) return json(404, { error: "Producto no encontrado" });
        return json(200, p);
      }
      const todos = event.queryStringParameters?.all === "1";
      if (todos && !esAdmin(event)) return json(401, { error: "No autorizado" });
      return json(200, await db.listar({ incluirInactivos: todos }));
    }

    if (!esAdmin(event)) return json(401, { error: "No autorizado" });

    let body = {};
    if (metodo === "POST" || metodo === "PUT") {
      try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "JSON inválido" }); }
    }

    if (metodo === "POST" && !id) {
      const { producto, error } = db.validar(body);
      if (error) return json(400, { error });
      producto.id = db.slug(body.id || producto.nombre);
      if (!producto.id) return json(400, { error: "No se pudo generar un ID para el producto" });
      const creado = await db.crear(producto);
      if (!creado) return json(409, { error: `Ya existe un producto con el ID "${producto.id}"` });
      return json(201, creado);
    }

    if (metodo === "PUT" && id) {
      const { producto, error } = db.validar(body);
      if (error) return json(400, { error });
      const actualizado = await db.actualizar(id, producto);
      return actualizado ? json(200, actualizado) : json(404, { error: "Producto no encontrado" });
    }

    if (metodo === "DELETE" && id) {
      return (await db.eliminar(id)) ? json(200, { ok: true }) : json(404, { error: "Producto no encontrado" });
    }

    return json(405, { error: "Método no permitido" });
  } catch (e) {
    console.error(e);
    if (/DATABASE_URL/.test(e.message)) {
      return json(500, { error: "La base de datos no está configurada (falta NETLIFY_DATABASE_URL en Netlify)" });
    }
    return json(500, { error: "Error del servidor" });
  }
};
