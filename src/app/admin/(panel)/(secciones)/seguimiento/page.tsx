import Link from "next/link";
import { ChevronRight, CircleCheck, Lightbulb, MessageSquareReply, MessagesSquare, Search } from "lucide-react";
import { EncabezadoPagina, EstadoVacio, Indicador, InsigniaResultado } from "@/components/ui";
import { NOMBRE_TIPO_EXPEDIENTE, TIPOS_EXPEDIENTE, type TipoExpediente } from "@/domain/seguimiento";
import { BarraFiltros, FiltroSelect } from "@/features/admin/components/filtros";
import { InsigniaEsperaRespuesta, InsigniaEstadoExpediente, InsigniaTipoExpediente } from "@/features/seguimiento/components/insignias";
import { listarExpedientes, type ResumenExpediente } from "@/features/seguimiento/servicio";
import { exigirAdmin } from "@/lib/auth/admin";
import { conBase } from "@/lib/db";
import { fechaHora } from "@/lib/fechas";
import { resumir } from "@/lib/formato";

export const metadata = { title: "Seguimiento con la DIM" };

const VISTAS = [
  { valor: "espera", etiqueta: "Esperan respuesta" },
  { valor: "curso", etiqueta: "En curso" },
  { valor: "terminados", etiqueta: "Terminados" },
];

/** Dónde se gestiona cada expediente en el panel. */
function enlacePanel(e: ResumenExpediente) {
  if (e.tipo === "OBS") return `/admin/observaciones/${e.numero}#conversacion`;
  if (e.tipo === "INC") return `/admin/incidencias/${e.numero}#conversacion`;
  return `/admin/sugerencias?q=${e.clave}`;
}

/**
 * Seguimiento con la DIM (D-019): todo lo que la DIM marcó en amarillo o rojo y lo que sugirió,
 * con lo que ellos ven. Arriba, lo que espera una respuesta del equipo.
 */
export default async function Seguimiento({ searchParams }: { searchParams: Promise<{ ver?: string; tipo?: string }> }) {
  await exigirAdmin("panel.ver");
  const sp = await searchParams;
  const tipo = TIPOS_EXPEDIENTE.includes(sp.tipo as TipoExpediente) ? (sp.tipo as TipoExpediente) : undefined;
  const todos = await conBase((q) => listarExpedientes(q));
  const espera = todos.filter((e) => e.esperaRespuesta);
  const enCurso = todos.filter((e) => !e.estado.terminado);
  const terminados = todos.filter((e) => e.estado.terminado);
  const ver = VISTAS.some((v) => v.valor === sp.ver) ? sp.ver! : sp.ver === "todos" ? "todos" : espera.length ? "espera" : "curso";
  const base = ver === "espera" ? espera : ver === "curso" ? enCurso : ver === "terminados" ? terminados : todos;
  const lista = base.filter((e) => !tipo || e.tipo === tipo);

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        antetitulo="Lo que ve la DIM en el portal"
        titulo="Seguimiento con la DIM"
        descripcion="Cada observación en amarillo o rojo y cada sugerencia es un expediente: la DIM ve qué decidieron, qué se corrigió y puede escribirles. Respondé desde la observación, la incidencia o la sugerencia."
        acciones={
          <Link href="/admin/sugerencias" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primario-oscuro hover:underline">
            <Lightbulb aria-hidden="true" className="size-4" />
            Gestionar sugerencias
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Indicador titulo="Esperan respuesta" valor={espera.length} detalle="un relevador escribió y nadie contestó" icono={MessageSquareReply} tono="advertencia" href="/admin/seguimiento?ver=espera" />
        <Indicador titulo="En curso" valor={enCurso.length} detalle="la DIM espera algo del equipo" icono={Search} tono="info" href="/admin/seguimiento?ver=curso" />
        <Indicador titulo="Terminados" valor={terminados.length} detalle="resueltos, descartados o revisados" icono={CircleCheck} tono="exito" href="/admin/seguimiento?ver=terminados" />
      </div>

      <BarraFiltros accion="/admin/seguimiento" limpiar="/admin/seguimiento?ver=todos">
        <FiltroSelect nombre="ver" etiqueta="Mostrar" opciones={VISTAS} valor={ver === "todos" ? undefined : ver} />
        <FiltroSelect nombre="tipo" etiqueta="Tipo" opciones={TIPOS_EXPEDIENTE.map((t) => ({ valor: t, etiqueta: NOMBRE_TIPO_EXPEDIENTE[t] }))} valor={tipo} />
      </BarraFiltros>
      <p className="text-sm text-texto-secundario">{lista.length === 1 ? "1 expediente" : `${lista.length} expedientes`}</p>

      {lista.length === 0 ? (
        <EstadoVacio
          icono={MessagesSquare}
          titulo={ver === "espera" ? "Nadie espera una respuesta" : "No hay expedientes con estos filtros"}
          ayuda={ver === "espera" ? "Cuando un relevador escriba en un expediente, aparece acá hasta que alguien le conteste." : "Probá con otro filtro."}
        />
      ) : (
        <ul className="space-y-3">
          {lista.map((e) => (
            <li key={e.clave}>
              <Link
                href={enlacePanel(e)}
                className={`group flex items-start gap-3 rounded-tarjeta border bg-superficie p-4 shadow-tarjeta transition-[border-color,box-shadow] hover:border-azul-hover hover:shadow-elevada ${
                  e.esperaRespuesta ? "border-l-4 border-borde border-l-amarillo" : "border-borde"
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-xs text-texto-secundario">
                    <span className="font-mono font-bold text-primario-oscuro">{e.clave}</span>
                    <InsigniaTipoExpediente tipo={e.tipo} />
                    {e.resultado ? <InsigniaResultado resultado={e.resultado} /> : null}
                    <InsigniaEstadoExpediente estado={e.estado} />
                    {e.esperaRespuesta ? <InsigniaEsperaRespuesta /> : null}
                  </span>
                  <span className="mt-2 block leading-snug font-semibold text-texto">{resumir(e.titulo, 180)}</span>
                  <span className="mt-1 block text-xs text-texto-secundario">
                    {[e.prueba, e.modulo ?? (e.tipo === "SUG" ? "General" : null), `Abrió ${e.autor}`, `Último movimiento ${fechaHora(e.ultimaActividad)}`]
                      .filter(Boolean)
                      .join(" · ")}
                    {e.mensajes > 0 ? ` · ${e.mensajes === 1 ? "1 mensaje" : `${e.mensajes} mensajes`}` : ""}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="mt-1 size-5 shrink-0 text-primario transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
