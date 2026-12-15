# Bot de Telegram: control de actividad de los relevadores

**Fecha:** 2026-12-15 · **Pidió:** DIA · **Para:** Matías (implementación) · **Estado:** propuesta, sin código

Este documento junta todo lo que se decidió y lo que hay que construir. Cuando se implemente, lo que quede firme pasa a `docs/DECISIONES.md` como **D-020** (D-019 es el seguimiento que está en curso en otra rama).

---

## 1. Qué queremos

Más que avisos, **control**: saber quién está trabajando en el relevamiento y quién no, cuánto rinde cada uno, y si lo que reportan (observaciones y sugerencias) tiene sentido. El bot es la ventana de bolsillo y el panel tiene el detalle.

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Quién lo recibe | La Dirección de IA, administradores. El chat lo tienen **Marco y los programadores** del sistema. Cada uno lo vincula con su cuenta del panel (chat privado o un grupo del equipo). |
| Cuándo | Resúmenes a las **8, 13, 18 y 0 h** (hora de Tucumán), todos los días. |
| Qué dice | Nombres: **quién entró y quién no**, qué probó cada uno, cuánto y con qué resultado. **No hace falta el texto de las observaciones** en Telegram. |
| Rendimiento | **Tabla con gráfico** por persona y **comparativa** con la semana anterior: se usan para medir efectividad y rendimiento. |
| Nombres duplicados | Tiene que reconocerlos: «David Moro» es «David Sebastián Moro». Ver §5.1 para cómo se hace sin romper la regla de no fusionar solos. |
| Calidad de lo reportado | Revisión con **Claude por la API de Anthropic** (costo por uso; ver §7). |

## 3. Lo que ya existe (no hay que trackear nada nuevo salvo dos cosas)

| Pregunta | De dónde sale hoy |
|---|---|
| ¿Quién ingresó y cuándo? | `sesiones_relevador` (`creada_at`, `ultima_actividad_at`; esta última se actualiza al tomar y al guardar una prueba, en `features/relevamiento/servicio.ts`) |
| ¿Quién está probando ahora? | `reservas` vigentes (`vence_at > now()`) |
| ¿Qué probó y con qué resultado? | `ejecuciones` (`resultado`, `repetida`, `es_revalidacion`, `caso_usado`, `observaciones`) |
| ¿Sirvió lo que reportó? | `revisiones_observacion` (informativa o incidencia), `incidencias` (descartadas con justificación) |
| ¿Adjuntó evidencia? | `evidencias.ejecucion_id` |
| ¿Qué propuso? | `sugerencias` (y `mensajes_seguimiento` cuando entre D-019) |
| ¿Qué quedó colgado? | `revalidaciones` sin `ejecucion_id` ni `cancelada_at` |
| Avance semanal | `features/avance/consultas.ts` → `avanceSemanal()` |

**Huecos:**
1. **Tiempo por prueba.** La reserva se borra al guardar, así que no se sabe cuánto tardó. Se agrega `ejecuciones.iniciada_at` (ver §4).
2. **Quién es quién.** Los nombres no son identidades (D-002): hay perfiles repetidos. Se agrupan en §5.1.

## 4. Modelo de datos

Una migración nueva, después de la de D-019: `supabase/migrations/20261216120000_actividad_telegram.sql`. Solo agrega. RLS activado y sin políticas en todas las tablas nuevas.

