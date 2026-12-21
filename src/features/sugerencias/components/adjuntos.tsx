import { FileText, ImageIcon } from "lucide-react";
import { tamanoArchivo } from "@/lib/formato";
import type { AdjuntoSugerencia } from "../servicio";

/**
 * Los adjuntos de una sugerencia (D-028): cada uno abre en otra pestaña por /evidencias/<id>,
 * que pide la sesión (el equipo o quien la propuso).
 */
export function AdjuntosSugerencia({ adjuntos }: { adjuntos: AdjuntoSugerencia[] }) {
  if (!adjuntos.length) return null;
  return (
    <ul aria-label="Adjuntos" className="mt-2 flex flex-wrap gap-2">
      {adjuntos.map((a) => {
        const Icono = a.mime === "application/pdf" ? FileText : ImageIcon;
        return (
          <li key={a.id}>
            <a
              href={`/evidencias/${a.id}`}
              target="_blank"
              rel="noopener"
              className="inline-flex max-w-72 items-center gap-1.5 rounded-full border border-borde bg-fondo px-3 py-1 text-xs font-semibold text-primario-oscuro hover:border-primario hover:underline"
            >
              <Icono aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{a.nombre}</span>
              <span className="shrink-0 font-normal text-texto-secundario">{tamanoArchivo(a.tamano)}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
