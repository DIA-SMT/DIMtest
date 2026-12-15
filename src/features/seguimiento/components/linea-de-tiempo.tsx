import { CircleDot, Lightbulb, MessageSquareReply, MessageSquareText, RotateCcw } from "lucide-react";
import { InsigniaResultado } from "@/components/ui";
import type { ItemLinea } from "@/domain/seguimiento";
import { fechaHora } from "@/lib/fechas";

const COLOR_PUNTO = {
  info: "text-info",
  advertencia: "text-advertencia",
  exito: "text-exito",
  neutro: "text-texto-secundario",
  institucional: "text-institucional",
} as const;

/**
 * La línea de tiempo de un expediente, igual en el portal y en el panel: el panel muestra
 * exactamente lo que ve la DIM. `sinOrigen` la deja sin la observación o la sugerencia del
 * principio, cuando la página ya la muestra arriba.
 */
export function LineaDeTiempo({ linea, sinOrigen = false }: { linea: ItemLinea[]; sinOrigen?: boolean }) {
  const items = sinOrigen ? linea.filter((i) => i.tipo !== "observacion" && i.tipo !== "sugerencia") : linea;
  if (items.length === 0) return <p className="text-sm text-texto-secundario">Todavía no hay movimientos.</p>;
  return (
    <ol className="space-y-4 border-l-2 border-borde pl-5">
      {items.map((i, k) => (
        <li key={k} className="relative text-sm">
          <span aria-hidden="true" className="absolute top-0.5 -left-[29px] grid size-4 place-items-center rounded-full bg-superficie">
            <Icono item={i} />
          </span>
          <Contenido item={i} />
          <p className="mt-1 text-xs text-texto-secundario">{fechaHora(i.fecha)}</p>
        </li>
      ))}
    </ol>
  );
}

function Icono({ item }: { item: ItemLinea }) {
  switch (item.tipo) {
    case "observacion":
      return <MessageSquareText className="size-4 text-primario" />;
    case "sugerencia":
      return <Lightbulb className="size-4 text-amarillo-texto" />;
    case "estado":
      return <CircleDot className={`size-4 ${COLOR_PUNTO[item.tono]}`} />;
    case "revalidacion":
      return <RotateCcw className="size-4 text-institucional" />;
    case "mensaje":
      return <MessageSquareReply className={`size-4 ${item.deEquipo ? "text-primario" : "text-texto-secundario"}`} />;
  }
}

function Contenido({ item }: { item: ItemLinea }) {
  switch (item.tipo) {
    case "observacion":
      return (
        <>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              <strong>{item.autor}</strong> probó <span className="font-mono font-semibold">{item.prueba}</span>
            </span>
            <InsigniaResultado resultado={item.resultado} />
          </p>
          {item.texto ? <blockquote className="mt-1.5 border-l-2 border-primario pl-3 whitespace-pre-line">{item.texto}</blockquote> : null}
        </>
      );
    case "sugerencia":
      return (
        <>
          <p>
            <strong>{item.autor}</strong> propuso:
          </p>
          <p className="mt-1 font-semibold">{item.titulo}</p>
          <p className="mt-0.5 whitespace-pre-line text-texto-secundario">{item.texto}</p>
        </>
      );
    case "estado":
      return item.detalle ? (
        <div className="rounded-control border border-exito-borde bg-exito-fondo p-3">
          <p className="font-semibold text-exito">{item.texto}</p>
          <p className="mt-1 whitespace-pre-line">{item.detalle}</p>
        </div>
      ) : (
        <p className="font-semibold text-institucional">{item.texto}</p>
      );
    case "revalidacion":
      return (
        <>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              <strong>{item.autor}</strong> la volvió a probar
            </span>
            <InsigniaResultado resultado={item.resultado} />
          </p>
          {item.texto ? <blockquote className="mt-1.5 border-l-2 border-borde pl-3 whitespace-pre-line">{item.texto}</blockquote> : null}
        </>
      );
    case "mensaje":
      return (
        <div className={`rounded-control border p-3 ${item.deEquipo ? "border-info-borde bg-info-fondo" : "border-borde bg-superficie"}`}>
          <p className="text-xs font-semibold text-institucional">
            {item.autor}
            <span className="font-normal text-texto-secundario">{item.deEquipo ? " · Equipo DIA" : " · DIM"}</span>
          </p>
          <p className="mt-1 whitespace-pre-line">{item.texto}</p>
        </div>
      );
  }
}
