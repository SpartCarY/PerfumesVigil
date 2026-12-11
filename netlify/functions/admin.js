// API de la cuenta del administrador
//   POST /api/admin/login        { password }              → { ok, email }        (verifica la contraseña)
//   GET  /api/admin/cuenta       (admin)                   → { email, desdeEnv }
//   PUT  /api/admin/password     (admin) { actual, nueva } → { ok }
//   PUT  /api/admin/email        (admin) { email, password } → { ok, email }
//   POST /api/admin/recuperar    { email }                 → siempre { ok } (no revela si el correo existe)
//   POST /api/admin/restablecer  { token, nueva }          → { ok }
const db = require("./lib/db");
const { json } = require("./lib/http");
const auth = require("./lib/auth");
const { enviarRecuperacion } = require("./lib/email");

// Pequeña pausa en intentos fallidos para frenar ataques de fuerza bruta.
const pausa = () => new Promise((r) => setTimeout(r, 600));

exports.handler = async (event) => {
  const partes = (event.path || "").split("/").filter(Boolean);
  const i = partes.lastIndexOf("admin");
  const accion = i >= 0 ? partes[i + 1] : null;
  const metodo = event.httpMethod;

  let body = {};
  if (metodo === "POST" || metodo === "PUT") {
    try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "JSON inválido" }); }
  }

  try {
    await db.asegurarEsquema();

    if (metodo === "POST" && accion === "login") {
      if (!(await auth.passwordCorrecta(String(body.password || "")))) {
        await pausa();
        return json(401, { error: "Contraseña incorrecta" });
      }
      return json(200, { ok: true, email: await auth.obtenerEmail() });
    }

    if (metodo === "POST" && accion === "recuperar") {
      const email = String(body.email || "").trim().toLowerCase();
      const respuesta = { ok: true, mensaje: "Si el correo coincide con el del administrador, te enviamos un link para restablecer la contraseña." };
      const registrado = await auth.obtenerEmail();
      if (!auth.emailValido(email) || !registrado || email !== registrado) { await pausa(); return json(200, respuesta); }

      const token = await auth.crearTokenRecuperacion();
      if (!token) return json(200, respuesta); // ya se envió uno hace menos de un minuto
      const sitio = process.env.SITE_URL || process.env.URL || "http://localhost:8888";
      const link = `${sitio.replace(/\/$/, "")}/admin.html?reset=${token}`;
      const envio = await enviarRecuperacion(registrado, link, auth.MINUTOS_VALIDEZ).catch((e) => ({ ok: false, motivo: e.message }));
      if (!envio.ok) {
        console.warn("Correo de recuperación no enviado:", envio.motivo);
        // Solo en el servidor local de pruebas: muestra el link para poder probar sin Resend.
        if (process.env.VIGIL_LOCAL === "1") {
          console.log(`\n  🔑 Link de recuperación (solo local): ${link}\n`);
          return json(200, { ...respuesta, linkLocal: link });
        }
      }
      return json(200, respuesta);
    }

    if (metodo === "POST" && accion === "restablecer") {
      if (!(await auth.tokenValido(body.token))) {
        await pausa();
        return json(400, { error: "El link no es válido o ya expiró. Pide uno nuevo." });
      }
      const problema = auth.validarNueva(body.nueva);
      if (problema) return json(400, { error: problema });
      await auth.cambiarPassword(body.nueva);
      return json(200, { ok: true });
    }

    // Lo demás requiere sesión
    if (!(await auth.esAdmin(event))) return json(401, { error: "No autorizado" });

    if (metodo === "GET" && accion === "cuenta") {
      const guardada = await db.obtenerAjuste("admin_password");
      return json(200, { email: await auth.obtenerEmail(), desdeEnv: !guardada });
    }

    if (metodo === "PUT" && accion === "password") {
      if (!(await auth.passwordCorrecta(String(body.actual || "")))) {
        await pausa();
        return json(400, { error: "La contraseña actual no es correcta" });
      }
      const problema = auth.validarNueva(body.nueva);
      if (problema) return json(400, { error: problema });
      if (body.nueva === body.actual) return json(400, { error: "La nueva contraseña debe ser diferente a la actual" });
      await auth.cambiarPassword(body.nueva);
      return json(200, { ok: true });
    }

    if (metodo === "PUT" && accion === "email") {
      if (!(await auth.passwordCorrecta(String(body.password || "")))) {
        await pausa();
        return json(400, { error: "Confirma con tu contraseña actual" });
      }
      const email = String(body.email || "").trim().toLowerCase();
      if (!auth.emailValido(email)) return json(400, { error: "El correo no es válido" });
      await auth.guardarEmail(email);
      return json(200, { ok: true, email });
    }

    return json(405, { error: "Método no permitido" });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Error del servidor" });
  }
};
