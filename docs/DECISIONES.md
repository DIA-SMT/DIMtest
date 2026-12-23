# Decisiones

Registro de por qué el sistema es como es. **Las más nuevas van arriba.** Nunca se borra una entrada: si cambia, se escribe otra que la reemplaza y se la cita.

---

## D-030 · La sesión del panel no se cierra sola (excepción al estándar 03)

**Fecha:** 2026-12-23 · **Pidió:** DIA · **Reemplaza:** D-020 (12 horas desde el ingreso)

**Contexto.** Con las 12 horas de D-020, el equipo tenía que volver a ingresar todos los días.

**Decisión.** La sesión del panel no tiene un máximo desde el ingreso. Se renueva con el uso y solo vence después de 400 días sin entrar, que es lo máximo que los navegadores guardan una cookie. Se termina con «Cerrar sesión», al cambiar la contraseña o al desactivar a la persona (`sesion_version`). El límite de intentos y la sesión de los relevadores (30 días, D-002) no cambian.

**Consecuencias.** Quien use una computadora donde alguien dejó el panel abierto entra con esa cuenta. En una compartida hay que usar «Cerrar sesión»; si se pierde un equipo, cambiar la contraseña o desactivar a la persona corta el acceso.

---

## D-029 · El equipo puede pasar el seguimiento de un relevador a otro

**Fecha:** 2026-12-22 · **Pidió:** DIM (Karina Rubio, por el grupo de implementación)

**Contexto.** Karina Rubio sigue las observaciones de Ruben Arevalo. Lo que hay que volver a probar ya se podía pasar (D-023), pero el Seguimiento solo mostraba en «Los míos» lo que cada persona abrió, probó o escribió.

**Decisión.**
- Desde Panel → Relevadores, «Pasar su seguimiento a…» elige quién hace el seguimiento de esa persona. Lo hace el equipo, con el permiso de gestionar usuarios, y queda en la auditoría.
- Quien lo recibe ve en «Los míos» las observaciones, incidencias y sugerencias de la otra persona, con los avisos de novedades. Su página de Seguimiento dice de quién es lo que recibió.
- No es una unificación (D-022): son dos personas. La autoría no cambia, quien lo pasó sigue viendo lo suyo y «Devolverle su seguimiento» lo deshace.
- No toca lo que hay que volver a probar (D-021, D-023) ni los adjuntos de las sugerencias (D-028).

**Consecuencias.** Migración `20261222120000_pasar_seguimiento.sql`: tres columnas en `relevadores` (`seguimiento_lo_hace`, cuándo y quién). La regla vive en `LO_SIGUE` (`src/features/relevamiento/persona.ts`) y se usa solo para decidir qué es «mío» en Seguimiento.

---

## D-028 · Adjuntos en las sugerencias

**Fecha:** 2026-12-21 · **Pidió:** DIM (por el grupo de implementación)

**Contexto.** Para explicar una idea, a veces hace falta mostrar una pantalla. Las pruebas ya aceptaban evidencias, pero las sugerencias solo tenían texto.

**Decisión.**
- Al proponer una sugerencia se pueden adjuntar hasta 5 archivos de 8 MB (JPG, PNG, WebP o PDF), con los mismos límites y validaciones que las evidencias de una prueba.
- Se guardan en la misma tabla `evidencias`, con una columna nueva `sugerencia_id`. Cada archivo es de una sola cosa: una ejecución, una incidencia o una sugerencia.
- Los ve el equipo (Panel → Sugerencias) y quien la propuso (Portal → Sugerencias), por `/evidencias/<id>`. Las sugerencias no se comparten entre relevadores, así que sus adjuntos tampoco.
- En Recientes se cuentan los adjuntos de cada sugerencia.

**Consecuencias.** Migración `20261221120000_adjuntos_sugerencias.sql`: agrega la columna y cambia la regla de origen por una que incluye las sugerencias (primero agrega la nueva, después borra la vieja).

---

## D-027 · Buscador en todo el sistema

**Fecha:** 2026-12-18 · **Pidió:** DIA

**Contexto.** Para encontrar una incidencia, un caso o lo que escribió alguien había que saber en qué sección buscar. Cada sección tenía su propio filtro de texto.

