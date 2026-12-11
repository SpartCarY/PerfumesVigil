  # Vigil Parfums: tienda online con Square + Netlify + PostgreSQL + Namecheap

## Estructura

```
public/                        ← lo que ve el cliente (se publica)
  index.html, app.js           Tienda (colecciones separadas, ficha del perfume, carrito, animaciones)
  shared.js                    Moneda, colecciones y frascos ilustrados
  styles.css                   Diseño chocolate y dorado (tienda y checkout)
  admin.html, admin.js         Panel: mercancía por colección, pedidos y "Mi cuenta"
  admin.css                    Estilos del panel
  gracias.html                 Página después del pago
netlify/functions/
  products.js                  API de productos (/api/products)
  admin.js                     Cuenta del admin: contraseña, correo y recuperación (/api/admin/*)
  lib/auth.js                  Contraseña cifrada (scrypt) y links de recuperación
  checkout.js                  Crea el link de pago en Square
  shipping.js                  Cotiza el envío con Shippo (/api/shipping)
  lib/shippo.js                Tarifas y guías de Shippo
  lib/db.js                    Conexión y consultas a PostgreSQL
scripts/
  seed.js                      Crea la tabla y carga productos iniciales
  productos-iniciales.json     Productos de ejemplo para el seed
```

## 1. Base de datos (Netlify DB)

La tienda usa la base nativa de Netlify (PostgreSQL de Neon).

1. En Netlify, entra a **Extensions → Neon** y activa la base para el sitio. Netlify crea sola la variable `NETLIFY_DATABASE_URL`.
2. Listo. **La primera vez que alguien abre la tienda, la app crea la tabla `products` y carga los 18 perfumes iniciales.** Si la tabla ya existe, no toca nada.

Si prefieres crearla a mano, pega [scripts/schema.sql](scripts/schema.sql) en el SQL Editor de la base.

**Para trabajar en tu computadora:** pon la cadena de conexión como `DATABASE_URL` en tu `.env` (Netlify → base de datos → *Connection string*). Luego corre `npm run local`. Sin esa variable, el servidor local guarda los productos en `.data/productos.json`.

## Pedidos y correos de confirmación

