// Lógica del portal de relevamiento. Cada función recibe la consulta `q` (una
// transacción): así se prueba contra PGlite sin Next (tests/integracion/).
import type { Consulta } from "@/lib/db";
import { estadoPrueba, type EstadoPrueba } from "@/domain/estado-prueba";
import { claveNombre, nombresParecidos, normalizarNombre } from "@/domain/nombres";
import type { Prioridad } from "@/domain/prioridades";
import { NOMBRE_RESULTADO, requiereExplicacion, type Resultado } from "@/domain/resultados";
import { ErrorDominio } from "@/lib/errores";
import { DE_LA_PERSONA, PRINCIPAL } from "./persona";
import { ESPERA_A, PARA, PASABLE, PENDIENTE, PRINCIPAL_DE, PROBARON } from "./quien-revalida";

// ---------------------------------------------------------------------------
// Identificación
// ---------------------------------------------------------------------------

export interface Candidato {
  id: string;
  nombre: string;
  ultimoIngreso: Date;
  ejecuciones: number;
}

export type Identificacion =
  | { tipo: "listo"; sesionId: string; relevadorId: string; nombre: string; nuevo: boolean }
  /** `parecido`: nadie se llama exactamente así, pero hay nombres parecidos (D-022). */
  | { tipo: "confirmar"; nombre: string; candidatos: Candidato[]; parecido: boolean };

async function crearSesion(q: Consulta, relevadorId: string) {
  const [s] = await q<{ id: string }>("insert into sesiones_relevador (relevador_id) values ($1) returning id", [relevadorId]);
  await q("update relevadores set ultimo_ingreso_at = now() where id = $1", [relevadorId]);
  return s.id;
}

async function crearRelevador(q: Consulta, nombre: string) {
  const [r] = await q<{ id: string }>("insert into relevadores (nombre, nombre_clave) values ($1, $2) returning id", [
    nombre,
    claveNombre(nombre),
  ]);
  return r.id;
}

/** Los perfiles principales de los ids recordados por este navegador (D-022). */
async function principales(q: Consulta, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const filas = await q<{ id: string }>(`select distinct ${PRINCIPAL()} as id from relevadores r where r.id = any($1::uuid[])`, [ids]);
  return filas.map((f) => f.id);
}

/**
 * Ingreso con nombre y apellido. Siempre se entra con el perfil principal de la persona (D-022).
 *  - Alguien con ese nombre (ignorando mayúsculas, espacios y tildes) que ya ingresó desde este
 *    navegador: es la misma persona.
 *  - Alguien con ese nombre desde otro lado, o con un nombre parecido («David Moro» y «David
 *    Sebastian Moro»): se pregunta («¿Sos vos?»). No se une solo.
 *  - Nadie: se crea el perfil.
 */
export async function identificar(q: Consulta, nombreEscrito: string, conocidos: string[]): Promise<Identificacion> {
  const nombre = normalizarNombre(nombreEscrito);
  const candidatos = await buscarCandidatos(q, nombre);
  const propios = await principales(q, conocidos);
  const conocido = candidatos.find((c) => propios.includes(c.id));
  if (conocido) {
    return { tipo: "listo", sesionId: await crearSesion(q, conocido.id), relevadorId: conocido.id, nombre: conocido.nombre, nuevo: false };
  }
  if (candidatos.length) return { tipo: "confirmar", nombre, candidatos, parecido: false };
  const parecidos = await buscarParecidos(q, nombre);
  if (parecidos.length) return { tipo: "confirmar", nombre, candidatos: parecidos, parecido: true };
  const id = await crearRelevador(q, nombre);
  return { tipo: "listo", sesionId: await crearSesion(q, id), relevadorId: id, nombre, nuevo: true };
}

/** Cada perfil `r` con su persona `p` (perfil principal) y cuántas pruebas registró la persona. */
const SELECT_CANDIDATO = `select p.id, p.nombre, p.ultimo_ingreso_at, r.nombre_clave as clave_perfil,
        (select count(*)::int from ejecuciones e where ${DE_LA_PERSONA("e.relevador_id", "p.id")}) as ejecuciones
   from relevadores r join relevadores p on p.id = ${PRINCIPAL()}`;

type FilaCandidato = { id: string; nombre: string; ultimo_ingreso_at: Date; ejecuciones: number; clave_perfil: string };

/** Una persona por fila, la que ingresó más recientemente primero. */
function unaPorPersona(filas: FilaCandidato[]): Candidato[] {
  const vistos = new Set<string>();
  return filas
    .filter((f) => !vistos.has(f.id) && vistos.add(f.id))
    .sort((a, b) => +b.ultimo_ingreso_at - +a.ultimo_ingreso_at)
    .slice(0, 5)
    .map(aCandidato);
}
const aCandidato = (f: FilaCandidato): Candidato => ({ id: f.id, nombre: f.nombre, ultimoIngreso: f.ultimo_ingreso_at, ejecuciones: f.ejecuciones });

/** Las personas (perfil principal) con un perfil que se llama exactamente así. */
async function buscarCandidatos(q: Consulta, nombre: string): Promise<Candidato[]> {
  return unaPorPersona(await q<FilaCandidato>(`${SELECT_CANDIDATO} where r.nombre_clave = $1`, [claveNombre(nombre)]));
}

