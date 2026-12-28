# Dirección e implementación de la UI

Este documento recoge para lectores humanos las decisiones visuales aprobadas
que guían la Home y el resto de las secciones. La guía interna de
[`agentic-guidelines/UI-aestethics.md`](../agentic-guidelines/UI-aestethics.md)
detalla instrucciones de implementación para agentes; la lámina maestra está en
[`agentic-guidelines/ideas-and-designs/revision-vectorial/referencia-maestra.png`](../agentic-guidelines/ideas-and-designs/revision-vectorial/referencia-maestra.png).

## Identidad y composición

- La marca se denomina **Grumphya**. La cara de la mascota aprobada se usa como
  isotipo.
- El fondo menta, las bandas turquesa laterales, los titulares destacados y los
  controles delineados forman el marco visual de la aplicación.
- La Home define la gramática compartida por el resto de las secciones: hero
  transparente, copy breve con jerarquía clara, mascota con presencia y
  controles interactivos en primer plano. Los acentos pueden variar por
  sección sin cambiar esa gramática.
- En Home, el texto del hero queda fuera de los marcos del formulario. Cada
  paso aparece en su propio panel claro con borde turquesa y una insignia
  amarilla «Paso N de 2» acompañada de arañazos de gata. El panel del primer
  paso lleva el título «A ver, cuéntame», un textarea blanco con foco cian y el
  botón turquesa «Adelante»; en escritorio el textarea tiene una altura mínima
  de 152 px. El segundo paso lleva el título «Lo quieres con azúcar o con
  tortas», ofrece las dos tarjetas de tono y los botones «Cambiar idea» y
  «Evaluar idea». El hero conserva sus dos frases destacadas en líneas
  separadas en escritorio.
  El «Adelante» del paso 1 es el botón estándar de toda la app (ver «Botón
  estándar» en `agentic-guidelines/UI-aestethics.md`). Se implementa con las
  clases `primary-submit-button standard-button`
  (`apps/web/src/shared/styles/primary-submit-button.scss`): píldora de 999 px,
  `#087f89` en fondo y borde, Fredoka, alto mínimo de 52 px, 48 px de
  `padding-inline`, ancho ajustado al texto y texto centrado. El modificador
  `standard-button-compact` baja el relleno a 20 px en ventanas de hasta 400 px
  para los botones unidos a un campo. El texto es blanco sobre `#087f89`: 4,76:1,
  por encima del 4,5:1 de WCAG AA; en tema oscuro es `#f5fff2` (aprox. 4,64:1).
  Los botones deshabilitados mantienen al menos 4,5:1. El botón paródico
  «Accede con Gúguel» tampoco usa el estándar (ver «Login y alta»). El resto
  de botones de texto y enlaces con aspecto de botón (aviso de cookies,
  diálogos, reintentos, perfil, registro, recuperación, errores) usan el
  estándar; `.button-primary` y `.button-secondary` se retiraron. Las
  excepciones están listadas en `UI-aestethics.md`. En móvil, «Cambiar idea» y
  «Evaluar idea» se apilan. Desde diciembre de 2026 la tipografía de display es
  Tilt Warp (antes Fredoka), autoalojada en `apps/web/public/assets/fonts/`; las
  mediciones anteriores de este documento se hicieron con Fredoka.
  Los botones inferiores de Home
  («Perspectiva», «Planes para seguir pensando», «Descárgate a gusto») y el enlace
  «Evaluar otra idea» del pie usan el estándar.
  El formulario mantiene el dictado solo cuando puede comprobar el soporte
  local. El botón «Borrar idea», visible cuando hay texto, limpia el campo sin
  enviar nada. «Cambiar idea» conserva el texto y el tono elegidos.
  Al enviar la evaluación, el formulario vuelve al primer paso y conserva el
  texto de la idea; al cerrar el diálogo del resultado, la persona puede
  escribir o editar otra idea directamente. Tras recibir un resultado, la
  acción para volver a él dice «Volver a ver la evaluación».
- Si la búsqueda encuentra una idea rechazada similar, Home muestra
  `SimilarIdeaNotice` con el titular, el título público seguro y el número de
  recepciones. El aviso cambia según el tono: el suave señala que reformular
  la idea quizá no resuelva el problema de fondo; el intenso reprocha la falta
  de originalidad y anima a esforzarse más. «Evaluar igualmente» inicia una
  evaluación nueva; el aviso por sí solo no consume un intento.
- Mientras el servidor evalúa, Home abre el diálogo de evaluación y muestra
  «Buscando dónde puede romperse…», el texto auxiliar «Evaluando tu idea. La
  espera no mejora el resultado.» y un loader indeterminado, sin porcentaje ni
  estimación de tiempo. El copy rotativo cambia cada 2,8 segundos entre
  «Descartando graciosillos…», «Consultando si a alguien más se le ha ocurrido
  tu idea…» y «Evaluando tu idea con el DEBIDO respeto…»; el último permanece
  hasta que llegue la respuesta. Son mensajes de espera con humor, no etapas
  observables del trabajo real del evaluador. El diálogo comunica la carga con
  `aria-busy`; la frase rotativa es el único `role="status"` y live region. La
  barra conserva el nombre accesible estático «Progreso de la evaluación» y no
  anuncia un valor dinámico, para evitar repetir el copy en lectores de
  pantalla. Con la preferencia de movimiento reducido, la barra queda estática.
- El acceso «Crear cuenta» lleva a `/crear-cuenta/planes`, una ruta de selección
  que conserva la navegación de Planes activa y reutiliza las tarjetas de
  `/precios`. Al elegir un plan, el flujo de alta crea la intención temporal en
  el servidor y continúa a `/crear-cuenta` sin incluir el plan en la URL.
- En el formulario de alta, «Contraseña» y «Repite la contraseña» empiezan
  ocultos. Cada campo tiene su propio botón «Mostrar»/«Ocultar», con nombre
  accesible que anuncia la acción y señala el campo que controla. Antes de
  enviar, la interfaz valida que ambos valores coincidan; el campo repetido es
  una comprobación local y no forma parte de la solicitud de registro.
- En el envío inicial, la API puede devolver una respuesta especial fija para
  una señal léxica contextual de Grumphya (nombre más vocabulario explícito de
  equivalencia, no basta mencionar una app, o evaluar/analizar/revisar + ideas
  - negación explícita de desarrollarlas), la frase completa «Un/Una X pero
    con IA», un insulto breve aislado no reportado/citado o un texto muy breve.
    Home presenta
    esas respuestas en un diálogo con `SpecialIdeaCaseNotice`; no son resultados
    de la rúbrica. La clasificación ocurre en el servidor antes de similitud y
    del evaluador. Cada respuesta consume un intento; un reintento idempotente
    con la misma clave y el mismo contenido recupera la respuesta durante 24
    horas desde la reserva original, sin extender el TTL ni consumir otro. El
    diálogo se cierra con el control habitual «Cerrar resultado»; el caso de
    insulto añade el enlace «Me atrevo» a Descárgate. El copy de los cuatro
    casos es una excepción literal solicitada por producto a las
    recomendaciones generales de estilo.
- Los heroes de sección presentan titular, introducción y mascota; no llevan
  una etiqueta o kicker independiente sobre el título ni el adorno «¿En serio?».
- Una página puede sustituir el hero compartido por uno propio con
  `SectionPageDefinition.hero` (`apps/web/src/views/section-pages/section-page-definition.ts`).
  Ese hero se renderiza en el HTML inicial, fuera del límite lazy de la página,
  y su estado se comparte con el contenido diferido mediante `stateProvider`.
  `showSharedHero: false` oculta el hero compartido sin sustituirlo. Hoy
  Descárgate, Perspectiva, Peores ideas, Humanos notables, Planes y Contacto usan un hero propio.
