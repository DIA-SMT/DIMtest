import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRightLeft, Clock, History, Lightbulb, LogIn, MessageSquareText, Paperclip, PlayCircle, RotateCcw } from "lucide-react";
import { EncabezadoPagina, EstadoVacio, InsigniaPrioridad, InsigniaResultado, Tarjeta } from "@/components/ui";
import { claveExpediente, type TipoExpediente } from "@/domain/seguimiento";
import { NOMBRE_TIPO_SUGERENCIA, type TipoSugerencia } from "@/domain/sugerencias";
import { aBusqueda, BarraFiltros, FiltroSelect, Paginacion, param } from "@/features/admin/components/filtros";
import { esTipoReciente, NOMBRE_TIPO_RECIENTE, probandoAhora, recientes, TIPOS_RECIENTE, type Reciente } from "@/features/admin/recientes";
import { relevadoresParaIngresar } from "@/features/relevamiento/servicio";
import { exigirAdmin } from "@/lib/auth/admin";
import { conBase } from "@/lib/db";
import { diaIso, fecha, hora } from "@/lib/fechas";
import { numeroIncidencia } from "@/lib/formato";

export const metadata = { title: "Recientes" };

const POR_PAGINA = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIA_SEMANA = new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Tucuman", weekday: "long" });

/** «Hoy», «Ayer» o «martes 16/12/2026». */
function tituloDia(d: Date) {
  const hoy = diaIso(new Date());
  const ayer = diaIso(new Date(Date.now() - 24 * 3600 * 1000));
  const dia = diaIso(d);
  if (dia === hoy) return `Hoy · ${fecha(d)}`;
  if (dia === ayer) return `Ayer · ${fecha(d)}`;
  return `${DIA_SEMANA.format(d).replace(/^./, (c) => c.toUpperCase())} ${fecha(d)}`;
}

/** Dónde se ve en el panel lo que hizo el relevador. */
function enlace(r: Reciente): { href: string; texto: string } | null {
  if (r.tipo === "prueba" && r.numero) return { href: `/admin/observaciones/${r.numero}`, texto: "Ver la observación" };
  if (r.tipo === "pase" && r.numero) return { href: `/admin/incidencias/${r.numero}`, texto: `Ver ${numeroIncidencia(r.numero)}` };
  if (r.tipo === "sugerencia" && r.numero) return { href: `/admin/sugerencias?q=${claveExpediente("SUG", r.numero)}`, texto: "Ver la sugerencia" };
  if (r.tipo === "mensaje" && r.numero && r.sobre) {
    if (r.sobre === "OBS") return { href: `/admin/observaciones/${r.numero}#conversacion`, texto: "Responder" };
    if (r.sobre === "INC") return { href: `/admin/incidencias/${r.numero}#conversacion`, texto: "Responder" };
    return { href: `/admin/sugerencias?q=${claveExpediente("SUG", r.numero)}`, texto: "Responder" };
  }
  return null;
}

const ICONO: Record<Reciente["tipo"], LucideIcon> = {
  prueba: PlayCircle,
  mensaje: MessageSquareText,
  sugerencia: Lightbulb,
  pase: ArrowRightLeft,
  ingreso: LogIn,
};

/** Qué hizo, en una frase. */
function queHizo(r: Reciente) {
  switch (r.tipo) {
    case "prueba":
      return r.revalidacion ? `volvió a probar ${r.codigo} después de la corrección` : r.repetida ? `volvió a registrar ${r.codigo}` : `probó ${r.codigo}`;
    case "mensaje":
      return `escribió en Seguimiento${r.numero && r.sobre ? ` de ${claveExpediente(r.sobre as TipoExpediente, r.numero)}` : ""}`;
    case "sugerencia":
      return "propuso una sugerencia";
    case "pase":
      return `le pasó ${r.codigo} a otro relevador para volver a probar`;
    case "ingreso":
      return "entró al portal";
  }
}

function Item({ r }: { r: Reciente }) {
  const Icono = r.tipo === "prueba" && r.revalidacion ? RotateCcw : ICONO[r.tipo];
  const ir = enlace(r);
  if (r.tipo === "ingreso") {
    return (
      <li className="flex items-center gap-3 px-4 py-2 text-sm text-texto-secundario">
        <span className="w-11 shrink-0 text-xs tabular-nums">{hora(r.fecha)}</span>
        <Icono aria-hidden="true" className="size-4 shrink-0" />
        <span>
          <strong className="text-texto">{r.nombre}</strong> {queHizo(r)}
        </span>
      </li>
    );
  }
  return (
    <li className="flex gap-3 px-4 py-3.5">
      <span className="w-11 shrink-0 pt-0.5 text-xs text-texto-secundario tabular-nums">{hora(r.fecha)}</span>
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-superficie-azul text-primario">
        <Icono className="size-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span>
            <strong>{r.nombre}</strong> {queHizo(r)}
          </span>
          {r.resultado ? <InsigniaResultado resultado={r.resultado} /> : null}
          {r.prioridad ? <InsigniaPrioridad prioridad={r.prioridad} corta /> : null}
        </p>
        {r.que_probar ? (
          <p className="text-sm text-texto-secundario">
            {r.que_probar}
            {r.modulo ? ` · ${r.modulo}` : ""}
          </p>
        ) : null}
        {r.tipo === "sugerencia" ? (
          <p className="text-sm font-semibold">
            {r.caso}
            <span className="font-normal text-texto-secundario">
              {" "}
              · {NOMBRE_TIPO_SUGERENCIA[r.sobre as TipoSugerencia] ?? "Sugerencia"}
              {r.modulo ? ` · ${r.modulo}` : ""}
            </span>
          </p>
        ) : null}
        {r.tipo === "mensaje" && r.sobre === "SUG" && r.caso ? <p className="text-sm text-texto-secundario">Sugerencia: {r.caso}</p> : null}
        {r.texto ? (
          <blockquote className="border-l-2 border-borde-control pl-3 text-sm whitespace-pre-line text-texto">{r.texto}</blockquote>
        ) : r.tipo === "prueba" ? (
          <p className="text-xs text-texto-secundario">Sin observación escrita.</p>
        ) : null}
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-texto-secundario">
          {r.tipo === "prueba" && r.caso ? <span>Caso usado: {r.caso}</span> : null}
          {r.evidencias > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Paperclip aria-hidden="true" className="size-3.5" />
              {r.evidencias === 1 ? "1 adjunto" : `${r.evidencias} adjuntos`}
            </span>
          ) : null}
          {ir ? (
            <Link href={ir.href} className="font-semibold text-primario-oscuro hover:underline">
              {ir.texto}
            </Link>
          ) : null}
        </p>
      </div>
    </li>
  );
}