1. El cliente llena el formulario de `/checkout.html` con su nombre, correo, teléfono y dirección.
2. El pedido se guarda en la tabla `orders` con un folio (`VG-00001`) y estatus **pendiente**.
3. Se envían dos correos con [Resend](https://resend.com): una **confirmación al cliente** y un **aviso a ti** (`STORE_EMAIL`).
4. Ves y actualizas los pedidos en **Admin → Pedidos**: pendiente → pagado → enviado → entregado, o cancelado.

**Configurar Resend (gratis hasta 3,000 correos/mes):**
1. Crea tu cuenta en <https://resend.com> y entra a **Domains → Add domain**. Agrega tu dominio de Namecheap.
2. Resend te da registros DNS (TXT/MX). Agrégalos en Namecheap → **Advanced DNS** y espera a que queden verificados.
3. En **API Keys**, crea una clave.
4. En Netlify, agrega estas variables y redespliega:

| Variable | Ejemplo |
|---|---|
| `RESEND_API_KEY` | `re_...` |
| `EMAIL_FROM` | `Vigil Parfums <pedidos@tudominio.com>` |
| `STORE_EMAIL` | tu correo personal |

> Sin `RESEND_API_KEY` los pedidos se guardan igual, solo no se envían correos. En Admin → Pedidos verás "✗ Correo no enviado".
> Mientras no verifiques tu dominio, Resend solo deja enviar al correo con el que te registraste.

## Envíos con Shippo

Con [Shippo](https://goshippo.com) configurado:

1. **Checkout:** cuando el cliente termina de escribir su dirección, la tienda cotiza el envío y
   muestra las paqueterías con precio y días estimados. La más barata queda elegida por default.
   El costo se suma al total y aparece como una línea "Envío" en el cobro de Square.
   El precio se vuelve a calcular en el servidor al confirmar; el navegador solo dice qué servicio eligió.
2. **Admin → Pedidos:** cada pedido muestra el envío elegido y el botón **Comprar guía**.
   Al comprarla se guarda el número de rastreo y el PDF de la guía, el pedido pasa a **enviado**
   y el cliente recibe un correo con su link de rastreo.
   Si la tarifa original ya expiró, el panel muestra tarifas nuevas para elegir (**Otras tarifas**).

**Configurar:**
1. Crea tu cuenta en <https://goshippo.com> y conecta las paqueterías que quieras usar.
2. En **Settings → API**, copia el token de prueba (`shippo_test_...`). Con él las guías son de prueba y no se cobran.
3. Agrega estas variables en Netlify y redespliega:

| Variable | Ejemplo |
|---|---|
| `SHIPPO_API_KEY` | `shippo_test_...` (luego `shippo_live_...`) |
| `SHIPPO_FROM_NAME` | `Vigil Parfums` |
| `SHIPPO_FROM_STREET` | `Av. Constitución 123` |
| `SHIPPO_FROM_STREET2` | colonia (opcional) |
| `SHIPPO_FROM_CITY` | `Monterrey` |
| `SHIPPO_FROM_STATE` | `Nuevo León` |
| `SHIPPO_FROM_ZIP` | `64000` |
| `SHIPPO_FROM_COUNTRY` | `MX` (default) |
| `SHIPPO_FROM_PHONE` | teléfono de quien envía |
| `SHIPPO_FROM_EMAIL` | correo de quien envía |
| `SHIPPO_CAJA_CM` | medidas de la caja, default `25x20x15` |
| `SHIPPO_PESO_BASE_G` | peso de caja y relleno en gramos, default `250` |
| `SHIPPO_PESO_POR_ML_G` | gramos por ml de perfume (frasco y estuche incluidos), default `3` |

> Sin `SHIPPO_API_KEY` (o sin la dirección de origen) todo sigue como antes: el envío dice "Se confirma por correo".
> Solo se muestran tarifas en la moneda de `CURRENCY`. Si Shippo cotiza en otra moneda, revisa la moneda de tu cuenta de Shippo.

## Colecciones

La tienda tiene 4 colecciones, cada una con su propia sección en la página principal:
**Mujer, Hombre, Niño y Unisex** (en la base, Niño se guarda como `nino`).
Al actualizar, la app agrega sola la categoría Niño, la columna `descripcion`
y 4 perfumes de niño de ejemplo (una sola vez; si los borras no regresan).

Al dar clic en un perfume se abre su ficha: frasco o foto en grande, notas,
descripción, precio, **cuántas piezas quedan** y botón para mandarlo al carrito.

## 2. Administrar productos

Entra a `https://tudominio.com/admin.html` con tu contraseña. Desde ahí puedes:
- Ver la mercancía separada por colección y añadir perfumes directo en cada sección.
- Subir o bajar el stock con los botones − / + sin abrir el formulario.
- Escribir la descripción que se ve al abrir el perfume.
- Crear, editar y eliminar perfumes.
- Ocultar un producto sin borrarlo (casilla "Visible en la tienda").
- Poner precio en dólares; se guarda en centavos automáticamente.
- Subir la foto de cada perfume (botón 📷). Mientras no tenga foto se muestra un frasco ilustrado con el color que elijas.

## Mi cuenta (contraseña y correo del admin)

En **Admin → Mi cuenta** puedes:
- **Registrar tu correo de administrador.** Pide tu contraseña actual para confirmar.
- **Cambiar la contraseña** (mínimo 8 caracteres, con letras y números). Se guarda cifrada
  con scrypt en la tabla `settings`; desde ese momento `ADMIN_PASSWORD` ya no se usa.

**¿Olvidaste la contraseña?** En la pantalla de entrada da clic en *¿Olvidaste tu contraseña?*,
escribe tu correo y te llega un link (vale 30 minutos y se usa una sola vez) para crear una nueva.
El correo sale por Resend, así que necesitas `RESEND_API_KEY` configurada.

> En `npm run local` no hace falta Resend: el link aparece en la terminal y en la misma pantalla.
> Opcional: la variable `ADMIN_EMAIL` sirve como correo de recuperación mientras no registres uno en el panel.
> Si te quedas sin acceso y sin correo: borra la fila `admin_password` de la tabla `settings`
> (`DELETE FROM settings WHERE clave = 'admin_password';`) y vuelve a entrar con `ADMIN_PASSWORD`.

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
| `NETLIFY_DATABASE_URL` | la crea Netlify DB sola (no la edites) |
| `ADMIN_PASSWORD` | contraseña inicial del panel (luego la cambias en Mi cuenta) |
| `ADMIN_EMAIL` | *(opcional)* correo de recuperación inicial |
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
- El panel admin usa una sola contraseña, guardada cifrada (scrypt) cuando la cambias en Mi cuenta.
- Los links de recuperación se guardan como hash, expiran en 30 minutos y se invalidan al usarse o al cambiar la contraseña.