- Los titulares de los heroes de sección usan `line-height: 1.4`, compensado en
  los márgenes, para que el fondo amarillo de una línea no tape la anterior
  cuando el título se parte.
- Cada hero muestra una sola instancia visible de su ilustración de mascota.
  Las variantes de escritorio y móvil no deben aparecer a la vez; en móvil,
  la variante correspondiente aparece después del contenido principal. En
  escritorio, el fondo de la mascota usa `contain` sin repetición para que la
  ilustración no se convierta en un mosaico.
- En escritorio, los heroes de sección toman su altura del titular y la
  introducción; la mascota ocupa el espacio lateral sin imponer una altura
  mínima. La separación con el contenido se conserva en el espaciado del marco.
- En la Home de escritorio, el bloque de evaluación define la altura del hero y
  la ilustración se ajusta a ella. El titular no conserva una altura mínima
  propia.
- El favicon apunta directamente a `/assets/grumphya/mascot-isotype.svg`, el
  mismo recurso SVG de Grumphya que ya sirve la navegación; no se mantiene una
  copia de favicon con URL y caché separadas.
- El texto del hero vive en HTML y sigue siendo editable. No forma parte de un
  asset gráfico.
- Fredoka se usa en titulares y Nunito Sans en lectura y controles. Ambas se
  sirven como fuentes variables WOFF2 desde `apps/web/public/assets/fonts/`, con
  fuentes de sistema como alternativa. Los TTF fuente y copias de sus licencias
  OFL se conservan en `agentic-guidelines/ideas-and-designs/tipografias-originales/`, fuera de los
  recursos estáticos publicados. Las licencias OFL también se distribuyen junto
  a los WOFF2. Los pesos altos deben mantener buena separación entre caracteres.
  `apps/web/index.html` precarga los WOFF2 variables de Nunito Sans y Fredoka
  con `crossorigin`; Fredoka lleva prioridad alta para que la tipografía de los
  titulares empiece a descargarse antes de que se resuelva la hoja de estilos.
  La prueba E2E verifica la precarga de Fredoka.

## Escenario y assets

- En escritorio, la composición aprobada muestra el telón por arriba y las
  siluetas del público por abajo. Ambos elementos son decorativos, ocupan el
  ancho de la ventana y permanecen por encima del contenido cuando la página se
  desplaza. Desde 641 px Home usa el telón de escritorio; hasta 640 px Home y
  las páginas de sección usan una cenefa compacta específica para móvil. El
  público permanece oculto en móvil.
- Desde 980 px la cabecera empieza donde acaba el telón y prolonga su fondo
  por detrás de él, para que el contenido no asome por los huecos del borde al
  desplazarse. El telón queda siempre por encima de ese relleno.
- El telón usa una cenefa horizontal en azul marino oscuro, a juego con las
  siluetas del público. Su borde inferior cae suavemente hacia los extremos y
  no incluye paños laterales ni el borde vertical de atado. Su volumen vertical
  se redujo; el WebP conserva pliegues discretos y transparencia, sin filtros ni
  desenfoque CSS. El público muestra
  más cabezas pequeñas vistas desde más lejos y ocupa una franja menos alta. El
  desenfoque de su borde superior y el desvanecido a transparencia forman parte
  del WebP; CSS no aplica opacidad ni filtro al público.
- Los assets SVG revisados se guardan en
  `agentic-guidelines/ideas-and-designs/revision-vectorial/revisados/`. Se colocan según la lámina
  maestra; no se autotracean ni se reinterpretan. El marco común usa el WebP
  transparente `stage-curtain-v2.webp` desde 641 px y
  `stage-curtain-mobile-v1.webp` (640 × 58 px, 4.162 bytes) hasta 640 px; el
  público se sirve como WebP transparente `audience-rounded.webp` y sigue
  oculto en móvil. El haz de luz de Home se dibuja con CSS. Las capas de
  profundidad y adornos se resuelven con CSS.
- Los arañazos de gata (tres trazos curvos de color, `ClawMarks` en
  `apps/web/src/shared/components/claw-marks.tsx`) rodean hero, paso y acciones
  como paréntesis visuales,
  conservan aire respecto a los controles y no se solapan con ellos.

## Controles y temas

- Los botones principales y controles clicables siguen el lenguaje turquesa de
  la acción, con foco visible y estados accesibles.
- Las tarjetas de tono «Tengo la piel fina» y «Dame tu mejor golpe» son la
  excepción de color: mantienen sus fondos azul y rosa y texto negro también en
  modo oscuro. La tarjeta suave usa
  `apps/web/public/assets/grumphya/idea-tone-soft-bandage-v3.png`; la intensa,
  `apps/web/public/assets/grumphya/idea-tone-hard-boxing-v3.png`. Son PNG
  transparentes optimizados. Las ilustraciones llegan a sangre a los bordes
  izquierdo e inferior de cada tarjeta y el contenedor las recorta en sus
  esquinas redondeadas; el texto queda en una columna aparte a su derecha.
- El cambio claro/oscuro se presenta como un switch con sol y luna en los
  extremos y un accionador claro que se desplaza entre ambos; el accionador no
  contiene otro icono. El selector de tono sigue siendo un control separado.
- En modo oscuro, los controles y superficies claras conservan texto oscuro;
  los diálogos y paneles oscuros conservan texto claro. Se comprueba también
  la combinación de colores de popups, avisos y botones secundarios.
- En modo oscuro, el detalle de error del panel de administración conserva
  texto oscuro sobre su tarjeta clara y enlaces teal legibles.
- Home refresca desde el servidor los intentos de la cuenta al finalizar cada
  evaluación; Roast los actualiza al completar un envío válido o detectar que
  se agotó la cuota. Cuando el contador diario del plan activo llega a cero,
  ambas secciones muestran un diálogo compartido y específico para ideas o
  roast, con acceso a Planes y el aviso de que los intentos vuelven mañana. La
  cuota gratuita conserva su aviso propio.
- Los errores de evaluación distinguen una respuesta HTTP que confirma que la
  operación falló de un fallo de transporte o una respuesta incompleta. Solo
  cuando el servidor confirma que liberó la reserva se informa que no se
  descontó el intento; en los casos inciertos, el mensaje no afirma qué ocurrió
  con la cuota.
- El fallo confirmado de evaluación se presenta dentro del diálogo de
  evaluación con una ilustración de Grumphya junto a café derramado. Los fallos
  cuyo resultado o consumo es incierto mantienen un aviso textual sin esa
  afirmación de cuota.
- Si `POST /api/roast` responde `503 ROAST_REPLY_UNAVAILABLE`, Descárgate muestra
  un diálogo titulado «Se nos ha derramado el café». El servidor libera la
  reserva en este error, así que el diálogo confirma que no se descontó el
  envío. Cerrar el aviso conserva el texto para que se pueda volver a intentar;
  los errores con otros códigos siguen en el contexto del formulario.
- La revisión de contraste cubre Home (incluidos radio, notas y errores), los
  códigos de las páginas de error, la navegación y las vistas de Planes,
  Contacto, Perspectiva, Humanos notables, Descárgate, Peores ideas y
  Login. Los textos de controles mantienen tamaño y peso coherentes; los
  estados activos del nav usan el rosa de «Dame tu mejor golpe» con texto
  oscuro. En los errores, el código numérico conserva tinta oscura sobre el
  amarillo también en el tema oscuro.
