-- Vigil Parfums: esquema completo de la base de datos
-- NOTA: la app crea estas tablas sola la primera vez que se usa. Este archivo es
-- solo por si prefieres crearlas a mano en el SQL Editor (es seguro repetirlo).

-- ===== Productos =====
CREATE TABLE IF NOT EXISTS products (
  id             TEXT PRIMARY KEY,
  nombre         TEXT NOT NULL,
  notas          TEXT NOT NULL DEFAULT '',
  descripcion    TEXT NOT NULL DEFAULT '',
  categoria      TEXT NOT NULL CONSTRAINT products_categoria_check CHECK (categoria IN ('mujer', 'hombre', 'nino', 'unisex')),
  ml             INTEGER NOT NULL CHECK (ml > 0),
  precio         INTEGER NOT NULL CHECK (precio > 0),  -- en centavos: 8900 = $89.00
  color          TEXT NOT NULL DEFAULT '#c8b89a',
  imagen         TEXT,                                 -- /api/images/<id> si se subió una foto
  stock          INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  activo         BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Si tu tabla es anterior al stock:
ALTER TABLE products ADD COLUMN IF NOT EXISTS stock INTEGER NOT NULL DEFAULT 10 CHECK (stock >= 0);
ALTER TABLE products ALTER COLUMN stock SET DEFAULT 0;
-- Si tu tabla es anterior a la descripción y a la categoría Niño:
ALTER TABLE products ADD COLUMN IF NOT EXISTS descripcion TEXT NOT NULL DEFAULT '';
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_categoria_check;
ALTER TABLE products ADD CONSTRAINT products_categoria_check CHECK (categoria IN ('mujer', 'hombre', 'nino', 'unisex'));

-- ===== Ajustes (contraseña cifrada del admin, correo de recuperación) =====
CREATE TABLE IF NOT EXISTS settings (
  clave          TEXT PRIMARY KEY,
  valor          TEXT NOT NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Fotos de productos (subidas desde el admin) =====
CREATE TABLE IF NOT EXISTS images (
  id        TEXT PRIMARY KEY,
  tipo      TEXT NOT NULL,
  datos     BYTEA NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Pedidos =====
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
  -- Envío (Shippo)
  envio_costo     INTEGER NOT NULL DEFAULT 0,
  envio_proveedor TEXT,
  envio_servicio  TEXT,
  envio_token     TEXT,
  envio_rate      TEXT,
  guia_url        TEXT,
  rastreo         TEXT,
  rastreo_url     TEXT,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_email_fecha ON orders (lower(email), creado_en);

-- ===== Catálogo inicial =====
INSERT INTO products (id, nombre, notas, categoria, ml, precio, color, stock) VALUES
  ('noir-oud', 'Noir Oud', 'Oud, ámbar, cuero', 'hombre', 100, 8900, '#2b1d14', 10),
  ('rosa-velvet', 'Rosa Velvet', 'Rosa damascena, peonía, almizcle', 'mujer', 75, 7500, '#c9677b', 10),
  ('citrus-bloom', 'Citrus Bloom', 'Bergamota, neroli, té blanco', 'unisex', 100, 6200, '#e8b84a', 10),
  ('bosque-azul', 'Bosque Azul', 'Cedro, lavanda, sal marina', 'hombre', 100, 6900, '#2f5d7c', 10),
  ('jardin-blanco', 'Jardín Blanco', 'Jazmín, tuberosa, vainilla', 'mujer', 50, 5800, '#d8cfc0', 10),
  ('humo-sandalo', 'Humo & Sándalo', 'Sándalo, incienso, pimienta rosa', 'unisex', 100, 9500, '#6b4f3a', 10),
  ('flor-de-azahar', 'Flor de Azahar', 'Azahar, mandarina, miel', 'mujer', 50, 5400, '#f2c48d', 10),
  ('peonia-rose', 'Peonía Rosé', 'Peonía, lichi, rosa búlgara', 'mujer', 75, 7200, '#e8a3b0', 10),
  ('vainilla-noir', 'Vainilla Noir', 'Vainilla bourbon, haba tonka, ron', 'mujer', 100, 8400, '#3a2a24', 10),
  ('iris-poudre', 'Iris Poudré', 'Iris, violeta, almizcle blanco', 'mujer', 75, 9200, '#b9a7c9', 10),
  ('vetiver-seco', 'Vetiver Seco', 'Vetiver, toronja, pimienta negra', 'hombre', 100, 7400, '#5c6b4a', 10),
  ('tabaco-real', 'Tabaco Real', 'Hoja de tabaco, miel, cacao', 'hombre', 100, 9800, '#7a4a2a', 10),
  ('brisa-atlantica', 'Brisa Atlántica', 'Notas marinas, menta, ámbar gris', 'hombre', 100, 6400, '#7fb2c9', 10),
  ('cardamomo-cedro', 'Cardamomo & Cedro', 'Cardamomo, cedro del Atlas, gamuza', 'hombre', 75, 7900, '#a07d52', 10),
  ('higo-verde', 'Higo Verde', 'Higo, hoja de higuera, leche de coco', 'unisex', 100, 7100, '#8aa36b', 10),
  ('te-matcha', 'Té Matcha', 'Matcha, jazmín, cedro blanco', 'unisex', 50, 5600, '#9bb07a', 10),
  ('ambar-solar', 'Ámbar Solar', 'Ámbar, benjuí, flor de tiaré', 'unisex', 100, 8800, '#d99a3c', 10),
  ('lluvia-de-pimienta', 'Lluvia de Pimienta', 'Pimienta rosa, iris, pachulí', 'unisex', 75, 8100, '#9c4a5a', 10),
  ('nube-de-algodon', 'Nube de Algodón', 'Algodón de azúcar, pera, almizcle suave', 'nino', 50, 3900, '#f3b6c8', 10),
  ('pequeno-explorador', 'Pequeño Explorador', 'Manzana verde, menta, madera blanca', 'nino', 50, 3900, '#7cc4a4', 10),
  ('burbujas-de-mar', 'Burbujas de Mar', 'Brisa marina, limón, talco', 'nino', 50, 3600, '#8cc8e8', 10),
  ('dulce-travesura', 'Dulce Travesura', 'Fresa, vainilla, galleta', 'nino', 50, 3600, '#f2a65a', 10)
ON CONFLICT (id) DO NOTHING;

-- Verificación
SELECT id, nombre, categoria, precio / 100.0 AS precio, stock, activo FROM products ORDER BY creado_en;