/** Las personas con un perfil de nombre parecido (D-022): mismo primer nombre, ver `nombresParecidos`. */
async function buscarParecidos(q: Consulta, nombre: string): Promise<Candidato[]> {
  const clave = claveNombre(nombre);
  const filas = await q<FilaCandidato>(`${SELECT_CANDIDATO} where split_part(r.nombre_clave, ' ', 1) = $1`, [clave.split(" ")[0]]);
  return unaPorPersona(filas.filter((f) => nombresParecidos(clave, f.clave_perfil)));
}

/** Respuesta al «¿Sos vos?»: una persona con ese nombre o uno parecido, o «soy otra persona». */
export async function confirmarIdentidad(q: Consulta, nombreEscrito: string, eleccion: string): Promise<Identificacion> {
  const nombre = normalizarNombre(nombreEscrito);
  if (eleccion === "nuevo") {
    const id = await crearRelevador(q, nombre);
    return { tipo: "listo", sesionId: await crearSesion(q, id), relevadorId: id, nombre, nuevo: true };
  }
  // Solo se puede elegir a alguien con el mismo nombre que se escribió, o uno parecido.
  const exactos = await buscarCandidatos(q, nombre);
  const candidato = (exactos.length ? exactos : await buscarParecidos(q, nombre)).find((c) => c.id === eleccion);
  if (!candidato) return identificar(q, nombre, []);
  return { tipo: "listo", sesionId: await crearSesion(q, candidato.id), relevadorId: candidato.id, nombre: candidato.nombre, nuevo: false };
}

export interface Conocido {
  id: string;
  nombre: string;
}

/** Quienes ya ingresaron desde este navegador (ids de la cookie del dispositivo), el más reciente primero. */
export async function relevadoresConocidos(q: Consulta, ids: string[]): Promise<Conocido[]> {
  if (ids.length === 0) return [];
  // Un perfil unificado se muestra con el nombre de su perfil principal, una sola vez (D-022).
  return q<Conocido>(
    `select p.id, p.nombre from relevadores p
      where p.id in (select ${PRINCIPAL()} from relevadores r where r.id = any($1::uuid[]))
      order by p.ultimo_ingreso_at desc`,
    [ids],
  );
}

/** Todos los relevadores, una tarjeta por persona (D-022), por nombre: el ingreso los muestra (D-024). */
export async function relevadoresParaIngresar(q: Consulta): Promise<Conocido[]> {
  return q<Conocido>("select r.id, r.nombre from relevadores r where r.unificado_en is null order by r.nombre_clave");
}

/**
 * La persona tocó su tarjeta en el ingreso y confirmó que es ella (D-024). Entra con el perfil
 * principal. Un nombre declarado no es una identidad verificada: cualquiera puede elegir
 * cualquier tarjeta, igual que antes podía escribir cualquier nombre.
 */
export async function ingresarElegido(q: Consulta, id: string): Promise<Identificacion | null> {
  const [r] = await relevadoresConocidos(q, [id]);
  if (!r) return null;
  return { tipo: "listo", sesionId: await crearSesion(q, r.id), relevadorId: r.id, nombre: r.nombre, nuevo: false };
}

export type Unificacion = { tipo: "unificado" } | { tipo: "invalida" };

/**
 * El equipo indica que `id` es la misma persona que `destinoId` (D-022): `id` queda unificado en
 * el perfil principal de `destinoId`, junto con los que ya estaban unificados en `id`. No se
 * reescribe nada de lo registrado: ejecuciones, mensajes y sugerencias quedan con su perfil y su
 * nombre de entonces; las consultas reconocen a la persona por cualquiera de sus perfiles.
 */
export async function unificarRelevadores(q: Consulta, id: string, destinoId: string, actorNombre: string): Promise<Unificacion> {
  const filas = await q<{ id: string; principal: string }>(
    `select r.id, ${PRINCIPAL()} as principal from relevadores r where r.id = any($1::uuid[]) for update`,
    [[id, destinoId]],
  );
  const origen = filas.find((f) => f.id === id);
  const destino = filas.find((f) => f.id === destinoId);
  if (!origen || !destino || origen.principal !== origen.id) return { tipo: "invalida" };
  const principal = destino.principal;
  if (principal === id) return { tipo: "invalida" };
  await q(
    `update relevadores set unificado_en = $2, unificado_at = now(), unificado_por = $3
      where id = $1 or unificado_en = $1`,
    [id, principal, actorNombre],
  );
  // Lo que es de la persona y no es historial pasa al perfil principal: lo que ya vio en
  // Seguimiento y una prueba que tenga reservada.
  await q(
    `insert into seguimiento_vistos (relevador_id, expediente, visto_at)
     select $2, expediente, visto_at from seguimiento_vistos where relevador_id = $1
     on conflict (relevador_id, expediente) do update set visto_at = greatest(seguimiento_vistos.visto_at, excluded.visto_at)`,
    [id, principal],
  );
  await q("update reservas set relevador_id = $2 where relevador_id = $1", [id, principal]);
  return { tipo: "unificado" };
}