- En la comprobación móvil de Home a 412 × 823 px, el contador de caracteres
  mantiene al menos 4,5:1 de contraste con el fondo del textarea. Es una
  comprobación automatizada de ese par de texto y fondo; no amplía la revisión
  al resto de combinaciones visuales.
- El enlace anónimo para crear una cuenta en Peores ideas conserva al menos
  4,5:1 de contraste en ambos temas; la comprobación Playwright se ejecuta a
  390 × 844 px.
- El control secundario del historial personal de Peores ideas fija tinta
  `#172123` sobre fondo `#fffefa`, con una relación calculada de 16,28:1 en
  ambos temas. El número del puesto usa `#2c6768` sobre el fondo destacado
  `#fff1b9` (5,71:1); en tema oscuro conserva `#245e58` sobre `#f4dc8e`
  (5,49:1).
- En el panel de administración, los desgloses de coste se apilan en móvil y
  las tablas con muchas columnas se desplazan dentro de su propio contenedor,
  sin ampliar el ancho de la página.
- Las secciones tienen ilustraciones SVG transparentes propias de Grumphya,
  distintas entre sí y de los assets reutilizados del marco: `plans-coffee.svg`
  para Planes, `ultrachachi-reality-check.svg` para su popup, y
  `good-practices-checklist.svg`/`good-practices-validate-idea.svg` y las dos
  figuras decorativas `good-practices-companion-pink.svg`/
  `good-practices-companion-yellow.svg`,
  `notable-humans-hero.svg` (hero propio de Humanos notables),
  `contact-hero-phone.svg`/`contact-message-tube.svg` y
  `contact-form-vanishing.svg` para el popup del formulario de demostración,
  `descargate-boxing-bag.svg` (origen de los WebP `descargate-boxing-bag-240/480.webp`)
  y `roast-plan-callout.svg` (origen de `roast-plan-callout-220/440.webp`),
  `worst-ideas-wall.webp` y `login-credentials.svg`/`login-privacy.svg` para
  Descárgate, Peores ideas y Login. El hero de Mi cuenta usa
  `profile-account-shield.svg`. Las dos ilustraciones de cada una de las
  secciones Perspectiva y Contacto usan posturas y siluetas distintas. En Perspectiva son
  cuatro figuras: la del hero, la de la nota de IA y las dos decorativas de la cita.
  La mascota del hero de Planes (`plans-coffee.svg`) se refleja horizontalmente
  para mirar hacia el contenido; es el hero propio de `pricing-page-hero.tsx`, no
  una mascota del marco compartido. El hero de Contacto (`contact-hero-phone.svg`)
  sigue el mismo criterio: es `ContactPageHero`, eager y junto al título en móvil.
  El widget lateral de Contacto aporta su fondo
  blanco desde CSS; la ilustración mantiene su transparencia. En móvil, la
  mascota del popup del formulario aparece encima del título y el texto. Todas estas
  ilustraciones conservan el fondo transparente y no incluyen copy incrustado;
  la UI mantiene el contenido legible en HTML. Las escenas de error existentes
  siguen siendo sus propios assets. Home usa `home-grumpy-judge.webp`: Grumphya
  aparece sentada como jueza con un mazo y sin bombilla tachada. El vestuario
  judicial es una excepción específica autorizada para esta escena y no
  modifica la regla general de identidad. El hero de `/panel-control` usa
  `admin-dashboard-audit.svg`, con
  Grumphya examinando gráficas mediante una lupa. El hero de alta y su panel de
  plan usan
  `create-account-hero.svg` y `create-account-plan.svg` respectivamente.
  La pose de brazos cruzados se sirve como `mascot-crossed-arms.webp` en el
  escenario móvil de Home, el marco común de héroes, el lateral de cuenta y los
  avisos de cuota y pago. El archivo conserva transparencia, mide 700 × 856 px
  y pesa 49.630 B. Frente al SVG neutral anterior de 748 × 1024 px y 120.540 B,
  reduce el archivo en 70.910 B (58,8 %); el SVG se conserva en
  `agentic-guidelines/ideas-and-designs/grumphya1-transparent.svg`, fuera de los
  assets publicados, y ya no tiene referencias activas en la aplicación.
  La mascota del hero de Home se encuadra con `contain`, posición inferior y
  reflejo horizontal para que mire hacia el formulario y no quede cortada.
  Sobre ese cuerpo, el componente `HomeMascot` de `home.tsx` superpone seis capas
  PNG transparentes en `apps/web/public/assets/grumphya/eyes/`
  (`home-judge-eye-{left,right}-{base,lid,pupil}.png`). Son recortes de cada ojo:
  el izquierdo mide 72 × 55 px y el derecho 82 × 47 px, y `home.scss` los sitúa
  con porcentajes del marco de 400 × 400 px del cuerpo. Las capas son la forma
  blanca de cada ojo, la pupila recortada por esa forma y el párpado. La pupila sigue el
  puntero con recorrido limitado (hasta 20 px del marco hacia la derecha de la
  pantalla y 5 px en las demás direcciones) y la mascota parpadea a intervalos
  aleatorios de entre 2,2 y 5,8 s, con un cierre de 130 ms. Ambas animaciones
  son decorativas (`aria-hidden`) y no cambian el copy ni la identidad del
  personaje. Con `prefers-reduced-motion` no hay parpadeo ni transiciones; el
  seguimiento de la pupila sigue activo, pero sin transición.
  El aviso de tratamiento de ideas y dictados ya no aparece en Home; su resumen
  se consulta en `/terminos-y-condiciones`, separado de la política de
  privacidad versión 8. Las mascotas de hero flotan suavemente, los bloques
  entran al desplazarse y los controles responden al hover; las animaciones se
  desactivan con `prefers-reduced-motion`.
- Para crear nuevas poses se usan como modelo los SVG aprobados de
  `agentic-guidelines/ideas-and-designs/revision-vectorial/revisados/` y las escenas completas
  `error-scene-404.svg`, `error-scene-429.svg` y `error-scene-500.svg`. La
  especie, silueta, proporciones, cara gruñona, paleta turquesa y contorno
  grueso de Grumphya no se reinterpretan. Solo varían la pose y los accesorios
  sencillos que requiera cada sección; no se añaden rasgos físicos, ropa ni
  expresiones alegres. Cada ilustración debe conservar transparencia, carecer de texto
  y revisarse a tamaño real sobre fondos claros y oscuros. Si la mascota deja
  de parecer la misma, se descarta y se vuelve a generar. La primera muestra
  validada para esta tanda es `plans-coffee.svg`.
- La sección Peores ideas usa el título «El muro de la vergüenza».
- La versión de escritorio y la móvil conservan la misma identidad. En móvil,
  la composición se apila y mantiene separación entre grupos para que el
  textarea, las opciones, la acción y la mascota se lean como pasos distintos.
  En las páginas de sección, la mascota del hero se recoloca después del
  contenido principal en móvil para evitar que compita con el titular.
  Perspectiva, Planes y Contacto no usan esa recolocación: sus heros propios mantienen la
  ilustración junto al título también en móvil y la página no repite una mascota al final.
  En la Home móvil, el copy del hero se alinea a la izquierda y el resultado de
  evaluación permanece centrado.
  La figura de cita de Perspectiva se adapta a móvil: las criaturas decorativas
  miden 84 px y el texto de globos y pasos baja a 0,95 rem (15,2 px). En escritorio
  (desde 981 px) la cita queda fija en la columna izquierda mientras se desplazan
  los pasos. Las criaturas de la cita son `<img>` decorativas (`aria-hidden`), no
  fondos CSS; la nota de IA usa su propia `<img>` `.calm-mascot`. La página termina
  con el bloque «¿Ya tienes las respuestas?» y el enlace «Evaluar una idea» a `/`.
  En la Home, el hero mantiene 20 px entre su copy y 40 px entre los bloques
  principales, tanto en móvil como en escritorio.

