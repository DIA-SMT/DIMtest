import Link from "next/link";
import { ArrowRight, Ban, ChevronRight, Clock, Lightbulb, ListChecks, MessagesSquare, RotateCcw } from "lucide-react";
import { ListaParaVolverAProbar } from "@/features/relevamiento/components/para-volver-a-probar";
import { Aviso, BarraResultados, CLASE_PORTADA_PRINCIPAL, CLASE_PORTADA_SECUNDARIA, CONTENEDOR_ANGOSTO, LeyendaResultados, Portada, TituloSeccion } from "@/components/ui";
import { estadoDePruebas, listarModulos, paraVolverAProbar, resumirPorModulo } from "@/features/relevamiento/servicio";
import { listarExpedientes } from "@/features/seguimiento/servicio";
import { exigirRelevador } from "@/lib/auth/relevador";
import { conBase } from "@/lib/db";
import { catalogo } from "@/domain/catalogo/catalogo";
import { primerNombre } from "@/domain/nombres";
import { hora } from "@/lib/fechas";
import { porcentaje } from "@/lib/formato";
import type { Resultado } from "@/domain/resultados";

export const metadata = { title: "Módulos" };

export default async function InicioRelevamiento() {
  const relevador = await exigirRelevador();
  const { modulos, filas, revalidar, expedientes } = await conBase(async (q) => ({
    modulos: await listarModulos(q),
    filas: await estadoDePruebas(q),
    revalidar: await paraVolverAProbar(q, relevador.relevadorId),
    expedientes: (await listarExpedientes(q, { relevadorId: relevador.relevadorId })).filter((e) => e.mio),
  }));
  const enCurso = expedientes.filter((e) => !e.estado.terminado).length;
  const novedades = expedientes.filter((e) => e.novedad).length;
  const sugerencias = expedientes.filter((e) => e.tipo === "SUG").length;
  const resumen = resumirPorModulo(modulos, filas);
  const total = filas.length;
  const realizadas = filas.filter((f) => f.ejecuciones > 0).length;
  const porResultado = resumen.reduce(
    (acc, m) => {
      for (const k of Object.keys(acc) as Resultado[]) acc[k] += m.porResultado[k];
      return acc;
    },
    { funciona: 0, no_funciona: 0, parcial: 0, no_probado: 0 } as Record<Resultado, number>,
  );
  const empezadas = filas.filter((f) => f.reserva?.relevadorId === relevador.relevadorId);
  const mias = revalidar.filter((r) => r.mia);
  const pendientes = filas.filter((f) => f.estado === "sin_realizar").length;

  return (
    <>
      <Portada
        angosta
        antetitulo="Dirección de Impuestos Municipales"
        titulo={`Hola, ${primerNombre(relevador.nombre)}`}
        remate="Probemos DIM360"
        acciones={
          <>
            <a href="#titulo-modulos" className={CLASE_PORTADA_PRINCIPAL}>
              <ListChecks aria-hidden="true" className="size-[18px]" />
              Elegir un módulo
              <ArrowRight aria-hidden="true" className="size-[17px]" />
            </a>
            {revalidar.length > 0 ? (
              <a href="#titulo-revalidar" className={CLASE_PORTADA_SECUNDARIA}>
                <RotateCcw aria-hidden="true" className="size-[18px]" />
                Volver a probar ({revalidar.length})
              </a>
            ) : null}
          </>
        }
      >
        <p>
          Elegí el módulo que conocés y probá con casos reales. Las pruebas pendientes aparecen primero · {realizadas} de {total} evaluadas
          entre todos.
        </p>
      </Portada>

      <div className={`${CONTENEDOR_ANGOSTO} space-y-9 pb-10`}>
        <section className="relative z-[4] mt-2 space-y-4">
          <div className="rounded-tarjeta border border-borde bg-superficie p-4 shadow-elevada sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-display text-base font-bold text-institucional">Avance general del relevamiento</p>
              <p className="text-sm text-texto-secundario">
                <strong className="text-lg text-texto">{realizadas}</strong> de {total} pruebas evaluadas ({porcentaje(realizadas, total)} %) ·{" "}
                {pendientes} sin realizar
              </p>
            </div>
            <BarraResultados total={total} porResultado={porResultado} etiqueta="Avance general" alta />
            <div className="mt-3">
              <LeyendaResultados />
            </div>
          </div>
        </section>

        {mias.length > 0 ? (
          <Aviso tipo="exito" titulo={`${primerNombre(relevador.nombre)}, se corrigió lo que reportaste`}>
            <p>
              {mias.length === 1 ? "Ya está corregida " : "Ya están corregidas "}
              {mias.map((r, k) => (
                <span key={r.codigo}>
                  {k > 0 ? (k === mias.length - 1 ? " y " : ", ") : null}
                  <Link href={`/relevamiento/prueba/${r.codigo}`} className="font-semibold text-primario-oscuro underline underline-offset-2">
                    {r.codigo}
                  </Link>
                </span>
              ))}{" "}
              en el sistema de prueba. Volvé a probar{mias.length === 1 ? "la" : "las"} y contanos si ahora funciona{mias.length === 1 ? "" : "n"}: tu respuesta es la que confirma la corrección.
            </p>
          </Aviso>
        ) : null}

        {empezadas.length > 0 ? (
          <Aviso tipo="advertencia" titulo="Tenés pruebas empezadas">
            <ul className="mt-1 space-y-1">
              {empezadas.map((f) => (
                <li key={f.codigo}>
                  <Link href={`/relevamiento/prueba/${f.codigo}?paso=probar`} className="font-semibold text-primario-oscuro underline underline-offset-2">
                    {f.codigo}
                  </Link>{" "}
                  · reservada para vos hasta las {hora(f.reserva!.vence)}
                </li>
              ))}
            </ul>
          </Aviso>
        ) : null}

        {revalidar.length > 0 ? <ListaParaVolverAProbar pruebas={revalidar} /> : null}

        <section aria-labelledby="titulo-modulos" className="space-y-3">
          <TituloSeccion id="titulo-modulos" className="scroll-mt-24">Módulos ({modulos.length})</TituloSeccion>
          <ul className="grid gap-3 sm:grid-cols-2">
            {resumen.map((m) => {
              const disponibles = m.porEstado.sin_realizar + m.porEstado.revalidar;
              const completo = m.realizadas === m.total && m.porEstado.revalidar === 0;
              return (
                <li key={m.codigo}>
                  <Link
                    href={`/relevamiento/${m.codigo}`}
                    className="group flex h-full flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-azul-hover hover:shadow-elevada"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 rounded-control bg-superficie-azul px-2 py-1 font-mono text-xs font-bold text-primario-oscuro">{m.codigo}</span>
                      <div className="min-w-0 flex-1">
                        <h3 className="leading-snug font-semibold">{m.nombre}</h3>
                        {m.descripcion ? <p className="mt-0.5 line-clamp-2 text-sm text-texto-secundario">{m.descripcion}</p> : null}
                      </div>
                      <ChevronRight aria-hidden="true" className="mt-1 size-5 shrink-0 text-texto-secundario group-hover:text-primario" />
                    </div>
                    <div className="mt-auto space-y-2">
                      <BarraResultados total={m.total} porResultado={m.porResultado} etiqueta={`Avance de ${m.nombre}`} />
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-texto-secundario">
                        <span>
                          <strong className="text-texto">{m.realizadas}</strong>/{m.total} evaluadas
                        </span>
                        {completo ? (
                          <span className="font-semibold text-exito">Completo</span>
                        ) : (
                          <span className="font-semibold text-primario-oscuro">{disponibles} pendientes</span>
                        )}
                        {m.porEstado.en_ejecucion > 0 ? (
                          <span className="flex items-center gap-1 text-advertencia">
                            <Clock aria-hidden="true" className="size-3.5" />
                            {m.porEstado.en_ejecucion} en curso
                          </span>
                        ) : null}
                        {m.porEstado.revalidar > 0 ? (
                          <span className="flex items-center gap-1 font-semibold text-institucional">
                            <RotateCcw aria-hidden="true" className="size-3.5" />
                            {m.porEstado.revalidar} para revalidar
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Link href="/relevamiento/seguimiento" className={`group flex flex-wrap items-center gap-x-4 gap-y-3 rounded-tarjeta border bg-superficie p-4 shadow-tarjeta transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-azul-hover hover:shadow-elevada sm:p-5 ${novedades > 0 ? "border-amarillo" : "border-borde"}`}>
            <span className="grid size-[46px] shrink-0 place-items-center rounded-[14px] bg-superficie-azul text-primario">
              <MessagesSquare aria-hidden="true" className="size-[22px]" />
            </span>
            <span className="min-w-[12rem] flex-1">
              <span className="block font-display text-base font-bold text-institucional">
                {novedades > 0 ? (novedades === 1 ? "Seguimiento: tenés 1 novedad" : `Seguimiento: tenés ${novedades} novedades`) : "Seguimiento"}
              </span>
              <span className="block text-sm text-texto-secundario">
                {expedientes.length > 0
                  ? `${enCurso === 1 ? "1 cosa tuya sigue" : `${enCurso} cosas tuyas siguen`} en curso. Mirá qué decidió el equipo y escribile.`
                  : "Lo que marques en amarillo o rojo, y lo que sugieras, lo seguís desde acá."}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-primario-oscuro">
              Ver el seguimiento
              <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>

          <Link href="/relevamiento/sugerencias" className="group flex flex-wrap items-center gap-x-4 gap-y-3 rounded-tarjeta border bg-superficie p-4 shadow-tarjeta transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:border-azul-hover hover:shadow-elevada sm:p-5 border-borde">
            <span className="grid size-[46px] shrink-0 place-items-center rounded-[14px] bg-amarillo/25 text-institucional">
              <Lightbulb aria-hidden="true" className="size-[22px]" />
            </span>
            <span className="min-w-[12rem] flex-1">
              <span className="block font-display text-base font-bold text-institucional">¿Le falta algo a DIM360?</span>
              <span className="block text-sm text-texto-secundario">
                {sugerencias > 0
                  ? `Mandaste ${sugerencias === 1 ? "1 sugerencia" : `${sugerencias} sugerencias`}. Podés proponer otra cuando quieras.`
                  : "Proponé una función nueva o una mejora. El equipo de la DIA las lee y te responde."}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-primario-oscuro">
              Dejar una sugerencia
              <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        </div>

        <details className="rounded-tarjeta border border-borde bg-superficie p-4 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold">
            <Ban aria-hidden="true" className="size-4 text-texto-secundario" />
            Lo que no entra en esta prueba
          </summary>
          <p className="mt-2 text-texto-secundario">Estas funciones existen pero hoy están apagadas a propósito. Se prueban cuando se habiliten:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {catalogo.exclusiones.map((e) => (
              <li key={e.funcion}>
                <strong>{e.funcion}:</strong> {e.motivo}
              </li>
            ))}
          </ul>
        </details>
      </div>
    </>
  );
}
