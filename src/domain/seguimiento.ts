// Seguimiento con la DIM (D-019): cada observación amarilla o roja y cada sugerencia es un
// pequeño expediente con su línea de tiempo. Acá está lo que no depende de la base: las claves,
// los estados como los ve el relevador y cómo se arma la línea de tiempo.
import { esEstadoIncidencia, type EstadoIncidencia } from "./incidencias";
import { esResultado, type Resultado } from "./resultados";
import { ESTADO_SUGERENCIA_RELEVADOR, esEstadoSugerencia, type EstadoSugerencia } from "./sugerencias";

export const TIPOS_EXPEDIENTE = ["OBS", "INC", "SUG"] as const;
export type TipoExpediente = (typeof TIPOS_EXPEDIENTE)[number];

export const NOMBRE_TIPO_EXPEDIENTE: Record<TipoExpediente, string> = {
  OBS: "Observación",
  INC: "Error a corregir",
  SUG: "Sugerencia",
};

/** Solo estos resultados abren un expediente: el amarillo y el rojo. */
export const RESULTADOS_CON_SEGUIMIENTO: readonly Resultado[] = ["parcial", "no_funciona"];

export const MENSAJE_MAX = 2000;
/** Cuántos mensajes puede mandar un relevador por hora: frena un formulario enviado de más. */
export const MENSAJES_POR_HORA = 20;

export interface Clave {
  tipo: TipoExpediente;
  numero: number;
}

/** OBS-0012, INC-0003, SUG-0007 */
export const claveExpediente = (tipo: TipoExpediente, numero: number) => `${tipo}-${String(numero).padStart(4, "0")}`;

/** Lee una clave de la dirección («inc-3», «INC-0003»). Null si no es una clave válida. */
export function leerClave(texto: string | null | undefined): Clave | null {
  const m = /^(OBS|INC|SUG)-(\d{1,9})$/i.exec((texto ?? "").trim());
  if (!m) return null;
  const numero = Number(m[2]);
  if (!Number.isSafeInteger(numero) || numero < 1) return null;
  return { tipo: m[1]!.toUpperCase() as TipoExpediente, numero };
}

/** Cómo lo nombra la base en seguimiento_vistos: sin ceros a la izquierda, siempre igual. */
export const claveVisto = (c: Clave) => `${c.tipo}-${c.numero}`;

// ---------------------------------------------------------------------------
// Estado como lo ve el relevador
// ---------------------------------------------------------------------------

export type Tono = "info" | "advertencia" | "exito" | "neutro" | "institucional";

export interface EstadoExpediente {
  texto: string;
  tono: Tono;
  /** Ya no espera nada del equipo (resuelto, descartado o revisado sin corrección). */
  terminado: boolean;
}

export const ESTADO_INCIDENCIA_RELEVADOR: Record<EstadoIncidencia, string> = {
  reportada: "La estamos analizando",
  en_analisis: "La estamos analizando",
  pendiente_correccion: "Se va a corregir",
  en_correccion: "La estamos corrigiendo",
  corregida: "Corregida: falta volver a probarla",
  cerrada: "Resuelta",
  reabierta: "Sigue fallando: la retomamos",
  descartada: "No se va a corregir",
};

const TONO_INCIDENCIA: Record<EstadoIncidencia, Tono> = {
  reportada: "info",
  en_analisis: "info",
  pendiente_correccion: "institucional",
  en_correccion: "institucional",
  corregida: "advertencia",
  cerrada: "exito",
  reabierta: "advertencia",
  descartada: "neutro",
};

const TONO_SUGERENCIA: Record<EstadoSugerencia, Tono> = {
  nueva: "info",
  en_evaluacion: "info",
  planificada: "institucional",
  hecha: "exito",
  descartada: "neutro",
};

export const OBSERVACION_RECIBIDA = "Recibida";
export const OBSERVACION_INFORMATIVA = "Revisada: no requiere corrección";

/** Corregida y la nueva prueba funcionó: para la DIM ya está, aunque el equipo todavía no la cerró. */
export const INCIDENCIA_VALIDADA = "Ya funciona: falta que el equipo la cierre";

export function estadoIncidenciaParaRelevador(e: EstadoIncidencia, ultimaRevalidacion: Resultado | null = null): EstadoExpediente {
  if (e === "corregida" && ultimaRevalidacion === "funciona") return { texto: INCIDENCIA_VALIDADA, tono: "exito", terminado: false };
  return { texto: ESTADO_INCIDENCIA_RELEVADOR[e], tono: TONO_INCIDENCIA[e], terminado: e === "cerrada" || e === "descartada" };
}

export function estadoSugerenciaParaRelevador(e: EstadoSugerencia): EstadoExpediente {
  return { texto: ESTADO_SUGERENCIA_RELEVADOR[e], tono: TONO_SUGERENCIA[e], terminado: e === "hecha" || e === "descartada" };
}

export function estadoObservacionParaRelevador(informativa: boolean): EstadoExpediente {
  return informativa
    ? { texto: OBSERVACION_INFORMATIVA, tono: "neutro", terminado: true }
    : { texto: OBSERVACION_RECIBIDA, tono: "info", terminado: false };
}

