// Limpieza y normalización de texto de entrada, más detección de intenciones.
// Las regex se conservan textualmente respecto de la implementación original.

export function normalizarConsultaFerreteria(texto: string): string {
  return texto
    .replace(/\bmedia\s+pulgada\b/gi, '1/2"')
    .replace(/\bcuarto\s+(?:de\s+)?pulgada\b/gi, '1/4"')
    .replace(/\btres\s+cuartos\s+(?:de\s+)?pulgada\b/gi, '3/4"')
    .replace(/(\d+(?:\/\d+)?)\s*pulgadas?\b/gi, '$1"')
    .replace(/(\d+)\s*mil[ií]metros?\b/gi, "$1mm")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function esPreguntaDeCategorias(texto: string): boolean {
  return /\b(categoria|categorias|categoría|categorías|rubro|rubros|que venden|qué venden|que trabajan|qué trabajan|catalogo|catálogo)\b/i.test(
    texto
  );
}

export function esConsultaAsesoramiento(texto: string): boolean {
  return /(mas barato|más barato|mas economico|más económico|menor precio|comparar|diferencia|colgar|clavar|atornillar|pegar|cortar|agujerear|fijar|que me podes|qué me podés|que me sirve|qué me sirve|recomenda|recomendame|como hago|cómo hago)\b/i.test(
    texto
  );
}

export interface IntencionesConsulta {
  pideFijar: boolean;
  pideCortar: boolean;
}

export function detectarIntenciones(texto: string): IntencionesConsulta {
  return {
    pideFijar: /\b(fijar|atornillar|unir|sujetar|ajustar|colgar)\b/i.test(texto),
    pideCortar: /\b(cortar|corte|desbastar|amoladora|sierra|lijar)\b/i.test(texto),
  };
}
