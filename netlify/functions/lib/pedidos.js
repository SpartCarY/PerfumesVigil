// Validación de los datos de envío del cliente (México).

const ESTADOS_MX = [
  "Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua",
  "Ciudad de México", "Coahuila", "Colima", "Durango", "Estado de México", "Guanajuato", "Guerrero",
  "Hidalgo", "Jalisco", "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla", "Querétaro",
  "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz",
  "Yucatán", "Zacatecas",
];

const ESTATUS = ["pendiente", "pagado", "enviado", "entregado", "cancelado"];

const texto = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max + 1);

function validarCliente(b = {}) {
  const c = {
    nombre: texto(b.nombre, 100),
    email: texto(b.email, 254).toLowerCase(),
    telefono: texto(b.telefono, 20),
    calle: texto(b.calle, 150),
    colonia: texto(b.colonia, 100),
    ciudad: texto(b.ciudad, 100),
    estado: texto(b.estado, 40),
    cp: texto(b.cp, 5),
    referencias: texto(b.referencias, 300),
  };
  if (c.nombre.length < 3 || c.nombre.length > 100) return { error: "Escribe tu nombre completo" };
  if (c.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email)) return { error: "El correo no es válido" };
  if (!/^\+?[\d\s()-]{10,20}$/.test(c.telefono) || c.telefono.replace(/\D/g, "").length < 10)
    return { error: "El teléfono debe tener al menos 10 dígitos" };
  if (c.calle.length < 3 || c.calle.length > 150) return { error: "Escribe la calle y número" };
  if (c.colonia.length < 2 || c.colonia.length > 100) return { error: "Escribe la colonia" };
  if (c.ciudad.length < 2 || c.ciudad.length > 100) return { error: "Escribe la ciudad o municipio" };
  if (!ESTADOS_MX.includes(c.estado)) return { error: "Selecciona un estado" };
  if (!/^\d{5}$/.test(c.cp)) return { error: "El código postal debe tener 5 dígitos" };
  if (c.referencias.length > 300) return { error: "Las referencias no pueden pasar de 300 caracteres" };
  return { cliente: c };
}

// Solo la dirección (para cotizar el envío antes de llenar todo el formulario).
function validarDireccion(b = {}) {
  const d = {
    nombre: texto(b.nombre, 100),
    telefono: texto(b.telefono, 20),
    email: texto(b.email, 254).toLowerCase(),
    calle: texto(b.calle, 150),
    colonia: texto(b.colonia, 100),
    ciudad: texto(b.ciudad, 100),
    estado: texto(b.estado, 40),
    cp: texto(b.cp, 5),
  };
  if (d.calle.length < 3 || d.calle.length > 150) return { error: "Escribe la calle y número" };
  if (d.colonia.length > 100) return { error: "Escribe la colonia" };
  if (d.ciudad.length < 2 || d.ciudad.length > 100) return { error: "Escribe la ciudad o municipio" };
  if (!ESTADOS_MX.includes(d.estado)) return { error: "Selecciona un estado" };
  if (!/^\d{5}$/.test(d.cp)) return { error: "El código postal debe tener 5 dígitos" };
  return { direccion: d };
}

// Junta las cantidades del carrito por producto. Devuelve { cantidades } o { error }.
function leerCantidades(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) return { error: "El carrito está vacío o es inválido" };
  const cantidades = new Map();
  for (const { id, qty } of items) {
    const q = Number(qty);
    if (!Number.isInteger(q) || q < 1 || q > 10) return { error: "Cantidad inválida" };
    cantidades.set(String(id), (cantidades.get(String(id)) || 0) + q);
  }
  return { cantidades };
}

const folio = (id) => `VG-${String(id).padStart(5, "0")}`;

module.exports = { ESTADOS_MX, ESTATUS, validarCliente, validarDireccion, leerCantidades, folio };
