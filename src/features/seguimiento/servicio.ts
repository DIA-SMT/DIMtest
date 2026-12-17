// Seguimiento con la DIM (D-019). Funciones sobre `q` (una transacción), probadas en
// tests/integracion/seguimiento.test.ts. Nunca se loguea el texto de un mensaje.
//
// Un expediente es una observación amarilla o roja (OBS) mientras el equipo no la toma como
// error; cuando la toma, pasa a ser la incidencia (INC) y arrastra sus mensajes. Las
// sugerencias (SUG) son expedientes desde que se escriben.
import type { Consulta } from "@/lib/db";
import { solucionParaRelevador } from "@/domain/revalidaciones";
import type { Resultado } from "@/domain/resultados";
import {
  armarLinea,
  claveExpediente,
  claveVisto,
  esperaRespuesta,
  estadoIncidenciaParaRelevador,
  estadoObservacionParaRelevador,
  estadoSugerenciaParaRelevador,
  eventosIncidenciaParaRelevador,
  eventosSugerenciaParaRelevador,
  hayNovedad,
  MENSAJES_POR_HORA,
  problemaMensaje,
  type Clave,
  type EstadoExpediente,
  type ItemLinea,
  type TipoExpediente,
} from "@/domain/seguimiento";
import type { EstadoIncidencia } from "@/domain/incidencias";
import type { EstadoSugerencia } from "@/domain/sugerencias";
import { ErrorDominio } from "@/lib/errores";
import type { Actor } from "@/features/incidencias/servicio";
import { DE_LA_PERSONA } from "@/features/relevamiento/persona";
import { PARA, PENDIENTE } from "@/features/relevamiento/quien-revalida";

export interface ResumenExpediente {
  /** OBS-0012 */
  clave: string;
  tipo: TipoExpediente;
  numero: number;
  /** Id de la ejecución, la incidencia o la sugerencia. */
  id: string;
  titulo: string;
  prueba: string | null;
  modulo: string | null;
  /** Quien lo abrió: el relevador que observó o sugirió. */
  autor: string;
  resultado: Resultado | null;
  estado: EstadoExpediente;
  /** El estado como lo nombra la base (para el panel). */
  estadoInterno: string;
  creadoAt: Date;
  /** Lo abrió este relevador, una observación suya lo originó, lo volvió a probar o escribió en él. */
  mio: boolean;
  mensajes: number;
  ultimaEquipo: Date | null;
  ultimaRelevador: Date | null;
  ultimaActividad: Date;
  /** Hay algo del equipo que este relevador todavía no vio (solo si es suyo). */
  novedad: boolean;
  /** Un relevador escribió y el equipo todavía no respondió. */
  esperaRespuesta: boolean;
}

interface FilaBase {
  id: string;
  numero: number;
  prueba: string | null;
  titulo: string;
  modulo: string | null;
  autor: string;
  resultado: Resultado | null;
  creada_at: Date;
  mio: boolean;
  ultima_equipo: Date | null;
  ultima_relevador: Date | null;
  mensajes: number;
}

// Una observación se vincula a una incidencia por la incidencia misma o por su clasificación.
const SELECT_VINCULADAS = `select i.id as incidencia_id, i.ejecucion_id from incidencias i where i.ejecucion_id is not null
  union
  select r.incidencia_id, r.ejecucion_id from revisiones_observacion r where r.incidencia_id is not null`;
const VINCULADAS = `vinculadas as (${SELECT_VINCULADAS})`;
/** Las observaciones vinculadas a la incidencia $1. */
const DE_LA_INCIDENCIA = `(select v.ejecucion_id from (${SELECT_VINCULADAS}) v where v.incidencia_id = $1)`;

// Los mensajes de una incidencia incluyen los que se escribieron en sus observaciones antes de que fuera incidencia.
const MENSAJES_INCIDENCIA = `msj as (
  select coalesce(x.incidencia_id, v.incidencia_id) as incidencia_id, x.id, x.autor, x.relevador_id, x.creado_at
    from mensajes_seguimiento x left join vinculadas v on v.ejecucion_id = x.ejecucion_id
   where x.incidencia_id is not null or v.incidencia_id is not null
)`;

