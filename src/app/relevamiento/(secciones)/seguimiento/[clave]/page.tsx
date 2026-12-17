import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ClipboardList, RotateCcw } from "lucide-react";
import { CLASE_BOTON_PRIMARIO } from "@/components/formulario";
import { Aviso, Tarjeta, TituloSeccion } from "@/components/ui";
import { claveExpediente, leerClave, NOMBRE_TIPO_EXPEDIENTE } from "@/domain/seguimiento";
import { FormMensaje, MarcarVisto } from "@/features/seguimiento/components/form-mensaje";
import { InsigniaEstadoExpediente, InsigniaTipoExpediente } from "@/features/seguimiento/components/insignias";
import { LineaDeTiempo } from "@/features/seguimiento/components/linea-de-tiempo";
import { incidenciaDeObservacion, verExpediente } from "@/features/seguimiento/servicio";
import { relevadorParaMirar } from "@/lib/auth/relevador";
import { conBase } from "@/lib/db";

export async function generateMetadata({ params }: { params: Promise<{ clave: string }> }) {
  const c = leerClave((await params).clave);
  return { title: c ? claveExpediente(c.tipo, c.numero) : "Seguimiento" };
}

/** Un expediente: su historia completa, lo que respondió el equipo y para escribirle (D-019). */
export default async function PaginaExpediente({ params }: { params: Promise<{ clave: string }> }) {
  const relevador = await relevadorParaMirar();
  const c = leerClave((await params).clave);
  if (!c) notFound();
  const d = await conBase(async (q) => {
    const exp = await verExpediente(q, c, relevador.relevadorId);
    // Una observación que el equipo tomó como error sigue en la incidencia.
    return { exp, mudada: !exp && c.tipo === "OBS" ? await incidenciaDeObservacion(q, c.numero) : null };
  });
  if (d.mudada) redirect(`/relevamiento/seguimiento/${d.mudada}`);
  if (!d.exp) notFound();
  const { resumen: e, linea, revalidacionPendiente } = d.exp;

  return (
    <div className="space-y-6">
      {relevador.vistaDe ? null : <MarcarVisto clave={e.clave} />}
      <Link href="/relevamiento/seguimiento" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primario-oscuro hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Seguimiento
      </Link>

      <header className="space-y-3">
        <p className="antetitulo text-primario">
          {NOMBRE_TIPO_EXPEDIENTE[e.tipo]} · {e.clave}
        </p>
        <h1 className="text-[1.5rem] leading-tight font-bold text-institucional sm:text-[1.75rem]">{e.titulo}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-texto-secundario">
          <InsigniaTipoExpediente tipo={e.tipo} />
          <InsigniaEstadoExpediente estado={e.estado} />
          <span>{[e.prueba, e.modulo ?? (e.tipo === "SUG" ? "General" : null)].filter(Boolean).join(" · ")}</span>
        </div>
        {e.prueba ? (
          <Link href={`/relevamiento/prueba/${e.prueba}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primario-oscuro hover:underline">
            <ClipboardList aria-hidden="true" className="size-4" />
            Ver la prueba {e.prueba}
          </Link>
        ) : null}
      </header>

      {revalidacionPendiente && e.prueba ? (
        <Aviso
          tipo="info"
          titulo="Lo corregimos: falta que alguien lo vuelva a probar"
          accion={
            <Link href={`/relevamiento/prueba/${e.prueba}`} className={`${CLASE_BOTON_PRIMARIO} h-10`}>
              <RotateCcw aria-hidden="true" className="size-4" />
              Volver a probar {e.prueba}
            </Link>
          }
        >
          Si sigue fallando, guardalo como siempre: se reabre sola y el equipo lo retoma.
        </Aviso>
      ) : null}
      {e.tipo === "SUG" && e.estadoInterno === "hecha" ? (
        <Aviso tipo="exito" titulo="Ya está en DIM360">
          Probala y contanos abajo si anda como esperabas o si no era lo que pedías.
        </Aviso>
      ) : null}

      <section aria-labelledby="titulo-historia" className="space-y-3">
        <TituloSeccion id="titulo-historia">Historia</TituloSeccion>
        <Tarjeta className="p-5">
          <LineaDeTiempo linea={linea} />
        </Tarjeta>
      </section>

      <section aria-labelledby="titulo-escribir" className="space-y-3">
        <TituloSeccion id="titulo-escribir">Escribir</TituloSeccion>
        <Tarjeta className="p-5">
          <FormMensaje clave={e.clave} para="portal" />
        </Tarjeta>
      </section>
    </div>
  );
}