/** Deshace una unificación: el perfil vuelve a ser una persona aparte (D-022). */
export async function separarRelevador(q: Consulta, id: string): Promise<boolean> {
  const r = await q("update relevadores set unificado_en = null, unificado_at = null, unificado_por = null where id = $1 and unificado_en is not null returning id", [id]);
  return r.length > 0;
}

/**
 * El seguimiento de `id` lo hace otra persona (D-029): sus observaciones, incidencias y
 * sugerencias le aparecen a `destinoId` en «Los míos», con sus novedades. No cambia la autoría
 * ni lo que `id` sigue viendo. Solo entre perfiles principales y distintos.
 */
export async function pasarSeguimiento(q: Consulta, id: string, destinoId: string, actorNombre: string): Promise<boolean> {
  const filas = await q<{ id: string; principal: string }>(
    `select r.id, ${PRINCIPAL()} as principal from relevadores r where r.id = any($1::uuid[]) for update`,
    [[id, destinoId]],
  );
  const origen = filas.find((f) => f.id === id);
  const destino = filas.find((f) => f.id === destinoId);
  if (!origen || !destino || origen.principal !== origen.id || destino.principal === id) return false;
  await q(
    "update relevadores set seguimiento_lo_hace = $2, seguimiento_pasado_at = now(), seguimiento_pasado_por = $3 where id = $1",
    [id, destino.principal, actorNombre],
  );
  return true;
}

/** Deshace el pase: el seguimiento vuelve a ser solo de quien lo abrió (D-029). */
export async function devolverSeguimiento(q: Consulta, id: string): Promise<boolean> {
  const r = await q(
    "update relevadores set seguimiento_lo_hace = null, seguimiento_pasado_at = null, seguimiento_pasado_por = null where id = $1 and seguimiento_lo_hace is not null returning id",
    [id],
  );
  return r.length > 0;
}

/** De quiénes sigue esta persona el seguimiento, además del suyo (D-029). */
export async function seguimientosRecibidos(q: Consulta, relevadorId: string): Promise<string[]> {
  const filas = await q<{ nombre: string }>(
    `select r.nombre from relevadores r
      where r.unificado_en is null and r.seguimiento_lo_hace is not null
        and ${PRINCIPAL_DE("r.seguimiento_lo_hace")} = ${PRINCIPAL_DE("$1")}
      order by r.nombre`,
    [relevadorId],
  );
  return filas.map((f) => f.nombre);
}

export type BorradoRelevador =
  | { tipo: "borrado"; sesiones: number }
  | { tipo: "con_pruebas"; ejecuciones: number }
  | { tipo: "con_sugerencias"; sugerencias: number }
  | { tipo: "inexistente" };

/**
 * Borra un relevador que **no registró ninguna prueba** (por ejemplo, alguien del equipo que
 * entró a mirar el portal): sus sesiones, su reserva vigente y su perfil. Si registró pruebas,
 * no se borra: el historial es solo inserción y cada ejecución apunta a su perfil. Tampoco si
 * dejó sugerencias o mensajes de seguimiento (D-019): son suyos y el equipo los está mirando.
 */
export async function borrarRelevador(q: Consulta, id: string): Promise<BorradoRelevador> {
  // Bloquea la fila: una ejecución nueva de esta persona espera a que termine el borrado (y después falla).
  const [r] = await q<{ ejecuciones: number; incidencias: number; sugerencias: number }>(
    `select (select count(*)::int from ejecuciones e where e.relevador_id = r.id) as ejecuciones,
            (select count(*)::int from incidencias i where i.reportada_por_relevador_id = r.id) as incidencias,
            (select count(*)::int from sugerencias s where s.relevador_id = r.id)
              + (select count(*)::int from mensajes_seguimiento m where m.relevador_id = r.id) as sugerencias
       from relevadores r where r.id = $1 for update`,
    [id],
  );
  if (!r) return { tipo: "inexistente" };
  if (r.ejecuciones > 0 || r.incidencias > 0) return { tipo: "con_pruebas", ejecuciones: r.ejecuciones };
  if (r.sugerencias > 0) return { tipo: "con_sugerencias", sugerencias: r.sugerencias };
  await q("delete from reservas where relevador_id = $1", [id]);
  await q("delete from seguimiento_vistos where relevador_id = $1", [id]);
  const sesiones = await q("delete from sesiones_relevador where relevador_id = $1 returning id", [id]);
  await q("delete from relevadores where id = $1", [id]);
  return { tipo: "borrado", sesiones: sesiones.length };
}

export async function cerrarSesion(q: Consulta, sesionId: string) {
  await q("delete from reservas where sesion_id = $1", [sesionId]);
  await q("update sesiones_relevador set cerrada_at = now() where id = $1 and cerrada_at is null", [sesionId]);
}

// ---------------------------------------------------------------------------
// Estado del catálogo
// ---------------------------------------------------------------------------

export interface FilaPrueba {
  codigo: string;
  moduloCodigo: string;
  numero: number;
  perfil: string;
  queProbar: string;
  resultadoEsperado: string;
  estado: EstadoPrueba;
  ejecuciones: number;
  ultima: { resultado: Resultado; relevador: string; fecha: Date; observaciones: string } | null;
  reserva: { relevadorId: string; relevador: string; desde: Date; vence: Date } | null;
  /** Hay que volver a probarla, pero le toca a quien la probó antes (D-021): sus nombres. */
  esperaA: string[];
}