## Navegación móvil y accesibilidad

- El navbar de Home es sticky, tiene el mismo fondo temático que la página y se
  apila por encima del formulario al desplazarse, manteniendo la separación del
  telón. Los diálogos globales conservan prioridad sobre toda la interfaz.
- En ventanas de hasta 979 px, Home y las páginas de sección usan el menú
  compacto. Desde 980 px, muestran los enlaces mientras caben con la marca y
  los controles del encabezado; cuando no caben, también cambian al menú
  compacto. La comprobación usa el ancho disponible y se actualiza al cambiar
  el tamaño de ventana o el zoom, cuando cambian los enlaces y cuando terminan
  de cargarse las fuentes. En escritorio (desde 980 px), la navegación de Home
  y de las páginas de sección se coloca 16 px más arriba.
- El menú compacto cambia entre icono de menú y X. Al abrirlo, aparece una capa
  que atenúa y bloquea el contenido de fondo; el panel permanece por encima de
  esa capa y puede recibir clics. Pulsar fuera cierra el menú sin activar el
  contenido que queda debajo.
- El panel y la capa se montan en un portal del documento para evitar que los
  contextos de apilado de la página los coloquen bajo el velo o las ilustraciones.
- Los SVG decorativos se ocultan a tecnologías de asistencia. Los controles
  tienen semántica nativa, nombre accesible, estado anunciado y foco visible.
  Los colores no son la única forma de comunicar selección o estado.

## Aviso de cookies

El popup «Ni galletitas ni galletitos», con una ilustración de Grumphya
pateando una galleta, se prerenderiza como `<dialog open>` en el HTML inicial de
cada ruta pública; el primer pintado ya lo contiene, sin esperar a la hidratación.
El texto informa de las cookies
propias y del almacenamiento local que se usan, y declara que no hay publicidad,
analítica externa ni cookies de terceros. La app sí cuenta de forma agregada las
vistas públicas y la selección de planes, según los límites de la política de
privacidad versión 8. El botón «Entendido» solo confirma la lectura;
no solicita consentimiento ni altera la configuración. La confirmación se
recuerda en `localStorage` (`grumphya.privacy-notice.acknowledged.v1`), no en una
cookie. Un enlace permite abrir la política de privacidad. Si el almacenamiento
no está disponible o se limpia, el popup vuelve a mostrarse. Las visitas que ya
confirmaron el aviso no lo ven ni un instante: un script inline del `<head>` de
`index.html`, con el nonce CSP, lee la misma clave de `localStorage` y añade la
clase `cookie-notice-acknowledged` a `<html>`; una regla `<style>` del mismo
`<head>` oculta `.cookie-notice` antes de que cargue la hoja del bundle. Esa
clave se mantiene sincronizada con `cookie-notice.constants.ts` y lo comprueba
`cookie-notice-head-flag.spec.ts`. Tras hidratar, `CookieNotice` promueve el
`<dialog>` a modal (`showModal`, o `aria-modal` si el navegador no lo admite),
enfoca «Entendido» y se desmonta si la confirmación existe. La imagen usa
`srcset` de 188, 376 y 570 px; en pantallas de hasta 640 px se muestra a 96 px
de ancho. Escape también lo
cierra; el diálogo mantiene el foco dentro y devuelve el foco anterior al
cerrarse. La prueba E2E específica comprueba la persistencia entre navegación y
recarga; las demás pruebas Playwright empiezan con el aviso ya confirmado.

## Revisión de temas, responsive y accesibilidad (octubre de 2026)

La revisión comparó Home en claro y oscuro y Humanos notables en ambos temas en
escritorio. Encontró el selector de tema de las secciones fuera de la fila
principal y demasiado espacio entre el hero y el contenido. El header ahora
reserva una columna para el selector en escritorio y lo coloca junto al menú
móvil en tablet; el espacio entre hero y contenido usa un valor fluido y menor.
La revisión estática de los breakpoints confirma que la navegación se sustituye
por un menú móvil hasta 979 px y que los layouts de sección se apilan. El E2E
comprueba algunas posiciones y tamaños en viewport de 390 × 844 px, incluido el
apilado de la mascota de sección y el tamaño mínimo de los campos. También
comprueba la posición de la navegación a ambos lados del breakpoint (979 y
980 px) y en escritorio a 1280 px. Estas aserciones de layout no sustituyen la
revisión visual manual en esos viewports, que sigue pendiente.

La navegación también se adapta al desbordamiento en escritorio: una prueba
E2E comprueba Home y una página de sección al cambiar el ancho, y una prueba
unitaria verifica el recálculo cuando cambia el espacio disponible o el texto
de los enlaces. El menú compacto conserva el comportamiento de teclado descrito
arriba.

En la actualización del 24 de octubre se añadieron comprobaciones del viewport
móvil de 390 px: el perfil, sus tarjetas y el documento no deben desbordar el
ancho disponible; el callout de roast pasa a una columna y «Borrar idea» mide
40 × 40 px, igual que el control de dictado cuando está disponible. Son
comprobaciones automatizadas de layout, no una revisión visual manual en un
dispositivo real. El dictado permanece oculto en Android aunque se detecte la
API de voz; la entrada escrita sigue disponible.

El menú móvil se comporta como diálogo modal: al abrir, enfoca el primer enlace;
Tab y Mayús+Tab recorren sus opciones sin salir del menú; Escape lo cierra y
devuelve el foco al disparador. El fondo de cierre no añade una parada de
teclado. El contraste de los pares base inspeccionados osciló entre 5,14:1 y
15,14:1. No se revisó cada combinación sobre ilustraciones, fondos con gradiente
ni estados interactivos.

## SEO básico

El HTML inicial de cada ruta pública prerenderizada incluye un título y una
descripción propios en español, una URL canónica absoluta de `grumphya.com` y
metadatos Open Graph y Twitter para compartirla. Todas usan la misma imagen
social local, `home-grumpy-judge.webp`, de 400 × 400 px. El HTML de reserva de
las rutas privadas o desconocidas declara `noindex` y no incluye URL canónica
ni metadatos sociales públicos. `robots.txt` permite el rastreo general y
excluye `/login`, `/crear-cuenta`, `/perfil` y `/panel-control`. La exclusión de
`/crear-cuenta` también abarca `/crear-cuenta/planes`: esa página tiene
metadatos para compartir el enlace dentro del flujo de alta, pero no se
pretende indexarla. Las reglas de `robots.txt` orientan a los rastreadores y no
protegen esas rutas ni sustituyen la autenticación del servidor.

Las fuentes variables Fredoka y Nunito Sans se sirven desde el propio proyecto;
la página no conecta con Google Fonts. Las rutas ya se cargan de forma diferida.
Durante el build, Home y las secciones públicas se prerenderizan con React en
HTML y CSS iniciales que Nginx sirve directamente. La lista está en
`apps/web/src/shared/prerendered-public-routes.json` y la misma configuración
alimenta el servidor de desarrollo. `main.tsx` hidrata el contenido con
`hydrateRoot`. Las rutas de cuenta y las que dependen de tokens o parámetros de
la URL mantienen el montaje cliente para respetar sus comprobaciones de sesión
y estado por solicitud.

