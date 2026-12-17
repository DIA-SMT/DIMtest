// Seguimiento con la DIM (D-019): cada observación amarilla o roja y cada sugerencia es un
// expediente; el equipo responde, el relevador ve las novedades y puede contestar.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirRevalidacion, cambiarEstado, comentar, crearIncidencia } from "@/features/incidencias/servicio";
import { borrarRelevador, guardarEjecucion, identificar } from "@/features/relevamiento/servicio";
import {
  cuantasNovedades,
  escribirComoRelevador,
  incidenciaDeObservacion,
  listarExpedientes,
  marcarVisto,
  responderComoEquipo,
  verExpediente,
} from "@/features/seguimiento/servicio";
import { crearSugerencia, responderSugerencia } from "@/features/sugerencias/servicio";
import { leerClave, MENSAJES_POR_HORA, type Clave } from "@/domain/seguimiento";
import type { Resultado } from "@/domain/resultados";
import { baseDePrueba, crearAdmin } from "./base";

let base: Awaited<ReturnType<typeof baseDePrueba>>;
type Relevador = Extract<Awaited<ReturnType<typeof identificar>>, { tipo: "listo" }>;
let equipo: { id: string; nombre: string };
let romina: Relevador;
let luis: Relevador;
let obsRomina: Clave;
let ejecucionRomina: string;
let inc: { id: string; numero: number };

async function relevador(nombre: string) {
  const r = await base.tx((q) => identificar(q, nombre, []));
  if (r.tipo !== "listo") throw new Error("ingreso");
  return r;
}

const probar = (quien: Relevador, codigo: string, resultado: Resultado, observaciones = "") =>
  base.tx((q) => guardarEjecucion(q, quien, { codigo, resultado, observaciones, casoUsado: "", prioridadSugerida: null, evidencias: [] }));

// Las fechas se comparan en milisegundos: una pausa corta separa lo que en la vida real pasa en momentos distintos.
const pausa = () => new Promise((r) => setTimeout(r, 15));
const clave = (texto: string) => leerClave(texto)!;

beforeAll(async () => {
  base = await baseDePrueba();
  equipo = await crearAdmin(base.tx, "equipo@dim360.test");
  romina = await relevador("Romina Díaz");
  luis = await relevador("Luis Pérez");
});
afterAll(async () => {
  await base.cerrar();
});

