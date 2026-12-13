import { config } from "../agent.config";
import { generarEmbedding } from "../agent.llm";
import {
  guardarEmbedding,
  listarVariantesConConocimiento,
} from "../agent.repository";

async function actualizarEmbeddingsReales(): Promise<void> {
  console.log("Leyendo variantes activas y base_conocimiento...");

  const items = await listarVariantesConConocimiento();
  const modelo = config.ollama.embedModel;

  for (const item of items) {
    const textoContexto =
      item.texto_contexto && item.texto_contexto.trim().length > 0
        ? item.texto_contexto.trim()
        : [
            `${item.sku} | ${item.nombre_producto} — ${item.atributo}`,
            `Marca: ${item.marca}`,
            `Categoría: ${item.categoria}`,
            `Ubicación: ${item.ubicacion}`,
            `Palabras clave: ${item.tags_busqueda}`,
            `Descripción: ${item.descripcion_ia || item.descripcion || ""}`,
          ].join(" | ");

    console.log(
      `Generando embedding para variante #${item.variante_id} (${item.sku})...`
    );
    const vector = await generarEmbedding(textoContexto);
    const vectorLiteral = JSON.stringify(vector);

    await guardarEmbedding(
      item.variante_id,
      textoContexto,
      vectorLiteral,
      modelo
    );
  }

  console.log(`¡${items.length} vectores actualizados en MySQL 9 con éxito!`);
  process.exit(0);
}

actualizarEmbeddingsReales().catch((err) => {
  console.error("Error actualizando vectores:", err);
  process.exit(1);
});
