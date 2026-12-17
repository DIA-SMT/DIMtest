"use client";

import { useActionState, useState } from "react";
import { GitMerge } from "lucide-react";
import { BotonEnviar, CLASE_BOTON_COMPACTO, CLASE_CONTROL } from "@/components/formulario";
import { ESTADO_INICIAL, type EstadoAccion } from "@/lib/accion";
import { unificarRelevadorAccion } from "../actions";

export interface OpcionPerfil {
  id: string;
  nombre: string;
  ejecuciones: number;
  /** Nombre igual o parecido: se ofrece primero. */
  sugerido: boolean;
}

/**
 * «Es la misma persona que…» (D-022). El perfil de esta fila queda unificado en el elegido, que
 * sigue siendo el principal: su nombre es el que se ve. Pide confirmar antes.
 */
export function UnificarRelevador({ id, nombre, opciones }: { id: string; nombre: string; opciones: OpcionPerfil[] }) {
  const [estado, unificar] = useActionState<EstadoAccion, FormData>(unificarRelevadorAccion, ESTADO_INICIAL);
  const [abierto, setAbierto] = useState(false);
  const [destino, setDestino] = useState(opciones.find((o) => o.sugerido)?.id ?? "");
  const elegido = opciones.find((o) => o.id === destino);

  if (estado.ok) return <p className="text-xs font-medium text-exito">{estado.mensaje}</p>;
  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className={CLASE_BOTON_COMPACTO}>
        <GitMerge aria-hidden="true" className="size-3.5" />
        Es la misma persona que…<span className="sr-only"> (unificar a {nombre})</span>
      </button>
    );
  }
  const sugeridos = opciones.filter((o) => o.sugerido);
  const resto = opciones.filter((o) => !o.sugerido);
  const etiqueta = (o: OpcionPerfil) => `${o.nombre} (${o.ejecuciones === 1 ? "1 prueba" : `${o.ejecuciones} pruebas`})`;
  return (
    <form action={unificar} className="w-72 space-y-2" role="group" aria-label={`Unificar a ${nombre} con otro perfil`}>
      <input type="hidden" name="id" value={id} />
      {estado.error ? <p className="text-xs font-medium text-error">{estado.error}</p> : null}
      <label htmlFor={`destino-${id}`} className="block text-xs font-semibold">
        {nombre} es la misma persona que:
      </label>
      <select id={`destino-${id}`} name="destino" value={destino} onChange={(e) => setDestino(e.target.value)} required className={`${CLASE_CONTROL} text-sm`}>
        <option value="">Elegí un perfil</option>
        {sugeridos.length ? (
          <optgroup label="Nombre parecido">
            {sugeridos.map((o) => (
              <option key={o.id} value={o.id}>
                {etiqueta(o)}
              </option>
            ))}
          </optgroup>
        ) : null}
        <optgroup label="Todos">
          {resto.map((o) => (
            <option key={o.id} value={o.id}>
              {etiqueta(o)}
            </option>
          ))}
        </optgroup>
      </select>
      {elegido ? (
        <p className="text-xs text-texto-secundario">
          Sus pruebas, seguimientos y lo que tenga para volver a probar pasan a verse como de <strong className="text-texto">{elegido.nombre}</strong>.
          Lo registrado no se modifica y se puede separar después.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <BotonEnviar enviando="Unificando…" className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-transparent bg-primario px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primario-oscuro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario">
          Unificar
        </BotonEnviar>
        <button type="button" onClick={() => setAbierto(false)} className={CLASE_BOTON_COMPACTO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
