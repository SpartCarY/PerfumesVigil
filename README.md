# Vigil Parfums: tienda online con Square + Netlify + PostgreSQL + Namecheap

## Estructura

```
public/                        ← lo que ve el cliente (se publica)
  index.html, app.js           Tienda (catálogo, búsqueda, filtros, carrito)
  shared.js                    Moneda, formato de precios y frascos ilustrados
  admin.html, admin.js         Panel para administrar productos
  gracias.html                 Página después del pago
netlify/functions/
  products.js                  API de productos (/api/products)
  checkout.js                  Crea el link de pago en Square
  lib/db.js                    Conexión y consultas a PostgreSQL
scripts/
  seed.js                      Crea la tabla y carga productos iniciales
  productos-iniciales.json     Productos de ejemplo para el seed
```

## 1. Base de datos (Neon PostgreSQL, gratis)

1. Crea tu cuenta en <https://neon.tech> y crea un proyecto.
2. Copia la **Connection string**, que se ve así: `postgresql://...neon.tech/neondb?sslmode=require`.
3. En esta carpeta:

```bash
npm install
cp .env.example .env        # pega tu DATABASE_URL y elige un ADMIN_PASSWORD
npm run db:seed             # crea la tabla "products" y carga 18 perfumes de ejemplo
```

> También puedes usar **Netlify DB** (Netlify → Extensions → Neon). Netlify crea la variable `NETLIFY_DATABASE_URL` y el código la detecta solo.

## 2. Administrar productos

Entra a `https://tudominio.com/admin.html` con tu `ADMIN_PASSWORD`. Desde ahí puedes:
- Crear, editar y eliminar perfumes.
- Ocultar un producto sin borrarlo (casilla "Visible en la tienda").
- Poner precio en dólares; se guarda en centavos automáticamente.
- Poner una imagen opcional como URL `https://...` o como ruta `/img/foto.jpg`. Si usas rutas, pon las fotos en `public/img/`.

## 3. Credenciales de Square

1. Crea tu cuenta en <https://squareup.com> y luego entra a <https://developer.squareup.com/apps>.
2. Crea una aplicación con **+ New application**.
3. Copia el **Access token** y el **Location ID** del modo **Sandbox** (para pruebas).
4. Cuando todo funcione, cambia a las credenciales de **Production**.

## 4. Publica en Netlify

1. Sube esta carpeta a un repositorio de GitHub. `.env` y `node_modules` NO se suben.
2. En <https://app.netlify.com>, entra a **Add new site → Import from Git**. El `netlify.toml` ya configura todo.
3. En **Site configuration → Environment variables**, agrega:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | connection string de Neon |
| `ADMIN_PASSWORD` | contraseña larga para el panel |
| `SQUARE_ACCESS_TOKEN` | tu token |
| `SQUARE_LOCATION_ID` | tu location ID |
| `SQUARE_ENV` | `sandbox` (luego `production`) |
| `CURRENCY` | moneda de tu cuenta Square: `USD`, `CAD`, `EUR`, `GBP`... |
| `SITE_URL` | `https://www.tudominio.com` |

4. Vuelve a desplegar (**Deploys → Trigger deploy**).
5. Prueba una compra con la tarjeta de sandbox `4111 1111 1111 1111`, cualquier fecha futura y cualquier CVV.

> Si cambias `CURRENCY`, cambia también `CURRENCY` y `LOCALE` al inicio de `public/shared.js`.

## 5. Conecta tu dominio de Namecheap

1. En Netlify: **Domain management → Add a domain** y escribe `tudominio.com`.
2. Netlify te muestra 4 nameservers.
3. En Namecheap: **Domain List → Manage → Nameservers → Custom DNS** y pega los 4 nameservers. Guarda.
4. Espera de 1 a 24 h. Netlify activa HTTPS automáticamente.

*Si prefieres no cambiar nameservers*, usa **Advanced DNS** en Namecheap con estos registros:
- Registro `A`, host `@`, valor `75.2.60.5`
- Registro `CNAME`, host `www`, valor `tu-sitio.netlify.app`

## 6. Desarrollo local

```bash
npm install
npx netlify-cli dev        # abre http://localhost:8888 (lee .env automáticamente)
```

## Seguridad

- Los precios del checkout salen de la base de datos; el navegador solo manda IDs y cantidades.
- Los productos ocultos no se pueden comprar.
- El token de Square, la `DATABASE_URL` y la contraseña de admin solo viven en el servidor (variables de entorno).
- El panel admin usa una sola contraseña. Usa una larga y única, y no la compartas.
