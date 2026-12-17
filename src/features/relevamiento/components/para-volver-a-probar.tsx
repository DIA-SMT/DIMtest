import Link from "next/link";
import { ArrowRight, Clock, RotateCcw, Wrench } from "lucide-react";
import { solucionParaRelevador } from "@/domain/revalidaciones";
import { fecha } from "@/lib/fechas";
import type { ParaVolverAProbar } from "../servicio";

/**
 * Lo que el equipo corrigió y le toca volver a probar a este relevador: lo que probó antes, lo que
 * le pasó otro relevador (D-023) y lo que el equipo abrió a todos (D-021). Va arriba de todo en el inicio. Queda hasta que lo vuelve
 * a probar: esa nueva evaluación es la que confirma (o no) la corrección.
 */
export function ListaParaVolverAProbar({ pruebas, nombre }: { pruebas: ParaVolverAProbar[]; nombre: string }) {
  const una = pruebas.length === 1;
  return (
    <section
      aria-labelledby="titulo-revalidar"
      className="relative z-[4] mt-2 scroll-mt-24 space-y-4 rounded-tarjeta border-2 border-institucional bg-superficie p-4 shadow-elevada sm:p-5"
    >
      <div className="flex gap-3">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-amarillo text-institucional">
          <RotateCcw className="size-5" />
        </span>
        <div className="space-y-1">
          <h2 id="titulo-revalidar" className="font-display text-lg leading-tight font-bold text-institucional">
            {nombre}, {una ? "tenés una prueba para volver a probar" : `tenés ${pruebas.length} pruebas para volver a probar`}
          </h2>
          <p className="text-sm text-texto-secundario">
            El equipo ya {una ? "la corrigió" : "las corrigió"} en el sistema de prueba. Probala{una ? "" : "s"} como la primera vez y contanos si ahora
            funciona{una ? "" : "n"}: podés escribir lo que veas y adjuntar capturas. Tu respuesta es la que confirma la corrección.
          </p>
        </div>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {pruebas.map((p) => {
          const solucion = solucionParaRelevador(p.solucion, 200);
          return (
            <li key={p.codigo}>
              <Link
                href={`/relevamiento/prueba/${p.codigo}`}
                className="group flex h-full flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-institucional hover:bg-superficie-azul hover:shadow-elevada"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-control bg-institucional px-2 py-1 font-mono text-xs font-bold text-white">{p.codigo}</span>
                  {p.pasadaPor ? (
                    <span className="rounded-full bg-amarillo px-2 py-0.5 text-xs font-bold text-institucional">Te la pasó {p.pasadaPor}</span>
                  ) : p.mia ? (
                    <span className="rounded-full bg-amarillo px-2 py-0.5 text-xs font-bold text-institucional">La probaste vos</span>
                  ) : (
                    <span className="rounded-full bg-superficie-azul px-2 py-0.5 text-xs font-bold text-primario-oscuro">Abierta a todos</span>
                  )}
                  <span className="ml-auto text-xs text-texto-secundario">Corregida el {fecha(p.pedidaAt)}</span>
                </div>
                <p className="text-sm font-semibold">{p.queProbar}</p>
                <p className="text-xs text-texto-secundario">{p.modulo}</p>
                {solucion ? (
                  <p className="flex gap-1.5 text-sm">
                    <Wrench aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primario" />
                    <span>
                      <span className="font-semibold">Qué se corrigió:</span> {solucion}
                    </span>
                  </p>
                ) : null}
                <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-sm">
                  {p.probandoOtro ? (
                    <span className="flex items-center gap-1 text-xs font-semibold text-advertencia">
                      <Clock aria-hidden="true" className="size-3.5" />
                      La está probando {p.probandoOtro}
                    </span>
                  ) : (
                    <span className="font-semibold text-primario-oscuro">Volver a probar</span>
                  )}
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-primario transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
