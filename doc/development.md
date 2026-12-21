# Desarrollo local

## Requisitos

- macOS, Linux o Windows con Node.js `^26.13.1` y pnpm 12. El repositorio fija Node 26.13.1 en `.node-version` y `.nvmrc`; con nvm, actívalo desde la raíz con `nvm use`. Los rangos admitidos están definidos en `package.json`.
- Docker Desktop y PostgreSQL 17 con extensión pgvector 0.8.x (arranca con Compose).
- Para tests E2E: navegador Chromium de Playwright.

El proyecto usa su propio contenedor aislado de PostgreSQL; el puerto publicado predeterminado es 5433. Si otro proyecto ya ocupa ese puerto, cambia `GRUMPHYA_DB_HOST_PORT` en `.env.docker`; para el flujo mixto con API en el host, cambia además `PGPORT` al mismo puerto. En Compose la API conecta a `db:5432` por la red interna.

## Preparación local

```sh
pnpm install
pnpm dev:setup
```

## Comprobación local antes de CI

Antes de hacer commit/push de un cambio que pueda afectar a CI, al bundle de
release o al despliegue, ejecuta primero las puertas locales equivalentes. Empieza
por los contratos y tests dirigidos; para cambios de producción o auditoría usa el
preflight aislado documentado en [CI/CD](ci-cd.md):

```sh
bash scripts/release/test-production-compose.sh "$(git rev-parse HEAD)" --audit-only
```

Este preflight no consume minutos de GitHub Actions, no toca el VPS y mantiene
`AUDIT_ENABLED=false`. Ejecuta E2E solo cuando la evidencia indique que el cambio
puede afectar al navegador o al runtime E2E; deja registrada la decisión y las
puertas que sí se ejecutaron.

Este checkout usa un worktree enlazado y el sandbox puede no tener permisos para su
índice Git o para el socket de Docker. Cuando un comando vaya a escribir `.git` o a
usar Docker, ejecútalo desde el primer intento con el acceso elevado de la terminal;
no repitas antes la misma operación fallida en el sandbox. Esa elevación solo cubre
el índice Git y el daemon Docker locales, no concede acceso al VPS ni inicia Actions.

`pnpm dev:setup` crea o completa `.env.docker`, `.env.openai` y `.env` con permisos `0600`; genera credenciales PostgreSQL aleatorias y conserva la configuración existente. `.env.docker` separa la contraseña bootstrap de PostgreSQL de la contraseña del rol de aplicación. Todos están excluidos de Git. No copies esos valores a producción. Para E2E, instala Chromium una vez con `pnpm --filter @grumphya/web exec playwright install chromium`.

## Arranque

### Stack completo en Docker

Para revisión local con base de datos persistente, prepara primero los archivos
de entorno locales con `pnpm dev:setup`. Configura una contraseña fuerte `ADMIN_PASSWORD` en `.env` para el
aprovisionamiento explícito local de Jappy; `OPENAI_API_KEY` solo hace falta para las funciones
de IA. Compose requiere esos archivos; no copies sus valores a documentación o
Git. Después arranca o renueva los tres servicios:

```sh
docker compose --env-file .env.docker up -d --build --force-recreate --wait
```

Compose espera a que `db`, `api` y `web` estén sanos. Los puertos se publican
solo en loopback: PostgreSQL `127.0.0.1:5433`, API `127.0.0.1:3000` y web
`127.0.0.1:5173`. Si cambias el puerto publicado de PostgreSQL, ajusta
`GRUMPHYA_DB_HOST_PORT` en `.env.docker` y recrea los servicios. La API dentro
de Compose conecta a `db:5432` por la red Docker, así que `PGPORT` no necesita
cambiar. En el flujo mixto (API ejecutada en el host), alinea también `PGPORT`
con el puerto publicado y reinicia los procesos.

Jappy no cambia cuando se inicia la API. Después de que PostgreSQL esté
disponible, crea la cuenta local de forma explícita; las ejecuciones siguientes
no cambian su contraseña:

```sh
dotenv -e .env.docker -e .env -- pnpm --filter @grumphya/api provision-admin
```

Para cambiar la contraseña de forma deliberada y revocar las sesiones activas,
actualiza `ADMIN_PASSWORD` en `.env` y ejecuta:

```sh
dotenv -e .env.docker -e .env -- pnpm --filter @grumphya/api change-admin-password
```

