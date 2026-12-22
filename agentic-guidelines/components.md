# Describes naming & content guides to develope components referenced on sections.md or features.md

## Components del MVP

### IdeaInput

Componente presentacional local a `get-user-idea`. Captura una idea escrita, pegada o transcrita mediante área de texto y control de dictado; no elige el tono ni envía la evaluación. La etiqueta visible del campo es «A ver, cuéntame». El contenedor `GetUserIdea` gestiona el formulario en dos pasos: primero valida la idea y muestra «Adelante»; después, bajo el título «Lo quieres con azúcar o con tortas», permite seleccionar «Tengo la piel fina» o «Dame tu mejor golpe» y muestra «Evaluar idea». «Cambiar idea» vuelve al primer paso conservando el texto y el tono. Solo el envío del segundo paso llama a `onSubmit`; el dictado nunca envía automáticamente. Las tarjetas conservan sus acentos azul/rosa, con `idea-tone-soft-bandage-v3.png` para «piel fina» y `idea-tone-hard-boxing-v3.png` para «mejor golpe». El contenedor comunica intentos restantes, carga y errores; los campos y cambios de paso deben mantener etiquetas, validación accesible y foco coherente.

### EvaluationResult

Presenta veredicto, puntuación, riesgos, supuestos y próximos pasos. No calcula ni modifica el resultado.

### EvaluationDialog

Contenedor modal local a `idea-evaluation` para el resultado y los estados de
carga de Home. Mientras espera, usa copy rotativo cada 2,8 segundos y una barra
indeterminada; los textos son ambientación, no reflejan fases ni avance medidos
del backend. No mostrar porcentaje o tiempo restante. El diálogo comunica la
carga con `aria-busy`. La frase rotativa es el único `role="status"` live
region; la barra conserva el nombre accesible estático «Progreso de la
evaluación» y no tiene `aria-valuetext`, para evitar anuncios duplicados. La
preferencia `prefers-reduced-motion` detiene su animación.

### EvaluationFailureNotice

Componente presentacional local a `idea-evaluation`, mostrado dentro del diálogo de Home cuando una evaluación falla y el servidor confirma la liberación del intento. Presenta el mensaje y la ilustración `evaluation-error-spilled-coffee.png`; los resultados inciertos de transporte conservan su aviso textual neutro.

### SpecialIdeaCaseNotice

Componente presentacional local a `idea-evaluation`, mostrado en Home con una respuesta fija del servidor para uno de cuatro casos especiales. Presenta título, mensaje y la ilustración `special-idea-coffee-slippers.png`; solo el caso de insulto incluye un enlace de acción a `/descargate`. No clasifica texto en el navegador ni debe atacar a la persona que envió la entrada.

### RepeatedIdeaNotice

Informa de que la idea es semánticamente similar a otra. Muestra un titular recién generado según el tono seleccionado, el título público seguro y el contador total ya incrementado, y ofrece «Evaluar igualmente». El titular se guarda para repetir la misma respuesta ante reintentos idempotentes. No presenta el texto original ni datos de autor. El endpoint de usos anónimos devuelve el cupo restante; detectar la coincidencia no lo consume y continuar reserva una evaluación.

### UsageLimitNotice

Explica que no quedan intentos y ofrece la acción que corresponda sin revelar reglas internas.

### UsageLimitDialog

Componente compartido por Home y Roast para informar que se ha agotado la cuota diaria de un plan. Recibe el ámbito (`ideas` o `roasts`), muestra el aviso correspondiente y ofrece ir a Planes. Se abre tras la respuesta autoritativa del servidor o cuando la actualización del perfil confirma que el contador del plan activo ha llegado a cero; la cuota gratuita por perfil de navegador mantiene su aviso independiente.

### LoginForm / CreateAccountForm

Formularios accesibles. Los errores de autenticación deben ser genéricos y nunca confirmar si un usuario existe. En Login, el campo de contraseña empieza oculto y un botón accesible «Mostrar/Ocultar» permite cambiar su visibilidad.

`RegisterWithPlan` es el contenedor de `features/register-with-plan/`: consulta la intención del plan al cargar `/crear-cuenta` y crea una cuenta pendiente, sin sesión ni plan. Después de verificar un enlace enviado por correo, presenta la confirmación explícita de la contratación simulada; al confirmar, el servidor activa cuenta, plan y sesión y la UI navega a `/perfil`. El CTA ofrece un mes de plan y usa el copy «Dáme de alta un mes y te pago el café». El panel lateral aclara que el plan no se renueva automáticamente y que para otro mes hay que volver a contratar. No obtiene el plan de query params ni concede permisos en cliente.