Cada `<script>` del HTML prerenderizado, incluidos los de revelado de Suspense,
lleva el placeholder del nonce CSP (`addCspNonceToScripts` en
`apps/web/src/shared/prerender-csp.mjs`); `prerender-public-routes.mjs` falla el
build si una ruta conserva alguno sin nonce. Antes de añadir el nonce, el
marcado renderizado de cada ruta neutraliza las secuencias `{{`. La hoja base se enlaza en el `<head>`
de cada ruta y comprueba que existe; `sharedManifestEntries` añade el CSS de
página compartido que necesite una ruta (hoy, `/descargate`, `/lo-peor-de-lo-peor`, `/humanos-notables` y `/buenas-practicas`). Véase la regla de
CSP en [`production.md`](production.md).
Los informes Lighthouse 13.5.0 de Home y Peores ideas capturados el 29 de
octubre de 2026 entre las 15:34 y las 15:36 UTC son la línea base anterior a
los cambios de assets, skeleton y contraste descritos aquí: Home registró
rendimiento 0,79 y LCP 5,58 s; Peores ideas, rendimiento 0,56, LCP 6,63 s y
CLS 0,458, con una contribución de 0,4509 atribuida al bloque del ranking. El
informe móvil previo de Home, capturado ese día a las 14:05 UTC, registró
rendimiento 0,76 y LCP 7,38 s. Un tercer informe móvil de Humanos notables,
capturado el 30 de octubre a las 16:51 UTC antes del ajuste del skeleton,
registró rendimiento 0,87, LCP 3,33 s y CLS 0,132; Lighthouse atribuyó
0,1315 de CLS al desplazamiento del bloque «Tu turno». El ajuste actual reserva
desde el primer render las diez filas máximas con el mismo espacio entre filas
que el ranking cargado. La prueba E2E confirma que el bloque conserva su
posición al terminar la carga; hace falta otra medición Lighthouse para
confirmar el efecto en CLS y rendimiento. El informe móvil de Perspectiva
capturado el 30 de octubre a las 16:52 UTC registró rendimiento 0,92, LCP
3,33 s y CLS 0. La cadena de red muestra Nunito precargada desde el HTML y
Fredoka solicitada después de descubrirse en CSS; el titular del hero usa
Fredoka. Se añade su precarga con prioridad alta en el HTML compartido. La
prueba E2E verifica el enlace de precarga; hace falta otra medición Lighthouse
para confirmar el efecto sobre LCP. El informe móvil de Contacto sin sesión,
capturado el 30 de octubre a las 16:54 UTC, registró rendimiento 0,76, LCP
3,33 s y CLS 0,306. Lighthouse atribuyó 0,2877 del CLS al desplazamiento de
la mascota móvil mientras se resolvía la sesión; el skeleton ahora reproduce
las dimensiones del formulario anónimo y del sello. Una prueba E2E comprueba
que la altura y la posición de la mascota varían como máximo un píxel al mostrar
el formulario. En una revisión posterior se retiró la precarga móvil del SVG de
Contacto: la mascota se muestra después del contenido principal y cargarla antes
competía con los recursos iniciales. Las mascotas de sección en móvil se
representan ahora como imágenes diferidas; las versiones de escritorio
conservan sus fondos CSS.
Los ajustes publicados el 30 de octubre
para responder a los informes anteriores precargaban el telón y el público
desde `apps/web/index.html` en todas las rutas. El informe móvil de Peores ideas
del 4 de noviembre registró rendimiento 0,96, FCP 1,3 s y LCP 2,7 s; descargó
ambas imágenes decorativas con prioridad alta. El HTML base dejó de
precargarlas globalmente: Home precarga el telón de escritorio desde la
configuración de su ruta a partir de 641 px. La variante compacta
`stage-curtain-mobile-v1.webp` se precarga con `media="(max-width: 640px)"` en
Home y las rutas públicas prerenderizadas; sustituye al telón de escritorio en
Home y en el marco común de sección. El público continúa oculto y no se
precarga en móvil. Una medición Lighthouse local puntual sobre el build actual
registró para Home móvil una puntuación de rendimiento de 0,95 en tres
ejecuciones y una mediana LCP de 2,935 s; en escritorio, 1,00 y mediana LCP de
0,662 s. El recurso móvil pesa 4.162 bytes. Estos datos describen el build
actual: no constituyen una comparación causal del cambio ni se comparan contra
una línea base equivalente. La animación `scroll-rise` ya no se
aplica al bloque de marketing de
Home, cuyo titular es candidato al LCP. Una comparación local del 20 de
noviembre, con el mismo perfil móvil simulado de `performance-lab` y tres
ejecuciones por ruta, dio estas medianas: Home, 3,618 → 0,906 s; Precios,
3,232 → 2,781 s; Peores ideas, 3,232 → 2,795 s. Las puntuaciones medianas
fueron 1,00, 0,96 y 0,88 respectivamente. Es evidencia de laboratorio local,
no de producción ni de Core Web Vitals de campo. Tras retirar los fondos, el
aviso de cookies pasó a ser el elemento LCP de Precios y Peores ideas, porque
aparecía después de hidratar la aplicación. Ahora el aviso está prerenderizado
(véase «Aviso de cookies»). En una medición local con fixtures, el LCP móvil de
Peores ideas bajó de 2.864 ms a 903 ms; es laboratorio local, no
producción ni Core Web Vitals de campo.

El informe del 4 de noviembre también detectó contraste 1,67:1 en el enlace a
planes del estado anónimo del historial; el enlace ahora fija texto oscuro y
fondo claro en ambos temas. La prueba de componente verifica que ese CTA use la
regla específica. Para completar la revisión visual, medir Home, Humanos
notables, Contacto, Descárgate, alta y `/panel-control` con Lighthouse en
escritorio y móvil, ambos temas y caché fría y caliente; revisar waterfall,
bytes transferidos y cambios de layout. Las siete ilustraciones transparentes
de Perspectiva, Humanos notables, Contacto y Mi cuenta se ajustaron a los SVG
optimizados descritos a continuación. Los assets SVG sustituyen las ilustraciones PNG de la app, excepto el telón y el
público, que se conservan como WebP. Las versiones activas son SVGOMG en
`apps/web/public/assets/grumphya/`; las vectorizaciones adjuntas sin optimizar
se archivan en
`agentic-guidelines/ideas-and-designs/revision-vectorial/revision-png-svg-fase1-2026-10/svg-vectorizados-originales-adjuntos-2026-10/`,
y las salidas de SVGOMG junto con el detalle de pesos están en
`agentic-guidelines/ideas-and-designs/revision-vectorial/revision-png-svg-fase1-2026-10/svgomg-optimized/adjuntos-rondas-recientes-2026-10/`.
El isotipo activo mide 144 × 117 px y pesa 19.013 B; `admin-dashboard-audit.svg`
mide 900 × 900 px y pesa 73.585 B. No se ha medido el efecto de este cambio
en Lighthouse.
`worst-ideas-wall.webp`, usado en el hero de Peores ideas (`WorstIdeasPageHero`, propio de la página, con carga eager y `fetchPriority="high"` porque es el LCP), mide 600 × 480 px y
pesa 44.232 B. El antiguo sello S4 del footer usaba una variante móvil de
84 × 84 px y 4.788 B para pantallas de hasta 767 px, y una imagen principal de
128 × 128 px y 7.550 B en tamaños mayores. La integración actual usa el widget
de `desarrolloseguro.org`, cargado desde el proyecto independiente con el nonce
CSP. No hay una medición Lighthouse posterior que cuantifique su coste de red o
JavaScript. En el ranking
público, el skeleton
representa las diez filas máximas y conserva la altura de la tarjeta al recibir
una respuesta con diez resultados. Se muestra inmediatamente, sin el retraso
del skeleton compartido, para evitar dejar el bloque vacío durante la carga; la
comprobación E2E mide ese caso límite en móvil. No hay una medición Lighthouse
posterior que permita atribuir una mejora de CLS a este cambio o a la precarga de
fuente.
En Descárgate, el hilo no tiene desplazamiento interno: forma parte del flujo
de la página en todos los breakpoints. El compositor es un bloque pegajoso
(`.roast-dock`) al pie de la tarjeta del chat. Una prueba E2E comprueba que el
hilo sigue en el flujo de la página. Son verificaciones de layout y contraste,
no una medición CLS de Lighthouse.
`cookie-kick.webp`, usado por el aviso de privacidad, mide 570 × 380 px y pesa
24.308 B. El aviso selecciona ahora con `srcset` variantes WebP de 188 px
(7.068 B) y 376 px (16.784 B), y conserva el original de 570 px para pantallas
de mayor densidad. A 188 px, la variante pesa un 70,9 % menos que el original;
a 376 px, un 30,9 % menos. Los archivos originales siguen disponibles. Esta
reducción de bytes no confirma por sí sola una mejora de puntuación: hace falta
una nueva medición Lighthouse tras desplegar el cambio. La conversión de
`audience-rounded.png`, `home-grumpy-judge.png` y `cookie-kick.png` a WebP
conserva transparencia y reduce el peso conjunto de 645.212 B a 460.094 B
(185.118 B, aproximadamente un 28,7 %); no se ha medido un cambio de puntuación
Lighthouse para esa conversión.
Las versiones SVGOMG de la ilustración de Descárgate y de las dos tarjetas de
tono pesan 205.536 B en conjunto: `descargate-boxing-bag.svg`, 67.914 B;
`idea-tone-soft-bandage-v2.svg`, 72.991 B; y `idea-tone-hard-boxing-v2.svg`,
64.631 B. Las tres conservan transparencia. La ilustración de Descárgate se sirve
como WebP derivado en `RoastHero` (el SVG queda como original); las tarjetas de tono usan hoy los PNG
`idea-tone-soft-bandage-v3.png` e `idea-tone-hard-boxing-v3.png` (sección
«Controles y temas»), por lo que los SVG v2 no tienen referencias activas.

