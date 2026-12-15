import { MessagesSquare } from "lucide-react";
import { Tarjeta } from "@/components/ui";
import type { Expediente } from "../servicio";
import { FormMensaje } from "./form-mensaje";
import { InsigniaEsperaRespuesta, InsigniaEstadoExpediente } from "./insignias";
import { LineaDeTiempo } from "./linea-de-tiempo";

/**
 * Panel: el expediente tal como lo ve la DIM en el portal (D-019), con el formulario para
 * responderle. Lo interno del equipo (comentarios, prioridad, responsable, agente) no aparece.
 */
export function ConversacionDim({ exp, puedeResponder, sinOrigen = false }: { exp: Expediente; puedeResponder: boolean; sinOrigen?: boolean }) {
  const e = exp.resumen;
  return (
    <Tarjeta className="space-y-4 p-5">
      <div className="space-y-1.5">
        <h2 id="conversacion" className="flex scroll-mt-24 items-center gap-2 text-base font-bold">
          <MessagesSquare aria-hidden="true" className="size-5 text-primario" />
          Seguimiento con la DIM
        </h2>
        <p className="flex flex-wrap items-center gap-2 text-sm text-texto-secundario">
          <span>
            Lo ven así en el portal, como <span className="font-mono font-semibold text-texto">{e.clave}</span>:
          </span>
          <InsigniaEstadoExpediente estado={e.estado} />
          {e.esperaRespuesta ? <InsigniaEsperaRespuesta /> : null}
        </p>
      </div>
      <LineaDeTiempo linea={exp.linea} sinOrigen={sinOrigen} />
      {puedeResponder ? (
        <div className="border-t border-borde pt-4">
          <FormMensaje clave={e.clave} para="panel" />
        </div>
      ) : null}
    </Tarjeta>
  );
}