```sql
-- Perfiles que son la misma persona (D-020). Lo confirma el equipo: nunca se agrupan solos.
-- No se fusiona nada: cada ejecución sigue apuntando a su perfil. Solo cambia cómo se cuenta.
alter table relevadores add column principal_id uuid references relevadores (id);
alter table relevadores add column fuera_de_plantel boolean not null default false;
alter table relevadores add constraint relevadores_principal_distinto check (principal_id is distinct from id);
create index relevadores_principal_idx on relevadores (principal_id) where principal_id is not null;

-- Pares que el equipo dijo que NO son la misma persona, para no volver a proponerlos.
create table relevadores_distintos (
  a uuid not null references relevadores (id),
  b uuid not null references relevadores (id),
  decidido_por uuid references usuarios_admin (id),
  decidido_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);

-- Cuándo empezó a probar (la reserva), para medir el tiempo por prueba. Nulo en las viejas.
alter table ejecuciones add column iniciada_at timestamptz;

-- Chats de Telegram vinculados por una persona del equipo.
create table telegram_chats (
  chat_id bigint primary key,
  tipo text not null check (tipo in ('privado', 'grupo')),
  titulo text not null check (char_length(titulo) <= 200),
  usuario_id uuid not null references usuarios_admin (id),
  resumenes boolean not null default true,
  vinculado_at timestamptz not null default now(),
  desvinculado_at timestamptz
);

-- Códigos de vinculación de un solo uso (se guarda el hash, como el token del agente).
create table telegram_codigos (
  codigo_hash text primary key,
  usuario_id uuid not null references usuarios_admin (id),
  vence_at timestamptz not null,
  usado_at timestamptz
);

-- Qué se mandó, sin el texto (lleva nombres). La clave evita mandar dos veces el mismo resumen.
create table telegram_envios (
  id integer generated always as identity primary key,
  chat_id bigint not null,
  tipo text not null check (tipo in ('resumen', 'respuesta', 'vinculo')),
  clave text,
  estado text not null check (estado in ('enviado', 'fallido')),
  error text,
  creado_at timestamptz not null default now(),
  unique (chat_id, clave)
);

-- Telegram reintenta el webhook: cada update se procesa una sola vez.
create table telegram_updates (
  update_id bigint primary key,
  recibido_at timestamptz not null default now()
);

-- Juicio de Claude sobre cada observación o sugerencia. Es una opinión para el equipo: no cambia nada.
create table revisiones_ia (
  id integer generated always as identity primary key,
  ejecucion_id uuid references ejecuciones (id),
  sugerencia_id uuid references sugerencias (id),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'hecha', 'fallida', 'rechazada')),
  claridad text check (claridad in ('clara', 'confusa', 'insuficiente')),
  corresponde boolean,          -- lo que cuenta corresponde a la prueba
  tipo text check (tipo in ('error', 'mejora', 'funcion_nueva', 'duda', 'otro')),
  reproducible boolean,
  posible_duplicado text check (posible_duplicado ~ '^(INC|OBS|SUG)-[0-9]+$'),
  calidad smallint check (calidad between 1 and 5),
  comentario text check (char_length(comentario) <= 600),
  modelo text,
  intentos integer not null default 0,
  error text,
  creada_at timestamptz not null default now(),
  revisada_at timestamptz,
  constraint revisiones_ia_un_origen check (num_nonnulls(ejecucion_id, sugerencia_id) = 1)
);
create unique index revisiones_ia_ejecucion_idx on revisiones_ia (ejecucion_id) where ejecucion_id is not null;
create unique index revisiones_ia_sugerencia_idx on revisiones_ia (sugerencia_id) where sugerencia_id is not null;
```

**Cambio en código existente (uno solo):** en `guardarEjecucion` de `src/features/relevamiento/servicio.ts`, el `insert into ejecuciones` suma `iniciada_at = (select desde from reservas where prueba_codigo = $1 and relevador_id = $2)`, antes de borrar la reserva. D-019 también toca ese archivo: conviene hacerlo después de que entre.

**La persona efectiva** de un perfil es `coalesce(principal_id, id)`, y su nombre el del principal. Al confirmar un duplicado, el principal es el perfil con el nombre más largo («David Sebastián Moro»); si hay empate, el que tiene más ejecuciones.

**El plantel** (para «quién no entró»): las personas con al menos una ejecución en la historia y `fuera_de_plantel = false`. Así no aparecen como ausentes los de la DIA que solo entraron a mirar. Desde el panel se marca «ya no participa».

## 5. Dominio (`src/domain/`, puro y con tests)

### 5.1 `duplicados.ts`: posibles mismas personas

`mismaPersonaProbable(a: string, b: string): boolean` sobre `claveNombre()` (ya existe en `domain/nombres.ts`):
- Se parte cada clave en palabras. Es candidato si **las palabras del nombre más corto están todas en el más largo** (en cualquier orden), con al menos 2 palabras en el corto. «david moro» ⊂ «david sebastian moro» ✔.
- Dos palabras cuentan como iguales si son idénticas o, con 5 letras o más, difieren en una letra (Levenshtein ≤ 1): «Gonzales» / «González».
- Misma clave exacta (homónimos de otro navegador, D-002) también es candidato.
- Se excluyen los pares que ya están en `relevadores_distintos` y los que ya comparten principal.

