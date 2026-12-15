import { describe, expect, it } from "vitest";
import {
  armarLinea,
  claveExpediente,
  claveVisto,
  esperaRespuesta,
  estadoIncidenciaParaRelevador,
  eventosIncidenciaParaRelevador,
  eventosSugerenciaParaRelevador,
  hayNovedad,
  leerClave,
  MENSAJE_MAX,
  problemaMensaje,
  type ItemLinea,
} from "./seguimiento";
import { ESTADOS_INCIDENCIA } from "./incidencias";

const t = (min: number) => new Date(Date.UTC(2026, 11, 15, 12, min));

describe("claves de expediente", () => {
  it("se escriben con ceros y se leen sin importar mayúsculas ni ceros", () => {
    expect(claveExpediente("INC", 3)).toBe("INC-0003");
    expect(leerClave("inc-3")).toEqual({ tipo: "INC", numero: 3 });
    expect(leerClave("SUG-0012")).toEqual({ tipo: "SUG", numero: 12 });
    expect(claveVisto({ tipo: "OBS", numero: 7 })).toBe("OBS-7");
  });

  it("rechaza lo que no es una clave", () => {
    for (const x of ["", "ABC-1", "INC-0", "INC-", "INC-1x", "INC--1", "SUG-1234567890", null, undefined]) expect(leerClave(x)).toBeNull();
  });
});

describe("estados para el relevador", () => {
  it("cada estado de incidencia tiene su nombre, y solo cerrada y descartada terminan", () => {
    for (const e of ESTADOS_INCIDENCIA) expect(estadoIncidenciaParaRelevador(e).texto).toBeTruthy();
    expect(ESTADOS_INCIDENCIA.filter((e) => estadoIncidenciaParaRelevador(e).terminado)).toEqual(["cerrada", "descartada"]);
  });

  it("corregida y vuelta a probar con éxito: ya funciona, falta que el equipo la cierre", () => {
    expect(estadoIncidenciaParaRelevador("corregida").texto).toMatch(/volver a probarla/);
    expect(estadoIncidenciaParaRelevador("corregida", "no_probado").texto).toMatch(/volver a probarla/);
    expect(estadoIncidenciaParaRelevador("corregida", "funciona")).toMatchObject({ tono: "exito", terminado: false, texto: expect.stringMatching(/Ya funciona/) });
  });
});

describe("línea de tiempo", () => {
  it("solo muestra lo público de una incidencia, con la solución sin enlaces", () => {
    const items = eventosIncidenciaParaRelevador(
      [
        { tipo: "creada", valorNuevo: "reportada", comentario: "Prioridad P1", usuarioNombre: "Ana", fecha: t(1) },
        { tipo: "prioridad", valorNuevo: "P0", comentario: "", usuarioNombre: "Ana", fecha: t(2) },
        { tipo: "comentario", valorNuevo: null, comentario: "Interno", usuarioNombre: "Ana", fecha: t(3) },
        { tipo: "agente", valorNuevo: "pedido", comentario: "", usuarioNombre: "Ana", fecha: t(4) },
        { tipo: "estado", valorNuevo: "corregida", comentario: "Interno también", usuarioNombre: "Ana", fecha: t(5) },
        { tipo: "solucion", valorNuevo: null, comentario: "Arreglado (PR #1: https://x)", usuarioNombre: "Ana", fecha: t(5) },
        { tipo: "revalidacion", valorNuevo: "pedida", comentario: "", usuarioNombre: "Ana", fecha: t(5) },
        { tipo: "revalidacion", valorNuevo: "no_funciona", comentario: "Sigue igual", usuarioNombre: "Romina Díaz (relevador)", fecha: t(6) },
      ],
      (s) => s.replace(/\s*\(.*\)/, ""),
    );
    expect(items).toEqual([
      { tipo: "estado", fecha: t(1), texto: "La tomamos como un error para corregir", tono: "institucional" },
      { tipo: "estado", fecha: t(5), texto: "Corregida: falta volver a probarla", tono: "advertencia" },
      { tipo: "estado", fecha: t(5), texto: "Qué corregimos", tono: "exito", detalle: "Arreglado" },
      { tipo: "revalidacion", fecha: t(6), autor: "Romina Díaz", resultado: "no_funciona", texto: "Sigue igual" },
    ]);
    expect(JSON.stringify(items)).not.toContain("Interno");
  });

  it("ordena por fecha y no repite un estado que el relevador ve igual", () => {
    const linea: ItemLinea[] = [
      { tipo: "mensaje", fecha: t(3), autor: "Ana", deEquipo: true, texto: "Hola" },
      { tipo: "estado", fecha: t(1), texto: "La estamos analizando", tono: "info" },
      { tipo: "estado", fecha: t(2), texto: "La estamos analizando", tono: "info" },
      { tipo: "estado", fecha: t(4), texto: "Se va a corregir", tono: "institucional" },
    ];
    expect(armarLinea(linea).map((i) => i.fecha.getUTCMinutes())).toEqual([1, 3, 4]);
  });

  it("los eventos de sugerencia con estados desconocidos no se muestran", () => {
    expect(eventosSugerenciaParaRelevador([{ valorNuevo: "otra_cosa", fecha: t(1) }, { valorNuevo: "hecha", fecha: t(2) }])).toEqual([
      { tipo: "estado", fecha: t(2), texto: "Ya está hecha", tono: "exito" },
    ]);
  });
});

describe("novedades y pendientes", () => {
  it("hay novedad si el equipo hizo algo después de la última vez que lo abrió", () => {
    expect(hayNovedad(null, null)).toBe(false);
    expect(hayNovedad(t(2), null)).toBe(true);
    expect(hayNovedad(t(2), t(3))).toBe(false);
    expect(hayNovedad(t(4), t(3))).toBe(true);
  });

  it("espera respuesta si el último en escribir fue un relevador", () => {
    expect(esperaRespuesta(null, t(1))).toBe(false);
    expect(esperaRespuesta(t(2), null)).toBe(true);
    expect(esperaRespuesta(t(2), t(3))).toBe(false);
    expect(esperaRespuesta(t(4), t(3))).toBe(true);
  });

  it("el mensaje no puede estar vacío ni ser demasiado largo", () => {
    expect(problemaMensaje("  ")).toMatch(/Escribí/);
    expect(problemaMensaje("x".repeat(MENSAJE_MAX + 1))).toMatch(/caracteres/);
    expect(problemaMensaje("Hola")).toBeNull();
  });
});