describe("seguimiento de observaciones", () => {
  it("solo lo amarillo y lo rojo abre un expediente", async () => {
    const e = await probar(romina, "PAD-01", "no_funciona", "No trae la ficha.");
    ejecucionRomina = e.id;
    obsRomina = { tipo: "OBS", numero: e.numero };
    await probar(luis, "PAD-02", "funciona");
    await probar(luis, "PAD-03", "no_probado", "No tengo acceso.");
    await probar(luis, "PAD-04", "parcial", "Falta el domicilio.");

    const deRomina = await base.tx((q) => listarExpedientes(q, { relevadorId: romina.relevadorId }));
    expect(deRomina.map((x) => [x.prueba, x.tipo, x.mio])).toEqual(
      expect.arrayContaining([
        ["PAD-01", "OBS", true],
        ["PAD-04", "OBS", false],
      ]),
    );
    expect(deRomina).toHaveLength(2);
    expect(deRomina.find((x) => x.prueba === "PAD-01")).toMatchObject({
      estado: { texto: "Recibida", terminado: false },
      novedad: false,
      esperaRespuesta: false,
      mensajes: 0,
    });
  });

  it("el equipo responde: es novedad para quien la reportó hasta que la abre", async () => {
    await pausa();
    await base.tx((q) => responderComoEquipo(q, equipo, obsRomina, "¿Con qué CUIT probaste?"));
    expect(await base.tx((q) => cuantasNovedades(q, romina.relevadorId))).toBe(1);
    expect(await base.tx((q) => cuantasNovedades(q, luis.relevadorId))).toBe(0);
    await pausa();
    await base.tx((q) => marcarVisto(q, romina.relevadorId, obsRomina));
    expect(await base.tx((q) => cuantasNovedades(q, romina.relevadorId))).toBe(0);
  });

  it("el relevador contesta y el panel lo ve esperando respuesta; otro puede sumarse", async () => {
    await pausa();
    await base.tx((q) => escribirComoRelevador(q, romina, obsRomina, "Con el 20-12345678-9."));
    const [enPanel] = await base.tx((q) => listarExpedientes(q, { clave: obsRomina }));
    expect(enPanel).toMatchObject({ esperaRespuesta: true, mio: false, mensajes: 2 });

    await base.tx((q) => escribirComoRelevador(q, luis, obsRomina, "A mí también me pasa."));
    const [paraLuis] = await base.tx((q) => listarExpedientes(q, { relevadorId: luis.relevadorId, clave: obsRomina }));
    expect(paraLuis!.mio).toBe(true);
  });

  it("al tomarla como error el hilo sigue en la incidencia, sin lo interno del equipo", async () => {
    await pausa();
    inc = await base.tx((q) =>
      crearIncidencia(q, equipo, { pruebaCodigo: "PAD-01", ejecucionId: ejecucionRomina, descripcion: "No trae la ficha", resultadoEsperado: "", resultadoObservado: "", prioridad: "P1", responsableId: null }),
    );
    await base.tx((q) => comentar(q, equipo, inc.id, "Interno: revisar el procedimiento almacenado."));
    const claveInc = clave(`INC-${inc.numero}`);

    // La observación ya no es un expediente aparte: la dirección vieja lleva a la incidencia.
    expect(await base.tx((q) => listarExpedientes(q, { clave: obsRomina }))).toEqual([]);
    expect(await base.tx((q) => incidenciaDeObservacion(q, obsRomina.numero))).toBe(`INC-${String(inc.numero).padStart(4, "0")}`);

    const exp = await base.tx((q) => verExpediente(q, claveInc, romina.relevadorId));
    expect(exp!.resumen).toMatchObject({ tipo: "INC", mio: true, novedad: true, mensajes: 3, estado: { texto: "La estamos analizando" } });
    expect(exp!.linea.map((i) => i.tipo)).toEqual(["observacion", "mensaje", "mensaje", "mensaje", "estado"]);
    expect(JSON.stringify(exp!.linea)).not.toContain("Interno");
    expect(exp!.linea.find((i) => i.tipo === "estado")).toMatchObject({ texto: "La tomamos como un error para corregir" });

    const paraLuis = await base.tx((q) => verExpediente(q, claveInc, luis.relevadorId));
    expect(paraLuis!.resumen.mio).toBe(true);
  });

  it("si la revalidación sigue fallando, la incidencia se reabre sola y queda en la línea", async () => {
    for (const hacia of ["en_analisis", "en_correccion"] as const) await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia }));
    await base.tx((q) =>
      cambiarEstado(q, equipo, inc.id, { hacia: "corregida", solucion: "La ficha no se cargaba con CUIT con guiones (PR #4: https://github.com/x/y/pull/4)" }),
    );
    const claveInc = clave(`INC-${inc.numero}`);
    const corregida = await base.tx((q) => verExpediente(q, claveInc, romina.relevadorId));
    expect(corregida!.revalidacionPendiente).toBe(true);
    expect(corregida!.resumen.estado.texto).toBe("Corregida: falta volver a probarla");
    const solucion = corregida!.linea.find((i) => i.tipo === "estado" && i.detalle);
    expect(solucion).toMatchObject({ texto: "Qué corregimos" });
    expect(JSON.stringify(solucion)).not.toContain("https");

    await pausa();
    await probar(romina, "PAD-01", "parcial", "Ahora abre, pero sin el domicilio.");
    const [i] = await base.tx((q) => q<{ estado: string }>("select estado from incidencias where id = $1", [inc.id]));
    expect(i!.estado).toBe("reabierta");

    const despues = await base.tx((q) => verExpediente(q, claveInc, romina.relevadorId));
    expect(despues!.revalidacionPendiente).toBe(false);
    expect(despues!.linea.slice(-2)).toMatchObject([
      { tipo: "revalidacion", autor: "Romina Díaz", resultado: "parcial" },
      { tipo: "estado", texto: "Sigue fallando: la retomamos" },
    ]);
    // La nueva prueba no abre otro expediente: ya está en la incidencia.
    expect((await base.tx((q) => listarExpedientes(q, { relevadorId: romina.relevadorId }))).filter((x) => x.prueba === "PAD-01")).toHaveLength(1);
  });

  it("si la revalidación funciona, queda corregida para que el equipo la cierre", async () => {
    for (const hacia of ["en_correccion"] as const) await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia }));
    await base.tx((q) => cambiarEstado(q, equipo, inc.id, { hacia: "corregida", solucion: "Ahora trae el domicilio." }));
    // Le toca a Romina, que la probó (D-021); si el equipo la abre a todos, la puede probar otra persona.
    const sofia = await relevador("Sofía Gómez");
    expect((await base.tx((q) => verExpediente(q, clave(`INC-${inc.numero}`), sofia.relevadorId)))!.revalidacionPendiente).toBe(false);
    await expect(probar(sofia, "PAD-01", "funciona")).rejects.toThrow("revalidacion_de_otro");
    const [pedido] = await base.tx((q) => q<{ id: string }>("select id from revalidaciones where incidencia_id = $1 and ejecucion_id is null", [inc.id]));
    expect(await base.tx((q) => abrirRevalidacion(q, equipo, pedido!.id))).toBe(true);
    expect((await base.tx((q) => verExpediente(q, clave(`INC-${inc.numero}`), sofia.relevadorId)))!.revalidacionPendiente).toBe(true);
    await probar(sofia, "PAD-01", "funciona");
    // Quien la volvió a probar también la sigue.
    expect((await base.tx((q) => listarExpedientes(q, { relevadorId: sofia.relevadorId, clave: clave(`INC-${inc.numero}`) })))[0]!.mio).toBe(true);
    const [i] = await base.tx((q) => q<{ estado: string }>("select estado from incidencias where id = $1", [inc.id]));
    expect(i!.estado).toBe("corregida");
    const [r] = await base.tx((q) => listarExpedientes(q, { clave: clave(`INC-${inc.numero}`) }));
    expect(r!.estado.texto).toBe("Ya funciona: falta que el equipo la cierre");
  });
});

