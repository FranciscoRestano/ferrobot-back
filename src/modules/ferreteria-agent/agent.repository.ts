import mysql, { type Pool } from "mysql2/promise";
import { config } from "./agent.config";
import type {
  CatalogoResumenRow,
  FilaVectorial,
  VarianteAgente,
  VarianteConocimientoRow,
} from "./agent.types";

export interface OpcionesPool {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export function crearPool(opciones: OpcionesPool = config.db): Pool {
  return mysql.createPool({
    host: opciones.host,
    port: opciones.port,
    user: opciones.user,
    password: opciones.password,
    database: opciones.database,
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
  });
}

// Pool compartido por el agente y por los scripts.
export const pool: Pool = crearPool();

export async function pingDb(): Promise<void> {
  await pool.query("SELECT 1");
}

export async function cargarFilasVectoriales(): Promise<FilaVectorial[]> {
  const [rows] = await pool.query(`
    SELECT
      v.variante_id,
      v.producto_id,
      v.sku,
      v.nombre_producto,
      v.atributo,
      v.marca,
      v.categoria,
      v.precio_venta,
      v.stock_actual,
      v.stock_minimo,
      v.estado_stock,
      v.ubicacion,
      v.tags_busqueda,
      bc.texto_contexto,
      VECTOR_TO_STRING(bc.embedding) AS embedding_str
    FROM v_ia_catalogo_mostrador v
    INNER JOIN base_conocimiento bc ON bc.variante_id = v.variante_id
    WHERE bc.embedding IS NOT NULL
    ORDER BY v.variante_id ASC
  `);

  return rows as unknown as FilaVectorial[];
}

export async function listarVariantes(): Promise<VarianteAgente[]> {
  const [rows] = await pool.query(`
    SELECT
      variante_id,
      producto_id,
      sku,
      nombre_producto,
      atributo,
      marca,
      categoria,
      precio_venta,
      stock_actual,
      stock_minimo,
      estado_stock,
      ubicacion
    FROM v_ia_catalogo_mostrador
    ORDER BY variante_id ASC
  `);

  return rows as unknown as VarianteAgente[];
}

export async function listarCatalogoResumen(): Promise<CatalogoResumenRow[]> {
  const [rows] = await pool.query(`
    SELECT DISTINCT categoria, nombre_producto AS producto, marca
    FROM v_ia_catalogo_mostrador
    ORDER BY categoria ASC, nombre_producto ASC
  `);

  return rows as unknown as CatalogoResumenRow[];
}

export async function listarVariantesConConocimiento(): Promise<
  VarianteConocimientoRow[]
> {
  const [rows] = await pool.query(`
    SELECT
      v.variante_id,
      v.sku,
      v.nombre_producto,
      v.atributo,
      v.marca,
      v.categoria,
      v.ubicacion,
      v.tags_busqueda,
      v.descripcion,
      v.descripcion_ia,
      bc.texto_contexto
    FROM v_ia_catalogo_mostrador v
    LEFT JOIN base_conocimiento bc ON bc.variante_id = v.variante_id
    ORDER BY v.variante_id ASC
  `);

  return rows as unknown as VarianteConocimientoRow[];
}

export async function guardarEmbedding(
  varianteId: number,
  textoContexto: string,
  vectorLiteral: string,
  modelo: string
): Promise<void> {
  await pool.query(
    `INSERT INTO base_conocimiento (variante_id, texto_contexto, embedding, modelo_embedding)
     VALUES (?, ?, STRING_TO_VECTOR(?), ?)
     ON DUPLICATE KEY UPDATE
       texto_contexto = VALUES(texto_contexto),
       embedding = STRING_TO_VECTOR(?),
       modelo_embedding = VALUES(modelo_embedding)`,
    [varianteId, textoContexto, vectorLiteral, modelo, vectorLiteral, modelo]
  );
}
