import Link from "next/link";
import { ArrowLeft, Eye, Lightbulb, LogOut, MessagesSquare, RotateCcw } from "lucide-react";
import { MarcaCiudad, PieInstitucional } from "@/components/ui";
import { cambiarUsuarioAccion } from "@/features/relevamiento/actions";
import { salirDeLaVistaAccion } from "@/features/admin/actions";
import { cuantasParaVolverAProbar } from "@/features/relevamiento/servicio";
import { cuantasNovedades } from "@/features/seguimiento/servicio";
import { conBase } from "@/lib/db";
import { leerRelevador, leerVista } from "@/lib/auth/relevador";
import { iniciales, primerNombre } from "@/domain/nombres";

/** Portal del relevador: barra blanca con la marca de la ciudad, sin nada de administración. */
export default async function LayoutRelevamiento({ children }: { children: React.ReactNode }) {
  // El equipo mirando como un relevador (D-025) ve lo mismo que esa persona, con un aviso arriba.
  const vista = await leerVista();
  const relevador = vista ?? (await leerRelevador());
  // Lo que el equipo corrigió y le toca volver a probar a este relevador (D-021): se ve desde cualquier página.
  // Y lo que el equipo respondió en sus expedientes y todavía no abrió (D-019).
  const { paraVolverAProbar, novedades } = relevador
    ? await conBase(async (q) => ({ paraVolverAProbar: await cuantasParaVolverAProbar(q, relevador.relevadorId), novedades: await cuantasNovedades(q, relevador.relevadorId) }))
    : { paraVolverAProbar: 0, novedades: 0 };
  return (
    <div className="flex min-h-dvh flex-col bg-fondo">
      <header className="sticky top-0 z-40 border-b border-borde bg-superficie shadow-[0_1px_0_rgb(9_35_76/0.03)]">
        <div className="flex h-[72px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
          <Link href="/relevamiento" aria-label="DIM360 QA, ir al inicio" className="-ml-1 shrink-0 rounded-xl p-1">
            <MarcaCiudad />
          </Link>
          {relevador ? (
            <div className="flex items-center gap-2.5">
              {paraVolverAProbar > 0 ? (
                <Link
                  href="/relevamiento#titulo-revalidar"
                  className="inline-flex h-11 items-center gap-2 rounded-[14px] border-2 border-institucional bg-superficie-azul px-3 text-sm font-bold text-institucional transition-colors hover:bg-superficie"
                >
                  <RotateCcw aria-hidden="true" className="size-4 text-primario" />
                  <span className="max-sm:sr-only">Para volver a probar</span>
                  <span className="rounded-full bg-amarillo px-1.5 text-xs leading-5">
                    {paraVolverAProbar}
                  </span>
                </Link>
              ) : null}
              <Link
                href="/relevamiento/seguimiento"
                aria-label={novedades > 0 ? `Seguimiento: ${novedades === 1 ? "1 novedad" : `${novedades} novedades`}` : undefined}
                className="inline-flex h-11 items-center gap-2 rounded-[14px] border border-borde bg-superficie px-3 text-sm font-bold text-institucional transition-colors hover:bg-superficie-azul"
              >
                <MessagesSquare aria-hidden="true" className="size-4 text-primario" />
                <span className="max-lg:sr-only">Seguimiento</span>
                {novedades > 0 ? <span className="rounded-full bg-amarillo px-1.5 text-xs leading-5">{novedades}</span> : null}
              </Link>
              <Link
                href="/relevamiento/sugerencias"
                className="inline-flex h-11 items-center gap-2 rounded-[14px] border border-borde bg-superficie px-3 text-sm font-bold text-institucional transition-colors hover:bg-superficie-azul"
              >
                <Lightbulb aria-hidden="true" className="size-4 text-primario" />
                <span className="max-lg:sr-only">Sugerencias</span>
              </Link>
              <span aria-hidden="true" className="hidden size-10 place-items-center rounded-full bg-superficie-azul text-xs font-bold text-primario sm:grid">
                {iniciales(relevador.nombre)}
              </span>
              <p className="hidden text-xs leading-tight md:block">
                <span className="block text-[11px] text-texto-secundario">Probando como</span>
                <strong className="block text-institucional">{relevador.nombre}</strong>
              </p>
              <form action={vista ? salirDeLaVistaAccion : cambiarUsuarioAccion}>
                <button
                  type="submit"
                  className="inline-flex h-11 items-center gap-2 rounded-[14px] border border-borde bg-superficie px-3.5 text-sm font-bold text-institucional transition-colors hover:bg-superficie-azul"
                >
                  {vista ? <ArrowLeft aria-hidden="true" className="size-4 text-primario" /> : <LogOut aria-hidden="true" className="size-4 text-primario" />}
                  <span className="max-[419px]:sr-only md:hidden">{primerNombre(relevador.nombre)} · </span>
                  <span className="max-[419px]:sr-only">{vista ? "Volver al panel" : "Cambiar usuario"}</span>
                </button>
              </form>
            </div>
          ) : null}
        </div>
      </header>
      {vista ? (
        <div role="status" className="sticky top-[72px] z-30 border-b border-advertencia-borde bg-advertencia-fondo px-4 py-2.5 text-sm text-advertencia sm:px-6 lg:px-10">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Eye aria-hidden="true" className="size-4 shrink-0" />
            <strong>Estás viendo el portal como {vista.nombre}.</strong>
            <span>Es solo para mirar: no se registra nada ni cuenta en los informes.</span>
          </p>
        </div>
      ) : null}
      <main id="contenido" className="flex-1">
        {children}
      </main>
      <PieInstitucional />
    </div>
  );
}
