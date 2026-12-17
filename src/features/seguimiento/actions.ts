"use server";

import { revalidatePath } from "next/cache";
import { leerClave, MENSAJE_MAX, problemaMensaje } from "@/domain/seguimiento";
import { valoresDe, type EstadoAccion } from "@/lib/accion";
import { adminConPermiso } from "@/lib/auth/admin";
import { leerRelevador, leerVista, SOLO_MIRAR } from "@/lib/auth/relevador";
import { conBase } from "@/lib/db";
import { claveDeError, mensajeError } from "@/lib/errores";
import { log } from "@/lib/log";
import { escribirComoRelevador, marcarVisto, responderComoEquipo } from "./servicio";

function leerMensaje(formData: FormData) {
  const clave = leerClave(String(formData.get("clave") ?? ""));
  const texto = String(formData.get("texto") ?? "").slice(0, MENSAJE_MAX + 1);
  return { clave, texto, problema: problemaMensaje(texto) };
}

function errorDe(error: unknown, formData: FormData): EstadoAccion {
  const clave = claveDeError(error);
  if (!clave) throw error;
  return { error: mensajeError(clave), valores: valoresDe(formData) };
}

/** Portal: el relevador escribe en un expediente (D-019). */
export async function escribirSeguimientoAccion(_previo: EstadoAccion, formData: FormData): Promise<EstadoAccion> {
  if (await leerVista()) return { error: SOLO_MIRAR };
  const relevador = await leerRelevador();
  if (!relevador) return { error: mensajeError("no_autenticado") };
  const { clave, texto, problema } = leerMensaje(formData);
  if (!clave) return { error: mensajeError("expediente_inexistente") };
  if (problema) return { error: "Revisá el mensaje.", errores: { texto: problema }, valores: valoresDe(formData) };
  try {
    await conBase((q) => escribirComoRelevador(q, relevador, clave, texto));
  } catch (error) {
    return errorDe(error, formData);
  }
  log("seguimiento.mensaje", { expediente: `${clave.tipo}-${clave.numero}`, autor: "relevador" });
  revalidatePath("/relevamiento", "layout");
  return { ok: true, mensaje: "Enviado. El equipo de la DIA lo ve en el panel." };
}

/** Panel: el equipo le contesta a la DIM. Lo ve en el portal, en Seguimiento. */
export async function responderDimAccion(_previo: EstadoAccion, formData: FormData): Promise<EstadoAccion> {
  const u = await adminConPermiso("observaciones.clasificar");
  if (!u) return { error: mensajeError("sin_permiso") };
  const { clave, texto, problema } = leerMensaje(formData);
  if (!clave) return { error: mensajeError("expediente_inexistente") };
  if (problema) return { error: "Revisá el mensaje.", errores: { texto: problema }, valores: valoresDe(formData) };
  try {
    await conBase((q) => responderComoEquipo(q, u, clave, texto));
  } catch (error) {
    return errorDe(error, formData);
  }
  log("seguimiento.mensaje", { expediente: `${clave.tipo}-${clave.numero}`, autor: "equipo" });
  revalidatePath("/admin", "layout");
  return { ok: true, mensaje: "Enviado. La DIM lo ve en el portal, en Seguimiento." };
}

/** Portal: el relevador abrió el expediente; lo del equipo hasta ahora deja de ser novedad. */
export async function marcarVistoAccion(texto: string): Promise<void> {
  // El equipo mirando como un relevador (D-025) no le cambia lo que tiene sin leer.
  if (await leerVista()) return;
  const relevador = await leerRelevador();
  const clave = leerClave(texto);
  if (!relevador || !clave) return;
  await conBase((q) => marcarVisto(q, relevador.relevadorId, clave));
  revalidatePath("/relevamiento", "layout");
}
