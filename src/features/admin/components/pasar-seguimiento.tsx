"use client";

import { useActionState, useState } from "react";
import { Forward } from "lucide-react";
import { BotonEnviar, CLASE_BOTON_COMPACTO, CLASE_CONTROL } from "@/components/formulario";
import { primerNombre } from "@/domain/nombres";
import { ESTADO_INICIAL, type EstadoAccion } from "@/lib/accion";
import { pasarSeguimientoAccion } from "../actions";

/**
 * «Pasar su seguimiento a…» (D-029): las observaciones, incidencias y sugerencias de esta
 * persona le aparecen a otra como suyas en Seguimiento. No cambia quién las hizo.
 */
export function PasarSeguimiento({ id, nombre, opciones }: { id: string; nombre: string; opciones: { id: string; nombre: string }[] }) {
  const [estado, pasar] = useActionState<EstadoAccion, FormData>(pasarSeguimientoAccion, ESTADO_INICIAL);
  const [abierto, setAbierto] = useState(false);
  const [destino, setDestino] = useState("");
  const elegido = opciones.find((o) => o.id === destino);

  if (estado.ok) return <p className="text-xs font-medium text-exito">{estado.mensaje}</p>;
  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className={CLASE_BOTON_COMPACTO}>
        <Forward aria-hidden="true" className="size-3.5" />
        Pasar su seguimiento a…<span className="sr-only"> (de {nombre})</span>
      </button>
    );
  }
  return (
    <form action={pasar} className="w-72 space-y-2" role="group" aria-label={`Pasar el seguimiento de ${nombre}`}>
      <input type="hidden" name="id" value={id} />
      {estado.error ? <p className="text-xs font-medium text-error">{estado.error}</p> : null}
      <label htmlFor={`seguimiento-${id}`} className="block text-xs font-semibold">
        El seguimiento de {nombre} lo hace:
      </label>
      <select id={`seguimiento-${id}`} name="destino" value={destino} onChange={(e) => setDestino(e.target.value)} required className={`${CLASE_CONTROL} text-sm`}>
        <option value="">Elegí a alguien</option>
        {opciones.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </select>
      {elegido ? (
        <p className="text-xs text-texto-secundario">
          Sus observaciones, incidencias y sugerencias le aparecen a <strong className="text-texto">{elegido.nombre}</strong> en «Los míos», con
          los avisos de novedades. Siguen figurando como de {primerNombre(nombre)} y se puede devolver después.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <BotonEnviar enviando="Pasando…" className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-transparent bg-primario px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primario-oscuro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario">
          Pasar
        </BotonEnviar>
        <button type="button" onClick={() => setAbierto(false)} className={CLASE_BOTON_COMPACTO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
