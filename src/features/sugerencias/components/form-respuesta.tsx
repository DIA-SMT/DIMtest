"use client";

import { useActionState, useState } from "react";
import { Save } from "lucide-react";
import { BotonEnviar, Campo, CLASE_BOTON_COMPACTO, CLASE_CONTROL } from "@/components/formulario";
import { Aviso } from "@/components/ui";
import { esEstadoSugerencia, ESTADO_SUGERENCIA_RELEVADOR, ESTADOS_SUGERENCIA, NOMBRE_ESTADO_SUGERENCIA, RESPUESTA_SUGERENCIA_MAX, type EstadoSugerencia } from "@/domain/sugerencias";
import { ESTADO_INICIAL, type EstadoAccion } from "@/lib/accion";
import { responderSugerenciaAccion } from "../actions";

/** Panel: cambiar el estado de una sugerencia y dejarle un mensaje a quien la propuso (D-019). */
export function FormRespuestaSugerencia({ numero, estado }: { numero: number; estado: EstadoSugerencia }) {
  const [r, enviar] = useActionState<EstadoAccion, FormData>(responderSugerenciaAccion, ESTADO_INICIAL);
  // Después de cada envío React reinicia el formulario, y un <select> ya montado no toma un
  // defaultValue nuevo: los campos se vuelven a montar con lo guardado o, si hubo error, con lo elegido.
  const v = r.valores;
  const inicial = {
    estado: esEstadoSugerencia(v?.estado) ? v.estado : estado === "nueva" ? "en_evaluacion" : estado,
    mensaje: v?.mensaje ?? "",
  };
  return (
    <form action={enviar} className="space-y-3">
      <input type="hidden" name="numero" value={numero} />
      <input type="hidden" name="estado_actual" value={estado} />
      {r.error ? <Aviso tipo="error">{r.errores?.mensaje ?? r.error}</Aviso> : null}
      {r.ok && r.mensaje ? <Aviso tipo="exito">{r.mensaje}</Aviso> : null}
      <Campos key={`${estado}|${v ? JSON.stringify(v) : ""}`} numero={numero} actual={estado} inicial={inicial} error={r.errores?.mensaje} />
      <BotonEnviar className={CLASE_BOTON_COMPACTO}>
        <Save aria-hidden="true" className="size-3.5" />
        Guardar y enviar
      </BotonEnviar>
    </form>
  );
}

function Campos({ numero, actual, inicial, error }: { numero: number; actual: EstadoSugerencia; inicial: { estado: EstadoSugerencia; mensaje: string }; error?: string }) {
  const [elegido, setElegido] = useState<EstadoSugerencia>(inicial.estado);
  const id = `mensaje-${numero}`;
  const exigeMensaje = elegido === "descartada" && actual !== "descartada";
  return (
    <div className="grid gap-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
      <Campo id={`estado-${numero}`} etiqueta="Estado">
        <select
          id={`estado-${numero}`}
          name="estado"
          defaultValue={inicial.estado}
          onChange={(e) => setElegido(e.target.value as EstadoSugerencia)}
          aria-describedby={`estado-${numero}-ve`}
          className={CLASE_CONTROL}
        >
          {ESTADOS_SUGERENCIA.map((e) => (
            <option key={e} value={e}>
              {NOMBRE_ESTADO_SUGERENCIA[e]}
            </option>
          ))}
        </select>
        <p id={`estado-${numero}-ve`} className="text-xs text-texto-secundario">
          El relevador ve: «{ESTADO_SUGERENCIA_RELEVADOR[elegido]}»
        </p>
      </Campo>
      <Campo id={id} etiqueta="Mensaje para quien la propuso" obligatorio={exigeMensaje} error={error}>
        <textarea
          id={id}
          name="mensaje"
          rows={3}
          maxLength={RESPUESTA_SUGERENCIA_MAX}
          required={exigeMensaje}
          defaultValue={inicial.mensaje}
          placeholder={exigeMensaje ? "Por qué no va por ahora." : "Opcional. Se suma a la conversación: lo ve en el portal, en Seguimiento."}
          className={CLASE_CONTROL}
        />
      </Campo>
    </div>
  );
}
