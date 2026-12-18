import Link from "next/link";
import { redirect } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { ClipboardList, Lightbulb, MessageSquareText, MessagesSquare, Search, ShieldAlert, Users } from "lucide-react";
import type { ReactNode } from "react";
import { EncabezadoPagina, EstadoVacio, InsigniaEstadoIncidencia, InsigniaPrioridad, InsigniaResultado, Tarjeta } from "@/components/ui";
import { BUSQUEDA_MAX, busquedaVacia, codigoUnico, fragmento, interpretarBusqueda } from "@/domain/busqueda";
import { claveExpediente } from "@/domain/seguimiento";
import { param } from "@/features/admin/components/filtros";
import {
  buscarEnTodo,
  codigosDeModulos,
  esGrupoBusqueda,
  existe,
  existePrueba,
  GRUPOS_BUSQUEDA,
  type GrupoBusqueda,
  type MensajeEncontrado,
} from "@/features/admin/busqueda";
import { InsigniaEstadoSugerencia, InsigniaTipoSugerencia } from "@/features/sugerencias/components/insignias";
import { exigirAdmin } from "@/lib/auth/admin";
import { conBase } from "@/lib/db";
import { fecha, fechaHora } from "@/lib/fechas";
import { numeroIncidencia, plural } from "@/lib/formato";

export const metadata = { title: "Buscar" };

const TITULO: Record<GrupoBusqueda, { texto: string; icono: LucideIcon }> = {
  pruebas: { texto: "Pruebas", icono: ClipboardList },
  incidencias: { texto: "Incidencias", icono: ShieldAlert },
  observaciones: { texto: "Observaciones", icono: MessageSquareText },
  relevadores: { texto: "Relevadores", icono: Users },
  sugerencias: { texto: "Sugerencias", icono: Lightbulb },
  mensajes: { texto: "Mensajes en Seguimiento", icono: MessagesSquare },
};
const POR_GRUPO = 8;
const VER_TODOS = 100;
const ENLACE = "font-semibold text-primario-oscuro hover:underline";

/** El texto donde coincidió, con lo buscado resaltado. */
function Fragmento({ texto, palabras }: { texto: string; palabras: string[] }) {
  const f = fragmento(texto, palabras);
  if (!f) return null;
  return (
    <p className="text-sm text-texto-secundario">
      {f.antes}
      {f.resaltado ? <mark className="rounded-sm bg-amarillo/50 px-0.5 text-texto">{f.resaltado}</mark> : null}
      {f.despues}
    </p>
  );
}

function enlaceMensaje(m: MensajeEncontrado) {
  if (m.expediente === "OBS") return `/admin/observaciones/${m.numero}#conversacion`;
  if (m.expediente === "INC") return `/admin/incidencias/${m.numero}#conversacion`;
  return `/admin/sugerencias?q=${claveExpediente("SUG", m.numero)}`;
}

function Seccion({ grupo, total, mostrados, q, ver, children }: { grupo: GrupoBusqueda; total: number; mostrados: number; q: string; ver?: GrupoBusqueda; children: ReactNode }) {
  const { texto, icono: Icono } = TITULO[grupo];
  return (
    <section id={grupo} aria-labelledby={`titulo-${grupo}`} className="scroll-mt-24 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`titulo-${grupo}`} className="flex items-center gap-2 text-lg font-bold text-institucional">
          <Icono aria-hidden="true" className="size-5 text-primario" />
          {texto}
          <span className="text-sm font-semibold text-texto-secundario">{total}</span>
        </h2>
        {total > mostrados && ver !== grupo ? (
          <Link href={`/admin/buscar?${new URLSearchParams({ q, ver: grupo })}`} className={`text-sm ${ENLACE}`}>
            Ver {total > VER_TODOS ? `los primeros ${VER_TODOS}` : `los ${total}`}
          </Link>
        ) : null}
        {ver === grupo ? (
          <Link href={`/admin/buscar?${new URLSearchParams({ q })}`} className={`text-sm ${ENLACE}`}>
            Volver a todos los resultados
          </Link>
        ) : null}
      </div>
      <Tarjeta className="overflow-hidden">
        <ul className="divide-y divide-borde">{children}</ul>
      </Tarjeta>
    </section>
  );
}

function Fila({ href, titulo, insignias, detalle, children }: { href: string; titulo: ReactNode; insignias?: ReactNode; detalle?: ReactNode; children?: ReactNode }) {
  return (
    <li className="space-y-1 px-4 py-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Link href={href} className={ENLACE}>
          {titulo}
        </Link>
        {insignias}
      </p>
      {children}
      {detalle ? <p className="text-xs text-texto-secundario">{detalle}</p> : null}
    </li>
  );
}

