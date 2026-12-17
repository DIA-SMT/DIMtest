"use client";

import { useActionState, useState } from "react";
import { ArrowLeft, ArrowRight, UserRound, UserRoundPlus } from "lucide-react";
import { BotonEnviar, Campo, CLASE_BOTON_FANTASMA, CLASE_BOTON_INGRESO, CLASE_CONTROL } from "@/components/formulario";
import { Aviso } from "@/components/ui";
import { iniciales } from "@/domain/nombres";
import { confirmarIdentidadAccion, ingresarAccion, ingresarElegidoAccion, type EstadoIngreso } from "../actions";


interface Relevador {
  id: string;
  nombre: string;
}

/**
 * El ingreso (D-024): una tarjeta por relevador, todas a la vista. La persona toca la suya y confirma que es ella.
 * Primero van los nombres que ya entraron desde este navegador. Quien entra por primera vez toca
 * «Soy nuevo/a», escribe su nombre y apellido y desde ahí tiene su tarjeta.
 */
export function FormIngreso({ relevadores, conocidos }: { relevadores: Relevador[]; conocidos: Relevador[] }) {
  const [intento, setIntento] = useState(0);
  const [nuevo, setNuevo] = useState(relevadores.length === 0);
  if (!nuevo) return <ElegirTarjeta relevadores={relevadores} conocidos={conocidos} soyNuevo={() => setNuevo(true)} />;
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-bold">Es tu primera vez</h2>
        <p className="text-sm text-texto-secundario">Escribí tu nombre y apellido: se crea tu tarjeta y la próxima vez solo la tocás.</p>
      </div>
      <Pasos key={intento} reiniciar={() => setIntento((n) => n + 1)} />
      {relevadores.length > 0 ? (
        <button type="button" onClick={() => setNuevo(false)} className={`${CLASE_BOTON_FANTASMA} gap-2`}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a la lista de nombres
        </button>
      ) : null}
    </div>
  );
}

const CLASE_TARJETA =
  "flex w-full min-w-0 items-center gap-3 rounded-tarjeta border border-borde bg-superficie px-3 py-2.5 text-left transition-colors " +
  "hover:border-primario hover:bg-superficie-azul focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario";

