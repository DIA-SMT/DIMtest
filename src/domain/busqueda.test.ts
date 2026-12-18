import { describe, expect, it } from "vitest";
import { codigoUnico, escaparLike, fragmento, interpretarBusqueda, sinTildes } from "./busqueda";

const MODULOS = ["PAD", "OTR", "ACC"];

describe("interpretarBusqueda", () => {
  it("reconoce números de incidencia, observación y sugerencia, escritos de varias formas", () => {
    for (const t of ["INC-0034", "inc-34", "inc 34", "INC34", "inc #34"]) {
      expect(interpretarBusqueda(t, MODULOS).numeros).toEqual([{ tipo: "INC", n: 34 }]);
    }
    expect(interpretarBusqueda("OBS-12 SUG-0003", MODULOS).numeros).toEqual([
      { tipo: "OBS", n: 12 },
      { tipo: "SUG", n: 3 },
    ]);
  });

  it("un número suelto se busca en los tres tipos y también como texto", () => {
    expect(interpretarBusqueda("#108", MODULOS)).toMatchObject({ numeros: [{ tipo: null, n: 108 }], palabras: ["#108"] });
    expect(interpretarBusqueda("108", MODULOS)).toMatchObject({ numeros: [{ tipo: null, n: 108 }], palabras: ["108"] });
  });

  it("reconoce códigos de prueba de módulos que existen", () => {
    expect(interpretarBusqueda("pad-01", MODULOS).pruebas).toEqual(["PAD-01"]);
    expect(interpretarBusqueda("PAD1", MODULOS).pruebas).toEqual(["PAD-01"]);
    expect(interpretarBusqueda("pad 1", MODULOS).pruebas).toEqual(["PAD-01"]);
    expect(interpretarBusqueda("otr", MODULOS)).toMatchObject({ pruebas: [], palabras: ["otr"] });
    // «abc-01» no es un módulo: queda como texto.
    expect(interpretarBusqueda("abc-01", MODULOS)).toMatchObject({ pruebas: [], palabras: ["abc-01"] });
  });

  it("el resto son palabras sin tildes y en minúscula", () => {
    expect(interpretarBusqueda("  Juan  PÉREZ, «tasa» ", MODULOS).palabras).toEqual(["juan", "perez", "tasa"]);
    expect(interpretarBusqueda("a de la", MODULOS).palabras).toEqual(["de", "la"]);
  });
});

describe("codigoUnico", () => {
  it("solo cuando la búsqueda es un código y nada más", () => {
    expect(codigoUnico(interpretarBusqueda("INC-34", MODULOS))).toEqual({ tipo: "INC", n: 34 });
    expect(codigoUnico(interpretarBusqueda("pad-01", MODULOS))).toEqual({ tipo: "PRUEBA", codigo: "PAD-01" });
    expect(codigoUnico(interpretarBusqueda("34", MODULOS))).toBeNull();
    expect(codigoUnico(interpretarBusqueda("INC-34 tasa", MODULOS))).toBeNull();
  });
});

describe("sinTildes y escaparLike", () => {
  it("conserva el largo del texto", () => {
    const t = "Ñandú Pérez ÜBER";
    expect(sinTildes(t)).toBe("nandu perez uber");
    expect(sinTildes(t)).toHaveLength(t.length);
  });
  it("escapa comodines", () => {
    expect(escaparLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });
});

describe("fragmento", () => {
  it("recorta alrededor de la coincidencia y la resalta con el texto original", () => {
    const texto = `${"x".repeat(100)} no calcula la Tasa de publicidad ${"y".repeat(100)}`;
    const f = fragmento(texto, ["tasa"], 10)!;
    expect(f.resaltado).toBe("Tasa");
    expect(f.antes).toBe("…alcula la ");
    expect(f.despues).toBe(" de public…");
  });
  it("sin coincidencia devuelve el principio", () => {
    expect(fragmento("Hola mundo", ["zzz"])).toEqual({ antes: "Hola mundo", resaltado: "", despues: "" });
    expect(fragmento("   ", ["a"])).toBeNull();
  });
});
