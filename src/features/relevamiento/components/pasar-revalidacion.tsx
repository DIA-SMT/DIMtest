"use client";

import { useActionState, useState } from "react";
import { UserRoundPlus } from "lucide-react";
import { BotonEnviar, CLASE_BOTON_COMPACTO, CLASE_BOTON_PRIMARIO, CLASE_CONTROL } from "@/components/formulario";
import { ESTADO_INICIAL, type EstadoAccion } from "@/lib/accion";
import { pasarRevalidacionAccion } from "../actions";
import type { OtroRelevador } from "../servicio";

/**
 * «¿Que la pruebe otra persona?» (D-023): quien tiene que volver a probar una corrección se la
 * pasa a otro relevador. Desde ese momento le aparece a esa persona y deja de aparecerle a quien
 * se la pasó.
 */
export function PasarRevalidacion({ codigo, otros }: { codigo: string; otros: OtroRelevador[] }) {
  const [estado, pasar] = useActionState<EstadoAccion, FormData>(pasarRevalidacionAccion, ESTADO_INICIAL);
  const [abierto, setAbierto] = useState(false);
  const [destino, setDestino] = useState("");
  const elegido = otros.find((o) => o.id === destino);

  if (!otros.length) return null;
  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className={`${CLASE_BOTON_COMPACTO} mt-3`}>
        <UserRoundPlus aria-hidden="true" className="size-3.5" />
        ¿Que la pruebe otra persona?
      </button>
    );
  }
  return (
    <form action={pasar} className="mt-3 max-w-md space-y-2 rounded-control border border-borde bg-superficie p-3" aria-label="Pasarle la prueba a otra persona">
      <input type="hidden" name="codigo" value={codigo} />
      {estado.error ? (
        <p role="alert" className="text-sm font-medium text-error">
          {estado.error}
        </p>
      ) : null}
      <label htmlFor="pasar-destino" className="block text-sm font-semibold text-institucional">
        ¿Quién la vuelve a probar?
      </label>
      <select id="pasar-destino" name="destino" value={destino} onChange={(e) => setDestino(e.target.value)} required className={CLASE_CONTROL}>
        <option value="">Elegí a una persona</option>
        {otros.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </select>
      <p className="text-xs text-texto-secundario">
        {elegido ? (
          <>
            Le va a aparecer a <strong className="text-texto">{elegido.nombre}</strong> en su inicio y a vos deja de aparecerte. Si cambia algo, te la
            puede volver a pasar.
          </>
        ) : (
          "Le va a aparecer en su inicio para que la pruebe, y a vos deja de aparecerte."
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <BotonEnviar enviando="Pasando…" className={CLASE_BOTON_PRIMARIO}>
          Pasársela
        </BotonEnviar>
        <button type="button" onClick={() => setAbierto(false)} className={CLASE_BOTON_COMPACTO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