/**
 * Todas las pruebas (o las de un módulo) con su último resultado, reserva y revalidación. Con
 * `relevadorId`, una prueba solo está «para volver a probar» si le toca a esa persona (D-021).
 */
export async function estadoDePruebas(q: Consulta, modulo?: string, relevadorId: string | null = null): Promise<FilaPrueba[]> {
  const filas = await q<{
    codigo: string;
    modulo_codigo: string;
    numero: number;
    perfil: string;
    que_probar: string;
    resultado_esperado: string;
    ejecuciones: number;
    u_resultado: Resultado | null;
    u_relevador: string | null;
    u_fecha: Date | null;
    u_observaciones: string | null;
    r_relevador_id: string | null;
    r_relevador: string | null;
    r_desde: Date | null;
    r_vence: Date | null;
    revalidar: boolean;
    pendiente: boolean;
    espera_a: string[];
  }>(
    `with ultima as (
       select distinct on (prueba_codigo) prueba_codigo, resultado, relevador_nombre, creada_at, observaciones
         from ejecuciones order by prueba_codigo, creada_at desc, numero desc
     ), conteo as (
       select prueba_codigo, count(*)::int as n from ejecuciones group by prueba_codigo
     )
     select p.codigo, p.modulo_codigo, p.numero, p.perfil, p.que_probar, p.resultado_esperado,
            coalesce(c.n, 0) as ejecuciones,
            u.resultado as u_resultado, u.relevador_nombre as u_relevador, u.creada_at as u_fecha, u.observaciones as u_observaciones,
            r.relevador_id as r_relevador_id, r.relevador_nombre as r_relevador, r.desde as r_desde, r.vence_at as r_vence,
            exists (select 1 from revalidaciones v where v.prueba_codigo = p.codigo and ${PENDIENTE()} and ($2::uuid is null or ${PARA("$2")})) as revalidar,
            exists (select 1 from revalidaciones v where v.prueba_codigo = p.codigo and ${PENDIENTE()}) as pendiente,
            ${ESPERA_A("p.codigo")} as espera_a
       from pruebas p
       join modulos m on m.codigo = p.modulo_codigo
       left join ultima u on u.prueba_codigo = p.codigo
       left join conteo c on c.prueba_codigo = p.codigo
       left join reservas r on r.prueba_codigo = p.codigo and r.vence_at > now()
      where ($1::text is null or p.modulo_codigo = $1)
      order by m.orden, p.numero`,
    [modulo ?? null, relevadorId],
  );
  return filas.map((f) => ({
    codigo: f.codigo,
    moduloCodigo: f.modulo_codigo,
    numero: f.numero,
    perfil: f.perfil,
    queProbar: f.que_probar,
    resultadoEsperado: f.resultado_esperado,
    ejecuciones: f.ejecuciones,
    estado: estadoPrueba({ tieneEjecucion: f.ejecuciones > 0, reservaVigente: !!f.r_relevador_id, revalidacionPendiente: f.revalidar }),
    ultima: f.u_resultado
      ? { resultado: f.u_resultado, relevador: f.u_relevador ?? "", fecha: f.u_fecha!, observaciones: f.u_observaciones ?? "" }
      : null,
    reserva: f.r_relevador_id ? { relevadorId: f.r_relevador_id, relevador: f.r_relevador!, desde: f.r_desde!, vence: f.r_vence! } : null,
    esperaA: f.pendiente && !f.revalidar ? f.espera_a : [],
  }));
}

export interface Modulo {
  codigo: string;
  nombre: string;
  descripcion: string;
  orden: number;
}

export async function listarModulos(q: Consulta): Promise<Modulo[]> {
  return q<Modulo>("select codigo, nombre, descripcion, orden from modulos order by orden");
}

export interface ResumenModulo extends Modulo {
  total: number;
  realizadas: number;
  porEstado: Record<EstadoPrueba, number>;
  porResultado: Record<Resultado, number>;
}

/** Avance por módulo, calculado sobre las filas de estadoDePruebas. */
export function resumirPorModulo(modulos: Modulo[], filas: FilaPrueba[]): ResumenModulo[] {
  return modulos.map((m) => {
    const propias = filas.filter((f) => f.moduloCodigo === m.codigo);
    const porEstado: Record<EstadoPrueba, number> = { sin_realizar: 0, en_ejecucion: 0, realizada: 0, revalidar: 0 };
    const porResultado: Record<Resultado, number> = { funciona: 0, no_funciona: 0, parcial: 0, no_probado: 0 };
    for (const f of propias) {
      porEstado[f.estado]++;
      if (f.ultima) porResultado[f.ultima.resultado]++;
    }
    return { ...m, total: propias.length, realizadas: propias.filter((f) => f.ejecuciones > 0).length, porEstado, porResultado };
  });
}

// ---------------------------------------------------------------------------
// Detalle e historial de una prueba
// ---------------------------------------------------------------------------

