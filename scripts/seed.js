// Crea la tabla y carga los productos iniciales.
// Uso:  npm run db:seed   (lee DATABASE_URL de .env)
const db = require("../netlify/functions/lib/db");
const iniciales = require("./productos-iniciales.json");

(async () => {
  await db.crearTabla();
  console.log("✓ Tabla 'products' lista");

  let nuevos = 0;
  for (const raw of iniciales) {
    const { producto, error } = db.validar(raw);
    if (error) { console.warn(`✗ ${raw.id}: ${error}`); continue; }
    producto.id = db.slug(raw.id || producto.nombre);
    if (await db.crear(producto)) { nuevos++; console.log(`  + ${producto.id}`); }
    else console.log(`  = ${producto.id} (ya existía)`);
  }
  console.log(`✓ ${nuevos} producto(s) nuevos insertados`);
})().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