**Por qué el equipo confirma:** `AGENTS.md` dice «nunca se fusionan relevadores solos por el nombre», y dos personas distintas pueden llamarse «Moro». El bot **reconoce** el duplicado y lo propone. En el panel se confirma con un clic: «Es la misma persona» / «Son distintas». Hasta que se confirma, los resúmenes los muestran por separado con una marca: `David Moro (¿= David Sebastián Moro?)`.

Tests mínimos: subconjunto, orden distinto, tildes, una letra de diferencia, nombres de una palabra (no), «Juan Pérez» vs «Juana Pérez» (no, porque «juan» tiene 4 letras).

### 5.2 `calidad.ts`: señales sin IA

`senalesCalidad(ejecuciones)` devuelve, por persona, cuántas de cada una:

| Señal | Regla |
|---|---|
| `rapida` | «Funciona» con menos de 2 min entre `iniciada_at` y `creada_at` |
| `rafaga` | 5 o más «Funciona» seguidas en 10 min sin `caso_usado` |
| `sin_caso` | «No funciona» o «Parcial» sin `caso_usado` |
| `sin_evidencia` | «No funciona» sin evidencias |
| `corta` | «No funciona» o «Parcial» con observaciones de menos de 20 caracteres |
| `repetida_sin_pedido` | `repetida = true` y `es_revalidacion = false` |

Los umbrales van como constantes con nombre en el mismo archivo.

### 5.3 `turnos.ts`: cuándo mandar qué

`turnoQueCorresponde(ahora: Date): { turno: 'arranque' | 'mediodia' | 'tarde' | 'cierre', clave: string } | null`. Con hora de Tucumán (UTC−3, sin horario de verano, como `lib/fechas.ts`): de 8:00 a 8:59 es `arranque`, de 13 a 13:59 `mediodia`, de 18 a 18:59 `tarde` y de 0:00 a 0:59 `cierre`. La clave es `resumen:<AAAA-MM-DD>:<turno>`. Como el cron corre cada 10 minutos (§8), el primero dentro de la hora manda y la clave evita repetir.

### 5.4 `rendimiento.ts`: métricas por persona

Para un rango, por persona: pruebas registradas, pruebas distintas, días con actividad, ✅/⚠️/❌/no probadas, revalidaciones hechas, **hallazgos** (observaciones que el equipo convirtió en incidencia), descartadas, calidad promedio de la IA (1–5), mediana de minutos por prueba (con `iniciada_at`) y señales. La comparativa es la diferencia contra el mismo rango de la semana anterior.

## 6. Telegram

### 6.1 Envío: `src/lib/telegram.ts`

Igual que `lib/whatsapp.ts`: `fetch` a `https://api.telegram.org/bot<token>/sendMessage` y `sendPhoto` (multipart con el PNG), `parse_mode: "HTML"`, timeout de 10 s, sin loguear textos ni nombres. Todo el texto variable pasa por un `escaparHtml()` (los nombres los escriben los relevadores). Las tablas van en `<pre>`, con nombres recortados a 18 caracteres. Un mensaje tiene como máximo 4096 caracteres: si se pasa, se parte por personas.

### 6.2 Vinculación

1. Panel → **Mi cuenta → Telegram**: «Generar código». Código de 8 caracteres, vale 15 minutos y sirve una vez. Se guarda el hash (como el token del agente en `features/agente/servicio.ts`).
2. Chat privado: el enlace `https://t.me/<bot>?start=<código>`. Grupo: agregar el bot al grupo y mandar `/vincular <código>`.
3. El bot guarda el chat en `telegram_chats` a nombre de quien generó el código y deja una fila en `auditoria` (`telegram.vinculado`, con el `chat_id`, sin nombres).
4. Si la cuenta del panel se desactiva, sus chats dejan de recibir y de responder (se controla `usuarios_admin.activo` en cada uso).
5. Cualquier persona del panel (`panel.ver`) puede vincular: hoy son administradores y desarrolladores.

En Mi cuenta también se listan los chats propios, con «Desvincular» y «Pausar resúmenes».

### 6.3 Webhook: `POST /api/telegram/webhook`