La base vive en el volumen con nombre de Compose `grumphya-postgres-data`.
Reiniciar o recrear contenedores, incluido el comando anterior, conserva ese
volumen y los datos. Para detener y retirar contenedores/red sin borrar la base:

```sh
docker compose --env-file .env.docker down
```

No uses `docker compose down -v`: `-v` elimina también el volumen y borra los
datos persistidos, incluidos los avatares. La API mantiene los WebP aprobados
en el volumen separado `grumphya-avatar-data`, montado en
`/workspace/var/avatars`; la migración de la base conserva la clave opaca que
localiza cada archivo. `docker compose down` y `up --build --force-recreate`
conservan ambos volúmenes. La operación de baja elimina el archivo de avatar
asociado al usuario además de sus datos SQL. La configuración de puertos,
healthchecks y montaje está en
[`compose.yaml`](../compose.yaml); el build y los puertos expuestos están en
[`Dockerfile`](../Dockerfile), y [`.dockerignore`](../.dockerignore) excluye
archivos de entorno y artefactos locales del contexto de build.

Los servicios API y web usan el usuario sin privilegios `node` de la imagen;
el build asigna `/workspace` a ese usuario antes de cambiar la identidad de
runtime. Los entrypoints `docker/api-entrypoint.sh` y
`docker/postgres-development-entrypoint.sh` configuran el bootstrap local de PostgreSQL sin TLS;
`docker/postgres-entrypoint.sh` mantiene el contrato de producción con sus secretos y TLS.
El entrypoint de API lee desde `/run/secrets` solo los ajustes que necesita.
El contenedor de API recibe el secreto de DB como
`PGPASSWORD` y elimina `GRUMPHYA_DB_PASSWORD` del entorno antes de iniciar
NestJS. Además, aplica una allowlist distinta a cada archivo: `.env.docker`
solo puede definir credenciales de PostgreSQL, JWT y HMAC; `.env.openai` solo
configuración de proveedor, modelo, razonamiento y timeout; `.env` solo carga
`OPENAI_API_KEY` al contenedor. El comando explícito de aprovisionamiento local
lee `ADMIN_PASSWORD` desde `.env`; la API no la recibe al arrancar. Así, un
archivo de proveedor no puede sobrescribir secretos de DB o autenticación.

Compose usa secretos respaldados por archivos locales: se montan en los
contenedores como archivos y no se copian a la imagen gracias a
`.dockerignore`. En Compose local esos archivos no equivalen a un secret manager
cifrado en reposo; protégelos con permisos del sistema, mantenlos ignorados por
Git y no muestres sus contenidos. `docker compose --env-file .env.docker config`
debe mostrar las rutas de los secretos, no sus valores.

La moderación de avatares también necesita el `OPENAI_API_KEY` existente en
`.env`. Desde el perfil, el editor presenta el avatar en un diálogo circular con
selector de imagen, arrastre para encuadrar, controles de desplazamiento y zoom
de 1× a 3×, y previsualización final. El navegador genera mediante canvas un
recorte JPEG de 128 × 128; la máscara circular solo afecta a la presentación.
Al guardar, el endpoint requiere Bearer y `Origin` exacto de `WEB_ORIGIN`,
acepta una sola parte multipart llamada `avatar` de hasta 5 MiB y limita a tres
subidas por minuto/IP en cada proceso. El backend comprueba de nuevo que el
formato decodificado coincide con el MIME declarado (JPEG, PNG o WebP; rechaza
SVG y archivos disfrazados), limita la entrada a 20 megapíxeles y normaliza la
imagen a WebP de 128 × 128 con orientación corregida y metadatos descartados.
`omni-moderation-latest` recibe ese WebP final, nunca los bytes originales ni el
JPEG temporal del recorte. Si falta la clave, el proveedor no responde o su
respuesta no puede validarse, no se almacena el avatar. Los errores de
moderación, almacenamiento y actualización de cuenta se devuelven como `503`
genérico; carga multipart inválida devuelve `400` y exceso de tamaño `413`, sin
filtrar detalles internos. La moderación automática no garantiza que una imagen
sea apta ni detecta todo contenido; tampoco sustituye una revisión humana. La
política de privacidad versión 8 en `/politica-de-privacidad`. La configuración
real de proveedores, copias y logs debe verificarse antes de producción. No subas contenido conocido o sospechoso de
abuso sexual infantil: esta moderación no está diseñada para detectarlo.

### Arranque mixto con Node y base en Docker

