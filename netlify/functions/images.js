// Imágenes de productos guardadas en la base de datos.
//   POST /api/images        (admin)  { "tipo": "image/jpeg", "datos": "<base64>" }  → { "url": "/api/images/<id>" }
//   GET  /api/images/:id    (público) devuelve la imagen, con caché de 1 año
const crypto = require("crypto");
const db = require("./lib/db");
const { json, esAdmin } = require("./lib/http");

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB (el admin las reduce antes de subir)
const FIRMAS = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/webp": (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
};

exports.handler = async (event) => {
  const partes = (event.path || "").split("/").filter(Boolean);
  const i = partes.lastIndexOf("images");
  const id = i >= 0 ? partes[i + 1] : null;

  try {
    if (event.httpMethod === "GET" && id) {
      if (!/^[a-f0-9-]{36}$/.test(id)) return json(404, { error: "Imagen no encontrada" });
      await db.asegurarEsquema();
      const img = await db.obtenerImagen(id);
      if (!img) return json(404, { error: "Imagen no encontrada" });
      return {
        statusCode: 200,
        headers: {
          "Content-Type": img.tipo,
          "Cache-Control": "public, max-age=31536000, immutable", // el id cambia con cada subida
          "X-Content-Type-Options": "nosniff",
        },
        body: img.base64.replace(/\s/g, ""),
        isBase64Encoded: true,
      };
    }

    if (event.httpMethod === "POST" && !id) {
      if (!(await esAdmin(event))) return json(401, { error: "No autorizado" });
      let body;
      try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "JSON inválido" }); }

      const tipo = body.tipo;
      const base64 = String(body.datos || "").replace(/^data:[^,]+,/, "");
      if (!FIRMAS[tipo]) return json(400, { error: "Formato no permitido (usa JPG, PNG o WebP)" });
      const buf = Buffer.from(base64, "base64");
      if (buf.length === 0) return json(400, { error: "La imagen está vacía" });
      if (buf.length > MAX_BYTES) return json(413, { error: "La imagen pesa más de 2 MB" });
      if (!FIRMAS[tipo](buf)) return json(400, { error: "El archivo no es una imagen válida" });

      await db.asegurarEsquema();
      const nuevoId = crypto.randomUUID();
      await db.guardarImagen(nuevoId, tipo, buf.toString("base64"));
      return json(201, { url: `/api/images/${nuevoId}` });
    }

    return json(405, { error: "Método no permitido" });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Error del servidor" });
  }
};
