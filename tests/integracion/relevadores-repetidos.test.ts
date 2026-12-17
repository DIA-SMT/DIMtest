// D-022: una persona que escribió su nombre distinto no queda partida en dos perfiles. El ingreso
// pregunta «¿Sos vos?» ante un nombre parecido, y el equipo puede unificar dos perfiles.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listarRelevadores, opcionesRelevadores } from "@/features/admin/consultas";
import { cambiarEstado, crearIncidencia } from "@/features/incidencias/servicio";
import {
  confirmarIdentidad,
  cuantasParaVolverAProbar,
  guardarEjecucion,
  identificar,
  ingresarElegido,
  paraVolverAProbar,
  relevadoresConocidos,
  relevadoresParaIngresar,
  separarRelevador,
  unificarRelevadores,
} from "@/features/relevamiento/servicio";
import { listarExpedientes } from "@/features/seguimiento/servicio";
import { crearSugerencia, sugerenciasDeRelevador } from "@/features/sugerencias/servicio";
import { baseDePrueba, crearAdmin } from "./base";

let base: Awaited<ReturnType<typeof baseDePrueba>>;
type Relevador = Extract<Awaited<ReturnType<typeof identificar>>, { tipo: "listo" }>;
let equipo: { id: string; nombre: string };
let david: Relevador;
let davidSebastian: Relevador;

async function nuevo(nombre: string) {
  const r = await base.tx((q) => identificar(q, nombre, []));
  if (r.tipo === "listo") return r;
  const c = await base.tx((q) => confirmarIdentidad(q, nombre, "nuevo"));
  if (c.tipo !== "listo") throw new Error("ingreso");
  return c;
}

beforeAll(async () => {
  base = await baseDePrueba();
  equipo = await crearAdmin(base.tx, "equipo@dim360.test");
  david = await nuevo("David Moro");
});
afterAll(async () => {
  await base.cerrar();
});

describe("nombres parecidos al ingresar", () => {
  it("pregunta «¿Sos vos?» si alguien ya ingresó con un nombre parecido", async () => {
    const r = await base.tx((q) => identificar(q, "David Sebastián Moro", []));
    expect(r).toMatchObject({ tipo: "confirmar", parecido: true, nombre: "David Sebastián Moro" });
    if (r.tipo !== "confirmar") throw new Error("confirmar");
    expect(r.candidatos.map((c) => c.nombre)).toEqual(["David Moro"]);

    // «Sí, soy David Moro»: sigue con su perfil.
    const soyYo = await base.tx((q) => confirmarIdentidad(q, "David Sebastián Moro", david.relevadorId));
    expect(soyYo).toMatchObject({ tipo: "listo", relevadorId: david.relevadorId, nombre: "David Moro", nuevo: false });
  });

  it("si es otra persona, crea su perfil; un nombre distinto no pregunta", async () => {
    davidSebastian = (await base.tx((q) => confirmarIdentidad(q, "David Sebastián Moro", "nuevo"))) as Relevador;
    expect(davidSebastian).toMatchObject({ tipo: "listo", nuevo: true });
    expect(await base.tx((q) => identificar(q, "David Pérez", []))).toMatchObject({ tipo: "listo", nuevo: true });
    // No se puede elegir a alguien que no se parece a lo que se escribió.
    const truco = await base.tx((q) => confirmarIdentidad(q, "Marta Ruiz", david.relevadorId));
    expect(truco).toMatchObject({ tipo: "listo", nuevo: true, nombre: "Marta Ruiz" });
  });
});

