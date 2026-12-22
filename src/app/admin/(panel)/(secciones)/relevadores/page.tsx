import Link from "next/link";
import { Eye, Users } from "lucide-react";
import { Aviso, EncabezadoPagina, EstadoVacio, Tarjeta } from "@/components/ui";
import { CLASE_BOTON_COMPACTO } from "@/components/formulario";
import { nombresParecidos, unirNombres } from "@/domain/nombres";
import { puede } from "@/domain/permisos";
import { devolverSeguimientoAccion, separarRelevadorAccion, verComoRelevadorAccion } from "@/features/admin/actions";
import { listarRelevadores, type RelevadorAdmin } from "@/features/admin/consultas";
import { BorrarRelevador } from "@/features/admin/components/borrar-relevador";
import { PasarSeguimiento } from "@/features/admin/components/pasar-seguimiento";
import { CLASE_TABLA, CLASE_TD, CLASE_TH, CLASE_THEAD } from "@/features/admin/components/filtros";
import { UnificarRelevador } from "@/features/admin/components/unificar-relevador";
import { exigirAdmin } from "@/lib/auth/admin";
import { conBase } from "@/lib/db";
import { fechaHora } from "@/lib/fechas";

export const metadata = { title: "Relevadores" };

/** Dos perfiles principales que pueden ser la misma persona: mismo nombre o nombre parecido (D-022). */
const puedenSerLaMisma = (a: RelevadorAdmin, b: RelevadorAdmin) =>
  a.id !== b.id && (a.nombre_clave === b.nombre_clave || nombresParecidos(a.nombre_clave, b.nombre_clave));