async function observaciones(q: Consulta, relevadorId: string | null, numero: number | null) {
  return q<FilaBase & { informativa: boolean }>(
    `select e.id, e.numero, e.prueba_codigo as prueba, p.que_probar as titulo, m.nombre as modulo, e.relevador_nombre as autor,
            e.resultado, e.creada_at, coalesce(r.clasificacion = 'informativa', false) as informativa,
            coalesce(${DE_LA_PERSONA("e.relevador_id", "$1")}
                     or exists (select 1 from mensajes_seguimiento x where x.ejecucion_id = e.id and ${DE_LA_PERSONA("x.relevador_id", "$1")}), false) as mio,
            greatest((select max(x.creado_at) from mensajes_seguimiento x where x.ejecucion_id = e.id and x.autor = 'equipo'),
                     case when r.clasificacion = 'informativa' then r.revisada_at end) as ultima_equipo,
            (select max(x.creado_at) from mensajes_seguimiento x where x.ejecucion_id = e.id and x.autor = 'relevador') as ultima_relevador,
            (select count(*)::int from mensajes_seguimiento x where x.ejecucion_id = e.id) as mensajes
       from ejecuciones e
       join pruebas p on p.codigo = e.prueba_codigo
       join modulos m on m.codigo = p.modulo_codigo
       left join revisiones_observacion r on r.ejecucion_id = e.id
      where e.resultado in ('parcial', 'no_funciona')
        and r.incidencia_id is null
        and not exists (select 1 from incidencias i where i.ejecucion_id = e.id)
        -- Volver a probar algo corregido se cuenta en la incidencia, no abre otro expediente.
        and not exists (select 1 from revalidaciones v where v.ejecucion_id = e.id)
        and ($2::int is null or e.numero = $2)`,
    [relevadorId, numero],
  );
}

async function incidencias(q: Consulta, relevadorId: string | null, numero: number | null) {
  return q<FilaBase & { estado: EstadoIncidencia; ultima_revalidacion: Resultado | null }>(
    `with ${VINCULADAS}, ${MENSAJES_INCIDENCIA}
     select i.id, i.numero, i.prueba_codigo as prueba, p.que_probar as titulo, m.nombre as modulo, i.reportada_por as autor,
            (select e.resultado from vinculadas v join ejecuciones e on e.id = v.ejecucion_id
              where v.incidencia_id = i.id order by e.creada_at limit 1) as resultado,
            i.reportada_at as creada_at, i.estado,
            -- El resultado de la nueva prueba que respondió al último pedido (null si todavía nadie la probó).
            (select e.resultado from revalidaciones rv left join ejecuciones e on e.id = rv.ejecucion_id
              where rv.incidencia_id = i.id and rv.cancelada_at is null order by rv.solicitada_at desc limit 1) as ultima_revalidacion,
            coalesce(${DE_LA_PERSONA("i.reportada_por_relevador_id", "$1")}
                     or exists (select 1 from vinculadas v join ejecuciones e on e.id = v.ejecucion_id
                                 where v.incidencia_id = i.id and ${DE_LA_PERSONA("e.relevador_id", "$1")})
                     -- Quien la volvió a probar también la sigue.
                     or exists (select 1 from revalidaciones rv join ejecuciones e on e.id = rv.ejecucion_id
                                 where rv.incidencia_id = i.id and ${DE_LA_PERSONA("e.relevador_id", "$1")})
                     or exists (select 1 from msj where msj.incidencia_id = i.id and ${DE_LA_PERSONA("msj.relevador_id", "$1")}), false) as mio,
            greatest((select max(msj.creado_at) from msj where msj.incidencia_id = i.id and msj.autor = 'equipo'),
                     (select max(ev.creado_at) from incidencia_eventos ev
                       where ev.incidencia_id = i.id and ev.tipo in ('creada', 'estado', 'solucion'))) as ultima_equipo,
            (select max(msj.creado_at) from msj where msj.incidencia_id = i.id and msj.autor = 'relevador') as ultima_relevador,
            (select count(*)::int from msj where msj.incidencia_id = i.id) as mensajes
       from incidencias i
       join pruebas p on p.codigo = i.prueba_codigo
       join modulos m on m.codigo = p.modulo_codigo
      -- Solo las que nacieron de una observación de la DIM: las que carga el equipo son internas.
      where exists (select 1 from vinculadas v where v.incidencia_id = i.id)
        and ($2::int is null or i.numero = $2)`,
    [relevadorId, numero],
  );
}