/**
 * Buscador del panel (D-027): por número (INC-34, OBS-12, SUG-3), por código de prueba (PAD-01) o
 * por palabras, en todo lo que hay en el sistema. Un código solo lleva directo a lo buscado.
 */
export default async function Buscar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirAdmin("panel.ver");
  const sp = await searchParams;
  const q = (param(sp, "q") ?? "").trim().slice(0, BUSQUEDA_MAX);
  const verParam = param(sp, "ver");
  const ver = esGrupoBusqueda(verParam) ? verParam : undefined;

  const datos = q
    ? await conBase(async (tx) => {
        const b = interpretarBusqueda(q, await codigosDeModulos(tx));
        if (busquedaVacia(b)) return null;
        const unico = codigoUnico(b);
        if (unico && !ver) {
          if (unico.tipo === "PRUEBA" && (await existePrueba(tx, unico.codigo))) return { ir: `/admin/pruebas/${unico.codigo}` };
          if (unico.tipo === "INC" && (await existe(tx, "incidencias", unico.n))) return { ir: `/admin/incidencias/${unico.n}` };
          if (unico.tipo === "OBS" && (await existe(tx, "ejecuciones", unico.n))) return { ir: `/admin/observaciones/${unico.n}` };
          if (unico.tipo === "SUG" && (await existe(tx, "sugerencias", unico.n))) return { ir: `/admin/sugerencias?q=${claveExpediente("SUG", unico.n)}` };
        }
        const limite = Object.fromEntries(GRUPOS_BUSQUEDA.map((g) => [g, g === ver ? VER_TODOS : POR_GRUPO]));
        return { b, r: await buscarEnTodo(tx, b, limite) };
      })
    : null;
  if (datos?.ir) redirect(datos.ir);

  const r = datos?.r;
  const palabras = datos?.b?.palabras ?? [];
  const grupos = r ? GRUPOS_BUSQUEDA.filter((g) => (!ver || g === ver) && r[g].total > 0) : [];
  const total = r ? GRUPOS_BUSQUEDA.reduce((s, g) => s + r[g].total, 0) : 0;

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        antetitulo="Todo el sistema"
        titulo="Buscar"
        descripcion="Pruebas, incidencias, observaciones, relevadores, sugerencias y mensajes, en un solo lugar. Buscá por número (INC-34, OBS-12, SUG-3), por código de prueba (PAD-01) o por palabras: un nombre, algo que escribieron, el caso que usaron."
      />

      <form action="/admin/buscar" role="search" className="flex gap-2">
        <label htmlFor="buscar-q" className="sr-only">
          Qué buscás
        </label>
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-icono" />
          <input
            id="buscar-q"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={BUSQUEDA_MAX}
            autoComplete="off"
            placeholder="INC-34, PAD-01, un nombre o una palabra"
            className="h-12 w-full rounded-control border border-borde-control bg-superficie pr-3 pl-11 text-base focus:border-primario focus:outline-none focus-visible:ring-2 focus-visible:ring-primario/30"
          />
        </div>
        <button type="submit" className="inline-flex h-12 items-center gap-2 rounded-control bg-primario px-5 font-semibold text-white hover:bg-primario-oscuro">
          Buscar
        </button>
      </form>

      {!q ? null : !r ? (
        <EstadoVacio icono={Search} titulo="Escribí algo más" ayuda="Probá con al menos dos letras, un número o un código." />
      ) : total === 0 ? (
        <EstadoVacio icono={Search} titulo={`No encontramos nada con «${q}»`} ayuda="Probá con menos palabras o sin el código. Se busca sin importar las tildes ni las mayúsculas." />
      ) : (
        <>
          {!ver ? (
            <nav aria-label="Resultados por tipo" className="flex flex-wrap gap-2 text-sm">
              <span className="py-1 font-semibold text-texto-secundario">{plural(total, "resultado")}:</span>
              {grupos.map((g) => (
                <a key={g} href={`#${g}`} className="rounded-full border border-borde bg-superficie px-3 py-1 font-semibold text-institucional hover:bg-superficie-azul">
                  {TITULO[g].texto} <span className="text-texto-secundario">{r[g].total}</span>
                </a>
              ))}
            </nav>
          ) : null}

          {grupos.map((g) => (
            <Seccion key={g} grupo={g} total={r[g].total} mostrados={r[g].filas.length} q={q} ver={ver}>
              {g === "pruebas"
                ? r.pruebas.filas.map((p) => (
                    <Fila
                      key={p.codigo}
                      href={`/admin/pruebas/${p.codigo}`}
                      titulo={
                        <>
                          <span className="font-mono">{p.codigo}</span> · {p.que_probar}
                        </>
                      }
                      insignias={p.ultimo ? <InsigniaResultado resultado={p.ultimo} /> : null}
                      detalle={`${p.modulo} · ${p.ejecuciones ? plural(p.ejecuciones, "vez probada", "veces probada") : "Sin probar todavía"}`}
                    />
                  ))
                : g === "incidencias"
                  ? r.incidencias.filas.map((i) => (
                      <Fila
                        key={i.numero}
                        href={`/admin/incidencias/${i.numero}`}
                        titulo={
                          <>
                            {numeroIncidencia(i.numero)} · <span className="font-mono">{i.prueba_codigo}</span> {i.que_probar}
                          </>
                        }
                        insignias={
                          <>
                            <InsigniaEstadoIncidencia estado={i.estado} />
                            <InsigniaPrioridad prioridad={i.prioridad} corta />
                          </>
                        }
                        detalle={`Reportó ${i.reportada_por}${i.responsable ? ` · Responsable: ${i.responsable}` : ""} · Actualizada el ${fechaHora(i.actualizada_at)}`}
                      >
                        <Fragmento texto={i.texto} palabras={palabras} />
                      </Fila>
                    ))
                  : g === "observaciones"
                    ? r.observaciones.filas.map((o) => (
                        <Fila
                          key={o.numero}
                          href={`/admin/observaciones/${o.numero}`}
                          titulo={
                            <>
                              {claveExpediente("OBS", o.numero)} · <span className="font-mono">{o.prueba_codigo}</span> {o.que_probar}
                            </>
                          }
                          insignias={<InsigniaResultado resultado={o.resultado} />}
                          detalle={`${o.relevador_nombre} · ${fechaHora(o.creada_at)}`}
                        >
                          {o.texto ? <Fragmento texto={o.texto} palabras={palabras} /> : null}
                        </Fila>
                      ))
                    : g === "relevadores"
                      ? r.relevadores.filas.map((p) => (
                          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                            <span>
                              <strong className="text-institucional">{p.nombre}</strong>
                              {p.otros.length ? <span className="text-texto-secundario"> · también como {p.otros.join(", ")}</span> : null}
                              <span className="block text-xs text-texto-secundario">
                                {p.pruebas ? plural(p.pruebas, "prueba registrada", "pruebas registradas") : "Sin pruebas registradas"}
                                {p.ultimo_ingreso_at ? ` · Último ingreso: ${fecha(p.ultimo_ingreso_at)}` : ""}
                              </span>
                            </span>
                            <span className="flex gap-4">
                              <Link href={`/admin/recientes?relevador=${p.id}&tipo=todo`} className={ENLACE}>
                                Lo que hizo
                              </Link>
                              {p.pruebas ? (
                                <Link href={`/admin/observaciones?relevador=${p.id}`} className={ENLACE}>
                                  Sus observaciones
                                </Link>
                              ) : null}
                            </span>
                          </li>
                        ))
                      : g === "sugerencias"
                        ? r.sugerencias.filas.map((s) => (
                            <Fila
                              key={s.numero}
                              href={`/admin/sugerencias?q=${claveExpediente("SUG", s.numero)}`}
                              titulo={`${claveExpediente("SUG", s.numero)} · ${s.titulo}`}
                              insignias={
                                <>
                                  <InsigniaTipoSugerencia tipo={s.tipo} />
                                  <InsigniaEstadoSugerencia estado={s.estado} />
                                </>
                              }
                              detalle={`${s.relevador_nombre} · ${fechaHora(s.creada_at)}`}
                            >
                              <Fragmento texto={s.texto} palabras={palabras} />
                            </Fila>
                          ))
                        : r.mensajes.filas.map((m, i) => (
                            <Fila
                              key={i}
                              href={enlaceMensaje(m)}
                              titulo={`${claveExpediente(m.expediente, m.numero)}${m.prueba_codigo ? ` · ${m.prueba_codigo}` : ""}`}
                              detalle={`${m.autor === "equipo" ? "Equipo" : "Relevador"}: ${m.autor_nombre} · ${fechaHora(m.creado_at)}`}
                            >
                              <Fragmento texto={m.texto} palabras={palabras} />
                            </Fila>
                          ))}
            </Seccion>
          ))}
        </>
      )}
    </div>
  );
}
