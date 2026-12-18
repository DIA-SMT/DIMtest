// D-026: «Recientes» junta lo que hicieron los relevadores, con el detalle de cada cosa.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recientes } from "@/features/admin/recientes";
import { cambiarEstado, crearIncidencia } from "@/features/incidencias/servicio";
import { confirmarIdentidad, guardarEjecucion, identificar, pasarRevalidacion, unificarRelevadores } from "@/features/relevamiento/servicio";
import { escribirComoRelevador } from "@/features/seguimiento/servicio";
import { crearSugerencia } from "@/features/sugerencias/servicio";
import { baseDePrueba, crearAdmin } from "./base";

let base: Awaited<ReturnType<typeof baseDePrueba>>;
type Relevador = Extract<Awaited<ReturnType<typeof identificar>>, { tipo: "listo" }>;
let romina: Relevador;
let luis: Relevador;

async function relevador(nombre: string) {
  const r = await base.tx((q) => identificar(q, nombre, []));
  if (r.tipo === "listo") return r;
  const c = await base.tx((q) => confirmarIdentidad(q, nombre, "nuevo"));
  if (c.tipo !== "listo") throw new Error("ingreso");
  return c;
}
const sinNada = { casoUsado: "", prioridadSugerida: null, evidencias: [] };

beforeAll(async () => {
  base = await baseDePrueba();
  const equipo = await crearAdmin(base.tx, "equipo@dim360.test");
  romina = await relevador("Romina Díaz");
  luis = await relevador("Luis Pérez");
  const e = await base.tx((q) =>
    guardarEjecucion(q, romina, { codigo: "PAD-01", resultado: "no_funciona", observaciones: "No trae la ficha.", casoUsado: "CUIT 20-1", prioridadSugerida: "P1", evidencias: [] }),
  );
  await base.tx((q) => guardarEjecucion(q, luis, { codigo: "PAD-02", resultado: "funciona", observaciones: "", ...sinNada }));
  await base.tx((q) => escribirComoRelevador(q, romina, { tipo: "OBS", numero: e.numero }, "¿Lo vieron?"));
  await base.tx((q) => crearSugerencia(q, romina, { tipo: "mejora", moduloCodigo: "PAD", titulo: "Buscar por CUIT", detalle: "Sin guiones, por favor." }));
  const inc = await base.tx((q) =>
    crearIncidencia(q, equipo, { pruebaCodigo: "PAD-01", ejecucionId: e.id, descripcion: "No trae la ficha", resultadoEsperado: "", resultadoObservado: "", prioridad: "P1", responsableId: null }),
  );
  for (const hacia of ["en_analisis", "en_correccion"] as const) await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia }));
  await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia: "corregida", solucion: "Listo." }));
  await base.tx((q) => pasarRevalidacion(q, romina, "PAD-01", luis.relevadorId));
});
afterAll(async () => {
  await base.cerrar();
});

describe("recientes", () => {
  it("muestra lo último primero, con el detalle de cada cosa", async () => {
    // Sin filtro no van los ingresos al portal.
    expect((await base.tx((q) => recientes(q))).total).toBe(5);
    expect((await base.tx((q) => recientes(q, { tipo: "ingreso" }))).total).toBe(2);
    const { filas, total } = await base.tx((q) => recientes(q, { tipo: "todo" }));
    expect(total).toBe(7);
    expect(filas.map((f) => [f.tipo, f.nombre])).toEqual([
      ["pase", "Romina Díaz"],
      ["sugerencia", "Romina Díaz"],
      ["mensaje", "Romina Díaz"],
      ["prueba", "Luis Pérez"],
      ["prueba", "Romina Díaz"],
      ["ingreso", "Luis Pérez"],
      ["ingreso", "Romina Díaz"],
    ]);
    const prueba = filas.find((f) => f.tipo === "prueba" && f.codigo === "PAD-01")!;
    expect(prueba).toMatchObject({ resultado: "no_funciona", texto: "No trae la ficha.", caso: "CUIT 20-1", prioridad: "P1", evidencias: 0 });
    expect(filas[0]).toMatchObject({ codigo: "PAD-01", texto: "Se la pasó a Luis Pérez para que vuelva a probar PAD-01." });
    expect(filas.find((f) => f.tipo === "mensaje")).toMatchObject({ sobre: "OBS", codigo: "PAD-01", texto: "¿Lo vieron?" });
  });

  it("filtra por tipo y por persona, aunque tenga perfiles unificados", async () => {
    expect((await base.tx((q) => recientes(q, { tipo: "prueba" }))).total).toBe(2);
    const otro = await relevador("Romina Díaz Gómez");
    await base.tx((q) => guardarEjecucion(q, otro, { codigo: "PAD-03", resultado: "parcial", observaciones: "A medias.", ...sinNada }));
    await base.tx((q) => unificarRelevadores(q, otro.relevadorId, romina.relevadorId, "Equipo"));
    const deRomina = await base.tx((q) => recientes(q, { relevadorId: romina.relevadorId, tipo: "prueba" }));
    expect(deRomina.filas.map((f) => f.codigo)).toEqual(["PAD-03", "PAD-01"]);
    expect((await base.tx((q) => recientes(q, { relevadorId: romina.relevadorId, tipo: "pase" }))).total).toBe(1);
    expect((await base.tx((q) => recientes(q, { relevadorId: luis.relevadorId, tipo: "todo" }))).total).toBe(2);
  });

  it("pagina", async () => {
    const p2 = await base.tx((q) => recientes(q, { porPagina: 3, pagina: 2, tipo: "todo" }));
    expect(p2.filas).toHaveLength(3);
    expect(p2.total).toBe(9);
  });
});
