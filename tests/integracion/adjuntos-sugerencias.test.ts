// D-028: una sugerencia puede llevar adjuntos, que guarda la tabla de evidencias.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recientes } from "@/features/admin/recientes";
import { identificar, guardarEjecucion } from "@/features/relevamiento/servicio";
import { adjuntosDeSugerencias, crearSugerencia, sugerenciasDeRelevador } from "@/features/sugerencias/servicio";
import { baseDePrueba } from "./base";

let base: Awaited<ReturnType<typeof baseDePrueba>>;
let romina: Extract<Awaited<ReturnType<typeof identificar>>, { tipo: "listo" }>;

const archivo = (n: number, mime = "image/png") => ({ nombre: `captura-${n}.png`, mime, tamano: 1000 + n, ruta: `2026-12/00000000-0000-4000-8000-00000000000${n}.png` });

beforeAll(async () => {
  base = await baseDePrueba();
  const r = await base.tx((q) => identificar(q, "Romina Díaz", []));
  if (r.tipo !== "listo") throw new Error("ingreso");
  romina = r;
});
afterAll(async () => {
  await base.cerrar();
});

describe("adjuntos en sugerencias", () => {
  it("se guardan con la sugerencia y los ve quien la propuso", async () => {
    await base.tx((q) =>
      crearSugerencia(q, romina, { tipo: "mejora", moduloCodigo: null, titulo: "Representantes", detalle: "Que se pueda ver quién representa a quién.", evidencias: [archivo(1), archivo(2)] }),
    );
    await base.tx((q) => crearSugerencia(q, romina, { tipo: "otra", moduloCodigo: null, titulo: "Sin adjuntos", detalle: "Una idea sin archivos." }));
    const [sinAdjuntos, conAdjuntos] = await base.tx((q) => sugerenciasDeRelevador(q, romina.relevadorId));
    expect(sinAdjuntos!.adjuntos).toEqual([]);
    expect(conAdjuntos!.adjuntos.map((a) => [a.nombre, a.mime, a.tamano])).toEqual([
      ["captura-1.png", "image/png", 1001],
      ["captura-2.png", "image/png", 1002],
    ]);
    const [{ id }] = await base.tx((q) => q<{ id: string }>("select id from sugerencias where titulo = 'Representantes'"));
    expect((await base.tx((q) => adjuntosDeSugerencias(q, [id]))).get(id)).toHaveLength(2);
  });

  it("Recientes cuenta los adjuntos de la sugerencia", async () => {
    const { filas } = await base.tx((q) => recientes(q, { tipo: "sugerencia" }));
    expect(filas.map((f) => [f.caso, f.evidencias])).toEqual([
      ["Sin adjuntos", 0],
      ["Representantes", 2],
    ]);
  });

  it("un archivo es de una sola cosa: no de una prueba y una sugerencia a la vez", async () => {
    const e = await base.tx((q) =>
      guardarEjecucion(q, romina, { codigo: "PAD-01", resultado: "funciona", observaciones: "", casoUsado: "", prioridadSugerida: null, evidencias: [] }),
    );
    const [{ id }] = await base.tx((q) => q<{ id: string }>("select id from sugerencias where titulo = 'Sin adjuntos'"));
    await expect(
      base.tx((q) =>
        q("insert into evidencias (ejecucion_id, sugerencia_id, nombre_original, tipo_mime, tamano_bytes, ruta, subida_por) values ($1, $2, 'x.png', 'image/png', 1, '2026-12/00000000-0000-4000-8000-000000000009.png', 'x')", [e.id, id]),
      ),
    ).rejects.toThrow();
  });
});
