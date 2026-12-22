import Link from "next/link";
import { ArrowLeft, ChevronRight, MessagesSquare } from "lucide-react";
import { EstadoVacio } from "@/components/ui";
import { primerNombre, unirNombres } from "@/domain/nombres";
import { InsigniaEstadoExpediente, InsigniaNovedad, InsigniaTipoExpediente } from "@/features/seguimiento/components/insignias";
import { seguimientosRecibidos } from "@/features/relevamiento/servicio";
import { listarExpedientes } from "@/features/seguimiento/servicio";
import { relevadorParaMirar } from "@/lib/auth/relevador";
import { conBase } from "@/lib/db";
import { fecha } from "@/lib/fechas";
import { resumir } from "@/lib/formato";

export const metadata = { title: "Seguimiento" };

const PESTANAS = [
  { valor: "mios", texto: "Los míos" },
  { valor: "todos", texto: "Todos" },
] as const;

/**
 * Seguimiento (D-019): lo que la DIM marcó en amarillo o rojo y lo que sugirió, cada cosa con
 * su historia. «Los míos» son los que abrió esta persona o en los que escribió; «Todos», los
 * de toda la DIM, para sumarse a uno que ya está.
 */
export default async function PaginaSeguimiento({ searchParams }: { searchParams: Promise<{ ver?: string; terminados?: string }> }) {
  const relevador = await relevadorParaMirar();
  const sp = await searchParams;
  const ver = sp.ver === "todos" ? "todos" : "mios";
  const conTerminados = sp.terminados === "1";
  const [todos, deOtros] = await conBase(async (q) => [
    await listarExpedientes(q, { relevadorId: relevador.relevadorId }),
    await seguimientosRecibidos(q, relevador.relevadorId),
  ] as const);
  const mios = todos.filter((e) => e.mio);
  const base = ver === "todos" ? todos : mios;
  const terminados = base.filter((e) => e.estado.terminado).length;
  // Primero lo que tiene novedades; después, lo de actividad más reciente.
  const lista = base.filter((e) => conTerminados || !e.estado.terminado).sort((a, b) => Number(b.novedad) - Number(a.novedad));
  const enlace = (v: string, t: boolean) => `/relevamiento/seguimiento?ver=${v}${t ? "&terminados=1" : ""}`;

  return (
    <div className="space-y-6">
      <Link href="/relevamiento" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primario-oscuro hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Todos los módulos
      </Link>

      <header className="space-y-2">
        <p className="antetitulo text-primario">Lo que reportaron y lo que sugirieron</p>
        <h1 className="text-[1.75rem] leading-tight font-bold text-institucional sm:text-[2rem]">Seguimiento</h1>
        <p className="text-texto-secundario">
          {primerNombre(relevador.nombre)}, cada prueba que marcaste en amarillo o rojo y cada sugerencia tiene acá su historia: qué decidió el equipo de la DIA, qué
          corrigió, quién la volvió a probar y qué se respondió. Podés escribir en cualquiera.
        </p>
        {deOtros.length ? (
          <p className="text-sm text-texto-secundario">
            En «Los míos» también está lo de <strong className="text-texto">{unirNombres(deOtros)}</strong>: el equipo te pasó su seguimiento.
          </p>
        ) : null}
      </header>

      <nav aria-label="Qué mostrar" className="flex flex-wrap items-center gap-2">
        {PESTANAS.map((p) => {
          const activa = ver === p.valor;
          const n = p.valor === "todos" ? todos.length : mios.length;
          return (
            <Link
              key={p.valor}
              href={enlace(p.valor, conTerminados)}
              aria-current={activa ? "page" : undefined}
              className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-bold transition-colors ${
                activa ? "border-institucional bg-institucional text-white" : "border-borde bg-superficie text-institucional hover:bg-superficie-azul"
              }`}
            >
              {p.texto}
              <span className={`rounded-full px-1.5 text-xs leading-5 ${activa ? "bg-white/20" : "bg-superficie-azul"}`}>{n}</span>
            </Link>
          );
        })}
        {terminados > 0 ? (
          <Link href={enlace(ver, !conTerminados)} className="ml-auto text-sm font-semibold text-primario-oscuro hover:underline">
            {conTerminados ? "Ocultar los terminados" : `Mostrar también los terminados (${terminados})`}
          </Link>
        ) : null}
      </nav>

      {lista.length === 0 ? (
        <EstadoVacio
          icono={MessagesSquare}
          titulo={ver === "mios" ? "No tenés nada en seguimiento" : "Todavía no hay nada en seguimiento"}
          ayuda={
            ver === "mios" ? (
              <>
                Cuando marques una prueba como «No funciona» o «Funciona parcialmente», o mandes una{" "}
                <Link href="/relevamiento/sugerencias" className="font-semibold text-primario-oscuro underline">
                  sugerencia
                </Link>
                , vas a poder seguirla desde acá.
              </>
            ) : (
              "Acá aparece todo lo que la DIM marcó en amarillo o rojo y lo que sugirió."
            )
          }
        />
      ) : (
        <ul className="space-y-3">
          {lista.map((e) => (
            <li key={e.clave}>
              <Link
                href={`/relevamiento/seguimiento/${e.clave}`}
                className={`group flex items-start gap-3 rounded-tarjeta border bg-superficie p-4 shadow-tarjeta transition-[border-color,box-shadow] hover:border-azul-hover hover:shadow-elevada ${
                  e.novedad ? "border-amarillo border-l-4" : "border-borde"
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-xs text-texto-secundario">
                    <span className="font-mono font-bold text-primario-oscuro">{e.clave}</span>
                    <InsigniaTipoExpediente tipo={e.tipo} />
                    <InsigniaEstadoExpediente estado={e.estado} />
                    {e.novedad ? <InsigniaNovedad /> : null}
                  </span>
                  <span className="mt-2 block leading-snug font-semibold text-texto">{resumir(e.titulo, 160)}</span>
                  <span className="mt-1 block text-xs text-texto-secundario">
                    {[e.prueba, e.modulo ?? (e.tipo === "SUG" ? "General" : null), `Abrió ${e.autor}`, `Último movimiento ${fecha(e.ultimaActividad)}`]
                      .filter(Boolean)
                      .join(" · ")}
                    {e.mensajes > 0 ? ` · ${e.mensajes === 1 ? "1 mensaje" : `${e.mensajes} mensajes`}` : ""}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="mt-1 size-5 shrink-0 text-primario transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
