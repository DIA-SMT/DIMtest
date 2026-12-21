// Sugerencias de los relevadores (D-017). Funciones sobre `q` (una transacción), probadas en
// tests/integracion/sugerencias.test.ts. Nunca se loguea el texto: solo número, tipo y estado.
import type { Consulta } from "@/lib/db";
import {
  esEstadoSugerencia,
  problemaRespuesta,
  SUGERENCIAS_POR_HORA,
  type EstadoSugerencia,
  type TipoSugerencia,
} from "@/domain/sugerencias";
import { ErrorDominio } from "@/lib/errores";
import { auditar, type Actor } from "@/features/incidencias/servicio";
import { DE_LA_PERSONA } from "@/features/relevamiento/persona";

export interface NuevaSugerencia {
  tipo: TipoSugerencia;
  moduloCodigo: string | null;
  titulo: string;
  detalle: string;
  /** Archivos ya guardados en el almacén (D-028). */
  evidencias?: { nombre: string; mime: string; tamano: number; ruta: string }[];
}

export interface AdjuntoSugerencia {
  id: string;
  nombre: string;
  mime: string;
  tamano: number;
}

/** Los adjuntos de cada sugerencia, por id (D-028). */
export async function adjuntosDeSugerencias(q: Consulta, ids: string[]): Promise<Map<string, AdjuntoSugerencia[]>> {
  const mapa = new Map<string, AdjuntoSugerencia[]>();
  if (!ids.length) return mapa;
  const filas = await q<AdjuntoSugerencia & { sugerencia_id: string }>(
    `select sugerencia_id, id, nombre_original as nombre, tipo_mime as mime, tamano_bytes as tamano
       from evidencias where sugerencia_id = any($1::uuid[]) order by creada_at, nombre_original`,
    [ids],
  );
  for (const { sugerencia_id, ...a } of filas) mapa.set(sugerencia_id, [...(mapa.get(sugerencia_id) ?? []), a]);
  return mapa;
}

/** La escribe un relevador desde el portal. */
export async function crearSugerencia(q: Consulta, relevador: { relevadorId: string; nombre: string }, s: NuevaSugerencia): Promise<number> {
  const [{ n }] = await q<{ n: number }>(
    "select count(*)::int as n from sugerencias where relevador_id = $1 and creada_at > now() - interval '1 hour'",
    [relevador.relevadorId],
  );
  if (n >= SUGERENCIAS_POR_HORA) throw new ErrorDominio("sugerencias_limite");
  if (s.moduloCodigo) {
    const [m] = await q("select 1 from modulos where codigo = $1", [s.moduloCodigo]);
    if (!m) throw new ErrorDominio("modulo_inexistente");
  }
  const [fila] = await q<{ id: string; numero: number }>(
    `insert into sugerencias (relevador_id, relevador_nombre, tipo, modulo_codigo, titulo, detalle)
     values ($1, $2, $3, $4, $5, $6) returning id, numero`,
    [relevador.relevadorId, relevador.nombre, s.tipo, s.moduloCodigo, s.titulo.trim(), s.detalle.trim()],
  );
  for (const ev of s.evidencias ?? []) {
    await q(
      "insert into evidencias (sugerencia_id, nombre_original, tipo_mime, tamano_bytes, ruta, subida_por) values ($1, $2, $3, $4, $5, $6)",
      [fila.id, ev.nombre, ev.mime, ev.tamano, ev.ruta, relevador.nombre],
    );
  }
  return fila.numero;
}

export interface SugerenciaPropia {
  numero: number;
  tipo: TipoSugerencia;
  modulo: string | null;
  titulo: string;
  detalle: string;
  estado: EstadoSugerencia;
  respuesta: string;
  respondidaAt: Date | null;
  creadaAt: Date;
  adjuntos: AdjuntoSugerencia[];
}

/** Las que escribió un relevador, las más nuevas primero (las ve en el portal con la respuesta del equipo). */
export async function sugerenciasDeRelevador(q: Consulta, relevadorId: string): Promise<SugerenciaPropia[]> {
  const filas = await q<{
    id: string;
    numero: number;
    tipo: TipoSugerencia;
    modulo: string | null;
    titulo: string;
    detalle: string;
    estado: EstadoSugerencia;
    respuesta: string;
    respondida_at: Date | null;
    creada_at: Date;
  }>(
    `select s.id, s.numero, s.tipo, m.nombre as modulo, s.titulo, s.detalle, s.estado, s.respuesta, s.respondida_at, s.creada_at
       from sugerencias s left join modulos m on m.codigo = s.modulo_codigo
      where ${DE_LA_PERSONA("s.relevador_id", "$1")}
      order by s.creada_at desc, s.numero desc`,
    [relevadorId],
  );
  const adjuntos = await adjuntosDeSugerencias(q, filas.map((f) => f.id));
  return filas.map((f) => ({
    numero: f.numero,
    tipo: f.tipo,
    modulo: f.modulo,
    titulo: f.titulo,
    detalle: f.detalle,
    estado: f.estado,
    respuesta: f.respuesta,
    respondidaAt: f.respondida_at,
    creadaAt: f.creada_at,
    adjuntos: adjuntos.get(f.id) ?? [],
  }));
}

/**
 * El equipo cambia el estado y, si escribe algo, le deja un mensaje a quien la propuso (D-019).
 * El cambio de estado queda en sugerencia_eventos y el mensaje en el hilo: nada se pisa. La
 * columna `respuesta` guarda el último mensaje del equipo, para los informes.
 */
export async function responderSugerencia(q: Consulta, actor: Actor, numero: number, d: { estado: string; mensaje: string }) {
  if (!esEstadoSugerencia(d.estado)) throw new ErrorDominio("transicion_invalida");
  const mensaje = d.mensaje.trim();
  const [antes] = await q<{ id: string; estado: EstadoSugerencia }>("select id, estado from sugerencias where numero = $1 for update", [numero]);
  if (!antes) throw new ErrorDominio("sugerencia_inexistente");
  if (problemaRespuesta(d.estado, mensaje, antes.estado)) throw new ErrorDominio("falta_respuesta_sugerencia");
  const cambiaEstado = d.estado !== antes.estado;
  if (cambiaEstado) {
    await q("update sugerencias set estado = $2 where id = $1", [antes.id, d.estado]);
    await q(
      "insert into sugerencia_eventos (sugerencia_id, valor_anterior, valor_nuevo, usuario_id, usuario_nombre) values ($1, $2, $3, $4, $5)",
      [antes.id, antes.estado, d.estado, actor.id, actor.nombre],
    );
  }
  if (mensaje) {
    await q(
      "insert into mensajes_seguimiento (sugerencia_id, autor, usuario_id, autor_nombre, texto) values ($1, 'equipo', $2, $3, $4)",
      [antes.id, actor.id, actor.nombre, mensaje],
    );
    await q("update sugerencias set respuesta = $2, respondida_por = $3, respondida_at = now() where id = $1", [antes.id, mensaje, actor.nombre]);
  }
  if (!cambiaEstado && !mensaje) return false;
  await auditar(q, actor, "sugerencia.respondida", { numero, estado_anterior: antes.estado, estado: d.estado, respuesta: !!mensaje });
  return true;
}
