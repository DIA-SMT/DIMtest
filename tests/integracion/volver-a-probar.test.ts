// Portal: lo que el equipo (o el agente) corrigió y espera que la DIM vuelva a probar.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { guardarConfig, pedirTrabajo, terminarTrabajo, tomarTrabajo } from "@/features/agente/servicio";
import { abrirRevalidacion, cambiarEstado, crearIncidencia } from "@/features/incidencias/servicio";
import {
  cuantasParaVolverAProbar,
  estadoDePruebas,
  guardarEjecucion,
  identificar,
  paraVolverAProbar,
  revalidacionesPendientes,
  tomarPrueba,
} from "@/features/relevamiento/servicio";
import { baseDePrueba, crearAdmin } from "./base";

let base: Awaited<ReturnType<typeof baseDePrueba>>;
type Relevador = Extract<Awaited<ReturnType<typeof identificar>>, { tipo: "listo" }>;
let romina: Relevador;
let luis: Relevador;
let equipo: { id: string; nombre: string };

async function relevador(nombre: string) {
  const r = await base.tx((q) => identificar(q, nombre, []));
  if (r.tipo !== "listo") throw new Error("ingreso");
  return r;
}

beforeAll(async () => {
  base = await baseDePrueba();
  equipo = await crearAdmin(base.tx, "equipo@dim360.test");
  romina = await relevador("Romina Díaz");
  luis = await relevador("Luis Pérez");
  await base.tx((q) => guardarConfig(q, equipo, { activo: true, automatico: false, prioridadesAutomaticas: [], publicar: true }));

  // Romina reportó PAD-01; PAD-02 la cargó el equipo sin observación.
  const reporte = await base.tx((q) =>
    guardarEjecucion(q, romina, { codigo: "PAD-01", resultado: "no_funciona", observaciones: "No trae la ficha.", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
  );
  const conReporte = await base.tx((q) =>
    crearIncidencia(q, equipo, { pruebaCodigo: "PAD-01", ejecucionId: reporte.id, descripcion: "No trae la ficha", resultadoEsperado: "", resultadoObservado: "", prioridad: "P2", responsableId: null }),
  );
  const sinReporte = await base.tx((q) =>
    crearIncidencia(q, equipo, { pruebaCodigo: "PAD-02", ejecucionId: null, descripcion: "Filtro roto", resultadoEsperado: "", resultadoObservado: "", prioridad: "P2", responsableId: null }),
  );

  // El agente corrige y publica las dos: se piden las revalidaciones.
  for (const [i, resumen] of [
    [conReporte, "La búsqueda ignoraba los guiones del CUIT."],
    [sinReporte, "El filtro de períodos no incluía los no prescriptos."],
  ] as const) {
    await base.tx((q) => pedirTrabajo(q, equipo, i.id));
    const t = await base.tx((q) => tomarTrabajo(q));
    await base.tx((q) =>
      terminarTrabajo(q, t!.trabajo.numero, { resultado: "desplegado", resumen, enlaces: [{ texto: "PR #7", url: "https://github.com/dim-desarrollo/x/pull/7" }] }),
    );
  }
});
afterAll(async () => {
  await base.cerrar();
});

describe("pruebas para volver a probar", () => {
  it("le avisa a cada relevador, con lo que reportó primero y qué se corrigió", async () => {
    expect(await base.tx((q) => cuantasParaVolverAProbar(q, romina.relevadorId))).toBe(2);

    const paraRomina = await base.tx((q) => paraVolverAProbar(q, romina.relevadorId));
    expect(paraRomina.map((p) => [p.codigo, p.mia])).toEqual([
      ["PAD-01", true],
      ["PAD-02", false],
    ]);
    expect(paraRomina[0]).toMatchObject({ probandoOtro: null });
    expect(paraRomina[0]!.solucion).toContain("guiones del CUIT");
    expect(paraRomina[0]!.pedidaAt).toBeInstanceOf(Date);

    // PAD-01 le toca a Romina, que la probó (D-021). PAD-02 no la probó nadie: es de todos.
    const paraLuis = await base.tx((q) => paraVolverAProbar(q, luis.relevadorId));
    expect(paraLuis.map((p) => [p.codigo, p.mia])).toEqual([["PAD-02", false]]);
    expect(await base.tx((q) => cuantasParaVolverAProbar(q, luis.relevadorId))).toBe(1);
  });

  it("solo la vuelve a probar quien la probó antes; los demás ven a quién espera", async () => {
    const fila = async (quien: string | null) => (await base.tx((q) => estadoDePruebas(q, "PAD", quien))).find((f) => f.codigo === "PAD-01")!;
    expect(await fila(romina.relevadorId)).toMatchObject({ estado: "revalidar", esperaA: [] });
    expect(await fila(luis.relevadorId)).toMatchObject({ estado: "realizada", esperaA: ["Romina Díaz"] });
    expect(await fila(null)).toMatchObject({ estado: "revalidar", esperaA: [] });

    expect(await base.tx((q) => tomarPrueba(q, "PAD-01", luis, { minutos: 30, repetir: true }))).toEqual({ tipo: "esperando", para: ["Romina Díaz"] });
    await expect(
      base.tx((q) => guardarEjecucion(q, luis, { codigo: "PAD-01", resultado: "funciona", observaciones: "", casoUsado: "", prioridadSugerida: null, evidencias: [] })),
    ).rejects.toThrow("revalidacion_de_otro");
    expect(await base.tx((q) => revalidacionesPendientes(q, "PAD-01", luis.relevadorId))).toEqual([]);
    expect(await base.tx((q) => revalidacionesPendientes(q, "PAD-01", romina.relevadorId))).toHaveLength(1);
    // A Romina no le pregunta «¿registrar una nueva evaluación igual?»: la reserva directo.
    expect((await base.tx((q) => tomarPrueba(q, "PAD-01", romina, { minutos: 30, repetir: false }))).tipo).toBe("tomada");
    await base.tx((q) => q("delete from reservas where prueba_codigo = $1", ["PAD-01"]));
  });

  it("dice quién la está probando, y sale de la lista cuando alguien la vuelve a probar", async () => {
    await base.tx((q) => tomarPrueba(q, "PAD-02", luis, { minutos: 30, repetir: false }));
    const paraRomina = await base.tx((q) => paraVolverAProbar(q, romina.relevadorId));
    expect(paraRomina.find((p) => p.codigo === "PAD-02")).toMatchObject({ probandoOtro: "Luis Pérez" });
    expect((await base.tx((q) => paraVolverAProbar(q, luis.relevadorId))).find((p) => p.codigo === "PAD-02")).toMatchObject({ probandoOtro: null });

    const r = await base.tx((q) =>
      guardarEjecucion(q, romina, { codigo: "PAD-01", resultado: "funciona", observaciones: "", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
    );
    expect(r.esRevalidacion).toBe(true);
    expect((await base.tx((q) => paraVolverAProbar(q, romina.relevadorId))).map((p) => p.codigo)).toEqual(["PAD-02"]);
    expect(await base.tx((q) => cuantasParaVolverAProbar(q, romina.relevadorId))).toBe(1);
  });

  it("si quien la probó no está, el equipo la abre a todos", async () => {
    const reporte = await base.tx((q) =>
      guardarEjecucion(q, romina, { codigo: "PAD-03", resultado: "parcial", observaciones: "Falta el domicilio.", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
    );
    const i = await base.tx((q) =>
      crearIncidencia(q, equipo, { pruebaCodigo: "PAD-03", ejecucionId: reporte.id, descripcion: "Sin domicilio", resultadoEsperado: "", resultadoObservado: "", prioridad: "P3", responsableId: null }),
    );
    for (const hacia of ["en_analisis", "en_correccion"] as const) await base.tx((q) => cambiarEstado(q, equipo, i.id, { hacia }));
    await base.tx((q) => cambiarEstado(q, equipo, i.id, { hacia: "corregida", solucion: "Ahora trae el domicilio." }));
    expect((await base.tx((q) => paraVolverAProbar(q, luis.relevadorId))).map((p) => p.codigo)).not.toContain("PAD-03");

    const [pedido] = await base.tx((q) => q<{ id: string }>("select id from revalidaciones where incidencia_id = $1", [i.id]));
    expect(await base.tx((q) => abrirRevalidacion(q, equipo, pedido!.id))).toBe(true);
    expect(await base.tx((q) => abrirRevalidacion(q, equipo, pedido!.id))).toBe(false);
    expect((await base.tx((q) => paraVolverAProbar(q, luis.relevadorId))).find((p) => p.codigo === "PAD-03")).toMatchObject({ mia: false });

    const r = await base.tx((q) =>
      guardarEjecucion(q, luis, { codigo: "PAD-03", resultado: "funciona", observaciones: "Ya trae el domicilio.", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
    );
    expect(r.esRevalidacion).toBe(true);
    const eventos = await base.tx((q) => q<{ valor_nuevo: string }>("select valor_nuevo from incidencia_eventos where incidencia_id = $1 and tipo = $2 order by id", [i.id, "revalidacion"]));
    expect(eventos.map((e) => e.valor_nuevo)).toEqual(["pedida", "abierta", "funciona"]);
  });
});
