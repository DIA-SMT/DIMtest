import { Lightbulb, MessageSquareText, ShieldAlert } from "lucide-react";
import { NOMBRE_TIPO_EXPEDIENTE, type EstadoExpediente, type TipoExpediente, type Tono } from "@/domain/seguimiento";

const INSIGNIA = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap";

export const ESTILO_TONO: Record<Tono, string> = {
  info: "border-info-borde bg-info-fondo text-info",
  advertencia: "border-advertencia-borde bg-advertencia-fondo text-advertencia",
  exito: "border-exito-borde bg-exito-fondo text-exito",
  neutro: "border-borde bg-neutro-fondo text-texto-secundario",
  institucional: "border-transparent bg-institucional text-white",
};

/** El estado como lo ve el relevador. */
export function InsigniaEstadoExpediente({ estado }: { estado: EstadoExpediente }) {
  return <span className={`${INSIGNIA} ${ESTILO_TONO[estado.tono]}`}>{estado.texto}</span>;
}

const ICONO_TIPO = { OBS: MessageSquareText, INC: ShieldAlert, SUG: Lightbulb } as const;

export function InsigniaTipoExpediente({ tipo }: { tipo: TipoExpediente }) {
  const Icono = ICONO_TIPO[tipo];
  return (
    <span className={`${INSIGNIA} border-borde bg-superficie text-texto-secundario`}>
      <Icono aria-hidden="true" className="size-3.5" />
      {NOMBRE_TIPO_EXPEDIENTE[tipo]}
    </span>
  );
}

export function InsigniaNovedad() {
  return <span className={`${INSIGNIA} border-transparent bg-amarillo text-institucional`}>Novedad</span>;
}

export function InsigniaEsperaRespuesta() {
  return <span className={`${INSIGNIA} border-transparent bg-amarillo text-institucional`}>Espera respuesta</span>;
}