async function sugerencias(q: Consulta, relevadorId: string | null, numero: number | null) {
  return q<FilaBase & { estado: EstadoSugerencia }>(
    `select s.id, s.numero, null::text as prueba, s.titulo, m.nombre as modulo, s.relevador_nombre as autor, null::text as resultado,
            s.creada_at, s.estado,
            coalesce(${DE_LA_PERSONA("s.relevador_id", "$1")}
                     or exists (select 1 from mensajes_seguimiento x where x.sugerencia_id = s.id and ${DE_LA_PERSONA("x.relevador_id", "$1")}), false) as mio,
            greatest((select max(x.creado_at) from mensajes_seguimiento x where x.sugerencia_id = s.id and x.autor = 'equipo'),
                     (select max(ev.creado_at) from sugerencia_eventos ev where ev.sugerencia_id = s.id)) as ultima_equipo,
            (select max(x.creado_at) from mensajes_seguimiento x where x.sugerencia_id = s.id and x.autor = 'relevador') as ultima_relevador,
            (select count(*)::int from mensajes_seguimiento x where x.sugerencia_id = s.id) as mensajes
       from sugerencias s left join modulos m on m.codigo = s.modulo_codigo
      where ($2::int is null or s.numero = $2)`,
    [relevadorId, numero],
  );
}

/**
 * Todos los expedientes, los de actividad más reciente primero. Con `relevadorId` marca cuáles
 * son suyos y cuáles tienen novedades para él; sin él (el panel), ninguno es «mío».
 */
export async function listarExpedientes(
  q: Consulta,
  opciones: { relevadorId?: string | null; clave?: Clave } = {},
): Promise<ResumenExpediente[]> {
  const relevadorId = opciones.relevadorId ?? null;
  const tipo = opciones.clave?.tipo;
  const numero = opciones.clave?.numero ?? null;
  const vistos = new Map<string, Date>();
  if (relevadorId) {
    const filas = await q<{ expediente: string; visto_at: Date }>(
      "select expediente, visto_at from seguimiento_vistos where relevador_id = $1",
      [relevadorId],
    );
    for (const f of filas) vistos.set(f.expediente, f.visto_at);
  }

  const resumir = (t: TipoExpediente, f: FilaBase, estado: EstadoExpediente, estadoInterno: string): ResumenExpediente => {
    const ultimaActividad = [f.creada_at, f.ultima_equipo, f.ultima_relevador]
      .filter((d): d is Date => !!d)
      .reduce((a, b) => (b.getTime() > a.getTime() ? b : a));
    return {
      clave: claveExpediente(t, f.numero),
      tipo: t,
      numero: f.numero,
      id: f.id,
      titulo: f.titulo,
      prueba: f.prueba,
      modulo: f.modulo,
      autor: f.autor,
      resultado: f.resultado,
      estado,
      estadoInterno,
      creadoAt: f.creada_at,
      mio: f.mio,
      mensajes: f.mensajes,
      ultimaEquipo: f.ultima_equipo,
      ultimaRelevador: f.ultima_relevador,
      ultimaActividad,
      novedad: f.mio && hayNovedad(f.ultima_equipo, vistos.get(claveVisto({ tipo: t, numero: f.numero })) ?? null),
      esperaRespuesta: esperaRespuesta(f.ultima_relevador, f.ultima_equipo),
    };
  };

  const todos: ResumenExpediente[] = [];
  if (!tipo || tipo === "OBS") {
    for (const f of await observaciones(q, relevadorId, numero)) {
      todos.push(resumir("OBS", f, estadoObservacionParaRelevador(f.informativa), f.informativa ? "informativa" : "sin_revisar"));
    }
  }
  if (!tipo || tipo === "INC") {
    for (const f of await incidencias(q, relevadorId, numero)) todos.push(resumir("INC", f, estadoIncidenciaParaRelevador(f.estado, f.ultima_revalidacion), f.estado));
  }
  if (!tipo || tipo === "SUG") {
    for (const f of await sugerencias(q, relevadorId, numero)) todos.push(resumir("SUG", f, estadoSugerenciaParaRelevador(f.estado), f.estado));
  }
  return todos.sort((a, b) => b.ultimaActividad.getTime() - a.ultimaActividad.getTime() || a.clave.localeCompare(b.clave));
}