export interface Evidencia {
  id: string;
  nombre: string;
  mime: string;
  tamano: number;
}

export interface EjecucionHistorial {
  id: string;
  numero: number;
  relevadorId: string;
  relevador: string;
  resultado: Resultado;
  observaciones: string;
  casoUsado: string;
  prioridadSugerida: Prioridad | null;
  repetida: boolean;
  esRevalidacion: boolean;
  fecha: Date;
  evidencias: Evidencia[];
}

export async function historialDePrueba(q: Consulta, codigo: string): Promise<EjecucionHistorial[]> {
  const filas = await q<{
    id: string;
    numero: number;
    relevador_id: string;
    relevador_nombre: string;
    resultado: Resultado;
    observaciones: string;
    caso_usado: string;
    prioridad_sugerida: Prioridad | null;
    repetida: boolean;
    es_revalidacion: boolean;
    creada_at: Date;
    evidencias: string;
  }>(
    `select e.id, e.numero, e.relevador_id, e.relevador_nombre, e.resultado, e.observaciones, e.caso_usado,
            e.prioridad_sugerida, e.repetida, e.es_revalidacion, e.creada_at,
            coalesce((select json_agg(json_build_object('id', v.id, 'nombre', v.nombre_original, 'mime', v.tipo_mime, 'tamano', v.tamano_bytes) order by v.creada_at)
                        from evidencias v where v.ejecucion_id = e.id)::text, '[]') as evidencias
       from ejecuciones e where e.prueba_codigo = $1
      order by e.creada_at desc, e.numero desc`,
    [codigo],
  );
  return filas.map((f) => ({
    id: f.id,
    numero: f.numero,
    relevadorId: f.relevador_id,
    relevador: f.relevador_nombre,
    resultado: f.resultado,
    observaciones: f.observaciones,
    casoUsado: f.caso_usado,
    prioridadSugerida: f.prioridad_sugerida,
    repetida: f.repetida,
    esRevalidacion: f.es_revalidacion,
    fecha: f.creada_at,
    evidencias: JSON.parse(f.evidencias) as Evidencia[],
  }));
}

export interface PedidoRevalidacion {
  incidenciaNumero: number;
  solicitadaAt: Date;
  solicitadaPor: string;
  solucion: string;
  /** Quién le pasó este pedido al relevador (D-023). */
  pasadaPor: string | null;
  /** Se lo puede pasar a otro relevador: no está abierto a todos. */
  pasable: boolean;
}

/** Los pedidos de revalidación pendientes de la prueba que le tocan a este relevador (D-021). */
export async function revalidacionesPendientes(q: Consulta, codigo: string, relevadorId: string): Promise<PedidoRevalidacion[]> {
  const filas = await q<{ numero: number; solicitada_at: Date; solicitada_por: string; solucion_aplicada: string; asignada_por: string | null; pasable: boolean }>(
    `select i.numero, v.solicitada_at, v.solicitada_por, i.solucion_aplicada,
            case when v.asignada_a is not null then v.asignada_por end as asignada_por, ${PASABLE()} as pasable
       from revalidaciones v join incidencias i on i.id = v.incidencia_id
      where v.prueba_codigo = $1 and ${PENDIENTE()} and ${PARA("$2")}
      order by v.solicitada_at`,
    [codigo, relevadorId],
  );
  return filas.map((f) => ({
    incidenciaNumero: f.numero,
    solicitadaAt: f.solicitada_at,
    solicitadaPor: f.solicitada_por,
    solucion: f.solucion_aplicada,
    pasadaPor: f.asignada_por,
    pasable: f.pasable,
  }));
}

/** Cuántos pedidos pendientes tiene la prueba, cuántos le tocan a este relevador y a quiénes esperan. */
async function revalidacionDeLaPrueba(q: Consulta, codigo: string, relevadorId: string) {
  const [r] = await q<{ pendientes: number; mias: number; espera_a: string[] }>(
    `select count(*)::int as pendientes, (count(*) filter (where ${PARA("$2")}))::int as mias, ${ESPERA_A("$1")} as espera_a
       from revalidaciones v where v.prueba_codigo = $1 and ${PENDIENTE()}`,
    [codigo, relevadorId],
  );
  return { pendientes: r?.pendientes ?? 0, mias: r?.mias ?? 0, esperaA: r?.espera_a ?? [] };
}

/** Una prueba que el equipo corrigió y espera que un relevador vuelva a probar. */
export interface ParaVolverAProbar {
  codigo: string;
  queProbar: string;
  modulo: string;
  /** El último pedido de revalidación de esa prueba. */
  pedidaAt: Date;
  /** Qué se corrigió (texto del equipo o del agente, sin limpiar). */
  solucion: string;
  /** La probó este relevador antes (D-021). */
  mia: boolean;
  /** Se la pasó otro relevador (D-023). Si no es suya ni se la pasaron, el equipo la abrió a todos. */
  pasadaPor: string | null;
  /** Alguien más la está probando ahora. */
  probandoOtro: string | null;
}

/**
 * Las pruebas que este relevador tiene que volver a probar: las que probó antes y las que el
 * equipo abrió a todos (D-021). Primero las suyas, después las más recientes. Una prueba
 * aparece una vez aunque tenga varias incidencias corregidas.
 */