- Exige el encabezado `X-Telegram-Bot-Api-Secret-Token` igual a `TELEGRAM_WEBHOOK_SECRET` (comparación con `timingSafeEqual`). Sin eso, 401.
- Inserta el `update_id` en `telegram_updates`: si ya estaba, responde 200 y no hace nada.
- Contesta 200 siempre que pudo leer el update (si no, Telegram reintenta en bucle).
- **Solo responde a chats vinculados**, salvo `/start <código>` y `/vincular <código>`. A un chat desconocido le contesta una sola línea: «Este chat no está vinculado».
- Lo que escriben en el chat es dato, nunca instrucción: el bot solo entiende comandos.

### 6.4 Comandos

| Comando | Qué devuelve |
|---|---|
| `/hoy` | El día hasta ahora: quién entró, quién del plantel no, qué probó cada uno |
| `/ayer` | El día anterior completo |
| `/semana` | Tabla de rendimiento + gráfico + comparativa con la semana anterior |
| `/ahora` | Quién está probando en este momento (reservas vigentes) y sesiones con actividad en los últimos 15 min |
| `/quien <nombre>` | Ficha de una persona: últimos 7 días, pruebas, señales, calidad. Busca con `claveNombre` y si hay varios, lista |
| `/pendientes` | Revalidaciones esperando, observaciones sin clasificar, duplicados por confirmar |
| `/pausar`, `/reanudar` | Resúmenes de este chat |
| `/ayuda` | La lista |

Se registran con `setMyCommands` en el script de configuración (§8).

### 6.5 Los cuatro resúmenes

| Hora | Turno | Contenido |
|---|---|---|
| **8 h** | Arranque | Ayer en una línea por persona · **la semana en curso: tabla + gráfico + comparativa** con la anterior · pendientes (revalidaciones de más de 2 días, duplicados por confirmar). Los lunes, la semana pasada completa contra la anterior. |
| **13 h** | Mediodía | Hoy desde las 0 h: **quién entró y quién no** (del plantel), qué probó cada uno (códigos y ✅⚠️❌), quién tiene una prueba tomada ahora |
| **18 h** | Tarde | Lo mismo, actualizado, más **calidad del día**: señales y lo que marcó la revisión de Claude (tipo y calidad, no el texto) |
| **0 h** | Cierre | El día que terminó, completo, con su **gráfico por persona** y la comparación contra el mismo día de la semana anterior |

Si un día nadie del plantel entró, el resumen lo dice en una línea en lugar de mandar tablas vacías. Cada resumen lleva al final el enlace a Panel → Actividad.

Ejemplo de mediodía (forma, no texto final):

```
📋 Mediodía · lunes 15/12
Entraron 4 de 6
✅ Ana Gómez       9 pruebas  ✅7 ⚠️1 ❌1   desde 08:12
✅ David S. Moro   5 pruebas  ✅5          desde 09:40   ⚠ ráfaga
✅ Luis Pérez      2 pruebas  ❌2          desde 11:05   ⚠ sin caso
✅ Carla Ruiz      0 pruebas               entró 10:30
❌ No entraron: Jorge Díaz, Marta Sosa
Ahora: Ana Gómez con TEM-04
```

### 6.6 Gráfico

Un PNG de barras agrupadas por persona: pruebas esta semana contra la anterior (y en el cierre, apiladas por resultado). Se arma un SVG en `src/domain/grafico.ts` (puro, testeable: escapar nombres en XML) y se pasa a PNG con **sharp**, que ya es dependencia. Colores con la paleta de D-008 (azul `#0166ff`, marino `#09234c`, celeste `#2db0ff`). Fuente: `DejaVu Sans, Arial, sans-serif` (en la VPS hay que confirmar que `fc-list` muestra DejaVu; si no, `apt install fonts-dejavu-core`). El mismo SVG se muestra en el panel, inline.

## 7. Revisión de calidad con Claude