/** Una observación que ya es incidencia sigue en la incidencia: devuelve su clave. */
export async function incidenciaDeObservacion(q: Consulta, numeroEjecucion: number): Promise<string | null> {
  const [f] = await q<{ numero: number }>(
    `with ${VINCULADAS}
     select i.numero from ejecuciones e
       join vinculadas v on v.ejecucion_id = e.id
       join incidencias i on i.id = v.incidencia_id
      where e.numero = $1 order by i.numero desc limit 1`,
    [numeroEjecucion],
  );
  return f ? claveExpediente("INC", f.numero) : null;
}

export interface Expediente {
  resumen: ResumenExpediente;
  linea: ItemLinea[];
  /** INC corregida que espera que alguien vuelva a probar la prueba. */
  revalidacionPendiente: boolean;
}

async function mensajes(q: Consulta, donde: string, id: string): Promise<ItemLinea[]> {
  const filas = await q<{ autor: "equipo" | "relevador"; autor_nombre: string; texto: string; creado_at: Date }>(
    `select x.autor, x.autor_nombre, x.texto, x.creado_at from mensajes_seguimiento x where ${donde} order by x.id`,
    [id],
  );
  return filas.map((f) => ({ tipo: "mensaje", fecha: f.creado_at, autor: f.autor_nombre, deEquipo: f.autor === "equipo", texto: f.texto }));
}

async function observacionesOrigen(q: Consulta, donde: string, id: string): Promise<ItemLinea[]> {
  const filas = await q<{ relevador_nombre: string; resultado: Resultado; observaciones: string; prueba_codigo: string; creada_at: Date }>(
    `select e.relevador_nombre, e.resultado, e.observaciones, e.prueba_codigo, e.creada_at from ejecuciones e where ${donde} order by e.creada_at`,
    [id],
  );
  return filas.map((f) => ({
    tipo: "observacion",
    fecha: f.creada_at,
    autor: f.relevador_nombre,
    resultado: f.resultado,
    texto: f.observaciones,
    prueba: f.prueba_codigo,
  }));
}

/** El expediente con su línea de tiempo, tal como lo ve la DIM. Null si no existe. */
export async function verExpediente(q: Consulta, clave: Clave, relevadorId: string | null = null): Promise<Expediente | null> {
  const [resumen] = await listarExpedientes(q, { relevadorId, clave });
  if (!resumen) return null;
  const items: ItemLinea[] = [];
  let revalidacionPendiente = false;

  if (resumen.tipo === "OBS") {
    items.push(...(await observacionesOrigen(q, "e.id = $1", resumen.id)));
    const [r] = await q<{ revisada_at: Date }>(
      "select revisada_at from revisiones_observacion where ejecucion_id = $1 and clasificacion = 'informativa'",
      [resumen.id],
    );
    if (r) {
      const estado = estadoObservacionParaRelevador(true);
      items.push({ tipo: "estado", fecha: r.revisada_at, texto: estado.texto, tono: estado.tono });
    }
    items.push(...(await mensajes(q, "x.ejecucion_id = $1", resumen.id)));
  } else if (resumen.tipo === "INC") {
    items.push(...(await observacionesOrigen(q, `e.id in ${DE_LA_INCIDENCIA}`, resumen.id)));
    const eventos = await q<{ tipo: string; valor_nuevo: string | null; comentario: string; usuario_nombre: string; creado_at: Date }>(
      `select tipo, valor_nuevo, comentario, usuario_nombre, creado_at from incidencia_eventos
        where incidencia_id = $1 and tipo in ('creada', 'estado', 'solucion', 'revalidacion') order by id`,
      [resumen.id],
    );
    items.push(
      ...eventosIncidenciaParaRelevador(
        eventos.map((e) => ({ tipo: e.tipo, valorNuevo: e.valor_nuevo, comentario: e.comentario, usuarioNombre: e.usuario_nombre, fecha: e.creado_at })),
        (t) => solucionParaRelevador(t, 600),
      ),
    );
    items.push(
      ...(await mensajes(
        q,
        `x.incidencia_id = $1 or x.ejecucion_id in ${DE_LA_INCIDENCIA}`,
        resumen.id,
      )),
    );
    // Solo si le toca a este relevador volver a probarla (D-021).
    const [p] = await q<{ pendiente: boolean }>(
      `select exists (select 1 from revalidaciones v where v.incidencia_id = $1 and ${PENDIENTE()} and ($2::uuid is null or ${PARA("$2")})) as pendiente`,
      [resumen.id, relevadorId],
    );
    revalidacionPendiente = !!p?.pendiente;
  } else {
    const [s] = await q<{ relevador_nombre: string; titulo: string; detalle: string; creada_at: Date }>(
      "select relevador_nombre, titulo, detalle, creada_at from sugerencias where id = $1",
      [resumen.id],
    );
    items.push({ tipo: "sugerencia", fecha: s!.creada_at, autor: s!.relevador_nombre, titulo: s!.titulo, texto: s!.detalle });
    const eventos = await q<{ valor_nuevo: string; creado_at: Date }>(
      "select valor_nuevo, creado_at from sugerencia_eventos where sugerencia_id = $1 order by id",
      [resumen.id],
    );
    items.push(...eventosSugerenciaParaRelevador(eventos.map((e) => ({ valorNuevo: e.valor_nuevo, fecha: e.creado_at }))));
    items.push(...(await mensajes(q, "x.sugerencia_id = $1", resumen.id)));
  }
  return { resumen, linea: armarLinea(items), revalidacionPendiente };
}

