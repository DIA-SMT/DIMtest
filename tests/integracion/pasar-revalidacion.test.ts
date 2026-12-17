// D-023: quien tiene que volver a probar una corrección se la puede pasar a otro relevador.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { revalidacionesDePrueba } from "@/features/admin/consultas";
import { cambiarEstado, crearIncidencia } from "@/features/incidencias/servicio";
import {
  confirmarIdentidad,
  cuantasParaVolverAProbar,
  estadoDePruebas,
  guardarEjecucion,
  identificar,
  otrosRelevadores,
  paraVolverAProbar,
  pasarRevalidacion,
  revalidacionesPendientes,
  unificarRelevadores,
} from "@/features/relevamiento/servicio";
import { baseDePrueba, crearAdmin } from "./base";

let base: Awaited<ReturnType<typeof baseDePrueba>>;
type Relevador = Extract<Awaited<ReturnType<typeof identificar>>, { tipo: "listo" }>;
let equipo: { id: string; nombre: string };
let milagros: Relevador;
let ana: Relevador;
let luis: Relevador;
let inc: { id: string; numero: number };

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
  equipo = await crearAdmin(base.tx, "equipo@dim360.test");
  milagros = await relevador("Milagros Díaz");
  ana = await relevador("Ana Torres");
  luis = await relevador("Luis Pérez");

  // Milagros probó OTR-01, falló, el equipo la corrigió: le toca volver a probarla a ella.
  const e = await base.tx((q) => guardarEjecucion(q, milagros, { codigo: "OTR-01", resultado: "no_funciona", observaciones: "No calcula.", ...sinNada }));
  inc = await base.tx((q) =>
    crearIncidencia(q, equipo, { pruebaCodigo: "OTR-01", ejecucionId: e.id, descripcion: "No calcula", resultadoEsperado: "", resultadoObservado: "", prioridad: "P2", responsableId: null }),
  );
  for (const hacia of ["en_analisis", "en_correccion"] as const) await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia }));
  await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia: "corregida", solucion: "Ahora calcula." }));
});
afterAll(async () => {
  await base.cerrar();
});

describe("pasarle a otro la prueba para volver a probar", () => {
  it("Milagros la puede pasar y elige entre los demás relevadores", async () => {
    const [pedido] = await base.tx((q) => revalidacionesPendientes(q, "OTR-01", milagros.relevadorId));
    expect(pedido).toMatchObject({ pasable: true, pasadaPor: null });
    expect((await base.tx((q) => otrosRelevadores(q, milagros.relevadorId))).map((o) => o.nombre)).toEqual(["Ana Torres", "Luis Pérez"]);
  });

  it("no la puede pasar quien no la tiene, ni a sí misma", async () => {
    expect(await base.tx((q) => pasarRevalidacion(q, luis, "OTR-01", ana.relevadorId))).toEqual({ tipo: "nada" });
    expect(await base.tx((q) => pasarRevalidacion(q, milagros, "OTR-01", milagros.relevadorId))).toEqual({ tipo: "invalida" });
    expect(await base.tx((q) => pasarRevalidacion(q, milagros, "OTR-01", "no-es-un-id"))).toEqual({ tipo: "invalida" });
  });

  it("al pasársela a Ana, le aparece a Ana y deja de aparecerle a Milagros", async () => {
    expect(await base.tx((q) => pasarRevalidacion(q, milagros, "OTR-01", ana.relevadorId))).toEqual({ tipo: "pasada", para: "Ana Torres" });

    expect(await base.tx((q) => cuantasParaVolverAProbar(q, milagros.relevadorId))).toBe(0);
    const paraAna = await base.tx((q) => paraVolverAProbar(q, ana.relevadorId));
    expect(paraAna.map((p) => [p.codigo, p.mia, p.pasadaPor])).toEqual([["OTR-01", false, "Milagros Díaz"]]);
    expect(await base.tx((q) => cuantasParaVolverAProbar(q, luis.relevadorId))).toBe(0);

    // Milagros y Luis ven que la vuelve a probar Ana; el panel, que se la pasó Milagros.
    const fila = (await base.tx((q) => estadoDePruebas(q, "OTR", milagros.relevadorId))).find((f) => f.codigo === "OTR-01")!;
    expect(fila.esperaA).toEqual(["Ana Torres"]);
    const [admin] = await base.tx((q) => revalidacionesDePrueba(q, "OTR-01"));
    expect(admin).toMatchObject({ para: ["Ana Torres"], pasada_por: "Milagros Díaz" });

    // Queda en el historial de la incidencia.
    const eventos = await base.tx((q) =>
      q<{ valor_nuevo: string; usuario_nombre: string }>("select valor_nuevo, usuario_nombre from incidencia_eventos where incidencia_id = $1 and tipo = 'revalidacion' order by creado_at", [inc.id]),
    );
    expect(eventos.at(-1)).toEqual({ valor_nuevo: "pasada", usuario_nombre: "Milagros Díaz (relevador)" });
  });

  it("Ana se la puede devolver; y si la prueba, confirma la corrección", async () => {
    const [pedido] = await base.tx((q) => revalidacionesPendientes(q, "OTR-01", ana.relevadorId));
    expect(pedido).toMatchObject({ pasable: true, pasadaPor: "Milagros Díaz" });

    // Milagros ya no la puede responder.
    await expect(
      base.tx((q) => guardarEjecucion(q, milagros, { codigo: "OTR-01", resultado: "funciona", observaciones: "", ...sinNada })),
    ).rejects.toThrow();

    await base.tx((q) => guardarEjecucion(q, ana, { codigo: "OTR-01", resultado: "funciona", observaciones: "", ...sinNada }));
    expect(await base.tx((q) => cuantasParaVolverAProbar(q, ana.relevadorId))).toBe(0);
    const [admin] = await base.tx((q) => revalidacionesDePrueba(q, "OTR-01"));
    expect(admin).toMatchObject({ resultado: "funciona", relevador: "Ana Torres" });
  });

  it("se la pasa a la persona, aunque se elija un perfil unificado (D-022)", async () => {
    // Nueva corrección de OTR-02, que probó Luis.
    const e = await base.tx((q) => guardarEjecucion(q, luis, { codigo: "OTR-02", resultado: "parcial", observaciones: "A medias.", ...sinNada }));
    const otra = await base.tx((q) =>
      crearIncidencia(q, equipo, { pruebaCodigo: "OTR-02", ejecucionId: e.id, descripcion: "A medias", resultadoEsperado: "", resultadoObservado: "", prioridad: "P3", responsableId: null }),
    );
    for (const hacia of ["en_analisis", "en_correccion"] as const) await base.tx((q) => cambiarEstado(q, equipo, otra.id, { hacia }));
    await base.tx((q) => cambiarEstado(q, equipo, otra.id, { hacia: "corregida", solucion: "Listo." }));

    const anaTorresViejo = await relevador("Ana Torres Ruiz");
    await base.tx((q) => unificarRelevadores(q, anaTorresViejo.relevadorId, ana.relevadorId, equipo.nombre));
    expect((await base.tx((q) => otrosRelevadores(q, luis.relevadorId))).map((o) => o.nombre)).toEqual(["Ana Torres", "Milagros Díaz"]);

    expect(await base.tx((q) => pasarRevalidacion(q, luis, "OTR-02", anaTorresViejo.relevadorId))).toEqual({ tipo: "pasada", para: "Ana Torres" });
    expect((await base.tx((q) => paraVolverAProbar(q, ana.relevadorId))).map((p) => p.codigo)).toEqual(["OTR-02"]);
  });
});