// ---------------------------------------------------------------------------
// Línea de tiempo
// ---------------------------------------------------------------------------

export type ItemLinea =
  /** Lo que registró un relevador al probar (el origen de OBS e INC). */
  | { tipo: "observacion"; fecha: Date; autor: string; resultado: Resultado; texto: string; prueba: string }
  /** La sugerencia como la escribió el relevador. */
  | { tipo: "sugerencia"; fecha: Date; autor: string; titulo: string; texto: string }
  /** Un cambio de estado, con el nombre que ve el relevador; `detalle` es la solución, si hubo. */
  | { tipo: "estado"; fecha: Date; texto: string; tono: Tono; detalle?: string }
  /** Alguien volvió a probar después de una corrección. */
  | { tipo: "revalidacion"; fecha: Date; autor: string; resultado: Resultado; texto: string }
  | { tipo: "mensaje"; fecha: Date; autor: string; deEquipo: boolean; texto: string };

/** Un evento de incidencia_eventos que puede ver la DIM. Los demás son internos del equipo. */
export interface EventoIncidenciaPublico {
  tipo: string;
  valorNuevo: string | null;
  comentario: string;
  usuarioNombre: string;
  fecha: Date;
}

/**
 * Ordena por fecha y saca los cambios de estado que el relevador no distingue. El orden es
 * estable: lo que pasó en la misma transacción (una revalidación y la reapertura que provoca)
 * queda como llegó, así que conviene pasar primero el origen, después los eventos y los mensajes.
 */
export function armarLinea(items: ItemLinea[]): ItemLinea[] {
  const ordenados = [...items].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
  const salida: ItemLinea[] = [];
  let ultimoEstado: string | null = null;
  for (const i of ordenados) {
    if (i.tipo === "estado" && !i.detalle) {
      // «Reportada → En análisis» es para el relevador el mismo «La estamos analizando».
      if (i.texto === ultimoEstado) continue;
      ultimoEstado = i.texto;
    }
    salida.push(i);
  }
  return salida;
}

/**
 * Los eventos de una incidencia que ve la DIM: que se tomó como error, los cambios de estado,
 * la solución y las revalidaciones. Los comentarios internos, la prioridad, el responsable y
 * lo del agente nunca salen del panel.
 */
export function eventosIncidenciaParaRelevador(
  eventos: EventoIncidenciaPublico[],
  limpiarSolucion: (texto: string) => string,
): ItemLinea[] {
  const items: ItemLinea[] = [];
  for (const e of eventos) {
    if (e.tipo === "creada") {
      items.push({ tipo: "estado", fecha: e.fecha, texto: "La tomamos como un error para corregir", tono: "institucional" });
    } else if (e.tipo === "estado" && esEstadoIncidencia(e.valorNuevo)) {
      const estado = estadoIncidenciaParaRelevador(e.valorNuevo);
      items.push({ tipo: "estado", fecha: e.fecha, texto: estado.texto, tono: estado.tono });
    } else if (e.tipo === "solucion") {
      const detalle = limpiarSolucion(e.comentario);
      if (detalle) items.push({ tipo: "estado", fecha: e.fecha, texto: "Qué corregimos", tono: "exito", detalle });
    } else if (e.tipo === "revalidacion" && esResultado(e.valorNuevo)) {
      items.push({
        tipo: "revalidacion",
        fecha: e.fecha,
        autor: e.usuarioNombre.replace(/\s*\(relevador\)$/, ""),
        resultado: e.valorNuevo,
        texto: e.comentario,
      });
    }
  }
  return items;
}

export function eventosSugerenciaParaRelevador(eventos: { valorNuevo: string; fecha: Date }[]): ItemLinea[] {
  return eventos.flatMap((e) => {
    if (!esEstadoSugerencia(e.valorNuevo)) return [];
    const estado = estadoSugerenciaParaRelevador(e.valorNuevo);
    return [{ tipo: "estado" as const, fecha: e.fecha, texto: estado.texto, tono: estado.tono }];
  });
}

// ---------------------------------------------------------------------------
// Novedades y pendientes
// ---------------------------------------------------------------------------

/** El relevador tiene algo nuevo del equipo que todavía no abrió. */
export function hayNovedad(ultimaDelEquipo: Date | null, visto: Date | null): boolean {
  return !!ultimaDelEquipo && (!visto || ultimaDelEquipo.getTime() > visto.getTime());
}

/** Un relevador escribió y el equipo todavía no contestó ni cambió nada después. */
export function esperaRespuesta(ultimaDelRelevador: Date | null, ultimaDelEquipo: Date | null): boolean {
  return !!ultimaDelRelevador && (!ultimaDelEquipo || ultimaDelRelevador.getTime() > ultimaDelEquipo.getTime());
}

/** Qué falta para poder mandar el mensaje, o null si está bien. */
export function problemaMensaje(texto: string): string | null {
  const t = texto.trim();
  if (!t) return "Escribí el mensaje.";
  if (t.length > MENSAJE_MAX) return `Hasta ${MENSAJE_MAX} caracteres.`;
  return null;
}
