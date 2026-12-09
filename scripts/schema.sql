-- Vigil Parfums: tabla de productos + catálogo inicial
-- Pégalo completo en el editor SQL de tu base (Netlify DB / Neon) y ejecútalo.
-- Es seguro ejecutarlo más de una vez: no duplica ni sobreescribe productos.

CREATE TABLE IF NOT EXISTS products (
  id             TEXT PRIMARY KEY,
  nombre         TEXT NOT NULL,
  notas          TEXT NOT NULL DEFAULT '',
  categoria      TEXT NOT NULL CHECK (categoria IN ('mujer', 'hombre', 'unisex')),
  ml             INTEGER NOT NULL CHECK (ml > 0),
  precio         INTEGER NOT NULL CHECK (precio > 0),  -- en centavos: 8900 = $89.00
  color          TEXT NOT NULL DEFAULT '#c8b89a',
  imagen         TEXT,
  activo         BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO products (id, nombre, notas, categoria, ml, precio, color) VALUES
  ('noir-oud', 'Noir Oud', 'Oud, ámbar, cuero', 'hombre', 100, 8900, '#2b1d14'),
  ('rosa-velvet', 'Rosa Velvet', 'Rosa damascena, peonía, almizcle', 'mujer', 75, 7500, '#c9677b'),
  ('citrus-bloom', 'Citrus Bloom', 'Bergamota, neroli, té blanco', 'unisex', 100, 6200, '#e8b84a'),
  ('bosque-azul', 'Bosque Azul', 'Cedro, lavanda, sal marina', 'hombre', 100, 6900, '#2f5d7c'),
  ('jardin-blanco', 'Jardín Blanco', 'Jazmín, tuberosa, vainilla', 'mujer', 50, 5800, '#d8cfc0'),
  ('humo-sandalo', 'Humo & Sándalo', 'Sándalo, incienso, pimienta rosa', 'unisex', 100, 9500, '#6b4f3a'),
  ('flor-de-azahar', 'Flor de Azahar', 'Azahar, mandarina, miel', 'mujer', 50, 5400, '#f2c48d'),
  ('peonia-rose', 'Peonía Rosé', 'Peonía, lichi, rosa búlgara', 'mujer', 75, 7200, '#e8a3b0'),
  ('vainilla-noir', 'Vainilla Noir', 'Vainilla bourbon, haba tonka, ron', 'mujer', 100, 8400, '#3a2a24'),
  ('iris-poudre', 'Iris Poudré', 'Iris, violeta, almizcle blanco', 'mujer', 75, 9200, '#b9a7c9'),
  ('vetiver-seco', 'Vetiver Seco', 'Vetiver, toronja, pimienta negra', 'hombre', 100, 7400, '#5c6b4a'),
  ('tabaco-real', 'Tabaco Real', 'Hoja de tabaco, miel, cacao', 'hombre', 100, 9800, '#7a4a2a'),
  ('brisa-atlantica', 'Brisa Atlántica', 'Notas marinas, menta, ámbar gris', 'hombre', 100, 6400, '#7fb2c9'),
  ('cardamomo-cedro', 'Cardamomo & Cedro', 'Cardamomo, cedro del Atlas, gamuza', 'hombre', 75, 7900, '#a07d52'),
  ('higo-verde', 'Higo Verde', 'Higo, hoja de higuera, leche de coco', 'unisex', 100, 7100, '#8aa36b'),
  ('te-matcha', 'Té Matcha', 'Matcha, jazmín, cedro blanco', 'unisex', 50, 5600, '#9bb07a'),
  ('ambar-solar', 'Ámbar Solar', 'Ámbar, benjuí, flor de tiaré', 'unisex', 100, 8800, '#d99a3c'),
  ('lluvia-de-pimienta', 'Lluvia de Pimienta', 'Pimienta rosa, iris, pachulí', 'unisex', 75, 8100, '#9c4a5a')
ON CONFLICT (id) DO NOTHING;

-- Verificación: debe mostrar 18 filas
SELECT id, nombre, categoria, ml, precio / 100.0 AS precio, activo FROM products ORDER BY creado_en;
