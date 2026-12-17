// Quién vuelve a probar una corrección (D-021). Son fragmentos de SQL para usar dentro de las
// consultas: así el portal, el seguimiento y el panel aplican la misma regla.

/** Un pedido de revalidación que nadie respondió ni se canceló, sobre el alias `v`. */
export const PENDIENTE = (v = "v") => `(${v}.ejecucion_id is null and ${v}.cancelada_at is null)`;

/**
 * Quiénes probaron la incidencia `inc` (una expresión SQL): quien hizo la observación que la
 * originó, quienes hicieron las observaciones vinculadas y quienes ya la volvieron a probar.
 * Devuelve perfiles principales: una persona con dos perfiles unificados es una sola (D-022).
 */
export const PROBARON = (inc: string) => `(
  select coalesce(rp.unificado_en, rp.id) from relevadores rp where rp.id in (
    select e.relevador_id from incidencias ii join ejecuciones e on e.id = ii.ejecucion_id where ii.id = ${inc}
    union select e.relevador_id from revisiones_observacion ro join ejecuciones e on e.id = ro.ejecucion_id where ro.incidencia_id = ${inc}
    union select e.relevador_id from revalidaciones vv join ejecuciones e on e.id = vv.ejecucion_id where vv.incidencia_id = ${inc}
  )
)`;

/**
 * El pedido `v` lo puede responder el relevador `rel` (un parámetro, p. ej. "$2"): lo probó
 * antes, el equipo lo abrió a todos, o nadie la había probado (la cargó el equipo).
 */
export const PARA = (rel: string, v = "v") =>
  `(${v}.abierta_at is not null or not exists ${PROBARON(`${v}.incidencia_id`)} or ${rel}::uuid in ${PROBARON(`${v}.incidencia_id`)})`;

/** Los nombres de quienes pueden responder los pedidos pendientes de la prueba `codigo`. */
export const ESPERA_A = (codigo: string) => `array(
  select distinct rl.nombre from revalidaciones ve, relevadores rl
   where ve.prueba_codigo = ${codigo} and ${PENDIENTE("ve")} and ve.abierta_at is null and rl.id in ${PROBARON("ve.incidencia_id")}
   order by 1
)`;
