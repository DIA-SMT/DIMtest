// «Recientes» (D-026): lo último que hicieron los relevadores en el portal, con el detalle de cada
// cosa. Solo lee: junta lo que ya queda registrado (sesiones, ejecuciones, mensajes, sugerencias y
// pases de una revalidación). Nada nuevo se guarda para armarla.
import type { Consulta } from "@/lib/db";
import type { Prioridad } from "@/domain/prioridades";
import type { Resultado } from "@/domain/resultados";
import { DE_LA_PERSONA } from "@/features/relevamiento/persona";

export const TIPOS_RECIENTE = ["prueba", "mensaje", "sugerencia", "pase", "ingreso"] as const;
export type TipoReciente = (typeof TIPOS_RECIENTE)[number];

export const NOMBRE_TIPO_RECIENTE: Record<TipoReciente, string> = {
  prueba: "Pruebas",
  mensaje: "Mensajes en Seguimiento",
  sugerencia: "Sugerencias",
  pase: "Pruebas pasadas a otro",
  ingreso: "Ingresos al portal",
};

export function esTipoReciente(v: unknown): v is TipoReciente {
  return typeof v === "string" && (TIPOS_RECIENTE as readonly string[]).includes(v);
}

export interface Reciente {
  tipo: TipoReciente;
  fecha: Date;
  /** El nombre con el que lo hizo (como quedó registrado). */
  nombre: string;
  /** Prueba sobre la que actuó, si corresponde. */
  codigo: string | null;
  que_probar: string | null;
  modulo: string | null;
  /** Prueba: el resultado. */
  resultado: Resultado | null;
  /** Prueba: la observación. Mensaje: lo que escribió. Sugerencia: el detalle. Pase: a quién. */
  texto: string;
  /** Prueba: el caso que usó. Sugerencia: el título. */
  caso: string;
  prioridad: Prioridad | null;
  revalidacion: boolean;
  repetida: boolean;
  evidencias: number;
  /** Número de la observación (prueba), del expediente del mensaje o de la sugerencia. */
  numero: number | null;
  /** Mensaje: a qué expediente («OBS», «INC» o «SUG»). Sugerencia: su tipo. */
  sobre: string | null;
}

export interface FiltrosRecientes {
  relevadorId?: string;
  /** Sin tipo: todo menos los ingresos al portal, que son muchos y dicen poco. «todo»: también los ingresos. */
  tipo?: TipoReciente | "todo";
  pagina?: number;
  porPagina?: number;
}

/**
 * Lo que hicieron los relevadores, lo más nuevo primero. El filtro por relevador reconoce a la
 * persona por cualquiera de sus perfiles (D-022).
 */
export async function recientes(q: Consulta, f: FiltrosRecientes = {}): Promise<{ filas: Reciente[]; total: number }> {
  const porPagina = f.porPagina ?? 40;
  const pagina = Math.max(1, f.pagina ?? 1);
  const de = (col: string) => `($1::uuid is null or ${DE_LA_PERSONA(col, "$1")})`;
  const sql = `
    select 'prueba' as tipo, e.creada_at as fecha, e.relevador_nombre as nombre, e.prueba_codigo as codigo, p.que_probar,
           m.nombre as modulo, e.resultado, e.observaciones as texto, e.caso_usado as caso, e.prioridad_sugerida as prioridad,
           e.es_revalidacion as revalidacion, e.repetida,
           (select count(*)::int from evidencias ev where ev.ejecucion_id = e.id) as evidencias, e.numero, null::text as sobre
      from ejecuciones e join pruebas p on p.codigo = e.prueba_codigo join modulos m on m.codigo = p.modulo_codigo
     where ${de("e.relevador_id")}
    union all
    select 'mensaje', ms.creado_at, ms.autor_nombre, coalesce(eo.prueba_codigo, io.prueba_codigo), pm.que_probar,
           mm.nombre, null, ms.texto, coalesce(so.titulo, ''), null, false, false, 0,
           coalesce(eo.numero, io.numero, so.numero),
           case when ms.ejecucion_id is not null then 'OBS' when ms.incidencia_id is not null then 'INC' else 'SUG' end
      from mensajes_seguimiento ms
      left join ejecuciones eo on eo.id = ms.ejecucion_id
      left join incidencias io on io.id = ms.incidencia_id
      left join sugerencias so on so.id = ms.sugerencia_id
      left join pruebas pm on pm.codigo = coalesce(eo.prueba_codigo, io.prueba_codigo)
      left join modulos mm on mm.codigo = pm.modulo_codigo
     where ms.autor = 'relevador' and ${de("ms.relevador_id")}
    union all
    select 'sugerencia', s.creada_at, s.relevador_nombre, null, null, ms2.nombre, null, s.detalle, s.titulo, null, false, false,
           (select count(*)::int from evidencias ev where ev.sugerencia_id = s.id),
           s.numero, s.tipo
      from sugerencias s left join modulos ms2 on ms2.codigo = s.modulo_codigo
     where ${de("s.relevador_id")}
    union all
    select 'pase', ev.creado_at, regexp_replace(ev.usuario_nombre, ' \\(relevador\\)$', ''), i.prueba_codigo, pp.que_probar,
           mp.nombre, null, ev.comentario, '', null, false, false, 0, i.numero, 'INC'
      from incidencia_eventos ev join incidencias i on i.id = ev.incidencia_id
      join pruebas pp on pp.codigo = i.prueba_codigo join modulos mp on mp.codigo = pp.modulo_codigo
     where ev.tipo = 'revalidacion' and ev.valor_nuevo = 'pasada'
       and ($1::uuid is null or ev.usuario_nombre in (
         select x.nombre || ' (relevador)' from relevadores x where ${DE_LA_PERSONA("x.id", "$1")}))
    union all
    select 'ingreso', se.creada_at, r.nombre, null, null, null, null, '', '', null, false, false, 0, null, null
      from sesiones_relevador se join relevadores r on r.id = se.relevador_id
     where ${de("se.relevador_id")}`;
  const params = [f.relevadorId ?? null, f.tipo ?? null];
  const [{ total }] = await q<{ total: number }>(`select count(*)::int as total from (${sql}) a where (($2::text is null and a.tipo <> 'ingreso') or $2 = 'todo' or a.tipo = $2)`, params);
  const filas = await q<Reciente>(
    `select * from (${sql}) a where (($2::text is null and a.tipo <> 'ingreso') or $2 = 'todo' or a.tipo = $2) order by fecha desc limit $3 offset $4`,
    [...params, porPagina, (pagina - 1) * porPagina],
  );
  return { filas, total };
}

export interface ProbandoAhora {
  codigo: string;
  que_probar: string;
  nombre: string;
  desde: Date;
}

/** Quién tiene una prueba abierta en este momento (reservas vigentes). */
export async function probandoAhora(q: Consulta): Promise<ProbandoAhora[]> {
  return q<ProbandoAhora>(
    `select r.prueba_codigo as codigo, p.que_probar, r.relevador_nombre as nombre, r.desde
       from reservas r join pruebas p on p.codigo = r.prueba_codigo
      where r.vence_at > now() order by r.desde desc`,
  );
}