Para desarrollar con Vite y NestJS ejecutados en el host, usa el flujo mixto:

En una terminal:

```sh
pnpm dev
```

Puedes ejecutar este comando directamente en la terminal integrada de Visual
Studio Code (`Terminal > New Terminal`). Los procesos de Vite y NestJS heredan
esa terminal, por lo que los mensajes `[infra]` aparecen allí en cada arranque;
no dependen de la consola del navegador ni de una extensión de VS Code.

El arranque ejecuta comprobaciones acotadas y las imprime siempre por líneas en
la terminal:

```text
[infra] PostgreSQL levantado OK
[infra] pgvector 0.8.7 habilitado OK
[infra] NestJS levantado OK
[infra] Comunicación React/Vite → NestJS OK
[infra] Health check completo: frontend, API y base de datos OK
```

El proyecto utiliza una única base PostgreSQL; `pgvector` es una extensión de
esa base, no una segunda base de datos. Por eso se muestran dos comprobaciones
separadas para dejar verificadas ambas capacidades.

- Web: <http://127.0.0.1:5173>
- API: <http://127.0.0.1:3000/api/health>
- PostgreSQL: `127.0.0.1:5433` (contenedor `db`).
- API directamente accesible solo en loopback (`127.0.0.1`).
- Vite reenvía `/api` a NestJS.

Para parar web/API: `Ctrl+C`. Para parar y retirar el contenedor sin borrar sus datos: `pnpm db:down`. El volumen de Docker conserva la base al detenerla.

## Calidad y build