`CreateAccountForm` solicita email, alias, contraseña y una casilla inicialmente desmarcada con el texto «He leído la política de privacidad», enlazado a `/politica-de-privacidad`. La casilla obligatoria se envía como `privacyPolicyAcknowledged` y tiene error asociado y anuncio accesible. Un texto auxiliar cercano permite consultar `/terminos-y-condiciones`; no añade una aceptación separada. Email sintácticamente inválido puede dar mensaje específico; conflictos de email/alias comparten el mismo mensaje y respuesta genérica. El formulario distingue los estados de carga, error y alta pendiente, e informa que la cuenta no se activará hasta verificar el correo y confirmar el plan. Los enlaces llevan el token en el fragmento URL. La página lo lee y lo elimina de la barra de direcciones, pero no lo consume al abrirse: muestra «Confirmar correo» y solo tras pulsarlo envía la verificación. Sin SMTP en desarrollo se genera una vista previa local de correo, no un envío.

La vista `/politica-de-privacidad` publica la versión 8, fechada el 27 de noviembre de 2026. Informa de la medición propia agregada de páginas públicas, sin cookies ni identificadores persistidos; los registros de conexión del alojamiento deben verificarse en producción. También declara el uso de desarrolloseguro.org para auditar áreas públicas y privadas y compartir informes con evidencias; la herramienta consulta señales técnicas limitadas y el sello del footer transmite hostname e identificador del informe. El consentimiento opcional gestionado desde el perfil cubre los rankings de cuentas y es independiente de la casilla de lectura del alta. El ranking de rechazos no usa esa preferencia; se basa en el interés legítimo elegido para publicar títulos generados para ser seguros y cantidades con finalidad educativa. El filtro no garantiza evitar la identificación contextual; véase la evaluación interna.

`/terminos-y-condiciones` muestra el resumen sobre el tratamiento de las ideas y los dictados que antes aparecía en Home. No sustituye la versión 8 de `/politica-de-privacidad`.

### ErrorPages

Componente presentacional de las páginas 404, 429 y 500. Reutiliza el marco
compartido de navegación, tema y escena; usa una ilustración PNG transparente por
error que integra la mascota y los accesorios de la lámina aprobada. El 404 corresponde a rutas desconocidas,
el 429 al límite temporal de creación de perfiles anónimos y el 500 a errores
de renderizado React. Los errores recuperables de API permanecen en contexto.
El copy, las acciones y el contraste siguen `copy-style.md` y
`UI-aestethics.md`. Las rutas de previsualización solo existen en desarrollo.

Los componentes específicos permanecen dentro de su feature hasta que exista un segundo consumidor real.

### WorstIdeasRankingCard (pestañas Esta semana / Desde el inicio)

`WorstIdeasRankingCard` presenta los rankings públicos de ideas rechazadas en pestañas WAI-ARIA: el semanal (`GET /api/worst-ideas`) y el histórico (`GET /api/worst-ideas/all-time`). `useWorstIdeasRankings` controla la pestaña activa; el semanal es la predeterminada y el histórico se abre solo si el semanal llega vacío y la persona no ha elegido pestaña. Cada lista muestra como máximo diez títulos seguros con su cantidad de recepciones, en orden descendente de cantidad y con título ascendente para desempatar, en un alto fijo de diez posiciones. Las reglas de pestañas, el formato «N veces» y los textos viven en módulos separados (`ranking-tabs.rules.ts`, `ranking-count.format.ts`, `worst-ideas.constants.ts`). Ambos rankings excluyen autor y texto original. La retrocarga del histórico usa las filas que aún existen en el corpus cuando se aplica la migración y no recupera ideas purgadas previamente.

### WorstIdeasUser

Listado de hasta diez de las peores ideas del usuario logueado ordenado por veces que se han introducido de manera descendente. Se muestra el título seguro conceptual de la idea sin indicar identidad de ningún usuario implicado.

- Si el usuario no está logueado debe aparecer el contenido indicado en el prototipo:

  Tu historial
  Tú también tienes tus pinitos.
  Cuando tengas cuenta, aquí podrás revisar tus ideas rechazadas. Solo tú verás tu historial.

  Ver planes para crear una cuenta