Las ilustraciones de contenido que aparecen más
abajo o dentro de un diálogo llevan `loading="lazy"` y `decoding="async"`;
esta decisión no debe extenderse a una ilustración que sea el LCP inicial de
una ruta. Las diez posiciones del ranking de Peores ideas son un `<ol>` con
`aria-label`; el número visual va en un `<span>` con `aria-hidden`, para que no
se anuncie por duplicado, y la altura de las posiciones vacías coincide con la
de las ocupadas. El estado vacío del historial tiene un fondo oscuro explícito en
tema oscuro para conservar el contraste de su texto claro.

Las precargas de Nunito Sans y Fredoka ahora sirven subconjuntos WOFF2 con los
caracteres latinos y símbolos empleados por la interfaz española. Los originales
se conservan como respaldo. Los subconjuntos mantienen los ejes variables y
reducen la descarga conjunta de 295.264 B a 163.376 B (131.888 B menos, un
44,7 %). Los caracteres fuera del subconjunto usan las fuentes de reserva del
sistema; hay que validar visualmente las rutas públicas y volver a medir
Lighthouse en producción para confirmar el efecto en LCP y puntuación.
La ilustración decorativa inferior de Home en móvil se solicita con carga
diferida y prioridad baja, porque aparece después del contenido inicial y no es
el LCP previsto. La ilustración del hero de escritorio conserva su carga normal.

## Ranking público de ideas rechazadas

La ruta `/lo-peor-de-lo-peor` presenta «El muro de la vergüenza». Antes de enviar una idea, el formulario avisa: «Si rechazamos tu idea, podemos mostrar un título filtrado y su número de recepciones en «Peores ideas». El filtro no garantiza anonimato. Consulta la política de privacidad.» En móvil, el aviso deja 12 px de separación antes de la acción «Adelante». Primero,
`WorstIdeasRankingCard` presenta una sola tarjeta con dos pestañas WAI-ARIA
(«Esta semana» y «Desde el inicio»). La semanal, de `GET /api/worst-ideas`, es la
predeterminada; la histórica, de `GET /api/worst-ideas/all-time`, se abre sola
solo si la semanal llega vacía y la persona no ha elegido pestaña. Las flechas,
Inicio y Fin mueven el foco entre pestañas. La tarjeta se compone de
`worst-ideas-ranking-tabs.tsx`, `worst-ideas-ranking-panel.tsx` y
`worst-ideas-ranking-slots.tsx`; el estado llega de `useWorstIdeasRankings`, que
combina dos `useWorstIdeasRanking`, y las reglas de pestaña viven en
`ranking-tabs.rules.ts`. No incluyen filas de ejemplo. El alto es fijo para
diez posiciones: tres notas fijadas y siete filas, también en carga, error y
lista vacía, de modo que los estados no provoquen CLS. Cada posición muestra un
número visual oculto para lectores de pantalla, el título seguro y la cantidad
como «N veces» o «1 vez» (`ranking-count.format.ts`), con una barra decorativa
`aria-hidden`. El pie aclara que no se muestran autor ni texto original. Cada
endpoint limita su ranking a diez ideas y los componentes validan el contrato de
cada fila. En escritorio (≥980 px), la columna «Tu historial» queda fija junto
a la tarjeta (`position: sticky`).

Mientras esperan las respuestas, anuncian la carga de cada ranking. Si una
petición falla o el JSON no cumple el contrato, su bloque muestra un mensaje
genérico y un botón «Volver a intentarlo». Una respuesta válida vacía se muestra
como un estado informativo, y una lista con datos se presenta como lista
ordenada con nombre accesible. Las peticiones se cancelan al desmontar cada
componente; no se reflejan detalles internos del error.

Las filas y mensajes mantienen texto oscuro sobre superficies claras también
en el tema oscuro. En pantallas estrechas las filas reducen sus columnas,
espaciado y tipografía para conservar la lectura del puesto, título y cantidad.
El endpoint y el DTO se especifican en `agentic-guidelines/Dtos.md`; la
implementación automatizada está cubierta en
`apps/web/src/features/worst-ideas/worst-ideas.spec.tsx` (tarjeta y pestañas),
`apps/web/src/features/worst-ideas/ranking-tabs.rules.spec.ts`,
`apps/web/src/features/worst-ideas/ranking-count.format.spec.ts`,
`apps/web/src/features/worst-ideas/worst-ideas-page-hero.spec.tsx` y
`apps/web/src/views/section-pages/worst-ideas.spec.tsx`.

El ranking histórico ordena por cantidad total de recepciones, de mayor a
menor, y usa el título seguro ascendente para desempatar. El semanal mantiene
ese orden aplicado a las recepciones de la semana. El score de rúbrica
almacenado no cambia la posición de ninguno de los dos rankings. La tabla
histórica se inicia con los registros que siguen disponibles en el corpus al
instalar su migración; no puede reconstruir ideas que ya se habían purgado.

## Historial privado de ideas rechazadas

La tarjeta «Tu historial» la presenta `WorstIdeasUser` y consulta
`GET /api/account/worst-ideas` mediante el adaptador autenticado. La API requiere
una sesión activa y determina el propietario desde el access JWT validado. El
frontend no envía identificador de usuario. La lista muestra título seguro y
número de recepciones propias para esa idea, con cantidad descendente y título
ascendente como desempate.

