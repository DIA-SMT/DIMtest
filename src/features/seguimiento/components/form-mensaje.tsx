"use client";

import { useActionState, useEffect } from "react";
import { Send } from "lucide-react";
import { BotonEnviar, Campo, CLASE_BOTON_COMPACTO, CLASE_BOTON_PRIMARIO, CLASE_CONTROL } from "@/components/formulario";
import { Aviso } from "@/components/ui";
import { MENSAJE_MAX } from "@/domain/seguimiento";
import { ESTADO_INICIAL, type EstadoAccion } from "@/lib/accion";
import { escribirSeguimientoAccion, marcarVistoAccion, responderDimAccion } from "../actions";

const TEXTO = {
  portal: {
    etiqueta: "Escribile al equipo",
    ayuda: "Contá si lo volviste a probar, agregá un dato o preguntá lo que necesites. Lo ven todos los relevadores.",
    placeholder: "Por ejemplo: «Lo probé de nuevo con otro CUIT y pasa lo mismo».",
  },
  panel: {
    etiqueta: "Responder a la DIM",
    ayuda: "Lo ven en el portal, en Seguimiento, todos los relevadores. Lo interno va en los comentarios de la incidencia.",
    placeholder: "Escribilo para quien lo reportó: sin nombres de archivos, enlaces internos ni jerga técnica.",
  },
} as const;

/** Un mensaje nuevo en el hilo: el relevador desde el portal o el equipo desde el panel (D-019). */
export function FormMensaje({ clave, para }: { clave: string; para: "portal" | "panel" }) {
  const [r, enviar] = useActionState<EstadoAccion, FormData>(para === "portal" ? escribirSeguimientoAccion : responderDimAccion, ESTADO_INICIAL);
  const t = TEXTO[para];
  const id = `mensaje-${clave}`;
  return (
    <form action={enviar} className="space-y-3">
      <input type="hidden" name="clave" value={clave} />
      {r.error && !r.errores ? <Aviso tipo="error">{r.error}</Aviso> : null}
      {r.ok && r.mensaje ? <Aviso tipo="exito">{r.mensaje}</Aviso> : null}
      {/* Si hubo error se vuelve a montar con lo escrito; si salió bien React lo deja vacío. */}
      <Campo key={r.valores?.texto ?? ""} id={id} etiqueta={t.etiqueta} ayuda={t.ayuda} error={r.errores?.texto}>
        <textarea
          id={id}
          name="texto"
          rows={para === "portal" ? 4 : 3}
          required
          maxLength={MENSAJE_MAX}
          defaultValue={r.valores?.texto ?? ""}
          placeholder={t.placeholder}
          aria-describedby={`${id}-ayuda${r.errores?.texto ? ` ${id}-error` : ""}`}
          aria-invalid={r.errores?.texto ? true : undefined}
          className={CLASE_CONTROL}
        />
      </Campo>
      <BotonEnviar enviando="Enviando…" className={para === "portal" ? CLASE_BOTON_PRIMARIO : CLASE_BOTON_COMPACTO}>
        <Send aria-hidden="true" className={para === "portal" ? "size-4" : "size-3.5"} />
        Enviar
      </BotonEnviar>
    </form>
  );
}

/** Al abrir el expediente, lo del equipo deja de contarse como novedad (y se actualiza la barra). */
export function MarcarVisto({ clave }: { clave: string }) {
  useEffect(() => {
    void marcarVistoAccion(clave);
  }, [clave]);
  return null;
}