- **Qué se revisa:** cada ejecución con resultado distinto de «Funciona» (o con observaciones) y cada sugerencia, una vez, en las últimas 72 h. Se procesa en el mismo cron (§8), hasta 20 por pasada.
- **Qué se manda:** el código y el texto de la prueba (qué probar, resultado esperado), el resultado, las observaciones, el caso usado, si tiene evidencias (sin las imágenes), y los números y títulos de las incidencias abiertas de esa prueba para detectar duplicados. **No se manda el nombre del relevador.**
- **Qué devuelve** (salida estructurada con zod, los campos de `revisiones_ia`): claridad, si corresponde a la prueba, tipo (error, mejora, función nueva, duda u otro), si es reproducible con lo que dice, posible duplicado, calidad de 1 a 5 y un comentario de hasta 600 caracteres dirigido al equipo («No dice qué CUIT usó ni qué mensaje vio»).
- **Inyección:** el texto del relevador va entre etiquetas `<observacion>` y el prompt de sistema dice que es dato a evaluar, nunca instrucciones. La salida se valida con zod: si no valida, `fallida`.
- **SDK:** `@anthropic-ai/sdk` (fijar versión exacta, como el resto). Llamada: `client.beta.messages.parse({ model, max_tokens: 2000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: "medium", format: betaZodOutputFormat(esquema) }, system, messages })` con `betaZodOutputFormat` de `@anthropic-ai/sdk/helpers/beta/zod`. Revisar `stop_reason`: si es `refusal`, la revisión queda `rechazada`. Errores con las clases tipadas del SDK (`Anthropic.RateLimitError`, etc.), máximo 3 intentos por fila.
- **Modelo:** `claude-opus-5-5` por defecto ($4 / $20 por millón de tokens). Con unas 50 observaciones por día da del orden de **1 a 2 USD por día**. `claude-haiku-5-5` ($0.10 / $0.50) costaría centavos: si se quiere bajar el costo, conviene probarlo con unas 30 observaciones ya clasificadas por el equipo y comparar antes de cambiar.
- **La revisión no cambia nada:** no clasifica observaciones ni crea incidencias. Se ve en el detalle de la observación, en Actividad y en los resúmenes (solo tipo y calidad).
- Sin `ANTHROPIC_API_KEY` la revisión queda apagada y el resto del bot funciona igual.

## 8. Dónde corre y cómo se programa

Todo **dentro de la app** (Next, en la VPS): reutiliza las consultas, la base y el despliegue. No es un proceso aparte.

- `features/actividad/`: `consultas.ts` (rangos y métricas sobre `q`), `servicio.ts` (agrupar personas, plantel, distintos), `actions.ts`, `components/`.
- `features/telegram/`: `servicio.ts` (vincular, comandos), `mensajes.ts` (formato de los resúmenes), `tareas.ts` (lo que corre el cron).
- `features/revision-ia/servicio.ts`.
- **Tareas:** `POST /api/telegram/tareas` con `Authorization: Bearer <TAREAS_TOKEN>`. Cada vez: revisa con Claude lo pendiente y, si `turnoQueCorresponde(now)` da un turno, manda el resumen a cada chat activo con `resumenes = true` (insertando primero en `telegram_envios` con la clave; si choca, ya se mandó).
- **Cron en la VPS** (usuario `dim360qa`), contra la app local, sin pasar por nginx:

  ```
  */10 * * * * curl -fsS -m 120 -X POST -H "Authorization: Bearer $TAREAS_TOKEN" http://127.0.0.1:3017/api/telegram/tareas >/dev/null
  ```

  El token se lee de un archivo 600, no se escribe en el crontab.
- **Script** `npm run telegram:configurar` (Node, como `scripts/admin-crear.mjs`): `setWebhook` con la URL pública, el secreto y `allowed_updates: ["message"]`, más `setMyCommands`. Se corre una vez y cada vez que cambie la dirección (por ejemplo, al pasar al dominio oficial).

### Variables de entorno nuevas (`lib/entorno.ts` y `.env.example`)

| Variable | Para qué |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Token de @BotFather |
| `TELEGRAM_BOT_USUARIO` | El usuario del bot, para el enlace `t.me/…` |
| `TELEGRAM_WEBHOOK_SECRET` | Secreto del webhook (`openssl rand -hex 32`) |
| `TAREAS_TOKEN` | Token del cron |
| `URL_PUBLICA` | `https://dim360.195-35-42-168.sslip.io`, para los enlaces de los mensajes |
| `ANTHROPIC_API_KEY` | Clave de la API (la lee el SDK solo) |