function Avatar({ nombre, propio, grande = false }: { nombre: string; propio?: boolean; grande?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-bold ${grande ? "mx-auto size-16 text-xl" : "size-9 text-xs"} ${
        propio ? "bg-amarillo text-institucional" : "bg-superficie-azul text-primario-oscuro"
      }`}
    >
      {iniciales(nombre)}
    </span>
  );
}

function ElegirTarjeta({ relevadores, conocidos, soyNuevo }: { relevadores: Relevador[]; conocidos: Relevador[]; soyNuevo: () => void }) {
  const [estado, ingresar] = useActionState<EstadoIngreso, FormData>(ingresarElegidoAccion, {});
  const [elegido, setElegido] = useState<Relevador | null>(null);
  const propios = new Set(conocidos.map((c) => c.id));

  if (elegido) {
    return (
      <div className="space-y-5 text-center">
        <Avatar nombre={elegido.nombre} propio={propios.has(elegido.id)} grande />
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-institucional">¿Sos {elegido.nombre}?</h2>
          <p className="text-sm text-texto-secundario">Lo que registres va a quedar a tu nombre.</p>
        </div>
        {estado.error ? <Aviso tipo="error">{estado.error}</Aviso> : null}
        <form action={ingresar} className="space-y-3">
          <input type="hidden" name="relevador" value={elegido.id} />
          <BotonEnviar enviando="Ingresando…" className={CLASE_BOTON_INGRESO}>
            Sí, soy yo: empezar
            <ArrowRight aria-hidden="true" className="size-5" />
          </BotonEnviar>
          <button type="button" onClick={() => setElegido(null)} className={`${CLASE_BOTON_FANTASMA} w-full gap-2`}>
            <ArrowLeft aria-hidden="true" className="size-4" />
            No, volver a la lista
          </button>
        </form>
      </div>
    );
  }

  const deAca = conocidos;
  const resto = relevadores.filter((r) => !propios.has(r.id));
  const tarjeta = (r: Relevador) => (
    <li key={r.id}>
      <button type="button" onClick={() => setElegido(r)} className={CLASE_TARJETA}>
        <Avatar nombre={r.nombre} propio={propios.has(r.id)} />
        <span className="min-w-0 text-sm font-semibold break-words">{r.nombre}</span>
      </button>
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="space-y-4">
        {deAca.length ? (
          <section aria-labelledby="titulo-de-aca" className="space-y-2">
            <h3 id="titulo-de-aca" className="text-xs font-semibold tracking-wider text-texto-secundario uppercase">
              Ya entraste desde acá
            </h3>
            <ul className="grid gap-2 sm:grid-cols-2">{deAca.map(tarjeta)}</ul>
          </section>
        ) : null}
        {resto.length ? (
          <section aria-labelledby="titulo-todos" className="space-y-2">
            <h3 id="titulo-todos" className="text-xs font-semibold tracking-wider text-texto-secundario uppercase">
              {deAca.length ? "Los demás" : "Relevadores"}
            </h3>
            <ul className="grid gap-2 sm:grid-cols-2">{resto.map(tarjeta)}</ul>
          </section>
        ) : null}
      </div>
      <button
        type="button"
        onClick={soyNuevo}
        className="flex w-full items-center gap-3 rounded-tarjeta border border-dashed border-borde-control bg-superficie px-3 py-2.5 text-left transition-colors hover:border-primario hover:bg-superficie-azul focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario"
      >
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-fondo text-primario">
          <UserRoundPlus className="size-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">Soy nuevo/a</span>
          <span className="block text-xs text-texto-secundario">Es mi primera vez: crear mi tarjeta</span>
        </span>
      </button>
    </div>
  );
}

function Pasos({ reiniciar }: { reiniciar: () => void }) {
  const [estado, ingresar] = useActionState<EstadoIngreso, FormData>(ingresarAccion, {});
  const [estadoConfirmar, confirmar] = useActionState<EstadoIngreso, FormData>(confirmarIdentidadAccion, {});
  const confirmacion = estado.confirmar;

  if (confirmacion) {
    return (
      <div className="space-y-5">
        <div className="space-y-1">
          <h2 className="text-lg font-bold">¿Sos vos?</h2>
          <p className="text-sm text-texto-secundario">
            {confirmacion.parecido ? (
              <>
                Ya ingresó alguien con un nombre parecido a <strong className="text-texto">{confirmacion.nombre}</strong>. Si sos vos, elegí tu
                nombre para seguir con tus pruebas; si no, ingresá como una persona nueva.
              </>
            ) : (
              <>
                Ya ingresó alguien como <strong className="text-texto">{confirmacion.nombre}</strong> desde otro dispositivo. Elegí si sos esa
                persona o si es otra con el mismo nombre.
              </>
            )}
          </p>
        </div>
        {estadoConfirmar.error ? <Aviso tipo="error">{estadoConfirmar.error}</Aviso> : null}
        <form action={confirmar} className="space-y-3">
          <input type="hidden" name="nombre" value={confirmacion.nombre} />
          {confirmacion.candidatos.map((c) => (
            <BotonEnviar
              key={c.id}
              name="eleccion"
              value={c.id}
              enviando="Ingresando…"
              className="flex w-full items-center gap-3 rounded-tarjeta border border-borde-control bg-superficie px-4 py-3 text-left transition-colors hover:border-primario hover:bg-superficie-azul focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario"
            >
              <UserRound aria-hidden="true" className="size-5 shrink-0 text-primario" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Sí, soy {c.nombre}</span>
                <span className="block text-xs text-texto-secundario">
                  Último ingreso: {c.ultimoIngreso} · {c.ejecuciones === 1 ? "1 prueba registrada" : `${c.ejecuciones} pruebas registradas`}
                </span>
              </span>
            </BotonEnviar>
          ))}
          <BotonEnviar
            name="eleccion"
            value="nuevo"
            enviando="Ingresando…"
            className="flex w-full items-center gap-3 rounded-tarjeta border border-dashed border-borde-control bg-superficie px-4 py-3 text-left transition-colors hover:border-primario hover:bg-superficie-azul focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario"
          >
            <UserRoundPlus aria-hidden="true" className="size-5 shrink-0 text-texto-secundario" />
            <span className="block font-semibold">
              {confirmacion.parecido ? `No, soy otra persona: ingresar como ${confirmacion.nombre}` : "No, soy otra persona con el mismo nombre"}
            </span>
          </BotonEnviar>
        </form>
        <button type="button" onClick={reiniciar} className={CLASE_BOTON_FANTASMA}>
          Volver a escribir el nombre
        </button>
      </div>
    );
  }

  const error = estado.errores?.nombre;
  return (
    <form action={ingresar} className="space-y-5" noValidate>
      <Campo id="nombre" etiqueta="Nombre y apellido" obligatorio error={error} ayuda="Así va a figurar en cada prueba que registres.">
        <input
          id="nombre"
          name="nombre"
          type="text"
          autoComplete="name"
          autoCapitalize="words"
          required
          minLength={3}
          maxLength={80}
          defaultValue={estado.valores?.nombre ?? ""}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "nombre-ayuda nombre-error" : "nombre-ayuda"}
          className={CLASE_CONTROL}
          placeholder="Por ejemplo, Luis Pérez"
        />
      </Campo>
      <BotonEnviar enviando="Ingresando…" className={CLASE_BOTON_INGRESO}>
        Comenzar relevamiento
        <ArrowRight aria-hidden="true" className="size-5" />
      </BotonEnviar>
    </form>
  );
}