```sh
pnpm format:check
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

El hook `pre-commit` de Husky ejecuta `pnpm quality:static`, las comprobaciones
baratas de CI. El hook `pre-push` ejecuta `pnpm migrations:check` en cada push que
no sea un borrado de rama y `pnpm quality:verify` (tests y build) una vez por push
que publique commits; cuando el destino incluye `main`, además ejecuta SonarQube y
E2E. Para ejecutar localmente las puertas de CI dentro del runner aislado, usa
`bash scripts/ci/ci-local.sh`; admite `all` (por defecto), `quality`, `e2e` y `audit`
para ejecutar un solo grupo. Consulta [CI/CD](ci-cd.md) para los requisitos,
artefactos y comprobaciones que solo se pueden realizar en GitHub.

### Organización para revisión humana

El código de las features se organiza según SOLID y la regla de responsabilidad
única. La
separación se decide por responsabilidad, nunca por el número de líneas: aunque
un módulo resultante tenga cinco líneas, se mantiene separado si contiene un
tipo, una constante, una operación de datos, una validación o una pieza de
presentación con una razón de cambio distinta.

La convención es:

- `*.models.ts`: contratos y tipos propios de la feature.
- `*.constants.ts`: constantes y copy con significado de negocio.
- `*.validation.ts`: validación de datos externos.
- `*.service.ts`: operaciones contra la API o persistencia.
- `use-*.ts`: estado, efectos y coordinación.
- `components/`: presentación y componentes propios de la feature.
- `feature-name.tsx`: contenedor que compone el flujo.

Esta estructura está pensada para que una revisión humana pueda localizar cada
decisión sin leer un archivo que mezcle responsabilidades. No se crean
divisiones artificiales para reducir líneas: una vista estática puede seguir
siendo un único componente cuando su única responsabilidad es presentar esa
vista. Consulta [Arquitectura y revisión humana](architecture-and-code-review.md)
para la lista completa y la regla de alcance.

## Estilos de la interfaz

La app web usa Sass/SCSS en tiempo de compilación. Vite procesa `.scss` y activa
la división de CSS para separar los estilos asociados a cada importación
dinámica. `main.tsx` carga solo la base global; Home, el marco de secciones y
cada funcionalidad importan su hoja SCSS junto a su código. `App` carga Home o
la página de sección de forma diferida. `section-page.tsx` compone el marco;
`section-page-content.tsx` carga solo la funcionalidad de la ruta actual. Las
definiciones de ruta están separadas por sección en
`apps/web/src/views/section-pages/`.

La navegación común de Home y del marco de secciones vive en
`shared/components/site-header.tsx`, con sus enlaces centralizados en
`shared/navigation/site-navigation.constants.ts`.

Ubica los estilos según su alcance: una funcionalidad en su propio directorio;
los estilos realmente usados por dos o más funcionalidades en `shared/`.
Prefiere `.module.scss` para estilos encapsulados de componentes nuevos o ya
migrados. El CSS legado separado por vistas conserva algunos selectores globales
mientras se convierten gradualmente; no se debe volver a añadir ese CSS a una
hoja global única.

### Previsualizar páginas de error

Con Vite en desarrollo, abre `/__preview/errors/404`,
`/__preview/errors/429` o `/__preview/errors/500`. Estas rutas fuerzan solo la
presentación: no consumen cuota ni simulan respuestas de la API. Consulta
[`error-pages.md`](error-pages.md) para los casos conectados y sus límites.

## Dictado de ideas

`transcriptUserIdea` ofrece dictado temporal en español (`es-ES`) mediante la
Web Speech API cuando el navegador admite reconocimiento en el dispositivo.
La integración requiere `processLocally = true`, comprueba que el paquete local
de español esté disponible y lo instala en el dispositivo si hace falta. No
inicia reconocimiento remoto como alternativa. Pulsa «Dictar idea» para
solicitar el permiso del navegador; la transcripción se añade al campo y queda
editable antes de enviar. Si el navegador no ofrece la API necesaria para
reconocer voz localmente, el control no aparece. Si la API está presente pero
no hay paquete local de español o se deniega el permiso, se muestra un mensaje
y la escritura manual sigue disponible. Al desmontar el control se detiene la
sesión activa. La función se oculta en Android: no se considera suficiente la
presencia de la API para garantizar el modo local en esos navegadores.

El audio no se envía al servidor de Grumphya ni a un servicio remoto de
transcripción. La descarga inicial del paquete de idioma la gestiona el
navegador. Esta API es experimental y no está disponible en todos los
navegadores; la función permanece desactivada donde no se puede garantizar el
procesamiento local. El texto transcrito no se envía ni guarda por este flujo.
El adaptador reusable está en
`apps/web/src/shared/utils/speech-to-text.ts`; la interfaz propia de esta
feature está en `apps/web/src/features/transcript-user-idea/`.

La conversión voz-a-texto se comparte entre features porque también está
prevista para el envío de roast; su botón y manejo de estado permanecen locales
a cada feature, de acuerdo con la regla de alcance del proyecto.

## Evaluación de ideas

`POST /api/evaluation-process` valida la solicitud en la API. Tras comprobar la
clave idempotente, `IdeaSubmissionService` clasifica cuatro casos especiales
localmente y antes de la búsqueda semántica; reserva y confirma un intento y
cachea la respuesta fija durante 24 horas desde la reserva original. No llama a
OpenAI, embeddings ni al evaluador. La misma clave y payload recuperan la
respuesta sin extender el TTL ni un segundo consumo. Las demás
entradas pasan por similitud y, si no hay coincidencia, por `EvaluationPort`.
Sin proveedor configurado, ese tramo responde `503`; el fake solo está
registrado en pruebas.

Los casos especiales son: Grumphya junto a vocabulario explícito de equivalencia
(como, clon, copia, igual, similar, parecida/o, réplica, recrear, copiar, imitar
o alternativa; nombrar una app no basta), o términos de evaluar/analizar/revisar

- ideas + una negación explícita de desarrollar/construir/crear/hacerlas; un
  insulto independiente de hasta 96 caracteres con un término de una lista
  cerrada y sin señales de idea (se excluyen reportes o citas como «Me llamó
  idiota»); texto de 1–19 caracteres sin señales léxicas de idea; y la
  forma completa y breve «Un/Una X pero con IA».
  Son heurísticas de servidor, no equivalencia semántica. El detector de insultos
  no debe abarcar propuestas, citas o críticas más amplias; el patrón de IA no
  debe extenderse a toda idea que use IA ni a propuestas desarrolladas. Una
  entrada especial consume un intento y no se envía a OpenAI ni a similitud. El
  resto de entradas debe tener al menos 10 caracteres; si no, la API rechaza el
  envío antes de reservar cuota.

La evaluación configurable está integrada en la aplicación. Para activarla en
desarrollo, añade estas variables al archivo local ignorado `.env.openai` y
reinicia `pnpm dev`:

```dotenv
EVALUATION_PROVIDER=openai
OPENAI_MODEL=gpt-6-luna
OPENAI_REASONING_EFFORT=low
OPENAI_ROAST_MODEL=gpt-6-luna
```

Guarda `OPENAI_API_KEY` en el archivo local ignorado `.env`. El valor de
`EVALUATION_PROVIDER` y los ajustes del modelo se guardan en `.env.openai`;
Compose entrega esos archivos a los entrypoints mediante `/run/secrets`, que
exportan solo las variables permitidas. `docker compose config` muestra las
rutas de origen de los secretos, no sus valores.

No pegues una clave real en Git, documentación compartida, tickets o historial
del shell. `pnpm dev` carga `.env.docker`, `.env.openai` y `.env`. El modelo y
el esfuerzo pueden cambiarse por configuración. La política `grumphya-concept-v11`
aplica una lectura adversarial proporcional y exige una puntuación en toda idea
funcional. C07 también exige que la idea exprese un valor o motivo concreto para
empezar y continuar usándola: una función que solo registra una acción sin
explicar su resultado útil puede suspender, aunque sea novedosa. No se exige
resolver un dolor ni demostrar demanda externa si expresa otra finalidad clara,
como bienestar, aprendizaje, comodidad o entretenimiento. Evalúa los fallos
concretos C01–C09 antes de considerar C10; que una función ya exista o tenga
alternativas no basta para rechazarla. C10 requiere una categoría claramente
madura y que la propuesta no ofrezca un motivo reconocible para elegirla. No
presupone honestidad ni buenas intenciones, analiza abuso, impacto, verificación,
contención y reparación, especialmente en interacciones presenciales entre
desconocidos. No convierte riesgos exóticos ni detalles rutinarios en vetos.
Cada envío se evalúa por separado y no pide aclaraciones. La interfaz envía la
idea y el tono a la API. El servidor compone `message` y selecciona un
`headline` local según el estado y el tono. El tono nunca cambia el
veredicto ni la puntuación. Las respuestas se solicitan con JSON Schema estricto
y `store: false`. `OPENAI_API_REGION` selecciona estrictamente `global` o `eu`
para Responses, embeddings y moderación; por defecto se usa `global`, que es la
región del proyecto actual. Configura `eu` solo cuando el proyecto de la clave
tenga habilitada la residencia UE; una región incompatible falla y nunca se
redirige silenciosamente. Sin ZDR, los registros de abuso pueden conservarse
hasta 30 días. `store: false` y desactivar el logging de llamadas no equivalen a
ZDR. El ajuste de entrenamiento de ChatGPT no controla la API; sus entradas y
salidas no se usan por defecto para entrenar modelos.
Consulta la [residencia de datos](https://developers.openai.com/api/docs/guides/data-residency)
y los [controles de datos](https://developers.openai.com/api/docs/guides/your-data)
antes de enviar ideas reales.

La validación semántica del backend sigue siendo autoritativa: JSON bien
formado no garantiza que la decisión respete la rúbrica. Si falta la
configuración del proveedor, el endpoint responde `503`; el fake solo se
registra en pruebas. En el flujo ordinario, la API envía a OpenAI el texto de la
idea y la versión de política. Las cuatro respuestas
especiales deterministas se clasifican localmente y no envían el texto a OpenAI
ni a la búsqueda de similitud. Para el flujo ordinario, el proveedor devuelve
la evaluación; el servidor compone el mensaje y el titular visible según el
tono elegido.
El
resultado del front presenta titular, puntuación y explicación específica; la
UI no etiqueta los defectos como «bloqueos».

## Entorno configurable

Valores locales por defecto:

| Variable                | Valor local                | Uso                                                                                         |
| ----------------------- | -------------------------- | ------------------------------------------------------------------------------------------- |
| `API_PORT`              | `3000`                     | Puerto HTTP de NestJS                                                                       |
| `WEB_ORIGIN`            | `http://localhost:5173`    | Origen CORS permitido por API                                                               |
| `PGHOST`                | `127.0.0.1`                | PostgreSQL local de Docker                                                                  |
| `PGPORT`                | `5433`                     | Puerto publicado al que conecta la API cuando corre en el host; en Compose se usa `db:5432` |
| `GRUMPHYA_DB_HOST_PORT` | `5433`                     | Puerto loopback publicado por Compose para PostgreSQL                                       |
| `PGDATABASE`            | `grumphya_dev`             | Base aislada de desarrollo                                                                  |
| `PGUSER`                | `grumphya_dev`             | Rol local del contenedor                                                                    |
| `PGPASSWORD`            | aleatoria en `.env.docker` | Solo desarrollo; archivo ignorado por Git                                                   |

Los valores los genera `pnpm db:setup` en `.env.docker`. Para compartir configuraciones, usa placeholders; no añadas secretos al repo.
