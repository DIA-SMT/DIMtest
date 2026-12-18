// Buscador del panel (D-027): busca a la vez en pruebas, incidencias, observaciones, relevadores,
// sugerencias y mensajes de Seguimiento. Solo lee.
import type { Consulta } from "@/lib/db";
import { escaparLike, type Busqueda, type TipoNumero } from "@/domain/busqueda";
import type { EstadoIncidencia } from "@/domain/incidencias";
import type { Prioridad } from "@/domain/prioridades";
import type { Resultado } from "@/domain/resultados";
import type { EstadoSugerencia, TipoSugerencia } from "@/domain/sugerencias";
import type { TipoExpediente } from "@/domain/seguimiento";
import { SIN_TILDES } from "@/features/admin/consultas";
import { DE_LA_PERSONA } from "@/features/relevamiento/persona";

export const GRUPOS_BUSQUEDA = ["incidencias", "observaciones", "relevadores", "pruebas", "sugerencias", "mensajes"] as const;
export type GrupoBusqueda = (typeof GRUPOS_BUSQUEDA)[number];

export function esGrupoBusqueda(v: unknown): v is GrupoBusqueda {
  return typeof v === "string" && (GRUPOS_BUSQUEDA as readonly string[]).includes(v);
}

export interface Grupo<T> {
  filas: T[];
  total: number;
}

export interface PruebaEncontrada {
  codigo: string;
  que_probar: string;
  modulo: string;
  ultimo: Resultado | null;
  ejecuciones: number;
}
export interface IncidenciaEncontrada {
  numero: number;
  prueba_codigo: string;
  que_probar: string;
  estado: EstadoIncidencia;
  prioridad: Prioridad;
  reportada_por: string;
  responsable: string | null;
  actualizada_at: Date;
  texto: string;
}
export interface ObservacionEncontrada {
  numero: number;
  prueba_codigo: string;
  que_probar: string;
  resultado: Resultado;
  relevador_nombre: string;
  creada_at: Date;
  texto: string;
}
export interface RelevadorEncontrado {
  id: string;
  nombre: string;
  /** Perfiles unificados en este (D-022). */
  otros: string[];
  pruebas: number;
  ultimo_ingreso_at: Date | null;
}
export interface SugerenciaEncontrada {
  numero: number;
  titulo: string;
  tipo: TipoSugerencia;
  estado: EstadoSugerencia;
  relevador_nombre: string;
  creada_at: Date;
  texto: string;
}
export interface MensajeEncontrado {
  autor: "equipo" | "relevador";
  autor_nombre: string;
  texto: string;
  creado_at: Date;
  expediente: TipoExpediente;
  numero: number;
  prueba_codigo: string | null;
}

export interface Resultados {
  pruebas: Grupo<PruebaEncontrada>;
  incidencias: Grupo<IncidenciaEncontrada>;
  observaciones: Grupo<ObservacionEncontrada>;
  relevadores: Grupo<RelevadorEncontrado>;
  sugerencias: Grupo<SugerenciaEncontrada>;
  mensajes: Grupo<MensajeEncontrado>;
}

// En todas las consultas $1 son las palabras: todas tienen que estar en el texto.
const PALABRAS = (doc: string) =>
  `(cardinality($1::text[]) > 0 and not exists (select 1 from unnest($1::text[]) w where ${SIN_TILDES(doc)} not like '%' || w || '%'))`;
// En incidencias y observaciones, $2 son los números de ese tipo y $3 los códigos de prueba.
/** Con un código de prueba, solo lo de esa prueba. */
const DE_LA_PRUEBA = (col: string) => `(cardinality($3::text[]) = 0 or ${col} = any($3::text[]))`;
/** Sin palabras ni números, todo lo de la prueba buscada. */
const SOLO_PRUEBA = `(cardinality($1::text[]) = 0 and cardinality($2::int[]) = 0 and cardinality($3::text[]) > 0)`;
const TOTAL = `count(*) over ()::int as total_grupo`;
const NADA = { filas: [], total: 0 };