- Si el usuario está logueado pero no tiene ideas rechazadas debe aparecer el siguiente contenido al estilo del prototipo:

  Tu historial
  Tú también harás tus pinitos.
  Cuando plantes alguno, aquí podrás revisar tus ideas rechazadas. Solo tú verás tu historial.

### Roast

- El contenedor `Roast` presenta la conversación siguiendo el formato de mensajería del prototipo y conecta el envío con la feature `submitRoast`.
- Los intercambios de muestra (prerenderizados) se muestran solo mientras el cupo está completo o sin cargar y no consta ningún envío previo (`shouldShowDemoExchanges` en `roast.utils.ts`). Los mensajes enviados se muestran durante la sesión actual, en el flujo de la página (sin desplazamiento interno), y no existe historial de texto para reconstruirlos al volver.
- `RoastPageHero` es el hero propio de la página (`SectionPageDefinition.hero`), eager y fuera del límite lazy; comparte el balanceo con el contenido mediante `RoastSwingProvider`. `RoastQuota` muestra guantes, un contador `N/11` con Faltón o ∞ para administración. `RoastPlanCallout` es el banner de plan con imagen WebP diferida.
- El banner «¿Te has quedado con ganas?» (a ancho completo) solo aparece a visitantes sin sesión o cuentas sin Faltón activo; las cuentas con Faltón activo no lo ven, aunque hayan agotado su cuota diaria.
- `RoastInput` permite escribir y enviar el mensaje, muestra el estado de envío y los errores, evita el doble envío y comunica los intentos restantes devueltos o confirmados por el servidor.
- `RoastInput` tiene etiqueta accesible, contador de caracteres, feedback anunciado por lectores de pantalla y contraste legible en los modos claro y oscuro.

### RoastRanking

- Componente local a `roast`, porque solo se utiliza en esa sección; recibe el estado del ranking y la acción de reintento desde su contenedor.
- Presenta hasta diez usuarios activos con envíos contabilizados, ordenados como describe `getRoastRanking`. Presenta el primer usuario como ganador, fuera de la tabla. La tabla contiene los puestos 2–10 y, en cada fila, únicamente el nombre de usuario y la cantidad de mensajes de roast.
- Contempla estados de carga, error recuperable y lista vacía, con nombres accesibles y feedback anunciado.

### BestUsers

- Componente presentacional local a `notable-humans`; recibe estado y callback de reintento del contenedor de la sección.
- Muestra siempre diez puestos fijos: `BestUsersPodiumPlace` para 1–3 y `BestUsersRow` para 4–10, con `BestUsersSlots`, `BestUserAvatar` (inicial como respaldo) y `BestUsersSkeleton`. Los huecos libres se marcan como tales.
- Expone estados accesibles de carga, error recuperable y lista vacía, todos con la misma altura. El contenedor carga `getBestListBestUsers` y no incluye aliases ni aprobaciones de muestra.
- Las reglas de orden y empate viven en `notable-humans-ranking.rules.ts` y el texto de posición en `notable-humans-ranking.format.ts`.

### NotableHumansPageHero

- Hero propio de `/humanos-notables`, local a `notable-humans`; se renderiza en el HTML inicial, fuera del límite lazy, con `notable-humans-hero.svg`.

### GoodPracticesPageHero

- Hero propio de `/buenas-practicas` (Perspectiva), local a `good-practices`; se renderiza en el HTML inicial, fuera del límite lazy, con `good-practices-checklist.svg`.
- Los textos de la página, incluido el cierre «¿Ya tienes las respuestas?», viven en `good-practices.constants.ts`.

### PricingPageHero

- Hero propio de `/precios` y `/crear-cuenta/planes`, local a `pricing`; se renderiza en el HTML inicial, fuera del límite lazy, con `plans-coffee.svg`.
- Los textos de título e intro viven en `pricing.constants.ts` y los datos de cada plan en `pricing-plans.constants.ts`.

### PricingPlanCard y PricingUltraCard

- `PricingPlanCard` muestra Iluminado y Faltón. El error de selección y el aviso de desafío aparecen bajo el botón de su plan.
- `PricingUltraCard` es la tercera tarjeta, con el mismo formato que las otras dos (3 columnas desde 981 px, 2 con Ultra a ancho completo de 641 a 980 px, 1 hasta 640 px). Su botón estándar "Elegir UltraChachi" abre la lección; su descripción accesible es "Pulsar para descubrir la trampa".