export async function paraVolverAProbar(q: Consulta, relevadorId: string): Promise<ParaVolverAProbar[]> {
  const filas = await q<{
    codigo: string;
    que_probar: string;
    modulo: string;
    pedida_at: Date;
    solucion: string | null;
    mia: boolean;
    pasada_por: string | null;
    probando_otro: string | null;
  }>(
    `select v.prueba_codigo as codigo, p.que_probar, m.nombre as modulo,
            max(v.solicitada_at) as pedida_at,
            (array_agg(i.solucion_aplicada order by v.solicitada_at desc))[1] as solucion,
            bool_or(${PRINCIPAL_DE("$1")} in ${PROBARON("i.id")}) as mia,
            (array_agg(v.asignada_por order by v.asignada_at desc) filter (where v.asignada_a is not null))[1] as pasada_por,
            (select r.relevador_nombre from reservas r
              where r.prueba_codigo = v.prueba_codigo and r.vence_at > now() and r.relevador_id <> $1) as probando_otro
       from revalidaciones v
       join incidencias i on i.id = v.incidencia_id
       join pruebas p on p.codigo = v.prueba_codigo
       join modulos m on m.codigo = p.modulo_codigo
      where ${PENDIENTE()} and ${PARA("$1")}
      group by v.prueba_codigo, p.que_probar, m.nombre
      order by bool_or(${PRINCIPAL_DE("$1")} in ${PROBARON("i.id")} or v.asignada_a is not null) desc, pedida_at desc, v.prueba_codigo`,
    [relevadorId],
  );
  return filas.map((f) => ({
    codigo: f.codigo,
    queProbar: f.que_probar,
    modulo: f.modulo,
    pedidaAt: f.pedida_at,
    solucion: f.solucion ?? "",
    mia: f.mia,
    pasadaPor: f.pasada_por,
    probandoOtro: f.probando_otro,
  }));
}

/** Cuántas pruebas tiene que volver a probar este relevador (para la barra del portal). */
export async function cuantasParaVolverAProbar(q: Consulta, relevadorId: string): Promise<number> {
  const [r] = await q<{ n: number }>(
    `select count(distinct v.prueba_codigo)::int as n from revalidaciones v where ${PENDIENTE()} and ${PARA("$1")}`,
    [relevadorId],
  );
  return r?.n ?? 0;
}

/** Un relevador al que se le puede pasar una prueba para volver a probar. */
export interface OtroRelevador {
  id: string;
  nombre: string;
}

/** Los demás relevadores (una fila por persona, D-022), por nombre. */
export async function otrosRelevadores(q: Consulta, relevadorId: string): Promise<OtroRelevador[]> {
  return q<OtroRelevador>(
    `select r.id, r.nombre from relevadores r
      where r.unificado_en is null and r.id <> ${PRINCIPAL_DE("$1")}
      order by r.nombre_clave`,
    [relevadorId],
  );
}