async function grupo<T>(q: Consulta, sql: string, params: unknown[]): Promise<Grupo<T>> {
  const filas = await q<T & { total_grupo?: number }>(sql, params);
  const total = filas[0]?.total_grupo ?? 0;
  for (const f of filas) delete f.total_grupo;
  return { filas, total };
}

/**
 * Busca en todo el sistema. Cada grupo trae hasta `limite` filas (lo buscado por código primero,
 * después lo más nuevo) y el total que coincide.
 */
export async function buscarEnTodo(q: Consulta, b: Busqueda, limite: Partial<Record<GrupoBusqueda, number>> = {}): Promise<Resultados> {
  const palabras = b.palabras.map(escaparLike);
  const nums = (tipo: TipoNumero) => b.numeros.filter((n) => n.tipo === tipo || n.tipo === null).map((n) => n.n);
  const lim = (g: GrupoBusqueda) => limite[g] ?? 8;

  const pruebas = await grupo<PruebaEncontrada>(
    q,
    `select p.codigo, p.que_probar, m.nombre as modulo,
            (select e.resultado from ejecuciones e where e.prueba_codigo = p.codigo order by e.creada_at desc limit 1) as ultimo,
            (select count(*)::int from ejecuciones e where e.prueba_codigo = p.codigo) as ejecuciones, ${TOTAL}
       from pruebas p join modulos m on m.codigo = p.modulo_codigo
      where p.codigo = any($2::text[])
         or (cardinality($2::text[]) = 0 and ${PALABRAS("concat_ws(' ', p.codigo, p.que_probar, p.resultado_esperado, m.nombre)")})
      order by (p.codigo = any($2::text[])) desc, m.orden, p.numero limit $3`,
    [palabras, b.pruebas, lim("pruebas")],
  );

  const incidencias = await grupo<IncidenciaEncontrada>(
    q,
    `select i.numero, i.prueba_codigo, p.que_probar, i.estado, i.prioridad, i.reportada_por, u.nombre as responsable, i.actualizada_at,
            concat_ws(' · ', i.descripcion, nullif(i.resultado_observado, ''), nullif(i.solucion_aplicada, ''), nullif(i.justificacion_descarte, '')) as texto,
            ${TOTAL}
       from incidencias i join pruebas p on p.codigo = i.prueba_codigo join modulos m on m.codigo = p.modulo_codigo
       left join usuarios_admin u on u.id = i.responsable_id
      where ${DE_LA_PRUEBA("i.prueba_codigo")} and (
              i.numero = any($2::int[]) or ${SOLO_PRUEBA}
              or ${PALABRAS(`concat_ws(' ', i.prueba_codigo, p.que_probar, m.nombre, i.descripcion, i.resultado_esperado, i.resultado_observado,
                                       i.solucion_aplicada, i.justificacion_descarte, i.reportada_por, u.nombre)`)})
      order by (i.numero = any($2::int[])) desc, i.actualizada_at desc limit $4`,
    [palabras, nums("INC"), b.pruebas, lim("incidencias")],
  );

  const observaciones = await grupo<ObservacionEncontrada>(
    q,
    `select e.numero, e.prueba_codigo, p.que_probar, e.resultado, e.relevador_nombre, e.creada_at,
            concat_ws(' · ', nullif(e.observaciones, ''), case when e.caso_usado <> '' then 'Caso: ' || e.caso_usado end) as texto, ${TOTAL}
       from ejecuciones e join pruebas p on p.codigo = e.prueba_codigo join modulos m on m.codigo = p.modulo_codigo
      where ${DE_LA_PRUEBA("e.prueba_codigo")} and (
              e.numero = any($2::int[]) or ${SOLO_PRUEBA}
              or ${PALABRAS("concat_ws(' ', e.prueba_codigo, p.que_probar, m.nombre, e.observaciones, e.caso_usado, e.relevador_nombre)")})
      order by (e.numero = any($2::int[])) desc, e.creada_at desc limit $4`,
    [palabras, nums("OBS"), b.pruebas, lim("observaciones")],
  );

  // Una persona por resultado: el perfil principal, buscando en los nombres de todos sus perfiles.
  // Un código de prueba no es un nombre.
  const relevadores =
    b.pruebas.length || !palabras.length
      ? NADA
      : await grupo<RelevadorEncontrado>(
          q,
          `select r.id, r.nombre, r.ultimo_ingreso_at,
                  coalesce((select array_agg(x.nombre order by x.nombre) from relevadores x where x.unificado_en = r.id), '{}') as otros,
                  (select count(*)::int from ejecuciones e where ${DE_LA_PERSONA("e.relevador_id", "r.id")}) as pruebas, ${TOTAL}
             from relevadores r
            where r.unificado_en is null
              and ${PALABRAS("(select string_agg(x.nombre, ' ') from relevadores x where x.id = r.id or x.unificado_en = r.id)")}
            order by r.nombre_clave limit $2`,
          [palabras, lim("relevadores")],
        );

  // Las sugerencias no son de una prueba.
  const sugerencias = b.pruebas.length
    ? NADA
    : await grupo<SugerenciaEncontrada>(
        q,
        `select s.numero, s.titulo, s.tipo, s.estado, s.relevador_nombre, s.creada_at, s.detalle as texto, ${TOTAL}
           from sugerencias s left join modulos m on m.codigo = s.modulo_codigo
          where s.numero = any($2::int[])
             or ${PALABRAS("concat_ws(' ', s.titulo, s.detalle, s.relevador_nombre, s.respuesta, m.codigo, m.nombre)")}
          order by (s.numero = any($2::int[])) desc, s.creada_at desc limit $3`,
        [palabras, nums("SUG"), lim("sugerencias")],
      );

  // Los mensajes no tienen número propio: solo por texto (y, si se dio, de esa prueba).
  const mensajes = !palabras.length
    ? NADA
    : await grupo<MensajeEncontrado>(
        q,
        `select ms.autor, ms.autor_nombre, ms.texto, ms.creado_at,
                case when ms.ejecucion_id is not null then 'OBS' when ms.incidencia_id is not null then 'INC' else 'SUG' end as expediente,
                coalesce(eo.numero, io.numero, so.numero) as numero, coalesce(eo.prueba_codigo, io.prueba_codigo) as prueba_codigo, ${TOTAL}
           from mensajes_seguimiento ms
           left join ejecuciones eo on eo.id = ms.ejecucion_id
           left join incidencias io on io.id = ms.incidencia_id
           left join sugerencias so on so.id = ms.sugerencia_id
          where (cardinality($2::text[]) = 0 or coalesce(eo.prueba_codigo, io.prueba_codigo) = any($2::text[]))
            and ${PALABRAS("concat_ws(' ', ms.texto, ms.autor_nombre)")}
          order by ms.creado_at desc limit $3`,
        [palabras, b.pruebas, lim("mensajes")],
      );

  return { pruebas, incidencias, observaciones, relevadores, sugerencias, mensajes };
}

/** ¿Existe lo que se buscó por código? Para ir directo. */
export async function existe(q: Consulta, tabla: "incidencias" | "ejecuciones" | "sugerencias", numero: number): Promise<boolean> {
  const [f] = await q<{ si: boolean }>(`select exists (select 1 from ${tabla} where numero = $1) as si`, [numero]);
  return f.si;
}

export async function existePrueba(q: Consulta, codigo: string): Promise<boolean> {
  const [f] = await q<{ si: boolean }>("select exists (select 1 from pruebas where codigo = $1) as si", [codigo]);
  return f.si;
}

export async function codigosDeModulos(q: Consulta): Promise<string[]> {
  return (await q<{ codigo: string }>("select codigo from modulos")).map((f) => f.codigo);
}