### SubmitContactMessage

- Contenedor local a la feature `submit-contact-message`; gestiona estado, envío y feedback del formulario autenticado en `/contacto`.
- Tras guardar, la API intenta enviar una confirmación SMTP genérica; la UI distingue envío, vista previa local y fallo. Jappy puede leer los mensajes desde el panel y responder desde el buzón SMTP; la aplicación no usa IMAP. Los mensajes se purgan a los 12 meses mediante `DataRetentionService` y la baja física de la cuenta también los elimina por cascada. El asunto y cuerpo se guardan como texto claro, sin cifrado a nivel de aplicación; en producción, el transporte API–PostgreSQL usa TLS obligatorio. El cifrado en reposo no está incluido; indicar que no se incluyan contraseñas ni datos de pago.

### ContactMessageForm

- Componente presentacional local a `submit-contact-message`; recibe asunto, mensaje, estados y callbacks desde `SubmitContactMessage`.
- Etiqueta los campos, aplica límites visibles de longitud, muestra el contador del mensaje y anuncia estados de error o éxito.
- El contenedor `SubmitContactMessage` lo usa en `/contacto` para sesiones autenticadas. Los visitantes sin sesión siguen viendo el formulario de demostración de `Contact`.

### ContactPageHero

- Hero propio de `/contacto`, local a `contact`; se renderiza en el HTML inicial, fuera del límite lazy, con `contact-hero-phone.svg`, también junto al título en móvil.
- Los textos de título e introducción, el formulario de demostración y el diálogo viven en `contact.constants.ts`.

### AnonymousContactDemo

- Componente local a `contact`, usado en `/contacto` solo para visitantes sin sesión. Muestra el formulario de demostración, la frase con `contact-message-tube.svg` y el diálogo de broma; no envía ni guarda mensajes.
- Comprueba una vez al montar si el correo está pendiente de verificación (`use-pending-verification-once.ts`) y reutiliza ese resultado en cada foco.

### AdminDashboard

- `AdminDashboard` es el contenedor del panel privado de Jappy, disponible solo en `/panel-control`. La ruta de panel y el item de navegación se muestran solo a admins en Home y en las páginas de sección; «Mi cuenta» conserva `/perfil` y muestra los datos personales, también para Jappy. El servidor vuelve a comprobar el rol para cada consulta.
- Mientras consulta los endpoints protegidos, presenta un esqueleto de carga accesible con `role="status"`, etiqueta y `aria-busy`; los bloques visuales se muestran tras un breve retraso para evitar parpadeos.
- La pestaña Resumen muestra ingresos y costes agregados, tendencia de ocho semanas, errores 5xx y mensajes recientes. La pestaña Benchmark solo explica el formato de un informe sintético; no ofrece un comando desde el panel ni conecta resultados o historial. Telemetría muestra actividad IA agregada de 24 horas por hora, operación y modelo, solo para grupos de tres o más usos y con volúmenes de tokens en rangos, sin IDs ni actor. Seguridad y acceso muestra contadores agregados de login de 15 minutos, volátiles por proceso y sin IP ni usuario. Las pestañas son informativas y no ejecutan tareas desde el navegador. Las métricas validan las respuestas antes de representarlas.
- Analítica anónima presenta vistas agregadas de páginas públicas por periodos cerrados, reparto móvil/escritorio con umbrales y clics de selección frente a activaciones simuladas agrupadas por mes y plan. No enlaza los pasos como conversión por persona ni mide visitantes únicos. Véase `doc/admin-dashboard.md` para límites y supresión de grupos pequeños.
- El desglose de costes separa usuarios registrados, Jappy/admin y visitantes sin cuenta. Conserva atribución tras la baja física; los promedios incluyen gasto histórico de cuentas eliminadas en el numerador, pero estas ya no forman parte del denominador de cuentas activas.

### AdminErrorDetail

Vista local al panel de administración que carga un evento de error por ID desde la API protegida. Valida la respuesta antes de mostrarla; incluye solo estado HTTP, fecha y diagnóstico, sin caso de uso ni texto de ideas. Los eventos nuevos no guardan contexto y la migración `036_redact_application_error_context.sql` pone a `NULL` los valores históricos. El servidor exige sesión y rol admin.