describe("seguimiento de sugerencias", () => {
  it("cada estado y cada mensaje quedan en el hilo: nada se pisa", async () => {
    const n = await base.tx((q) => crearSugerencia(q, romina, { tipo: "nueva_funcion", moduloCodigo: null, titulo: "Exportar a Excel", detalle: "Hoy lo copio a mano." }));
    await pausa();
    expect(await base.tx((q) => responderSugerencia(q, equipo, n, { estado: "planificada", mensaje: "Va en la próxima versión." }))).toBe(true);
    await pausa();
    await base.tx((q) => responderSugerencia(q, equipo, n, { estado: "hecha", mensaje: "Ya está: probala y contanos." }));
    await pausa();
    await base.tx((q) => escribirComoRelevador(q, romina, { tipo: "SUG", numero: n }, "Anda bien, gracias."));
    expect(await base.tx((q) => responderSugerencia(q, equipo, n, { estado: "hecha", mensaje: "  " }))).toBe(false);

    const exp = await base.tx((q) => verExpediente(q, { tipo: "SUG", numero: n }, romina.relevadorId));
    expect(exp!.linea.map((i) => (i.tipo === "estado" ? i.texto : i.tipo))).toEqual([
      "sugerencia",
      "Se va a hacer",
      "mensaje",
      "Ya está hecha",
      "mensaje",
      "mensaje",
    ]);
    expect(exp!.resumen).toMatchObject({ estado: { terminado: true }, esperaRespuesta: true });
    const [s] = await base.tx((q) => q<{ respuesta: string }>("select respuesta from sugerencias where numero = $1", [n]));
    expect(s!.respuesta).toBe("Ya está: probala y contanos.");
  });

  it("descartarla exige explicar por qué, una vez", async () => {
    const n = await base.tx((q) => crearSugerencia(q, luis, { tipo: "otra", moduloCodigo: null, titulo: "Modo oscuro", detalle: "Para trabajar de noche." }));
    await expect(base.tx((q) => responderSugerencia(q, equipo, n, { estado: "descartada", mensaje: "" }))).rejects.toThrow("falta_respuesta_sugerencia");
    await base.tx((q) => responderSugerencia(q, equipo, n, { estado: "descartada", mensaje: "No entra en el alcance." }));
    const [e] = await base.tx((q) => q<{ n: number }>("select count(*)::int as n from sugerencia_eventos ev join sugerencias s on s.id = ev.sugerencia_id where s.numero = $1", [n]));
    expect(e!.n).toBe(1);
  });
});

describe("límites", () => {
  it("no acepta mensajes vacíos ni expedientes que no existen", async () => {
    await expect(base.tx((q) => escribirComoRelevador(q, romina, obsRomina, "   "))).rejects.toThrow("falta_mensaje");
    await expect(base.tx((q) => escribirComoRelevador(q, romina, { tipo: "SUG", numero: 999 }, "Hola"))).rejects.toThrow("expediente_inexistente");
    // Una observación verde no es un expediente.
    await expect(base.tx((q) => responderComoEquipo(q, equipo, { tipo: "OBS", numero: 2 }, "Hola"))).rejects.toThrow("expediente_inexistente");
  });

  it("frena a quien manda demasiados seguidos, y quien escribió no se borra", async () => {
    const agustina = await relevador("Agustina Ruiz");
    const claveInc = clave(`INC-${inc.numero}`);
    for (let k = 0; k < MENSAJES_POR_HORA; k++) {
      await base.tx((q) => escribirComoRelevador(q, agustina, claveInc, `Mensaje ${k}`));
    }
    await expect(base.tx((q) => escribirComoRelevador(q, agustina, claveInc, "Uno más"))).rejects.toThrow("mensajes_limite");
    expect(await base.tx((q) => borrarRelevador(q, agustina.relevadorId))).toEqual({ tipo: "con_sugerencias", sugerencias: MENSAJES_POR_HORA });
  });

  it("los mensajes y el historial de sugerencias son solo inserción", async () => {
    await expect(base.tx((q) => q("update mensajes_seguimiento set texto = 'otro'"))).rejects.toThrow("solo_insercion");
    await expect(base.tx((q) => q("delete from sugerencia_eventos"))).rejects.toThrow("solo_insercion");
  });
});
