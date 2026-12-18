// Buscador del panel (D-027): cómo se interpreta lo que escribe el equipo.
// Puro, sin base: la consulta vive en features/admin/busqueda.ts.

export const BUSQUEDA_MAX = 100;

export type TipoNumero = "INC" | "OBS" | "SUG";

export interface Busqueda {
  /** Palabras a buscar en el texto (sin tildes, en minúscula). Todas tienen que aparecer. */
  palabras: string[];
  /** INC-34, OBS-12, SUG-3 o un número suelto (tipo null: se busca en los tres). */
  numeros: { tipo: TipoNumero | null; n: number }[];
  /** Códigos de prueba (PAD-01). Un código de módulo («PAD») queda como palabra. */
  pruebas: string[];
}

/**
 * Minúsculas y sin tildes, letra por letra: mismo largo que el original, para poder recortar el
 * fragmento en el mismo lugar. Es lo mismo que hace SIN_TILDES en la base.
 */
export function sinTildes(texto: string): string {
  let r = "";
  for (const c of texto) {
    const m = c.toLowerCase();
    r += m.length === 1 ? m : c;
  }
  return r.replace(/[áàä]/g, "a").replace(/[éèë]/g, "e").replace(/[íìï]/g, "i").replace(/[óòö]/g, "o").replace(/[úùü]/g, "u").replace(/ñ/g, "n");
}

const NUMERO = /^(inc|obs|sug)?[-#]?0*(\d{1,6})$/;
const PRUEBA = /^([a-z]{2,4})-?0*(\d{1,2})$/;

/**
 * «INC-0034», «inc 34», «#34», «PAD-01», «pad1», «juan pablo». Lo que parece un código se
 * busca como código; el resto, como texto.
 */
export function interpretarBusqueda(entrada: string, modulos: readonly string[] = []): Busqueda {
  const b: Busqueda = { palabras: [], numeros: [], pruebas: [] };
  // «INC 34» y «PAD 01» se escriben a veces separados: se juntan antes de partir.
  const limpio = sinTildes(entrada.slice(0, BUSQUEDA_MAX))
    .replace(/\b(inc|obs|sug)\s+#?(\d)/g, "$1-$2")
    .replace(/\b([a-z]{2,4})\s+(\d{1,2})\b/g, (m, cod: string, n: string) => (modulos.includes(cod.toUpperCase()) ? `${cod}-${n}` : m));
  for (const token of limpio.split(/[\s,;]+/).map((t) => t.replace(/^["'«(]+|["'».,)]+$/g, "")).filter(Boolean)) {
    const num = NUMERO.exec(token);
    if (num) {
      b.numeros.push({ tipo: num[1] ? (num[1].toUpperCase() as TipoNumero) : null, n: Number(num[2]) });
      if (!num[1]) b.palabras.push(token); // «2026» también puede estar escrito en un texto.
      continue;
    }
    const pr = PRUEBA.exec(token);
    if (pr && modulos.includes(pr[1].toUpperCase())) {
      b.pruebas.push(`${pr[1].toUpperCase()}-${pr[2].padStart(2, "0")}`);
      continue;
    }
    if (token.length >= 2 || modulos.length === 0) b.palabras.push(token);
  }
  return b;
}

export const busquedaVacia = (b: Busqueda) => !b.palabras.length && !b.numeros.length && !b.pruebas.length;

/** El único código buscado, si la búsqueda es solo eso (para ir directo). */
export function codigoUnico(b: Busqueda): { tipo: TipoNumero; n: number } | { tipo: "PRUEBA"; codigo: string } | null {
  if (b.numeros.length === 1 && b.numeros[0].tipo && !b.pruebas.length && !b.palabras.length) return { tipo: b.numeros[0].tipo, n: b.numeros[0].n };
  if (b.pruebas.length === 1 && !b.numeros.length && !b.palabras.length) return { tipo: "PRUEBA", codigo: b.pruebas[0] };
  return null;
}

/** Escapa % y _ para usar una palabra dentro de un LIKE. */
export const escaparLike = (p: string) => p.replace(/[\\%_]/g, (c) => `\\${c}`);

export interface Fragmento {
  antes: string;
  resaltado: string;
  despues: string;
}

/**
 * El pedazo de texto alrededor de la primera palabra que aparece, para mostrar dónde coincidió.
 * Si ninguna aparece, el principio del texto.
 */
export function fragmento(texto: string, palabras: readonly string[], alrededor = 70): Fragmento | null {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (!limpio) return null;
  const norm = sinTildes(limpio);
  let pos = -1;
  let largo = 0;
  for (const p of palabras) {
    const i = norm.indexOf(p);
    if (i >= 0 && (pos < 0 || i < pos)) {
      pos = i;
      largo = p.length;
    }
  }
  if (pos < 0) {
    const corto = limpio.length > alrededor * 2 ? `${limpio.slice(0, alrededor * 2).trimEnd()}…` : limpio;
    return { antes: corto, resaltado: "", despues: "" };
  }
  const desde = Math.max(0, pos - alrededor);
  const hasta = Math.min(limpio.length, pos + largo + alrededor);
  return {
    antes: (desde > 0 ? "…" : "") + limpio.slice(desde, pos),
    resaltado: limpio.slice(pos, pos + largo),
    despues: limpio.slice(pos + largo, hasta) + (hasta < limpio.length ? "…" : ""),
  };
}