La tarjeta distingue carga, error recuperable, persona sin sesión, historial
vacío e historial con datos. Sin sesión invita a crear una cuenta; con sesión
pero sin rechazos explica que el historial aparecerá al enviar una idea que sea
rechazada. Los errores permiten reintentar y no exponen datos del servidor. El
historial está limitado a diez filas, es privado, no se guarda en `localStorage`
y no muestra texto original, score, autor, embedding ni identificadores
internos. La migración
`018_user_rejected_ideas.sql` inicia el seguimiento sin retrocargar rechazos
anteriores. La API limita este endpoint a 30 solicitudes por minuto y dirección
IP, además del tope general de 120; ambos límites son locales al proceso y no
se comparten entre réplicas.

## Ranking de roast «Faltón máximo»

La sección `/descargate` obtiene `GET /api/roast-ranking` y presenta hasta diez
cuentas activas con consentimiento de ranking vigente y mensajes de roast contabilizados. Destaca el primer puesto
como ganador y coloca los puestos 2–10 en una tabla. Solo muestra el alias y el
contador acumulado; el endpoint no expone IDs, correos ni mensajes enviados.
En escritorio, el ranking ocupa la columna derecha junto al chat; en pantallas
estrechas queda debajo del chat. La interfaz valida el límite de diez y la
forma de cada fila, y contempla carga, error recuperable y lista vacía.
El endpoint tiene un límite dedicado de 30 solicitudes por minuto y dirección IP,
además del límite general de la API; los contadores son locales al proceso.

## Descárgate: hero, cupo y conversación

El botón de enviar el mensaje de roast, junto al campo de texto, muestra el texto
visible «Enviar» y usa el botón estándar compacto.

- El título «Descárgate a gusto» cabe en una línea. En escritorio el texto no
  reserva el hueco de la mascota compartida; hasta 640 px el título ocupa todo el
  ancho y la bolsa queda junto a la introducción.
- El hero es `RoastPageHero`, renderizado en el HTML inicial. Es una bolsa de
  boxeo WebP (`descargate-boxing-bag-480.webp`, con variante de 240 px) que se
  balancea al enviar un mensaje. El contador de balanceos vive en
  `RoastSwingProvider`, compartido por el hero y el contenido diferido. La
  animación se desactiva con `prefers-reduced-motion: reduce`.
- El cupo de visitantes y de cuentas sin Faltón se muestra como guantes
  (disponible, usado o pendiente mientras carga). Con Faltón, un contador
  compacto «N/11». Las cuentas de administración ven ∞. Todos tienen etiqueta
  accesible.
- Los intercambios de demostración se prerenderizan y se muestran mientras el
  cupo está completo o sin cargar y no hay envíos previos. Evitan un salto de
  diseño al hidratar.
- El envío muestra el mensaje al instante, con un indicador de escritura. Si la
  petición no llega al servidor o la respuesta falla, el borrador vuelve al
  compositor y el par pendiente se retira.
- Caso límite conocido: si el servidor responde 200 con una respuesta que no
  supera la validación del cliente, el borrador también se restaura. Reenviarlo
  genera una `Idempotency-Key` nueva (`requestRoast`), por lo que puede
  contabilizarse otro envío.
- El compositor es un bloque pegajoso al pie de la tarjeta del chat en todos los
  breakpoints. El hilo no tiene desplazamiento interno.
- Durante el envío, el campo sigue enfocable y de solo lectura (`readOnly`, no
  `disabled`, para no perder el foco). Se deshabilita cuando no quedan intentos
  o mientras el cupo aún no se conoce.
- Una prueba E2E comprueba que el enlace al plan Faltón mantiene al menos 4,5:1
  de contraste en ambos temas, en reposo y en hover.
- Medición Lighthouse de laboratorio local (build con fixtures, tres ejecuciones,
  medianas; no es producción ni Core Web Vitals de campo), antes (origin/main)
  → después:
  - `/descargate` móvil: CLS 0,046 → 0; LCP 3.017 → 3.003 ms (sin cambio). El
    elemento LCP de Lighthouse es el párrafo del aviso de cookies
    (`p#cookie-notice-copy`). Una sonda Playwright con throttling real sitúa el
    LCP en el h1 hacia 1,6 s. Hipótesis no verificada: el cronograma simulado de
    Lighthouse atribuye el pintado a después de las fuentes web (Fredoka y Nunito,
    unos 165 KB). Pendiente de seguimiento.
  - `/descargate` escritorio: LCP 730 → 627 ms; CLS 0,017 → 0,032 (pie de página,
    por debajo de 0,1).
  - `/lo-peor-de-lo-peor` móvil: LCP 2.864 → 903 ms. Su CLS de 0,175 es previo y
    procede de la tarjeta del ranking.
  - `/` y `/precios`: sin cambio apreciable (LCP en torno a 905 ms).
  - Accesibilidad y buenas prácticas: 100 en las cuatro páginas.
  - `/descargate` móvil: unos 36 KB de imágenes transferidas.
- El placeholder del campo es «¿A ver si me haces sudar?». Las burbujas de
  respuesta usan el isotipo de Grumphya como avatar decorativo.
- El aviso de plan es un banner a ancho completo con la ilustración en WebP
  diferido (`roast-plan-callout-220/440.webp`). Solo lo ven visitantes sin
  sesión o cuentas sin Faltón activo.
- El ranking muestra un skeleton con la altura de sus diez filas para que la
  tarjeta no cambie de tamaño al cargar.

## Planes

`/precios` y `/crear-cuenta/planes` renderizan la misma vista de planes. Su hero
propio, `PricingPageHero`, se renderiza en el HTML inicial con `plans-coffee.svg`
(decorativa, `alt` vacío) y no depende de las tarjetas cargadas. Los datos de
Iluminado, Faltón y UltraChachi viven en `pricing-plans.constants.ts`.

- UltraChachi es la tercera tarjeta y columna, con el mismo formato que Iluminado y
  Faltón: 3 columnas desde 981 px; de 641 a 980 px, 2 columnas con UltraChachi
  ocupando el ancho completo de la segunda fila; hasta 640 px, 1 columna. Después de
  las tarjetas va la promesa "Un mes, sin renovación automática…".
- El botón de UltraChachi es el botón estándar con el texto "Elegir UltraChachi" y abre
  la lección (no contrata nada). Su descripción accesible es la nota
  "* No contratable. Respira.". La tarjeta no lleva sello. Los botones «Elegir
  Iluminado» y «Elegir Faltón» también usan el estándar.
- El error de selección y el aviso de desafío anti-abuso aparecen dentro de la
  tarjeta del plan que los provocó, bajo su botón.
- Los botones llegan deshabilitados en el HTML prerenderizado y se activan al
  hidratarse la página, para que un clic temprano no se pierda. No se
  deshabilitan mientras se comprueba la sesión. Un clic pendiente
  muestra "Preparando…" y continúa cuando la sesión se resuelve. Mientras un plan
  está en curso, los demás botones quedan deshabilitados, también mientras el
  navegador sale hacia el perfil o el alta. Si la persona abandona la página antes
  de que termine la selección, no se la redirige.
- Etiquetas y textos pequeños no bajan de 13 px (0,8125 rem).

## Login y alta

`/login` y `/crear-cuenta` muestran `SocialLoginJoke`
(`apps/web/src/shared/components/social-login-joke.tsx`): un separador «o» y el
botón «Accede con Gúguel», una broma sobre el acceso con terceros. El icono es
propio y ni el botón ni el icono usan el nombre o el logo de Google. El botón no
envía el formulario ni contacta con ningún tercero: abre un diálogo
(`LessonDialog`, el mismo que usa la tarjeta UltraChachi) que explica por qué no
existe ese acceso. Al cerrarlo, el foco vuelve al botón.

## Contacto