export type PaseRevalidacion = { tipo: "pasada"; para: string } | { tipo: "nada" } | { tipo: "invalida" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Quien tiene que volver a probar una corrección se la pasa a otro relevador (D-023): desde ese
 * momento los pedidos pendientes de la prueba que le tocaban son de esa persona. Queda en el
 * historial de cada incidencia. «nada»: no tenía pedidos para pasar.
 */
export async function pasarRevalidacion(
  q: Consulta,
  quien: { relevadorId: string; nombre: string },
  codigo: string,
  destinoId: string,
): Promise<PaseRevalidacion> {
  if (!UUID.test(destinoId)) return { tipo: "invalida" };
  const [destino] = await q<{ id: string; nombre: string; mismo: boolean }>(
    `select p.id, p.nombre, p.id = ${PRINCIPAL_DE("$2")} as mismo
       from relevadores r join relevadores p on p.id = coalesce(r.unificado_en, r.id)
      where r.id = $1::uuid`,
    [destinoId, quien.relevadorId],
  );
  if (!destino || destino.mismo) return { tipo: "invalida" };

  const pasadas = await q<{ incidencia_id: string }>(
    `update revalidaciones v set asignada_a = $3, asignada_por = $4, asignada_at = now()
      where v.prueba_codigo = $1 and ${PENDIENTE()} and ${PARA("$2")} and ${PASABLE()}
      returning v.incidencia_id`,
    [codigo, quien.relevadorId, destino.id, quien.nombre],
  );
  if (!pasadas.length) return { tipo: "nada" };
  for (const p of pasadas) {
    await q("update incidencias set actualizada_at = now() where id = $1", [p.incidencia_id]);
    await q(
      `insert into incidencia_eventos (incidencia_id, tipo, valor_nuevo, comentario, usuario_nombre)
       values ($1, 'revalidacion', 'pasada', $2, $3)`,
      [p.incidencia_id, `Se la pasó a ${destino.nombre} para que vuelva a probar ${codigo}.`, `${quien.nombre} (relevador)`],
    );
  }
  await q("delete from reservas where prueba_codigo = $1 and relevador_id = $2", [codigo, quien.relevadorId]);
  return { tipo: "pasada", para: destino.nombre };
}

// ---------------------------------------------------------------------------
// Reserva temporal
// ---------------------------------------------------------------------------

interface Quien {
  sesionId: string;
  relevadorId: string;
  nombre: string;
}

export type ResultadoTomar =
  | { tipo: "tomada"; vence: Date }
  | { tipo: "ocupada"; por: string; desde: Date; vence: Date }
  /** Hay que volver a probarla, pero le toca a quien la probó antes (D-021). */
  | { tipo: "esperando"; para: string[] }
  | { tipo: "confirmar"; ultima: { relevador: string; fecha: Date; resultado: Resultado } };

/**
 * «Empezar a probar»: reserva la prueba por unos minutos. Si otra persona la tiene
 * reservada, no se puede. Si ya tiene resultado (y nadie pidió revalidarla), se avisa
 * antes: `repetir` confirma que se quiere registrar una nueva evaluación.
 */
export async function tomarPrueba(
  q: Consulta,
  codigo: string,
  quien: Quien,
  opciones: { minutos: number; repetir: boolean },
): Promise<ResultadoTomar> {
  const [prueba] = await q<{ codigo: string }>("select codigo from pruebas where codigo = $1 for update", [codigo]);
  if (!prueba) throw new ErrorDominio("prueba_inexistente");

  const [reserva] = await q<{ relevador_id: string; relevador_nombre: string; desde: Date; vence_at: Date; vigente: boolean }>(
    "select relevador_id, relevador_nombre, desde, vence_at, vence_at > now() as vigente from reservas where prueba_codigo = $1",
    [codigo],
  );
  const esMia = reserva?.relevador_id === quien.relevadorId;
  if (reserva?.vigente && !esMia) {
    return { tipo: "ocupada", por: reserva.relevador_nombre, desde: reserva.desde, vence: reserva.vence_at };
  }

  const rv = await revalidacionDeLaPrueba(q, codigo, quien.relevadorId);
  if (rv.pendientes > 0 && rv.mias === 0) return { tipo: "esperando", para: rv.esperaA };

  if (!opciones.repetir && !(reserva?.vigente && esMia)) {
    const [ultima] = await q<{ relevador_nombre: string; creada_at: Date; resultado: Resultado }>(
      "select e.relevador_nombre, e.creada_at, e.resultado from ejecuciones e where e.prueba_codigo = $1 order by e.creada_at desc, e.numero desc limit 1",
      [codigo],
    );
    if (ultima && rv.mias === 0) {
      return { tipo: "confirmar", ultima: { relevador: ultima.relevador_nombre, fecha: ultima.creada_at, resultado: ultima.resultado } };
    }
  }

  const [r] = await q<{ vence_at: Date }>(
    `insert into reservas (prueba_codigo, relevador_id, sesion_id, relevador_nombre, vence_at)
     values ($1, $2, $3, $4, now() + make_interval(mins => $5))
     on conflict (prueba_codigo) do update
       set relevador_id = excluded.relevador_id, sesion_id = excluded.sesion_id, relevador_nombre = excluded.relevador_nombre,
           desde = case when reservas.relevador_id = excluded.relevador_id and reservas.vence_at > now() then reservas.desde else now() end,
           vence_at = excluded.vence_at
     returning vence_at`,
    [codigo, quien.relevadorId, quien.sesionId, quien.nombre, opciones.minutos],
  );
  await q("update sesiones_relevador set ultima_actividad_at = now() where id = $1", [quien.sesionId]);
  return { tipo: "tomada", vence: r.vence_at };
}

/** Mientras el formulario está abierto se renueva la reserva. Devuelve el nuevo vencimiento o null si ya no es suya. */
export async function renovarReserva(q: Consulta, codigo: string, relevadorId: string, minutos: number): Promise<Date | null> {
  const [r] = await q<{ vence_at: Date }>(
    `update reservas set vence_at = now() + make_interval(mins => $3)
      where prueba_codigo = $1 and relevador_id = $2 and vence_at > now() returning vence_at`,
    [codigo, relevadorId, minutos],
  );
  return r?.vence_at ?? null;
}

export async function liberarReserva(q: Consulta, codigo: string, relevadorId: string) {
  await q("delete from reservas where prueba_codigo = $1 and relevador_id = $2", [codigo, relevadorId]);
}

/** ¿La reserva vigente de esta prueba es de esta persona? */
export async function reservaPropia(q: Consulta, codigo: string, relevadorId: string): Promise<Date | null> {
  const [r] = await q<{ vence_at: Date }>(
    "select vence_at from reservas where prueba_codigo = $1 and relevador_id = $2 and vence_at > now()",
    [codigo, relevadorId],
  );
  return r?.vence_at ?? null;
}

// ---------------------------------------------------------------------------
// Guardar una ejecución
// ---------------------------------------------------------------------------

export interface DatosEjecucion {
  codigo: string;
  resultado: Resultado;
  observaciones: string;
  casoUsado: string;
  prioridadSugerida: Prioridad | null;
  evidencias: { nombre: string; mime: string; tamano: number; ruta: string }[];
}

export interface EjecucionGuardada {
  id: string;
  numero: number;
  esRevalidacion: boolean;
  repetida: boolean;
}

/**
 * Registra el resultado como una fila nueva (nunca se sobrescribe uno anterior), sus
 * evidencias, resuelve los pedidos de revalidación pendientes y libera la reserva.
 * Si otra persona tiene la prueba reservada, no se guarda.
 */
export async function guardarEjecucion(q: Consulta, quien: Quien, d: DatosEjecucion): Promise<EjecucionGuardada> {
  if (requiereExplicacion(d.resultado) && !d.observaciones.trim()) throw new ErrorDominio("falta_explicacion");
  const [prueba] = await q<{ codigo: string }>("select codigo from pruebas where codigo = $1 for update", [d.codigo]);
  if (!prueba) throw new ErrorDominio("prueba_inexistente");

  const [reserva] = await q<{ relevador_id: string }>(
    "select relevador_id from reservas where prueba_codigo = $1 and vence_at > now()",
    [d.codigo],
  );
  if (reserva && reserva.relevador_id !== quien.relevadorId) throw new ErrorDominio("reservada_por_otro");

  // Si hay que volver a probarla, le toca a quien la probó antes (D-021).
  const rv = await revalidacionDeLaPrueba(q, d.codigo, quien.relevadorId);
  if (rv.pendientes > 0 && rv.mias === 0) throw new ErrorDominio("revalidacion_de_otro");
  const [hay] = await q<{ repetida: boolean }>("select exists (select 1 from ejecuciones where prueba_codigo = $1) as repetida", [d.codigo]);
  const previo = { repetida: hay.repetida, revalidacion: rv.mias > 0 };

  const [e] = await q<{ id: string; numero: number }>(
    `insert into ejecuciones (prueba_codigo, relevador_id, sesion_id, relevador_nombre, resultado, observaciones, caso_usado,
                              prioridad_sugerida, repetida, es_revalidacion)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id, numero`,
    [
      d.codigo,
      quien.relevadorId,
      quien.sesionId,
      quien.nombre,
      d.resultado,
      d.observaciones.trim(),
      d.casoUsado.trim(),
      d.prioridadSugerida,
      previo.repetida && !previo.revalidacion,
      previo.revalidacion,
    ],
  );

  for (const ev of d.evidencias) {
    await q(
      "insert into evidencias (ejecucion_id, nombre_original, tipo_mime, tamano_bytes, ruta, subida_por) values ($1, $2, $3, $4, $5, $6)",
      [e.id, ev.nombre, ev.mime, ev.tamano, ev.ruta, quien.nombre],
    );
  }

  // La nueva evaluación responde a los pedidos de revalidación: queda en el historial de cada incidencia.
  const resueltas = await q<{ incidencia_id: string }>(
    `update revalidaciones v set ejecucion_id = $2, resuelta_at = now()
      where v.prueba_codigo = $1 and ${PENDIENTE()} and ${PARA("$3")}
      returning v.incidencia_id`,
    [d.codigo, e.id, quien.relevadorId],
  );
  for (const r of resueltas) {
    await q(
      `insert into incidencia_eventos (incidencia_id, tipo, valor_nuevo, comentario, usuario_nombre)
       values ($1, 'revalidacion', $2, $3, $4)`,
      [r.incidencia_id, d.resultado, d.observaciones.trim().slice(0, 4000), `${quien.nombre} (relevador)`],
    );
    // Sigue fallando: la incidencia corregida se reabre sola (D-019). «No probado» no dice nada
    // de la corrección, así que la deja esperando otra prueba en manos del equipo.
    if (d.resultado === "no_funciona" || d.resultado === "parcial") {
      const reabierta = await q(
        `update incidencias set estado = 'reabierta', cerrada_at = null, actualizada_at = now()
          where id = $1 and estado = 'corregida' returning id`,
        [r.incidencia_id],
      );
      if (reabierta.length) {
        await q(
          `insert into incidencia_eventos (incidencia_id, tipo, valor_anterior, valor_nuevo, comentario, usuario_nombre)
           values ($1, 'estado', 'corregida', 'reabierta', $2, 'DIM360 (automático)')`,
          [r.incidencia_id, `Se reabrió sola: la nueva prueba de ${quien.nombre} dio «${NOMBRE_RESULTADO[d.resultado]}».`],
        );
      }
    }
  }

  await q("delete from reservas where prueba_codigo = $1 and relevador_id = $2", [d.codigo, quien.relevadorId]);
  await q("update sesiones_relevador set ultima_actividad_at = now() where id = $1", [quien.sesionId]);
  return { id: e.id, numero: e.numero, esRevalidacion: previo.revalidacion, repetida: previo.repetida && !previo.revalidacion };
}

/** La próxima prueba disponible del módulo (sin hacer o para revalidar, y sin reserva de otro). */
export async function siguienteDisponible(q: Consulta, modulo: string, despuesDe?: string, relevadorId: string | null = null): Promise<string | null> {
  const filas = (await estadoDePruebas(q, modulo, relevadorId)).filter((f) => f.estado === "sin_realizar" || f.estado === "revalidar");
  const despues = despuesDe ? filas.find((f) => f.codigo > despuesDe && f.codigo.length >= despuesDe.length) : undefined;
  return (despues ?? filas[0])?.codigo ?? null;
}
