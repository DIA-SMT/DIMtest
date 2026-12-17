import { redirect } from "next/navigation";
import { CircleCheck, ClipboardCheck, MessageSquareText, UserRound } from "lucide-react";
import { PantallaIngreso } from "@/components/ingreso";
import { FormIngreso } from "@/features/relevamiento/components/form-ingreso";
import { leerRelevador, leerVista, relevadoresDelDispositivo } from "@/lib/auth/relevador";
import { conBase } from "@/lib/db";
import { relevadoresConocidos, relevadoresParaIngresar } from "@/features/relevamiento/servicio";
import { TOTAL_MODULOS, TOTAL_PRUEBAS } from "@/domain/catalogo/catalogo";

export const metadata = { title: "Ingreso al relevamiento" };

/** Ingreso del personal de la DIM: una tarjeta por persona, o «Soy nuevo/a» con nombre y apellido (D-024). */
export default async function Ingreso() {
  if ((await leerVista()) || (await leerRelevador())) redirect("/relevamiento");
  const ids = await relevadoresDelDispositivo();
  const { relevadores, conocidos } = await conBase(async (q) => ({
    relevadores: await relevadoresParaIngresar(q),
    conocidos: ids.length ? await relevadoresConocidos(q, ids) : [],
  }));

  return (
    <PantallaIngreso
      subtitulo="Relevamiento funcional"
      antetitulo="Municipalidad de San Miguel de Tucumán"
      titulo="Probemos"
      remate="DIM360"
      texto={
        <p>
          Probá el sistema con casos reales y contanos qué funciona y qué no. Tu trabajo define el traspaso de DIM360 a la Dirección de
          Impuestos Municipales.
        </p>
      }
      rasgos={[
        { icono: CircleCheck, texto: `${TOTAL_PRUEBAS} pruebas en ${TOTAL_MODULOS} módulos, del checklist oficial` },
        { icono: ClipboardCheck, texto: "Elegí el módulo que conocés: no hace falta probar todo" },
        { icono: MessageSquareText, texto: "Dejá el caso que usaste y lo que viste" },
      ]}
      icono={UserRound}
      tituloTarjeta="¿Quién sos?"
      ancha
      bajada={
        <p>
          {relevadores.length
            ? "Tocá tu nombre para empezar. Si es tu primera vez, tocá «Soy nuevo/a»."
            : "Solo necesitamos tu nombre. No hace falta registrarse ni crear una contraseña."}
        </p>
      }
      nota={<p>Tus datos se usan solo para registrar quién hizo cada prueba (Ley 25.326 de Protección de Datos Personales).</p>}
    >
      <FormIngreso relevadores={relevadores} conocidos={conocidos} />
    </PantallaIngreso>
  );
}
