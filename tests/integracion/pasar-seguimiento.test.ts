// Pasar el seguimiento de un relevador a otro (D-029): quien lo recibe ve esos expedientes en
// «Los míos», con sus novedades; la autoría no cambia y se puede devolver.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  devolverSeguimiento,
  guardarEjecucion,
  identificar,
  pasarSeguimiento,
  seguimientosRecibidos,
  unificarRelevadores,
} from "@/features/relevamiento/servicio";
import { listarExpedientes, responderComoEquipo } from "@/features/seguimiento/servicio";
import { crearSugerencia } from "@/features/sugerencias/servicio";
import { claveExpediente, type Clave } from "@/domain/seguimiento";
import { baseDePrueba, crearAdmin } from "./base";

let base: Awaited<ReturnType<typeof baseDePrueba>>;
type Relevador = Extract<Awaited<ReturnType<typeof identificar>>, { tipo: "listo" }>;
let equipo: { id: string; nombre: string };
let ruben: Relevador;
let karina: Relevador;
let otra: Relevador;
let obs: Clave;
let sug: Clave;

async function relevador(nombre: string) {
  const r = await base.tx((q) => identificar(q, nombre, []));
  if (r.tipo !== "listo") throw new Error("ingreso");
  return r;
}

const mios = (quien: Relevador) =>
  base.tx(async (q) => (await listarExpedientes(q, { relevadorId: quien.relevadorId })).filter((e) => e.mio).map((e) => e.clave));

beforeAll(async () => {
  base = await baseDePrueba();
  equipo = await crearAdmin(base.tx, "equipo@dim360.test");
  ruben = await relevador("Rubén Arévalo");
  karina = await relevador("Karina Rubio");
  otra = await relevador("Otra Persona");
  const e = await base.tx((q) =>
    guardarEjecucion(q, ruben, { codigo: "PAD-01", resultado: "no_funciona", observaciones: "No trae la ficha.", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
  );
  obs = { tipo: "OBS", numero: e.numero };
  const n = await base.tx((q) => crearSugerencia(q, ruben, { tipo: "mejora", moduloCodigo: null, titulo: "Ver el historial", detalle: "Que muestre el historial del contribuyente." }));
  sug = { tipo: "SUG", numero: n };
});
afterAll(async () => {
  await base.cerrar();
});

describe("pasar el seguimiento", () => {
  it("antes del pase, lo de Rubén no es de Karina", async () => {
    expect(await mios(karina)).toEqual([]);
    expect((await mios(ruben)).sort()).toEqual([claveExpediente("OBS", obs.numero), claveExpediente("SUG", sug.numero)].sort());
  });

  it("después del pase, Karina lo ve como suyo y le llegan las novedades; Rubén lo sigue viendo", async () => {
    expect(await base.tx((q) => pasarSeguimiento(q, ruben.relevadorId, karina.relevadorId, equipo.nombre))).toBe(true);
    await base.tx((q) => responderComoEquipo(q, equipo, obs, "Lo estamos revisando."));

    const deKarina = await base.tx((q) => listarExpedientes(q, { relevadorId: karina.relevadorId }));
    const suyos = deKarina.filter((e) => e.mio);
    expect(suyos.map((e) => e.tipo).sort()).toEqual(["OBS", "SUG"]);
    expect(suyos.find((e) => e.tipo === "OBS")).toMatchObject({ autor: "Rubén Arévalo", novedad: true });
    expect(await mios(ruben)).toHaveLength(2);
    expect(await mios(otra)).toEqual([]);
    expect(await base.tx((q) => seguimientosRecibidos(q, karina.relevadorId))).toEqual(["Rubén Arévalo"]);
    expect(await base.tx((q) => seguimientosRecibidos(q, otra.relevadorId))).toEqual([]);
  });

  it("vale también con un perfil unificado de Karina", async () => {
    const otroPerfil = await relevador("Segundo Perfil");
    await base.tx((q) => unificarRelevadores(q, otroPerfil.relevadorId, karina.relevadorId, equipo.nombre));
    expect(await mios(otroPerfil)).toHaveLength(2);
  });

  it("no se pasa a uno mismo ni desde un perfil unificado", async () => {
    expect(await base.tx((q) => pasarSeguimiento(q, karina.relevadorId, karina.relevadorId, equipo.nombre))).toBe(false);
    const perfilDeRuben = await relevador("Tercer Perfil");
    await base.tx((q) => unificarRelevadores(q, perfilDeRuben.relevadorId, ruben.relevadorId, equipo.nombre));
    expect(await base.tx((q) => pasarSeguimiento(q, perfilDeRuben.relevadorId, otra.relevadorId, equipo.nombre))).toBe(false);
  });

  it("devolverlo deja todo como antes", async () => {
    expect(await base.tx((q) => devolverSeguimiento(q, ruben.relevadorId))).toBe(true);
    expect(await mios(karina)).toEqual([]);
    expect(await mios(ruben)).toHaveLength(2);
    expect(await base.tx((q) => devolverSeguimiento(q, ruben.relevadorId))).toBe(false);
  });
});