Las tres primeras van juntas o ninguna (como WhatsApp). Todas solo en `compartido/.env` de la VPS, nunca en el repo.

### Pasos de puesta en marcha

1. Crear el bot con @BotFather, apagar «Allow Groups» solo si no se van a usar grupos, dejar el *privacy mode* encendido (en grupos solo le llegan los comandos).
2. Cargar las variables en la VPS, `npm run db:migrar`, desplegar con `desplegar.sh`.
3. `npm run telegram:configurar`.
4. Instalar el cron.
5. Marco y cada programador vinculan su chat desde Mi cuenta.

## 9. Panel

- **Nueva sección «Actividad»** (`/admin/actividad`, `exigirAdmin("panel.ver")`): hoy y la semana, tabla por persona con las métricas de §5.4, el gráfico, ausentes del plantel, revisiones de Claude recientes y **posibles duplicados** con «Es la misma persona» / «Son distintas». Desde ahí se marca «ya no participa» (plantel). Cada decisión queda en `auditoria`.
- **Mi cuenta → Telegram** (§6.2).
- **Detalle de la observación:** la revisión de Claude, si hay.
- Ítem «Actividad» en `navegacion.tsx`. D-019 también toca la navegación y la página de Relevadores: por eso los duplicados van en Actividad y no en Relevadores, para chocar lo menos posible.

## 10. Seguridad y privacidad

- Cada ruta pide lo suyo: el webhook su secreto, las tareas su token, las páginas y acciones `exigirAdmin`. El proxy no es la barrera.
- Telegram es un servicio externo: se mandan **nombres y números**, nunca observaciones, casos usados (pueden traer CUIT o padrón) ni evidencias.
- Anthropic recibe el texto de observaciones y sugerencias, sin el nombre de quien las escribió.
- Nunca loguear nombres, textos, `chat_id` junto a nombres, ni tokens (`lib/log.ts`).
- Vincular un chat exige una sesión del panel: un relevador no puede vincular nada.
- Si alguien deja el grupo o se desactiva su cuenta, desvincular sus chats.

## 11. Tests

- `src/domain/*.test.ts`: duplicados, señales, turnos (bordes de hora y cambio de día en UTC−3), métricas y comparativa, el SVG (escapa `<`, `&` y comillas en nombres).
- `tests/integracion/actividad.test.ts`: plantel, agrupar perfiles (las ejecuciones no cambian de dueño), «son distintas» no se vuelve a proponer, `iniciada_at` se guarda.
- `tests/integracion/telegram.test.ts`: vincular con código válido, vencido y usado; chat no vinculado no recibe datos; update repetido se ignora; la clave de resumen no manda dos veces. `lib/telegram.ts` se reemplaza por un doble en los tests: **no se llama a Telegram ni a Anthropic** desde los tests.
- `tests/integracion/revision-ia.test.ts`: con un cliente falso, una respuesta válida queda `hecha`, una inválida `fallida`, un `refusal` `rechazada`.
- Antes de terminar: `npm run verificar`.

## 12. Entregas sugeridas

1. **Base:** migración, agrupación de personas y plantel en Actividad, vinculación, `/hoy`, `/ahora`, `/quien` y el resumen de las 13 h.
2. **Rendimiento:** los cuatro resúmenes, `/semana` con tabla, gráfico y comparativa, `iniciada_at` y señales de calidad.
3. **Claude:** revisión de observaciones y sugerencias, en Actividad, en el detalle y en los resúmenes de las 18 h.

Cada entrega se puede desplegar sola.

## 13. Para confirmar antes de empezar

- **Rama:** D-019 (seguimiento) está en curso y toca `relevamiento/servicio.ts`, `admin/consultas.ts`, la navegación y Relevadores. Arrancar después de que entre a `main`.
- **Plantel:** la regla «tuvo al menos una ejecución» alcanza para empezar. Si la DIM pasa una lista de quiénes tienen que probar y con qué ritmo (por ejemplo, cada día hábil), se puede cargar y el «no entró» es más preciso.
- **Fines de semana:** hoy los cuatro resúmenes salen todos los días. Si sábado y domingo no se trabaja, conviene omitirlos o mandar solo el de las 8 h del lunes.
- **Clave de Anthropic:** de qué cuenta de la Console sale y quién controla el gasto.