`/contacto` tiene un hero propio, `ContactPageHero`, que se renderiza en el HTML
inicial con `contact-hero-phone.svg` (decorativa, `alt` vacío) junto al título,
también en móvil. Sin sesión, la vista muestra `AnonymousContactDemo`; con sesión,
`SubmitContactMessage`. El marco compartido ya no añade una mascota de Contacto al
final de la página en móvil.

- La frase «Prometemos leerlo. Algún día. Quizá con café.» se ve en todos los anchos
  con `contact-message-tube.svg`. Por debajo de 980 px es una franja compacta bajo la
  tarjeta, con la ilustración de 76 px; desde 980 px es un aside alineado arriba, con
  la ilustración de 128 px y sin elevación al pasar el cursor.
- Enfocar o pulsar cualquier campo, o enviar el formulario, abre el diálogo y desvanece
  el formulario. El diálogo no muestra etiqueta superior. Tanto la nota de la tarjeta
  como el texto del diálogo enlazan a `/login` con la clase `contact-login-link`.
- Al cerrar cualquiera de los dos diálogos, el de demostración o el aviso de
  verificación (botón, Escape o cierre nativo), el foco vuelve al título de la tarjeta
  «Escribe lo que nadie te ha pedido» y el diálogo no se reabre. Nunca vuelve a un
  campo, porque enfocar un campo abre el diálogo.
- La comprobación de correo pendiente de verificación se ejecuta una vez al montar
  (`use-pending-verification-once.ts`) y su resultado se reutiliza en cada foco. Si la
  respuesta es desconocida (error de red), cuenta como no pendiente y se vuelve a
  consultar en el siguiente foco. Si
  hay una verificación pendiente, se abre el diálogo de verificación en lugar del de
  demostración.
- La nota y la etiqueta de la tarjeta usan al menos 13 px (0,8125 rem) y los campos,
  16 px en todos los anchos. Los campos de la demostración no tienen `name` y llevan
  `autocomplete="off"`: el formulario no envía nada y el navegador no lo autocompleta.
- Mientras se comprueba la sesión, el esqueleto reserva la misma forma de franja o
  aside que el estado anónimo, para que el cambio no desplace el contenido.
- En escritorio el widget de la derecha (mascota) queda fijo bajo el navbar
  (`position: sticky`, ≥980 px) mientras se desplaza el formulario; en móvil y
  tablet se apila sin fijar.
- Los textos viven en `contact.constants.ts`.

## Humanos notables

La sección `/humanos-notables` tiene un hero propio, `NotableHumansPageHero`,
que se renderiza en el HTML inicial con la ilustración `notable-humans-hero.svg`
y no depende del ranking cargado. Debajo, la tarjeta muestra una clasificación
de diez puestos fijos, con los mismos datos que obtiene `NotableHumans` desde
`GET /api/best-users`:

- Los puestos 1–3 forman un podio. En el DOM aparecen en orden 1, 2, 3; en
  escritorio (a partir de 641 px) se ven como 2-1-3 mediante `grid-column`. En
  escritorio el primero tiene avatar de 112 px y su tarjeta ocupa un 10 % más de
  ancho; el segundo, avatar de 84 px y el ancho actual; el tercero, avatar de unos
  73 px y su tarjeta un 10 % menos de ancho.
- Los puestos 4–10 son filas compactas. Un hueco libre muestra «Hueco libre. ¿El
  tuyo?» (en el podio, «Hueco libre»).
- La posición usa ranking de competición: con empate, 1, 2, 3, 4, 4, 6. Visualmente
  el empate aparece como «4=»; los lectores de pantalla anuncian «Puesto 4, empate.».
- Carga, error con reintento, lista vacía y lista con datos ocupan la misma altura
  fija, para que la tarjeta no se desplace al cargar.
- Los avatares tienen dimensiones fijas; desde el sexto puesto se cargan de forma
  diferida y, si falla la imagen o no existe, muestran la inicial del alias.
- Ningún texto de la sección baja de 12 px.
- Debajo del ranking hay una franja con el botón estándar «Probar una idea», a la
  derecha, que enlaza a `/`.

La API limita la lista a diez cuentas activas con consentimiento de ranking
vigente y solo devuelve alias y cantidad de aprobaciones. No muestra ideas
aprobadas ni usa datos de demostración. Las reglas de orden y posición están en
`notable-humans-ranking.rules.ts`, el formato de texto en
`notable-humans-ranking.format.ts`, y la presentación en
`components/BestUsers*.tsx`. El endpoint tiene un límite dedicado de 30
solicitudes por minuto y dirección IP, además del límite general de la API; los
contadores son locales al proceso.

## Errores

Las rutas desconocidas muestran el 404 con la criatura indicando una puerta
equivocada; los fallos de renderizado muestran el 500 con una llama pequeña y
la mascota tranquila; y el límite temporal de creación de perfiles muestra el
429 con la criatura impaciente. Las tres pantallas heredan navegación, telón,
público, tema y pie del marco común; cada una usa una ilustración SVG
transparente que integra mascota, accesorios, proporción y solapes de su lámina:
puerta, tarima y cartel de X en 404; brasero con llama en 500; señal de mano y
barrera en 429. El copy y las acciones permanecen como contenido HTML.
El copy, los siguientes pasos y las rutas locales de revisión están descritos
en [`error-pages.md`](error-pages.md).

## Código fuente principal

- Composición Home y copy del hero: `apps/web/src/views/home.tsx`; la mascota
  animada (parpadeo y seguimiento de la pupila) es `HomeMascot` en el mismo
  fichero.
- Cabecera, navegación, menú móvil y selector de tema compartidos:
  `apps/web/src/shared/components/site-header.tsx` y sus componentes
  `site-navigation.tsx`, `site-mobile-menu-trigger.tsx` y
  `site-theme-toggle.tsx`.
- Rutas y etiquetas comunes de navegación:
  `apps/web/src/shared/navigation/site-navigation.constants.ts`.
- Marco común, hero y pie de las secciones:
  `apps/web/src/shared/components/section-page-frame.tsx`.
- Metadatos e imports por sección: `apps/web/src/views/section-pages/`; selección
  del marco en `section-page.tsx` y carga diferida en `section-page-content.tsx`.
- Tipografía y estilos base: `apps/web/src/shared/styles/base.scss`.
- Composición y adaptación de Home: `apps/web/src/views/home.scss`.
- Estilos del marco de secciones: `apps/web/src/shared/components/section-page-frame.scss`.
- Descárgate: `apps/web/src/features/roast/roast-page-hero.tsx` (hero eager),
  `roast-swing-context.tsx` (estado compartido), `components/RoastHero.tsx`,
  `RoastQuota.tsx`, `RoastExchange.tsx` y `RoastPlanCallout.tsx`.
- Humanos notables: `apps/web/src/features/notable-humans/` (hero eager
  `notable-humans-page-hero.tsx`, contenedor `notable-humans.tsx`, reglas de
  ranking y formato, y `components/BestUsers*.tsx`).
- Planes: `apps/web/src/features/pricing/` (hero eager `pricing-page-hero.tsx`,
  contenedor `pricing.tsx`, datos `pricing-plans.constants.ts` y
  `components/PricingPlanCard.tsx` y `PricingUltraCard.tsx`).
- Contacto: `apps/web/src/features/contact/` (hero eager `contact-page-hero.tsx`,
  contenedor `contact.tsx`, textos `contact.constants.ts`,
  `components/anonymous-contact-demo.tsx` y `hooks/use-pending-verification-once.ts`).
- Estilos compartidos del menú móvil y controles de navegación:
  `apps/web/src/shared/components/mobile-navigation.scss`.
- Acceso paródico y diálogo de lección compartidos:
  `apps/web/src/shared/components/social-login-joke.tsx` y `lesson-dialog.tsx`.
