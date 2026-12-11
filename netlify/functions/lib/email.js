// Envío de correos con Resend (https://resend.com) usando su API HTTP.
// Variables:
//   RESEND_API_KEY  clave de Resend (si falta, no se envían correos y el pedido sigue normal)
//   EMAIL_FROM      remitente, ej. "Vigil Parfums <pedidos@tudominio.com>" (dominio verificado en Resend)
//   STORE_EMAIL     tu correo, para recibir el aviso de cada pedido nuevo
const { folio } = require("./pedidos");

const TIENDA = process.env.STORE_NAME || "Vigil Parfums";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const dinero = (cents, moneda) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: moneda }).format(cents / 100);

async function enviarCorreo({ to, subject, html, replyTo }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, motivo: "RESEND_API_KEY no configurada" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || `${TIENDA} <onboarding@resend.dev>`,
      to: [to],
      subject,
      html,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });
  if (!res.ok) return { ok: false, motivo: `Resend ${res.status}: ${await res.text()}` };
  return { ok: true };
}

function tablaProductos(p) {
  const filas = p.items.map((i) => `
    <tr>
      <td style="padding:10px 0;border-bottom:1px solid #eee">${esc(i.nombre)} <span style="color:#888">· ${i.ml} ml</span></td>
      <td style="padding:10px 0;border-bottom:1px solid #eee;text-align:center">${i.qty}</td>
      <td style="padding:10px 0;border-bottom:1px solid #eee;text-align:right">${dinero(i.precio * i.qty, p.moneda)}</td>
    </tr>`).join("");
  return `
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px">
      <tr style="color:#888;font-size:12px;text-transform:uppercase">
        <td style="padding-bottom:6px">Producto</td><td style="text-align:center">Cant.</td><td style="text-align:right">Importe</td>
      </tr>
      ${filas}
      <tr>
        <td colspan="2" style="padding-top:12px">Subtotal</td>
        <td style="padding-top:12px;text-align:right">${dinero(p.subtotal, p.moneda)}</td>
      </tr>
      <tr>
        <td colspan="2" style="padding-top:6px">Envío${p.envio_servicio ? ` <span style="color:#888">· ${esc(servicioEnvio(p))}</span>` : ""}</td>
        <td style="padding-top:6px;text-align:right">${p.envio_costo > 0 ? dinero(p.envio_costo, p.moneda) : "Por confirmar"}</td>
      </tr>
      <tr>
        <td colspan="2" style="padding-top:10px;font-weight:bold">Total</td>
        <td style="padding-top:10px;text-align:right;font-weight:bold">${dinero(p.subtotal + (p.envio_costo || 0), p.moneda)}</td>
      </tr>
    </table>`;
}

const servicioEnvio = (p) => [p.envio_proveedor, p.envio_servicio].filter(Boolean).join(" ");

function direccion(p) {
  return `${esc(p.nombre)}<br>${esc(p.calle)}<br>Col. ${esc(p.colonia)}, C.P. ${esc(p.cp)}<br>
    ${esc(p.ciudad)}, ${esc(p.estado)}<br>Tel. ${esc(p.telefono)}${p.referencias ? `<br><em>Ref: ${esc(p.referencias)}</em>` : ""}`;
}

function marco(contenido) {
  return `<!doctype html><html><body style="margin:0;background:#f7f3ee;font-family:Arial,Helvetica,sans-serif;color:#1c1814">
    <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px">
        <tr><td style="padding:24px 28px;border-bottom:1px solid #eee;font-family:Georgia,serif;font-size:24px">
          ${esc(TIENDA)}
        </td></tr>
        <tr><td style="padding:28px">${contenido}</td></tr>
      </table>
      <p style="color:#999;font-size:12px;margin-top:16px">${esc(TIENDA)}</p>
    </td></tr></table></body></html>`;
}

function correoCliente(p) {
  const pago = p.pago_url
    ? `<p style="margin:20px 0"><a href="${esc(p.pago_url)}" style="background:#1c1814;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;display:inline-block">Completar pago</a></p>
       <p style="color:#888;font-size:13px">Si ya pagaste, ignora este botón.</p>`
    : "";
  return {
    subject: `Recibimos tu pedido ${folio(p.id)} — ${TIENDA}`,
    html: marco(`
      <h1 style="font-family:Georgia,serif;font-weight:normal;font-size:26px;margin:0 0 8px">¡Gracias por tu pedido, ${esc(p.nombre.split(" ")[0])}!</h1>
      <p style="color:#555;margin:0 0 20px">Tu número de pedido es <strong>${folio(p.id)}</strong>. Te avisaremos cuando lo enviemos.</p>
      ${pago}
      ${tablaProductos(p)}
      <h3 style="margin:28px 0 8px;font-size:14px;text-transform:uppercase;color:#888">Enviar a</h3>
      <p style="margin:0;line-height:1.6">${direccion(p)}</p>
      <p style="color:#888;font-size:13px;margin-top:28px">¿Dudas? Responde a este correo.</p>`),
  };
}

