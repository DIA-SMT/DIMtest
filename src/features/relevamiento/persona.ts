// Una persona puede tener más de un perfil de relevador: el equipo los unifica (D-022). El perfil
// unificado apunta al principal y nada de lo registrado se reescribe; estas piezas de SQL hacen
// que cada consulta reconozca a la persona por cualquiera de sus perfiles.

/** El perfil principal de la fila de relevadores `r`. */
export const PRINCIPAL = (r = "r") => `coalesce(${r}.unificado_en, ${r}.id)`;

/**
 * La columna `col` (un relevador_id) es de la misma persona que el relevador `param` (por
 * ejemplo "$1"), sea su perfil principal o uno unificado. Con `param` nulo, nunca.
 */
export const DE_LA_PERSONA = (col: string, param: string) => `${col} in (
  select pp.id from relevadores pp
   where coalesce(pp.unificado_en, pp.id) = (select coalesce(px.unificado_en, px.id) from relevadores px where px.id = ${param}::uuid)
)`;
