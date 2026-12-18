// D-027: el buscador del panel encuentra por código, por número y por palabras, en todo el sistema.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { interpretarBusqueda } from "@/domain/busqueda";
import { buscarEnTodo, codigosDeModulos } from "@/features/admin/busqueda";
import { crearIncidencia } from "@/features/incidencias/servicio";
import { confirmarIdentidad, guardarEjecucion, identificar, unificarRelevadores } from "@/features/relevamiento/servicio";
import { escribirComoRelevador } from "@/features/seguimiento/servicio";
import { crearSugerencia } from "@/features/sugerencias/servicio";
import { baseDePrueba, crearAdmin } from "./base";

let base: Awaited<ReturnType<typeof baseDePrueba>>;
let modulos: string[];
let incNumero: number;
let obsNumero: number;
let sorolId: string;

async function relevador(nombre: string) {
  const r = await base.tx((q) => identificar(q, nombre, []));
  if (r.tipo === "listo") return r;
  const c = await base.tx((q) => confirmarIdentidad(q, nombre, "nuevo"));
  if (c.tipo !== "listo") throw new Error("ingreso");
  return c;
}
const buscar = (texto: string, limite?: Parameters<typeof buscarEnTodo>[2]) => base.tx((q) => buscarEnTodo(q, interpretarBusqueda(texto, modulos), limite));

beforeAll(async () => {
  base = await baseDePrueba();
  modulos = await base.tx((q) => codigosDeModulos(q));
  const equipo = await crearAdmin(base.tx, "equipo@dim360.test");
  const sorol = await relevador("Juan Pablo Sorol");
  const pablol = await relevador("Juan Pablol");
  sorolId = sorol.relevadorId;
  const e = await base.tx((q) =>
    guardarEjecucion(q, pablol, { codigo: "PAD-01", resultado: "no_funciona", observaciones: "No trae la ficha: sale el error E-4512.", casoUsado: "CUIT 20-123", prioridadSugerida: null, evidencias: [] }),
  );
  obsNumero = e.numero;
  await base.tx((q) =>
    guardarEjecucion(q, sorol, { codigo: "PAD-02", resultado: "funciona", observaciones: "Anda bien la exención.", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
  );
  await base.tx((q) => escribirComoRelevador(q, sorol, { tipo: "OBS", numero: e.numero }, "¿Ya miraron la pantalla en blanco?"));
  await base.tx((q) => unificarRelevadores(q, pablol.relevadorId, sorol.relevadorId, "Equipo"));
  const inc = await base.tx((q) =>
    crearIncidencia(q, equipo, { pruebaCodigo: "PAD-01", ejecucionId: e.id, descripcion: "La ficha sale vacía con el error E-4512", resultadoEsperado: "", resultadoObservado: "Pantalla en blanco", prioridad: "P1", responsableId: null }),
  );
  incNumero = inc.numero;
  await base.tx((q) => crearSugerencia(q, sorol, { tipo: "mejora", moduloCodigo: "PAD", titulo: "Exportar la ficha", detalle: "Poder bajar la ficha en PDF." }));
});
afterAll(async () => {
  await base.cerrar();
});

describe("buscarEnTodo", () => {
  it("por palabras, sin tildes, en todos los grupos", async () => {
    const r = await buscar("e-4512");
    expect(r.incidencias.filas.map((i) => i.numero)).toEqual([incNumero]);
    expect(r.observaciones.filas.map((o) => o.numero)).toEqual([obsNumero]);
    expect((await buscar("VACIA")).incidencias.total).toBe(1);
    expect((await buscar("exportar")).sugerencias.filas.map((s) => s.titulo)).toEqual(["Exportar la ficha"]);
    expect((await buscar("exencion")).observaciones.total).toBe(1);
    // Todas las palabras tienen que estar.
    expect((await buscar("e-4512 zzz")).observaciones.total).toBe(0);
    expect((await buscar("pantalla blanco")).mensajes.filas[0]).toMatchObject({ expediente: "OBS", numero: obsNumero, autor_nombre: "Juan Pablo Sorol" });
  });

  it("una persona una sola vez, encontrada por cualquiera de sus perfiles", async () => {
    const r = await buscar("pablol");
    expect(r.relevadores.filas).toEqual([expect.objectContaining({ id: sorolId, nombre: "Juan Pablo Sorol", otros: ["Juan Pablol"], pruebas: 2 })]);
    expect((await buscar("juan pablo")).relevadores.total).toBe(1);
  });

  it("por código de prueba: la prueba y lo que tiene", async () => {
    const r = await buscar("pad 01");
    expect(r.pruebas.filas[0]).toMatchObject({ codigo: "PAD-01", ultimo: "no_funciona", ejecuciones: 1 });
    expect(r.incidencias.total).toBe(1);
    expect(r.observaciones.total).toBe(1);
    expect(r.relevadores.total).toBe(0);
    // Con palabras, solo lo de esa prueba que las tenga.
    expect((await buscar("PAD-02 e-4512")).observaciones.total).toBe(0);
    expect((await buscar("PAD-01 e-4512")).observaciones.total).toBe(1);
  });

  it("por número: el tipo pedido o todos si va suelto", async () => {
    const r = await buscar(`INC-${incNumero}`);
    expect(r.incidencias.filas.map((i) => i.numero)).toEqual([incNumero]);
    expect(r.observaciones.total).toBe(0);
    const suelto = await buscar(`#${obsNumero}`);
    expect(suelto.observaciones.filas[0].numero).toBe(obsNumero);
  });

  it("los comodines se buscan como texto", async () => {
    const r = await buscar("%");
    expect(r.observaciones.total + r.incidencias.total + r.relevadores.total).toBe(0);
  });

  it("respeta el límite y da el total", async () => {
    const r = await buscar("pad", { pruebas: 3 });
    expect(r.pruebas.filas).toHaveLength(3);
    expect(r.pruebas.total).toBeGreaterThan(3);
  });
});
