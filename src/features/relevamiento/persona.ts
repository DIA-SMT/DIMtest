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

/**
 * Como DE_LA_PERSONA, pero también vale si la persona de `col` le pasó su seguimiento a la de
 * `param` (D-029). Solo para decidir qué expedientes sigue alguien, nunca para la autoría.
 */
export const LO_SIGUE = (col: string, param: string) => `${col} in (
  select pp.id from relevadores pp
    join relevadores pr on pr.id = coalesce(pp.unificado_en, pp.id)
   where (select coalesce(px.unificado_en, px.id) from relevadores px where px.id = ${param}::uuid) in (
           pr.id,
           (select coalesce(ps.unificado_en, ps.id) from relevadores ps where ps.id = pr.seguimiento_lo_hace)
         )
)`;