/**
 * Recientes (D-026): lo último que hicieron los relevadores en el portal, con el detalle de cada
 * cosa, agrupado por día. Solo lee lo que ya está registrado.
 */
export default async function Recientes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirAdmin("panel.ver");
  const sp = await searchParams;
  const relevador = param(sp, "relevador");
  const tipoParam = param(sp, "tipo");
  const tipo = esTipoReciente(tipoParam) || tipoParam === "todo" ? tipoParam : undefined;
  const pagina = Math.max(1, Number(param(sp, "pagina")) || 1);
  const relevadorId = relevador && UUID.test(relevador) ? relevador : undefined;

  const { lista, ahora, personas } = await conBase(async (q) => ({
    lista: await recientes(q, { relevadorId, tipo, pagina, porPagina: POR_PAGINA }),
    ahora: await probandoAhora(q),
    personas: await relevadoresParaIngresar(q),
  }));

  // Agrupado por día, en el orden en que llega (lo más nuevo primero).
  const dias: { dia: string; titulo: string; filas: Reciente[] }[] = [];
  for (const r of lista.filas) {
    const dia = diaIso(r.fecha);
    const ultimo = dias.at(-1);
    if (ultimo?.dia === dia) ultimo.filas.push(r);
    else dias.push({ dia, titulo: tituloDia(r.fecha), filas: [r] });
  }

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        antetitulo="Lo que hace la DIM en el portal"
        titulo="Recientes"
        descripcion="Lo último que hicieron los relevadores, con el detalle de cada cosa: qué probaron y con qué resultado, qué escribieron, qué adjuntaron, qué sugirieron y a quién le pasaron una prueba. Lo más nuevo, arriba. Los ingresos al portal se ven eligiéndolos en «Qué hizo»."
      />

      {ahora.length ? (
        <Tarjeta className="p-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-institucional">
            <Clock aria-hidden="true" className="size-4 text-primario" />
            Probando ahora
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {ahora.map((a) => (
              <li key={a.codigo}>
                <strong>{a.nombre}</strong> tiene abierta <span className="font-mono font-semibold">{a.codigo}</span>
                <span className="text-texto-secundario">
                  {" "}
                  · {a.que_probar} · desde las {hora(a.desde)}
                </span>
              </li>
            ))}
          </ul>
        </Tarjeta>
      ) : null}

      <BarraFiltros accion="/admin/recientes" limpiar="/admin/recientes">
        <FiltroSelect nombre="relevador" etiqueta="Relevador" opciones={personas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))} valor={relevadorId} />
        <FiltroSelect
          nombre="tipo"
          etiqueta="Qué hizo"
          opciones={[...TIPOS_RECIENTE.map((t) => ({ valor: t as string, etiqueta: NOMBRE_TIPO_RECIENTE[t] })), { valor: "todo", etiqueta: "Todo, con los ingresos" }]}
          valor={tipo}
          todas="Todo menos los ingresos"
        />
      </BarraFiltros>

      {dias.length === 0 ? (
        <EstadoVacio icono={History} titulo="Todavía no hay nada" ayuda="Cuando los relevadores usen el portal, lo que hagan aparece acá." />
      ) : (
        <div className="space-y-5">
          {dias.map((d) => (
            <section key={d.dia} aria-labelledby={`dia-${d.dia}`} className="space-y-2">
              <h2 id={`dia-${d.dia}`} className="text-sm font-bold text-institucional">
                {d.titulo}
              </h2>
              <Tarjeta className="overflow-hidden">
                <ul className="divide-y divide-borde">
                  {d.filas.map((r, i) => (
                    <Item key={`${r.tipo}-${r.fecha.toISOString()}-${i}`} r={r} />
                  ))}
                </ul>
              </Tarjeta>
            </section>
          ))}
        </div>
      )}

      <Paginacion pagina={pagina} total={lista.total} porPagina={POR_PAGINA} base={aBusqueda(sp)} />
    </div>
  );
}