export default async function Relevadores() {
  const admin = await exigirAdmin();
  const puedeGestionar = puede(admin.rol, "usuarios.gestionar");
  const filas = await conBase((q) => listarRelevadores(q));
  const principales = filas.filter((f) => !f.unificado_en);
  const unificados = (id: string) => filas.filter((f) => f.unificado_en === id);
  const parecidos = (r: RelevadorAdmin) => principales.filter((o) => puedenSerLaMisma(r, o));
  const conDudas = principales.filter((r) => parecidos(r).length > 0).length;
  /** De quiénes hace el seguimiento esta persona (D-029). */
  const sigueA = (id: string) => principales.filter((o) => o.seguimiento_lo_hace === id).map((o) => o.nombre);

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        antetitulo="Personal de la DIM"
        titulo="Relevadores"
        descripcion={`Cada relevador se identificó solo con nombre y apellido: es un nombre declarado, no una identidad verificada. Cada ejecución queda atada además a la sesión interna desde la que se hizo. Con «Ver su portal» ves lo mismo que esa persona, sin registrar nada.${puedeGestionar ? " Se puede borrar a quien todavía no registró pruebas, unificar dos perfiles de la misma persona y pasar el seguimiento de alguien a otra persona." : ""}`}
      />
      {conDudas > 0 ? (
        <Aviso tipo="advertencia" titulo="Hay perfiles que pueden ser de la misma persona">
          Tienen el mismo nombre o uno parecido (por ejemplo, con y sin segundo nombre). El sistema no los une solo: puede tratarse de dos personas
          distintas. Si sabés que es la misma, tocá «Es la misma persona que…» en el perfil que sobra.
        </Aviso>
      ) : null}
      {filas.length === 0 ? (
        <EstadoVacio icono={Users} titulo="Todavía no ingresó nadie al portal" />
      ) : (
        <Tarjeta className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className={CLASE_TABLA}>
              <caption className="sr-only">Relevadores</caption>
              <thead className={CLASE_THEAD}>
                <tr>
                  <th scope="col" className={CLASE_TH}>Nombre declarado</th>
                  <th scope="col" className={CLASE_TH}>Perfil</th>
                  <th scope="col" className={`${CLASE_TH} text-right`}>Pruebas registradas</th>
                  <th scope="col" className={`${CLASE_TH} text-right`}>Sesiones</th>
                  <th scope="col" className={CLASE_TH}>Primer ingreso</th>
                  <th scope="col" className={CLASE_TH}>Último ingreso</th>
                  <th scope="col" className={CLASE_TH}>Última prueba</th>
                  {puedeGestionar ? (
                    <th scope="col" className={CLASE_TH}>
                      Acciones
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {principales.flatMap((r) => {
                  const suyos = unificados(r.id);
                  const dudas = parecidos(r);
                  const total = r.ejecuciones + suyos.reduce((n, u) => n + u.ejecuciones, 0);
                  const sigue = sigueA(r.id);
                  return [
                    <tr key={r.id} className="hover:bg-fondo">
                      <td className={`${CLASE_TD} font-semibold`}>
                        {total > 0 ? (
                          <Link href={`/admin/pruebas?relevador=${r.id}`} className="hover:text-primario-oscuro hover:underline">
                            {r.nombre}
                          </Link>
                        ) : (
                          r.nombre
                        )}
                        {dudas.length ? (
                          <span className="block text-xs font-normal text-advertencia">
                            {dudas.some((d) => d.nombre_clave === r.nombre_clave) ? "Mismo nombre que" : "Nombre parecido al de"}{" "}
                            {unirNombres(dudas.map((d) => d.nombre))}
                          </span>
                        ) : null}
                        {suyos.length ? (
                          <span className="block text-xs font-normal text-texto-secundario">
                            {total === 1 ? "1 prueba" : `${total} pruebas`} entre sus {suyos.length + 1} perfiles
                          </span>
                        ) : null}
                        {r.seguimiento_lo_hace ? (
                          <span className="block text-xs font-normal text-texto-secundario">
                            Su seguimiento lo hace {r.seguimiento_lo_hace_nombre}
                            {r.seguimiento_pasado_por ? ` (lo pasó ${r.seguimiento_pasado_por}${r.seguimiento_pasado_at ? ` el ${fechaHora(r.seguimiento_pasado_at)}` : ""})` : ""}
                          </span>
                        ) : null}
                        {sigue.length ? (
                          <span className="block text-xs font-normal text-texto-secundario">Hace también el seguimiento de {unirNombres(sigue)}</span>
                        ) : null}
                        <form action={verComoRelevadorAccion} className="mt-1.5">
                          <input type="hidden" name="id" value={r.id} />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-primario-oscuro underline-offset-2 hover:underline"
                          >
                            <Eye aria-hidden="true" className="size-3.5" />
                            Ver su portal<span className="sr-only">: {r.nombre}</span>
                          </button>
                        </form>
                      </td>
                      <td className={`${CLASE_TD} font-mono text-xs text-texto-secundario`}>#{r.id.slice(0, 8)}</td>
                      <td className={`${CLASE_TD} text-right tabular-nums`}>{r.ejecuciones}</td>
                      <td className={`${CLASE_TD} text-right tabular-nums`}>{r.sesiones}</td>
                      <td className={`${CLASE_TD} whitespace-nowrap`}>{fechaHora(r.creado_at)}</td>
                      <td className={`${CLASE_TD} whitespace-nowrap`}>{fechaHora(r.ultimo_ingreso_at)}</td>
                      <td className={`${CLASE_TD} whitespace-nowrap`}>{r.ultima_ejecucion ? fechaHora(r.ultima_ejecucion) : "—"}</td>
                      {puedeGestionar ? (
                        <td className={`${CLASE_TD} space-y-2`}>
                          {principales.length > 1 ? (
                            <UnificarRelevador
                              id={r.id}
                              nombre={r.nombre}
                              opciones={principales
                                .filter((o) => o.id !== r.id)
                                .map((o) => ({
                                  id: o.id,
                                  nombre: o.nombre,
                                  ejecuciones: o.ejecuciones + unificados(o.id).reduce((n, u) => n + u.ejecuciones, 0),
                                  sugerido: dudas.some((d) => d.id === o.id),
                                }))}
                            />
                          ) : null}
                          {r.seguimiento_lo_hace ? (
                            <form action={devolverSeguimientoAccion}>
                              <input type="hidden" name="id" value={r.id} />
                              <button type="submit" className={CLASE_BOTON_COMPACTO}>
                                Devolverle su seguimiento<span className="sr-only"> a {r.nombre}</span>
                              </button>
                            </form>
                          ) : principales.length > 1 && (total > 0 || r.sugerencias > 0) ? (
                            <PasarSeguimiento
                              id={r.id}
                              nombre={r.nombre}
                              opciones={principales.filter((o) => o.id !== r.id).map((o) => ({ id: o.id, nombre: o.nombre }))}
                            />
                          ) : null}
                          {r.ejecuciones > 0 ? (
                            <span className="block text-xs text-texto-secundario">Tiene pruebas: se conserva</span>
                          ) : r.sugerencias > 0 ? (
                            <span className="block text-xs text-texto-secundario">Dejó sugerencias o mensajes: se conserva</span>
                          ) : suyos.length ? null : (
                            <BorrarRelevador id={r.id} nombre={r.nombre} />
                          )}
                        </td>
                      ) : null}
                    </tr>,
                    ...suyos.map((u) => (
                      <tr key={u.id} className="bg-fondo/60">
                        <td className={`${CLASE_TD} pl-8 text-texto-secundario`}>
                          <span aria-hidden="true">↳ </span>
                          {u.nombre}
                          <span className="block text-xs">
                            Es {r.nombre}: lo unificó {u.unificado_por ?? "el equipo"}
                            {u.unificado_at ? ` el ${fechaHora(u.unificado_at)}` : ""}
                          </span>
                        </td>
                        <td className={`${CLASE_TD} font-mono text-xs text-texto-secundario`}>#{u.id.slice(0, 8)}</td>
                        <td className={`${CLASE_TD} text-right tabular-nums text-texto-secundario`}>{u.ejecuciones}</td>
                        <td className={`${CLASE_TD} text-right tabular-nums text-texto-secundario`}>{u.sesiones}</td>
                        <td className={`${CLASE_TD} whitespace-nowrap text-texto-secundario`}>{fechaHora(u.creado_at)}</td>
                        <td className={`${CLASE_TD} whitespace-nowrap text-texto-secundario`}>{fechaHora(u.ultimo_ingreso_at)}</td>
                        <td className={`${CLASE_TD} whitespace-nowrap text-texto-secundario`}>{u.ultima_ejecucion ? fechaHora(u.ultima_ejecucion) : "—"}</td>
                        {puedeGestionar ? (
                          <td className={CLASE_TD}>
                            <form action={separarRelevadorAccion}>
                              <input type="hidden" name="id" value={u.id} />
                              <button type="submit" className={CLASE_BOTON_COMPACTO}>
                                Separar<span className="sr-only"> a {u.nombre}</span>
                              </button>
                            </form>
                          </td>
                        ) : null}
                      </tr>
                    )),
                  ];
                })}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}
    </div>
  );
}