function correoTienda(p) {
  return {
    subject: `🛍️ Nuevo pedido ${folio(p.id)} — ${dinero(p.subtotal + (p.envio_costo || 0), p.moneda)}`,
    html: marco(`
      <h1 style="font-family:Georgia,serif;font-weight:normal;font-size:24px;margin:0 0 16px">Nuevo pedido ${folio(p.id)}</h1>
      <p style="margin:0 0 20px">Cliente: <strong>${esc(p.nombre)}</strong> · <a href="mailto:${esc(p.email)}">${esc(p.email)}</a></p>
      ${tablaProductos(p)}
      <h3 style="margin:28px 0 8px;font-size:14px;text-transform:uppercase;color:#888">Dirección de envío</h3>
      <p style="margin:0;line-height:1.6">${direccion(p)}</p>`),
  };
}

// Envía la confirmación al cliente y el aviso a la tienda. Nunca lanza error:
// un fallo de correo no debe cancelar un pedido ya guardado.
async function notificarPedido(p) {
  const tareas = [enviarCorreo({ to: p.email, ...correoCliente(p), replyTo: process.env.STORE_EMAIL })];
  if (process.env.STORE_EMAIL) tareas.push(enviarCorreo({ to: process.env.STORE_EMAIL, ...correoTienda(p), replyTo: p.email }));
  const [cliente, tienda] = await Promise.allSettled(tareas);
  const ok = cliente.status === "fulfilled" && cliente.value.ok;
  if (!ok) console.warn(`Correo al cliente no enviado (${folio(p.id)}):`, cliente.reason || cliente.value.motivo);
  if (tienda && !(tienda.status === "fulfilled" && tienda.value.ok))
    console.warn(`Aviso a la tienda no enviado (${folio(p.id)}):`, tienda.reason || tienda.value.motivo);
  return ok;
}

// Aviso al cliente de que su pedido ya salió, con el número de rastreo.
async function notificarEnvio(p) {
  if (!p?.rastreo) return { ok: false, motivo: "Sin número de rastreo" };
  const boton = p.rastreo_url
    ? `<p style="margin:24px 0"><a href="${esc(p.rastreo_url)}" style="background:#1c1814;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;display:inline-block">Rastrear mi paquete</a></p>`
    : "";
  const r = await enviarCorreo({
    to: p.email,
    replyTo: process.env.STORE_EMAIL,
    subject: `Tu pedido ${folio(p.id)} va en camino — ${TIENDA}`,
    html: marco(`
      <h1 style="font-family:Georgia,serif;font-weight:normal;font-size:26px;margin:0 0 8px">¡Tu pedido va en camino!</h1>
      <p style="color:#555;margin:0 0 16px">Enviamos tu pedido <strong>${folio(p.id)}</strong>${p.envio_proveedor ? ` por <strong>${esc(servicioEnvio(p))}</strong>` : ""}.</p>
      <p style="margin:0">Número de rastreo: <strong>${esc(p.rastreo)}</strong></p>
      ${boton}
      <h3 style="margin:28px 0 8px;font-size:14px;text-transform:uppercase;color:#888">Enviar a</h3>
      <p style="margin:0;line-height:1.6">${direccion(p)}</p>
      <p style="color:#888;font-size:13px;margin-top:28px">¿Dudas? Responde a este correo.</p>`),
  });
  if (!r.ok) console.warn(`Correo de envío no enviado (${folio(p.id)}):`, r.motivo);
  return r;
}

// Correo con el link para crear una contraseña nueva del panel admin.
async function enviarRecuperacion(to, link, minutos) {
  return enviarCorreo({
    to,
    subject: `Restablece tu contraseña — ${TIENDA}`,
    html: marco(`
      <h1 style="font-family:Georgia,serif;font-weight:normal;font-size:24px;margin:0 0 12px">Restablecer contraseña</h1>
      <p style="color:#555;margin:0 0 20px">Alguien (probablemente tú) pidió cambiar la contraseña del panel de administración.
      El link vale por ${minutos} minutos y solo se puede usar una vez.</p>
      <p style="margin:24px 0"><a href="${esc(link)}" style="background:#3a2216;color:#f4ebdf;padding:13px 26px;border-radius:999px;text-decoration:none;display:inline-block">Crear contraseña nueva</a></p>
      <p style="color:#888;font-size:13px">Si no fuiste tú, ignora este correo: tu contraseña no cambia.</p>`),
  });
}

module.exports = { notificarPedido, notificarEnvio, correoCliente, correoTienda, enviarCorreo, enviarRecuperacion };