const COLUMNA: Record<TipoExpediente, "ejecucion_id" | "incidencia_id" | "sugerencia_id"> = {
  OBS: "ejecucion_id",
  INC: "incidencia_id",
  SUG: "sugerencia_id",
};

async function ancla(q: Consulta, clave: Clave) {
  const [r] = await listarExpedientes(q, { clave });
  if (!r) throw new ErrorDominio("expediente_inexistente");
  return { columna: COLUMNA[r.tipo], id: r.id };
}

/** Un relevador escribe en un expediente (suyo o de otro: «a mí también me pasa»). */
export async function escribirComoRelevador(q: Consulta, relevador: { relevadorId: string; nombre: string }, clave: Clave, texto: string) {
  if (problemaMensaje(texto)) throw new ErrorDominio("falta_mensaje");
  const [{ n }] = await q<{ n: number }>(
    "select count(*)::int as n from mensajes_seguimiento where relevador_id = $1 and creado_at > now() - interval '1 hour'",
    [relevador.relevadorId],
  );
  if (n >= MENSAJES_POR_HORA) throw new ErrorDominio("mensajes_limite");
  const { columna, id } = await ancla(q, clave);
  await q(
    `insert into mensajes_seguimiento (${columna}, autor, relevador_id, autor_nombre, texto) values ($1, 'relevador', $2, $3, $4)`,
    [id, relevador.relevadorId, relevador.nombre, texto.trim()],
  );
  await marcarVisto(q, relevador.relevadorId, clave);
}

/** El equipo le contesta a la DIM desde el panel. */
export async function responderComoEquipo(q: Consulta, actor: Actor, clave: Clave, texto: string) {
  if (problemaMensaje(texto)) throw new ErrorDominio("falta_mensaje");
  const { columna, id } = await ancla(q, clave);
  await q(
    `insert into mensajes_seguimiento (${columna}, autor, usuario_id, autor_nombre, texto) values ($1, 'equipo', $2, $3, $4)`,
    [id, actor.id, actor.nombre, texto.trim()],
  );
  if (columna === "incidencia_id") await q("update incidencias set actualizada_at = now() where id = $1", [id]);
}

/** El relevador abrió el expediente: lo del equipo hasta ahora ya no es novedad. */
export async function marcarVisto(q: Consulta, relevadorId: string, clave: Clave) {
  await q(
    `insert into seguimiento_vistos (relevador_id, expediente) values ($1, $2)
     on conflict (relevador_id, expediente) do update set visto_at = now()`,
    [relevadorId, claveVisto(clave)],
  );
}

/** Para la barra del portal: expedientes suyos con algo nuevo del equipo. */
export async function cuantasNovedades(q: Consulta, relevadorId: string): Promise<number> {
  return (await listarExpedientes(q, { relevadorId })).filter((e) => e.novedad).length;
}