describe("unificar dos perfiles de la misma persona", () => {
  let inc: { id: string; numero: number };

  beforeAll(async () => {
    // David probó PAD-01 con un perfil y dejó una sugerencia con el otro.
    const e = await base.tx((q) =>
      guardarEjecucion(q, david, { codigo: "PAD-01", resultado: "no_funciona", observaciones: "No trae la ficha.", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
    );
    await base.tx((q) =>
      guardarEjecucion(q, davidSebastian, { codigo: "PAD-02", resultado: "funciona", observaciones: "", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
    );
    await base.tx((q) => crearSugerencia(q, davidSebastian, { tipo: "mejora", moduloCodigo: null, titulo: "Buscar por CUIT", detalle: "Sin guiones." }));
    inc = await base.tx((q) =>
      crearIncidencia(q, equipo, { pruebaCodigo: "PAD-01", ejecucionId: e.id, descripcion: "No trae la ficha", resultadoEsperado: "", resultadoObservado: "", prioridad: "P2", responsableId: null }),
    );
    for (const hacia of ["en_analisis", "en_correccion"] as const) await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia }));
    await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia: "corregida", solucion: "Ahora trae la ficha." }));
  });

  it("antes de unificar, cada perfil ve solo lo suyo", async () => {
    expect(await base.tx((q) => cuantasParaVolverAProbar(q, davidSebastian.relevadorId))).toBe(0);
    expect(await base.tx((q) => sugerenciasDeRelevador(q, david.relevadorId))).toEqual([]);
  });

  it("después, la persona ve todo junto con su perfil principal, sin reescribir lo registrado", async () => {
    // El equipo deja como principal «David Sebastián Moro», con el nombre completo.
    expect(await base.tx((q) => unificarRelevadores(q, david.relevadorId, davidSebastian.relevadorId, equipo.nombre))).toEqual({ tipo: "unificado" });
    const principal = davidSebastian.relevadorId;

    expect((await base.tx((q) => paraVolverAProbar(q, principal))).map((p) => [p.codigo, p.mia])).toEqual([["PAD-01", true]]);
    expect((await base.tx((q) => sugerenciasDeRelevador(q, principal))).map((s) => s.titulo)).toEqual(["Buscar por CUIT"]);
    const exp = await base.tx((q) => listarExpedientes(q, { relevadorId: principal }));
    expect(exp.find((x) => x.tipo === "INC")?.mio).toBe(true);

    // Lo registrado sigue con su perfil y su nombre de entonces.
    const [e] = await base.tx((q) => q<{ relevador_id: string; relevador_nombre: string }>("select relevador_id, relevador_nombre from ejecuciones where prueba_codigo = $1", ["PAD-01"]));
    expect(e).toEqual({ relevador_id: david.relevadorId, relevador_nombre: "David Moro" });

    // El panel: una sola persona en los filtros, y el perfil unificado colgando del principal.
    const opciones = await base.tx((q) => opcionesRelevadores(q));
    expect(opciones.map((o) => o.etiqueta)).toEqual(["David Sebastián Moro"]);
    const fila = (await base.tx((q) => listarRelevadores(q))).find((r) => r.id === david.relevadorId)!;
    expect(fila).toMatchObject({ unificado_en: principal, unificado_en_nombre: "David Sebastián Moro", unificado_por: equipo.nombre });
  });

  it("desde el navegador del perfil unificado entra como la persona principal", async () => {
    expect(await base.tx((q) => relevadoresConocidos(q, [david.relevadorId]))).toEqual([{ id: davidSebastian.relevadorId, nombre: "David Sebastián Moro" }]);
    // Su tarjeta vieja ya no aparece en el ingreso, y si alguien entra con ese perfil, entra la persona principal.
    expect((await base.tx((q) => relevadoresParaIngresar(q))).map((x) => x.nombre)).not.toContain("David Moro");
    const r = await base.tx((q) => ingresarElegido(q, david.relevadorId));
    expect(r).toMatchObject({ tipo: "listo", relevadorId: davidSebastian.relevadorId });
    // Escribir el nombre viejo también lleva a la persona principal.
    const otra = await base.tx((q) => identificar(q, "David Moro", [david.relevadorId]));
    expect(otra).toMatchObject({ tipo: "listo", relevadorId: davidSebastian.relevadorId });
  });

  it("no unifica dos veces ni en sí mismo, y se puede separar", async () => {
    expect(await base.tx((q) => unificarRelevadores(q, david.relevadorId, davidSebastian.relevadorId, equipo.nombre))).toEqual({ tipo: "invalida" });
    expect(await base.tx((q) => unificarRelevadores(q, davidSebastian.relevadorId, david.relevadorId, equipo.nombre))).toEqual({ tipo: "invalida" });
    expect(await base.tx((q) => separarRelevador(q, david.relevadorId))).toBe(true);
    expect(await base.tx((q) => separarRelevador(q, david.relevadorId))).toBe(false);
    expect(await base.tx((q) => cuantasParaVolverAProbar(q, davidSebastian.relevadorId))).toBe(0);
    expect(await base.tx((q) => cuantasParaVolverAProbar(q, david.relevadorId))).toBe(1);
  });
});
