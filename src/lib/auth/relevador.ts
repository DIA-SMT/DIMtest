import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { conBase } from "@/lib/db";
import { puede } from "@/domain/permisos";
import { leerAdmin } from "./admin";
import { COOKIE, DURACION, firmar, opcionesCookie, verificar, type DatosDispositivo, type DatosSesionRelevador, type DatosVista } from "./tokens";

/**
 * Sesión del portal de relevamiento: sin contraseña. El relevador declara su nombre y
 * se crea una sesión interna (sesiones_relevador) cuyo id viaja firmado en una cookie.
 * Todo lo que hace queda atado a ese id, además del nombre declarado.
 */
export interface Relevador {
  sesionId: string;
  relevadorId: string;
  nombre: string;
}

export const leerRelevador = cache(async (): Promise<Relevador | null> => {
  const almacen = await cookies();
  const datos = await verificar<DatosSesionRelevador>("relevador", almacen.get(COOKIE.relevador)?.value);
  if (!datos?.sub || !/^[0-9a-f-]{36}$/.test(datos.sub)) return null;
  const filas = await conBase((q) =>
    q<{ sesion_id: string; relevador_id: string; nombre: string }>(
      // Una sesión de un perfil que el equipo unificó sigue con el perfil principal (D-022).
      `select s.id as sesion_id, r.id as relevador_id, r.nombre
         from sesiones_relevador s join relevadores r0 on r0.id = s.relevador_id
         join relevadores r on r.id = coalesce(r0.unificado_en, r0.id)
        where s.id = $1 and s.cerrada_at is null`,
      [datos.sub],
    ),
  );
  const f = filas[0];
  return f ? { sesionId: f.sesion_id, relevadorId: f.relevador_id, nombre: f.nombre } : null;
});

/** El equipo mirando el portal como un relevador (D-025): no hay sesión de relevador. */
export interface VistaDelEquipo extends Relevador {
  /** Quién del equipo está mirando. */
  vistaDe: string;
}

/**
 * «Ver como» (D-025): vale solo mientras siga la sesión del panel de quien la abrió. No crea
 * sesión de relevador ni toca su último ingreso: no aparece en los informes.
 */
export const leerVista = cache(async (): Promise<VistaDelEquipo | null> => {
  const datos = await verificar<DatosVista>("vista", (await cookies()).get(COOKIE.vista)?.value);
  if (!datos?.sub || !datos.adm || !/^[0-9a-f-]{36}$/.test(datos.sub)) return null;
  const admin = await leerAdmin();
  if (!admin || admin.id !== datos.adm || !puede(admin.rol, "panel.ver")) return null;
  const filas = await conBase((q) =>
    q<{ id: string; nombre: string }>(
      `select r.id, r.nombre from relevadores r0 join relevadores r on r.id = coalesce(r0.unificado_en, r0.id) where r0.id = $1`,
      [datos.sub],
    ),
  );
  const f = filas[0];
  return f ? { sesionId: "", relevadorId: f.id, nombre: f.nombre, vistaDe: admin.nombre } : null;
});

/**
 * La barrera de las acciones del portal: cada una la llama. Sin sesión, vuelve al ingreso.
 * Mientras el equipo mira como un relevador (D-025) no se registra nada: vuelve al inicio con un aviso.
 */
export async function exigirRelevador(): Promise<Relevador> {
  if (await leerVista()) redirect("/relevamiento?solo-mirar=1");
  const r = await leerRelevador();
  if (!r) redirect("/");
  return r;
}

/** Lo que responde una acción del portal mientras el equipo mira como un relevador (D-025). */
export const SOLO_MIRAR = "Estás viendo el portal como otra persona: es solo para mirar, no se guarda nada.";

/** La barrera de las páginas del portal: el relevador con su sesión, o el equipo mirando como él (D-025). */
export async function relevadorParaMirar(): Promise<Relevador & { vistaDe?: string }> {
  return (await leerVista()) ?? (await exigirRelevador());
}

/** Solo en Server Actions: el equipo empieza a mirar el portal como este relevador (D-025). */
export async function emitirVista(relevadorId: string, adminId: string) {
  (await cookies()).set(COOKIE.vista, await firmar("vista", { sub: relevadorId, adm: adminId }, DURACION.vista), opcionesCookie(DURACION.vista));
}

export async function borrarVista() {
  (await cookies()).delete(COOKIE.vista);
}

/** Cuántos nombres recuerda un navegador (una computadora compartida de la oficina). */
export const MAX_CONOCIDOS = 10;

/** Solo en Server Actions o Route Handlers (escribe cookies). */
export async function emitirSesionRelevador(sesionId: string, relevadorId: string) {
  const almacen = await cookies();
  almacen.set(COOKIE.relevador, await firmar("relevador", { sub: sesionId }, DURACION.relevador), opcionesCookie(DURACION.relevador));
  const conocidos = await relevadoresDelDispositivo();
  const ids = [relevadorId, ...conocidos.filter((id) => id !== relevadorId)].slice(0, MAX_CONOCIDOS);
  almacen.set(COOKIE.dispositivo, await firmar("dispositivo", { ids }, DURACION.dispositivo), opcionesCookie(DURACION.dispositivo));
}

export async function borrarCookieRelevador() {
  (await cookies()).delete(COOKIE.relevador);
}

/** Relevadores que ya ingresaron desde este navegador: se los reconoce sin preguntar. */
export async function relevadoresDelDispositivo(): Promise<string[]> {
  const datos = await verificar<DatosDispositivo>("dispositivo", (await cookies()).get(COOKIE.dispositivo)?.value);
  return Array.isArray(datos?.ids) ? datos.ids.filter((id) => typeof id === "string" && /^[0-9a-f-]{36}$/.test(id)) : [];
}