**Decisión.**
- Nueva página **Buscar** (`/admin/buscar`). Se llega:
  - con la lupa de la barra del panel;
  - con **Ctrl+K** (Cmd+K en Mac);
  - con **/** cuando no se está escribiendo en un campo.
- Busca a la vez en:
  - **pruebas** del catálogo;
  - **incidencias**: descripción, lo observado, la solución, quién la reportó y el responsable;
  - **observaciones**: texto, caso usado y relevador;
  - **relevadores**: una persona por resultado, buscada por los nombres de todos sus perfiles (D-022);
  - **sugerencias**;
  - **mensajes de Seguimiento**.
- Qué se puede escribir:
  - **Palabras:** sin importar tildes ni mayúsculas. Tienen que aparecer todas.
  - **Números:** `INC-34`, `inc 34`, `OBS-12`, `SUG-3`. Un número suelto (`34`, `#34`) se busca en los tres tipos.
  - **Códigos de prueba:** `PAD-01`, `pad 1`. Traen la prueba con sus incidencias y observaciones; si además hay palabras, solo lo de esa prueba que las tenga.
- Si lo buscado es un solo código que existe (`INC-34`, `PAD-01`), lleva directo a su página.
- Cada grupo muestra hasta 8 resultados con el total y «Ver los N», hasta 100. Lo encontrado aparece resaltado en el texto.
- Solo lee: no agrega tablas ni índices. Con el volumen actual (cientos de filas) alcanza sin índices de texto.

**Consecuencias.** La lógica de interpretar lo escrito está en `src/domain/busqueda.ts`, con tests; la consulta, en `src/features/admin/busqueda.ts`. Si el volumen crece mucho, se evalúa `pg_trgm`.

---

## D-026 · «Recientes»: lo último que hicieron los relevadores, en detalle

**Fecha:** 2026-12-18 · **Pidió:** DIA

**Contexto.** El tablero muestra una «Actividad reciente» corta, de pocas líneas y sin detalle. El equipo quiere ver qué hizo cada relevador sin recorrer observaciones, incidencias, Seguimiento y sugerencias por separado.

**Decisión.**
- Nueva sección **Recientes** en el panel, después de Tablero. Muestra lo más nuevo primero, agrupado por día, con 40 ítems por página.
- Junta lo que hacen los relevadores en el portal:
  - **pruebas**, con el resultado, la observación completa, el caso usado, la prioridad sugerida y la cantidad de adjuntos; marca si fue una revalidación o una prueba repetida;
  - **mensajes en Seguimiento**, con el texto y el expediente;
  - **sugerencias**, con el título, el tipo y el detalle;
  - **pruebas que le pasaron a otro relevador** (D-023);
  - **ingresos al portal**: por defecto no se muestran, porque son muchos y dicen poco; se ven eligiéndolos en el filtro.
- Cada ítem lleva al lugar del panel donde se gestiona. Arriba aparece **«Probando ahora»**, con las pruebas que alguien tiene abiertas.
- Filtros por relevador (reconoce a la persona por todos sus perfiles, D-022) y por tipo.
- El nombre es el que quedó registrado, como en el resto del panel.
- Solo lee lo que ya está registrado: no agrega tablas ni guarda nada nuevo. «Ver su portal» (D-025) no aparece porque no se registra como actividad de relevador.

**Consecuencias.** La consulta vive en `src/features/admin/recientes.ts`. Una actividad nueva del portal que valga la pena seguir se suma ahí.

---

## D-025 · El equipo puede ver el portal como cada relevador, solo para mirar

**Fecha:** 2026-12-17 · **Pidió:** DIA

**Contexto.** El panel muestra los datos del equipo, pero no lo que ve cada relevador en su portal: lo que tiene para volver a probar, su Seguimiento y sus avisos. Para detectar algo que se escape, el equipo necesita mirar con los ojos de esa persona, sin entrar con su tarjeta (eso crea una sesión y cuenta como un ingreso).

**Decisión.**
- En Relevadores, cada persona tiene **«Ver su portal»**. Abre el portal tal como lo ve esa persona, con un aviso fijo arriba: «Estás viendo el portal como …: es solo para mirar».
- **No se registra nada:**
  - no se crea sesión de relevador ni cambia su último ingreso, así que no aparece en los informes ni en las métricas;
  - abrir un expediente no lo marca como leído;
  - los botones se ven igual que para la persona, pero no guardan nada: tomar o guardar una prueba, pasarla a otro, escribir en Seguimiento y proponer una sugerencia.
- La vista vale solo con la sesión del panel de quien la abrió, y dura como máximo 2 horas. «Volver al panel» la termina, y salir del panel también.
- Queda en la auditoría quién miró a quién (`relevador.ver_como`), que es un registro de seguridad y no un informe.

**Consecuencias.** Cookie propia (`dim360-vista`, audiencia `dim360:vista`) con el relevador y el usuario del panel. Las páginas del portal piden `relevadorParaMirar()`. Las acciones siguen pidiendo `exigirRelevador()`, que rechaza la vista. Una acción nueva del portal que lea la sesión con `leerRelevador()` tiene que rechazar primero la vista (`leerVista()`).

---

## D-024 · El ingreso muestra una tarjeta por relevador y «Soy nuevo/a»

**Fecha:** 2026-12-17 · **Pidió:** DIA · **Cambia:** D-002 y D-012 (ingreso con nombre)

**Contexto.** Cada vez que alguien entraba desde otro navegador escribía su nombre de nuevo, y una variante («Juan Pablo», «Juan Pablol») creaba otro perfil. El «¿Sos vos?» de D-022 ayuda, pero no evita los errores de tipeo.

**Decisión.**
- El ingreso muestra una **tarjeta por persona** (los perfiles unificados no aparecen aparte), con nombre y apellido completos, ordenadas por nombre y a la vista apenas se abre el ingreso (sin buscador). Primero van las que ya entraron desde ese navegador.
- La persona toca su tarjeta y confirma: «¿Sos …? Lo que registres va a quedar a tu nombre».
- Quien entra por primera vez toca **«Soy nuevo/a»** y escribe su nombre y apellido. Pasa por el mismo control que antes: si el nombre es igual o parecido al de alguien, se le pregunta «¿Sos vos?». Desde ahí tiene su tarjeta.
- Ya no hace falta haber entrado antes desde ese navegador para elegir un nombre de la lista. No cambia la seguridad: un nombre declarado nunca fue una identidad verificada (D-002), y antes también se podía escribir cualquier nombre.

**Consecuencias.** La lista de nombres de quienes participan queda a la vista de quien abra la dirección del relevamiento. La DIA lo aceptó para que la DIM entre más rápido y sin inventar nombres. Un perfil que el equipo borra o unifica deja de aparecer en el ingreso.

---

## D-023 · Quien tiene que volver a probar una corrección se la puede pasar a otro relevador

**Fecha:** 2026-12-17 · **Pidió:** DIA · **Amplía:** D-021

**Contexto.** Desde D-021, una prueba corregida le aparece para volver a probar solo a quien la probó. Quien la probó puede no tener tiempo, o saber que otra persona del equipo la conoce mejor.

**Decisión.**
- En la página de la prueba, quien la tiene para volver a probar ve **«¿Que la pruebe otra persona?»** y elige a otro relevador de la lista (una fila por persona, D-022).
- Desde ese momento los pedidos pendientes de esa prueba son de esa persona. Le aparecen en su inicio con «Te la pasó …» y dejan de aparecerle a quien se los pasó, y también a los demás que la habían probado. Esa persona los puede responder o volver a pasar.
- Queda en el historial de la incidencia («Le pasó la nueva validación a otro relevador»). En el panel se ve a quién le toca y quién se la pasó.
- Un pedido abierto a todos (D-021) no se pasa: ya lo puede tomar cualquiera.
- El equipo sigue pudiendo abrirlo a todos.

**Consecuencias.** Migración `revalidaciones.asignada_a`, `asignada_por` y `asignada_at`. Si se borra el perfil al que se la pasaron, vuelve a quienes la probaron. La regla sigue viviendo en `src/features/relevamiento/quien-revalida.ts` (`PARA` y `PASABLE`).

---

## D-022 · Relevadores repetidos: «¿Sos vos?» ante un nombre parecido y unificación desde el panel

**Fecha:** 2026-12-17 · **Pidió:** DIA · **Amplía:** D-002 y D-012

**Contexto.** El nombre se recuerda por navegador. Cuando alguien entra desde otro navegador o borró las cookies, lo vuelve a escribir. Si lo escribe igual, el sistema pregunta «¿Sos vos?». Si lo escribe distinto (con o sin segundo nombre), se creaba otro perfil sin preguntar. En producción había dos casos: David Moro y David Sebastian Moro, y Gabriel Trevisan y Gabriel Alejandro Trevisan.

**Decisión.**
- **Al ingresar:** si nadie se llama exactamente así, pero hay un nombre parecido, también se pregunta «¿Sos vos?». Parecido es el mismo primer nombre y, además, el mismo último apellido o todas las palabras del nombre más corto dentro del más largo (`nombresParecidos`). La persona elige su nombre o ingresa como alguien nuevo.
- **En el panel (Relevadores):** el equipo puede indicar «Es la misma persona que…». El perfil elegido sigue siendo el principal, y su nombre es el que se ve.
  - El otro queda unificado: no se reescribe nada de lo que registró, porque ejecuciones y mensajes son solo inserción y conservan el nombre de entonces.
  - Las consultas reconocen a la persona por cualquiera de sus perfiles: «los míos» en Seguimiento, sus sugerencias, lo que le toca volver a probar (D-021) y los filtros del panel.
  - Quien ingresa con el perfil unificado entra como la persona principal.
  - Se puede **separar** después. Unificar y separar quedan en la auditoría.
- Sigue valiendo que el sistema **nunca une perfiles solo**: lo decide una persona del equipo con el permiso de gestionar usuarios.

**Consecuencias.** La regla vive en `src/features/relevamiento/persona.ts` (`DE_LA_PERSONA`, `PRINCIPAL`). Una consulta nueva que compare `relevador_id` con el relevador de la sesión tiene que usarla.

---

## D-021 · Vuelve a probar una corrección quien la probó antes

**Fecha:** 2026-12-17 · **Pidió:** DIA

**Contexto.** Cuando el equipo marcaba una incidencia como corregida, el pedido de volver a probarla le aparecía a todos los relevadores, más abajo del avance general, y lo podía tomar cualquiera. Quien la había probado (por ejemplo, Milagros Díaz con OTR-01 e INC-0036) conoce el caso y es quien mejor puede confirmar si ahora funciona.

**Decisión.**
- Un pedido de revalidación le toca a **quienes probaron esa incidencia**: quien hizo la observación que la originó, quienes hicieron las observaciones vinculadas y quienes ya la volvieron a probar. Solo esas personas la ven en «Para volver a probar» y en el contador de la barra, y solo ellas la pueden tomar y guardar.
- En el inicio del portal, lo que le toca va **arriba de todo**, en una tarjeta propia. Se vuelve a probar con el mismo formulario de la primera vez: resultado, observación, caso usado y adjuntos.
- Los demás ven la prueba como realizada, con «La vuelve a probar Milagros Díaz». Si intentan tomarla, se les explica y no se reserva.
- Si nadie la había probado (la cargó el equipo), la puede volver a probar cualquiera.
- Si esa persona no está, el equipo toca **«Abrir a todos los relevadores»** en la incidencia. Queda en el historial y desde ahí la puede tomar cualquiera.

**Consecuencias.** Si una prueba tiene dos incidencias corregidas de personas distintas, cada una responde la suya: la prueba sigue para volver a probar hasta que responden las dos. La regla está en `src/features/relevamiento/quien-revalida.ts` y la usan el portal, el seguimiento y el panel.

---

## D-020 · La sesión del panel dura 12 horas (excepción al estándar 03)

**Fecha:** 2026-12-16 · **Pidió:** DIA · **Cambia:** D-003 (60 minutos sin actividad y 10 horas como máximo)

**Contexto.** El equipo trabaja con el panel abierto toda la jornada, entre reuniones y otras tareas. Con el corte a los 60 minutos sin actividad tenía que volver a ingresar varias veces por día.

**Decisión.** La sesión del panel dura 12 horas desde el ingreso, sin corte por inactividad. Lo demás de D-003 sigue igual: `sesion_version` cierra las sesiones al cambiar la contraseña o desactivar a alguien, y se mantiene el límite de intentos. La sesión de los relevadores no cambia (30 días, D-002).

**Consecuencias.** Una computadora que queda abierta con el panel sigue con acceso hasta 12 horas. Para eso está «Cerrar sesión», y desactivar a la persona corta su sesión enseguida.

---

## D-019 · Seguimiento con la DIM: cada observación y cada sugerencia es un expediente

**Fecha:** 2026-12-15 · **Pidió:** DIA · **Cambia:** D-017 (la respuesta única y «no ve las de los demás»)

**Contexto.** La DIM marca en amarillo o en rojo lo que no anda y sugiere lo que falta, pero no veía qué pasaba después: la observación entraba al panel y solo volvía como «para volver a probar». Las sugerencias tenían una sola respuesta, que se pisaba. Se pidió que cada cosa funcione como un ticket, un pequeño expediente donde quede qué planteó la DIM, qué contestó el equipo, qué se corrigió y qué se volvió a probar.

**Decisión.**
- **Expediente**: una observación «No funciona» o «Funciona parcialmente» (`OBS-0012`) mientras el equipo no la toma como error; cuando la toma, el expediente pasa a ser la incidencia (`INC-0003`) y se lleva los mensajes. Cada sugerencia es uno (`SUG-0007`). Las verdes y las «No probada» no abren expediente, y volver a probar algo corregido se cuenta dentro de la incidencia. Las incidencias que carga el equipo sin una observación detrás son internas.
- **Portal → Seguimiento**: cada expediente con su línea de tiempo (la observación, «La tomamos como un error para corregir», los estados con nombres para la DIM, qué se corrigió, quién la volvió a probar) y un formulario para escribirle al equipo. «Los míos» son los que abrió, los que volvió a probar y en los que escribió; «Todos» muestra los de toda la DIM, para sumarse («a mí también me pasa»). Lo que el equipo hizo y todavía no abrió se cuenta en la barra y en el inicio.
- **Panel**: la tarjeta «Seguimiento con la DIM» en la observación y en la incidencia muestra exactamente lo que ve la DIM y permite responderle. Lo interno (comentarios, prioridad, responsable, agente) sigue en el historial y nunca sale del panel. La sección **Seguimiento** se suma a la barra, al lado de Sugerencias (que sigue igual): junta lo que espera respuesta. Su contador son los expedientes donde un relevador escribió último; el de Sugerencias, las nuevas.
- **Sugerencias**: cada cambio de estado va a `sugerencia_eventos` y cada respuesta es un mensaje nuevo; nada se pisa. La columna `respuesta` guarda el último mensaje del equipo. Descartar exige explicar por qué una vez, al pasar a «Descartada».
- **Se reabre sola**: si una incidencia corregida se vuelve a probar con «No funciona» o «Funciona parcialmente», pasa a «Reabierta» con un evento de «DIM360 (automático)». «No probada» la deja como estaba. Cerrar sigue siendo del equipo (D-004); si la nueva prueba funcionó, la DIM ve «Ya funciona: falta que el equipo la cierre».
- `mensajes_seguimiento` y `sugerencia_eventos` son solo inserción. `seguimiento_vistos` guarda hasta cuándo vio cada relevador cada expediente. A lo sumo 20 mensajes por hora por relevador. Un relevador con mensajes no se borra.

**Consecuencias.** Lo que el equipo escribe en «Responder a la DIM» lo leen todos los relevadores: va sin jerga, enlaces ni nombres de archivo. La primera vez que un relevador entre, lo que el equipo ya hizo en sus expedientes le aparece como novedad. No se borra nada de la base para «quedarse con lo amarillo y lo rojo»: el Seguimiento ya muestra solo eso, y el avance hacia el 100 % necesita los verdes.

---

## D-018 · La app pasa a la VPS de la Dirección; la base sigue en Supabase

**Fecha:** 2026-11-25 · **Pidió:** DIA

**Contexto.** Los proyectos de la Dirección se están mudando de Vercel (plan gratuito: si la cuenta se da de baja, caen todos juntos) a la VPS propia, con la guía «Migrar proyectos a la VPS».

**Decisión.**
- La app corre en la VPS como los demás proyectos: usuario `dim360qa`, `/srv/dim360-qa`, pm2 en `127.0.0.1:3017`, nginx con certificado en `dim360.195-35-42-168.sslip.io` hasta tener el dominio oficial. Procedimiento en [DESPLIEGUE-VPS.md](DESPLIEGUE-VPS.md).
- **Por ahora solo la app**: la base y el bucket de evidencias siguen en Supabase, para mudarla rápido y sin cortar el relevamiento. La VPS usa el pooler de sesión.
- **Vercel se dio de baja**: la VPS es la única. La dirección vieja (`dim-test.vercel.app`) ya no existe, y el agente apunta a la nueva (`PANEL_URL`).

**Consecuencias.** Al cambiar de dirección se cierran las sesiones y cada navegador olvida su lista de nombres: los relevadores eligen su perfil en «¿Sos vos?». Mergear a `main` ya no despliega solo: hay que correr `desplegar.sh` en la VPS. Falta, más adelante: mover la base y las evidencias a la VPS (con respaldo diario) y el dominio oficial.

---

## D-017 · Sugerencias de los relevadores

**Fecha:** 2026-11-20 · **Pidió:** DIA

**Contexto.** Los relevadores usan DIM360 todos los días y ven lo que le falta, pero el checklist solo recoge si cada función del PDF anda o no. Una función que no existe no tenía dónde anotarse.

**Decisión.**
- **Portal → Sugerencias** (en la barra y al final del inicio): el relevador elige si es una función nueva, una mejora u otra idea, el módulo (o «General»), un título y el detalle. Ve las suyas con el estado y la respuesta del equipo. No ve las de los demás.
- **Panel → Sugerencias** (todo el equipo; responden quienes pueden clasificar observaciones): estados nueva, en evaluación, planificada, hecha y descartada, con una respuesta que el relevador lee en el portal. Descartar exige explicar por qué. Las nuevas se cuentan en la barra y en el tablero.
- No es una incidencia: no cambia el resultado de ninguna prueba ni entra en el avance hacia el 100 %. Si una sugerencia resulta ser un error, se carga como incidencia.
- La tabla `sugerencias` se actualiza (estado y respuesta); cada respuesta queda en `auditoria`. Un relevador con sugerencias no se borra. A lo sumo 10 por hora por persona.

---

## D-016 · El agente trabaja en una sola rama, `agente`, y no mergea

**Fecha:** 2026-11-20 · **Pidió:** DIA · **Cambia:** D-015 («Mergea y publica solo»)

**Contexto.** El agente abría una rama `agente/inc-<número>` y un PR por incidencia: en dos días dejó 16 ramas y 14 PR abiertos en los repos de DIM360. El equipo trabaja distinto: cada persona tiene su rama (`lucas`, `matias`…), le trae `main` con un merge y abre un PR con su nombre que se mergea de vez en cuando.

**Decisión.**
- **Una rama por repo:** `agente`. Un commit por incidencia (`INC-<número>: …`) y un solo PR abierto, «Agente», con un comentario por incidencia que dice si está publicada en test.
- **No mergea nunca** (tampoco lo tiene permitido): el PR «Agente» lo revisa y mergea el equipo, con merge commit, como los demás.
- **Publica en test desde su rama**, con las mismas reglas que antes. No publica un archivo si en su rama tiene cambios de otra incidencia que todavía no está en test.
- Las 14 correcciones que estaban en PR sueltos se juntaron en la rama `agente` y esos PR se cerraron apuntando al nuevo.

**Consecuencias.**
- Lo que el agente publica está en test antes que en `main`: si alguien despliega un archivo desde `main` o desde su rama, puede pisar una corrección del agente hasta que se mergee el PR «Agente». El agente tampoco despliega desde `main` un archivo con correcciones suyas ya publicadas (paso 9).
- Si el equipo no quiere una corrección, se revierte su commit en la rama `agente`.
- **El PR «Agente» se mergea con merge commit, nunca con squash.** Con squash, los commits de la rama no quedan en `main`: el agente los sigue viendo como correcciones sin publicar y deja de publicar los archivos que tocan. Si pasa, una persona vuelve la rama `agente` a `main`, en GitHub y en la máquina del agente.
- Las reglas de permisos niegan subir a `main`, forzar y borrar ramas también con `git -C <repo>`, que es como trabaja el agente. `main` sigue sin protección en DIM360: esas reglas y estas instrucciones son la única barrera.

---

## D-015 · Agente Claude: corrige incidencias de DIM360 y publica en test

**Fecha:** 2026-11-17 · **Pidió:** DIA

**Contexto.** El equipo quiere que las incidencias se corrijan solas, con cuidado y avisando a las personas. DIM360 no está en producción: lo que se corrige se publica en el **servidor de test** de la red municipal, el mismo que usan los relevadores. Ese servidor y sus bases solo se alcanzan desde la red interna.

**Decisión.**
- **Dónde corre:** en una máquina de la red municipal, con Claude Code y la cuenta **Team** de la Dirección (no la API: no hay costo por uso, descuenta de los límites del plan). Se conecta a este panel solo hacia afuera; el protocolo está en `docs/AGENTE.md`.
- **Qué toma:** solo **incidencias**, nunca observaciones sueltas. Se le pide desde la incidencia o, si se activa, sola al crearla con las prioridades elegidas (P2 y P3 al principio). Una sola a la vez por incidencia.
- **Avisa siempre:** al empezar, al publicar y cuando necesita a alguien, por **WhatsApp**: al responsable de la incidencia y a quienes se anotaron en «Mi cuenta». Los avisos se guardan antes de enviarse (`notificaciones`).
- **Mergea y publica solo** si «publicar» está encendido y pasan las verificaciones del repositorio. Al publicar, la incidencia pasa a «Corregida» por el ciclo de siempre (D-004) y se pide la revalidación: la DIM vuelve a probar.
- **No toca datos** de la base de test sin el OK de una persona: deja el script preparado (`requiere_ok`).
- **Se puede frenar:** interruptor general (arranca apagado), «publicar» aparte, cancelar un pedido (el agente se entera en su próxima señal). Sin señales por 45 minutos, el trabajo vence y se avisa.
- **Cuenta propia en el historial:** «Claude (agente)», que no puede ingresar al panel ni ser responsable. Su token se guarda como hash y se muestra una sola vez.

**Consecuencias.** Los primeros trabajos se monitorean para ver si ayuda o entorpece. El agente necesita en DIM360 verificaciones automáticas (CI) y protección de `main` para que «solo si pasan las verificaciones» sea real; hoy no las tiene. Lo que escriben los relevadores le llega como datos, nunca como instrucciones.

---

## D-014 · Evidencias en los informes: enlaces en Excel, imágenes en PDF

**Fecha:** 2026-11-16 · **Pidió:** DIA

**Contexto.** Los informes eran tablas de texto: no decían si había evidencias ni las mostraban.

**Decisión.** Los informes con ejecuciones o incidencias (realizadas, fallidas, observaciones y los tres de incidencias) suman la columna «Evidencias» con la cantidad. De una incidencia se toman lo que adjuntó el equipo y lo que adjuntó el relevador en la ejecución que la originó; de las fallidas, las del último resultado.

- **Excel:** una columna por archivo («Evidencia 1», «Evidencia 2»…) con el nombre y el enlace a `/evidencias/<id>` en el mismo sitio. El enlace pide ingresar con la cuenta del panel: el archivo no sale del sistema sin sesión.
- **PDF:** un anexo al final con las imágenes, agrupadas por fila (tres por renglón, reducidas a 1200 px en JPEG). Los PDF adjuntos van como enlace. Se incluyen como máximo 150 imágenes; el resto también va como enlace.

**Consecuencias.** El PDF tarda más y pesa más cuanto más fotos haya (la descarga tiene hasta 60 s en Vercel). Quien recibe el PDF ve las imágenes sin entrar al panel: compartirlo es compartir las capturas.

---

## D-013 · Borrar relevadores sin pruebas

**Fecha:** 2026-11-16 · **Pidió:** DIA

**Contexto.** Quienes entran al portal solo a mirarlo (por ejemplo, el equipo de la DIA) quedan en la lista de relevadores.

**Decisión.** Desde Relevadores, un administrador (`usuarios.gestionar`) puede borrar a un relevador que **no registró pruebas ni reportó incidencias**. Se borran su perfil, sus sesiones y su reserva vigente, con un paso de confirmación y una fila en `auditoria` (`relevador.borrar`, con el id, sin el nombre). Quien registró pruebas no se puede borrar: el historial es solo inserción y cada ejecución apunta a su perfil.

**Consecuencias.** Si la persona tenía la sesión abierta, la pierde y vuelve al ingreso; si vuelve a entrar con su nombre, es un perfil nuevo.

---

## D-012 · Segundo ingreso: elegir el nombre de una lista

**Fecha:** 2026-11-16 · **Pidió:** DIA

**Contexto.** Los relevadores escribían su nombre cada vez que la sesión se cerraba o cambiaban de usuario.

**Decisión.** La primera vez se escribe el nombre (D-002). Después, el ingreso muestra una lista desplegable con los nombres que **ya ingresaron desde ese navegador** (la cookie firmada del dispositivo, que ahora recuerda hasta 10 para una computadora compartida). «No estoy en la lista» vuelve a pedir el nombre. La lista no es de todos los relevadores: el ingreso está publicado en internet y no debe mostrar los nombres del personal, y elegir un id que no está en la cookie no sirve.

**Consecuencias.** En otro navegador o con las cookies borradas, se vuelve a escribir el nombre y aplica el «¿Sos vos?» de D-002.

---

## D-011 · Evidencias en un bucket privado de Supabase Storage

**Fecha:** 2026-11-16 · **Pidió:** DIA

**Contexto.** Las evidencias (fotos y PDF) se guardaban en disco. Vercel no tiene disco persistente: adjuntar una evidencia fallaba en producción.

**Decisión.** Con `SUPABASE_URL` y `SUPABASE_SECRET_KEY`, y una base real, las evidencias van a un **bucket privado** (`evidencias` por defecto) con el cliente oficial `@supabase/supabase-js`. El bucket admite 8 MB por archivo y solo JPG, PNG, WebP y PDF, los mismos límites que valida la app (`src/domain/evidencias.ts`). No hay URL pública ni firmada: el servidor lee el archivo con la clave secreta y lo sirve por `/evidencias/<id>` con la misma sesión, CSP y permisos de antes. La base sigue guardando solo la ruta relativa (`AAAA-MM/<uuid>.ext`), igual que en disco. En modo local siempre se usa el disco. `npm run almacenamiento:preparar` crea el bucket y lo prueba.

**Consecuencias.** La clave secreta salta RLS en Supabase: va solo en el servidor (variable de Vercel marcada como sensible y `.env.local`), nunca con prefijo `NEXT_PUBLIC_`. Si borrar un archivo falla después de un error al guardar, queda un archivo huérfano en el bucket; se registra en el log (`almacen.borrar_fallo`).

---

## D-010 · Contraseña del panel a elección de cada persona (excepción al estándar 03)

**Fecha:** 2026-11-16 · **Pidió:** DIA

**Contexto.** El panel exigía 12 caracteres, al menos 5 distintos, que no fuera una contraseña común ni contuviera el usuario. El equipo pidió poder elegir cualquier contraseña, incluso una corta como `123456`.

**Decisión.** La contraseña nueva solo tiene que no estar vacía y no superar 128 caracteres (tope que protege al servidor, no a la cuenta). Se mantienen el cifrado con scrypt, el límite de intentos (5 cada 15 minutos por cuenta y 20 por IP), la sesión de 60 minutos y la contraseña temporal que obliga a elegir una propia.

**Consecuencias.** Se advirtió que el panel está publicado en internet y que una contraseña corta o común se adivina en los primeros intentos, antes de que actúe el límite. Si una cuenta de administrador queda expuesta, puede crear cuentas y descargar todos los informes. Revisar esta decisión si el panel pasa a tener más usuarios o datos sensibles.

---

## D-009 · El equipo ingresa al panel con su correo

**Fecha:** 2026-11-16 · **Pidió:** DIA

**Contexto.** D-003 dejó un ingreso propio con usuario y contraseña, y el usuario tenía la forma `nombre.apellido`. El equipo prefiere ingresar con el correo, como en sus otros sistemas.

**Decisión.** El usuario del panel es un **correo** (en minúsculas, hasta 254 caracteres). Los usuarios cortos anteriores siguen valiendo. La regla está en `src/domain/usuario-admin.ts` y la misma, como check, en la base (`20261116120000_usuario_admin_con_correo.sql`). La contraseña sigue siendo la del panel (scrypt): **no** se usan las cuentas de Supabase Auth, y D-003 sigue vigente en todo lo demás. Las reglas de la contraseña están en D-010. El administrador local pasa a ser `admin@dim360.local`.

**Consecuencias.** Las cuentas se siguen creando con `npm run admin:crear -- --usuario correo@… --nombre "…"` o desde Equipo. No se manda ningún correo: la contraseña temporal se muestra una sola vez a quien la crea.

---

## D-008 · La estética sigue a Applaza, no a CementerIA (excepción al estándar 04)

**Fecha:** 2026-11-15 · **Pidió:** DIA

**Contexto.** El estándar 04 toma CementerIA como referente visual (barra lateral azul noche, Inter). El área prefiere el lenguaje de Applaza para DIM360 QA.

**Decisión.** Se adopta el kit visual de Applaza (`Applaza/app/globals.css`, sección «Rediseño identidad municipal»):

- Paleta: azul `#0166ff` dominante, marino `#09234c` para títulos, celeste `#2db0ff`, amarillo `#f4dc00` solo como acento, fondo `#f5f8fe`. Siguen siendo tokens con nombre de rol en `src/app/globals.css`.
- Tipografía: **Outfit** para títulos y **DM Sans** para el texto, autoalojadas con `@fontsource-variable/*` (nunca Google Fonts).
- Barra superior blanca con la marca combinada (isologo + «Ciudad San Miguel de Tucumán» + DIM360 QA) en lugar de la barra lateral; debajo de 1280 px, menú que entra desde la derecha.
- Portadas azules con ondas celeste, amarilla y blanca en los inicios del portal y del panel; pantallas de ingreso con portada clara y tarjeta con filete amarillo.
- Tarjetas de 18 px de radio, botones píldora, antetítulos y títulos de sección con la hoja amarilla.

No se trae a Migue: es la mascota de Applaza.

**Consecuencias.** El estándar 04 sigue valiendo en todo lo demás (contraste, foco visible, 375 px sin desplazamiento horizontal, sin colores sueltos en componentes). Los informes PDF conservan su diseño.

---

## D-007 · Reserva temporal de pruebas de 30 minutos

**Fecha:** 2026-11-13 · **Decidió:** DIA

**Contexto.** El pedido exige evitar que dos personas prueben la misma función a la vez, sin bloquear el trabajo si alguien abandona.

**Decisión.** «Empezar a probar» crea una fila en `reservas` (una por prueba, `vence_at`). Dura `RESERVA_MINUTOS` (30 por defecto) y el formulario abierto la renueva cada 4 minutos. Otra persona no puede tomarla ni guardar mientras esté vigente; vencida, queda libre. Al guardar o cancelar se libera.

**Consecuencias.** Si alguien deja el formulario abierto, la prueba sigue reservada a su nombre: el portal muestra quién la tiene y hasta qué hora.

---

## D-006 · Repetir una prueba evaluada: aviso, no bloqueo

**Fecha:** 2026-11-13 · **Pidió:** DIA (pedido del 2026-11-13, punto 4)

**Decisión.** Si una prueba ya tiene resultado, «Registrar una nueva evaluación» muestra quién la probó, cuándo y con qué resultado, y pide confirmar. Si el equipo pidió revalidarla (incidencia corregida), no se pregunta: es una revalidación autorizada. Cada evaluación es una fila nueva (`repetida` o `es_revalidacion`), nunca se pisa la anterior.

---

## D-005 · Prioridad de la incidencia separada de la sugerida

**Fecha:** 2026-11-13 · **Pidió:** DIA (punto 8)

**Decisión.** El relevador puede sugerir P0–P3 al marcar «No funciona» o «Parcial» (`ejecuciones.prioridad_sugerida`). La definitiva vive en `incidencias.prioridad`, la cambia el equipo y cada cambio queda en `incidencia_eventos` con quién y cuándo.

---

## D-004 · Marcar como corregida pide revalidación; no cambia el resultado

**Fecha:** 2026-11-13 · **Pidió:** DIA (punto 9)

**Decisión.** El paso a «Corregida, pendiente de validar» exige la solución aplicada y crea un pedido en `revalidaciones`. La prueba aparece en el portal como «Requiere nueva validación» hasta que alguien la vuelve a probar; esa ejecución resuelve el pedido y queda en el historial de la incidencia. Cerrar sin una revalidación que funcione exige un comentario. Reabrir exige decir qué sigue fallando.

---

## D-003 · El panel usa usuario y contraseña propios (excepción al estándar 03)

**Fecha:** 2026-11-15 · **Decidió:** DIA

**Contexto.** El panel lo usan pocas personas del equipo de la DIA. Integrar un ingreso externo complejizaría el sistema sin necesidad.

**Decisión.** Usuario y contraseña con scrypt (copia de `CementerIA/src/lib/auth/clave.ts`), límite de 5 intentos fallidos cada 15 minutos por usuario (y 20 por IP) en la base, sesión `jose` de 60 minutos renovada por el proxy y 10 horas como máximo, `sesion_version` para cerrar sesiones, contraseña temporal que obliga a elegir una propia. El primer usuario en producción se crea con `npm run admin:crear`.

**Consecuencias.** Es el ingreso definitivo del panel: no hay integración pendiente con otro sistema de ingreso.

---

## D-002 · Relevadores sin contraseña: nombre declarado + sesión interna

**Fecha:** 2026-11-13 · **Pidió:** DIA (pedido del 2026-11-13, puntos 1 y 2)

**Contexto.** El pedido reemplaza el registro con contraseña por un ingreso solo con nombre y apellido.

**Decisión.**
- Cada ingreso crea una fila en `sesiones_relevador`; su id viaja firmado en la cookie y cada ejecución guarda `relevador_id`, `sesion_id` y el nombre declarado.
- El nombre se normaliza para mostrar (`normalizarNombre`) y se compara con una clave sin mayúsculas, espacios ni tildes (`claveNombre`).
- Si la clave coincide con alguien que ya ingresó **desde este navegador** (cookie `dim360-dispositivo`, firmada), es esa persona. Si coincide con alguien de otro dispositivo, se pregunta «¿Sos vos?»; «Soy otra persona» crea otro perfil. Nunca se fusionan solos.
- El panel muestra los perfiles con el mismo nombre para que el equipo los distinga.

**Consecuencias.** Un nombre no prueba la identidad: cualquiera puede escribir cualquier nombre. Por eso el portal no da ningún permiso de administración y todo queda trazado por sesión.

---

## D-001 · Seguimos los estándares DIA

**Fecha:** 2026-11-13 · **Decidió:** Dirección de Inteligencia Artificial

**Decisión.** El proyecto sigue `estandares-dia` (Next 16, Tailwind 4, zod, Postgres con PGlite local, guía visual con `#0066FF`, voseo, capas `app → features → domain/lib`).

**Excepciones a la fecha:**
- D-003 (ingreso al panel con usuario y contraseña propios).
- Motor: postgres.js sin fijar rol por transacción. RLS está activado en todas las tablas y sin políticas: la app se conecta como dueña y es la única puerta; la Data API de Supabase (anon/authenticated) no ve nada.
- Migraciones en `migraciones_aplicadas` (no en `supabase_migrations.schema_migrations`), porque la base puede no ser Supabase.
- Todavía sin e2e de Playwright (pendiente en el README).
