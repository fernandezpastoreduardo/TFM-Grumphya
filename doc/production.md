# Producción en un único VPS

Esta guía describe cómo operar Grumphya en un único VPS IONOS M+ con Docker Compose y cómo habilitar un despliegue manual desde GitHub Actions, protegido por una confirmación explícita de la cuenta autorizada. Leerla o seguir sus pasos de preparación no autoriza ni inicia un despliegue por sí solo: la publicación requiere la confirmación y las condiciones indicadas en la sección correspondiente. Antes de arrancar, asigna un dominio al VPS y permite tráfico entrante TCP 80/443 y UDP 443 en el firewall de IONOS y del sistema. Caddy obtiene y renueva automáticamente el certificado cuando el DNS público apunta al servidor.

## Topología

- Caddy es el único servicio publicado: HTTP 80 redirige a HTTPS y HTTPS 443 sirve el sitio, `/api/*` y las rutas de la SPA.
- La web React se compila en la imagen y Nginx sirve los archivos estáticos; Vite no se ejecuta en producción.
- La API NestJS solo está en la red privada de Compose, junto con PostgreSQL 17.12 (`pgvector/pgvector:0.8.7-pg17-bookworm`).
- PostgreSQL y los avatares usan volúmenes nombrados persistentes. Caddy conserva también sus certificados.
- Un servicio de una sola ejecución aplica las migraciones y la API espera a que termine correctamente y a que PostgreSQL esté saludable.
- PostgreSQL solo pertenece a la red interna. La API también se conecta a una red privada de salida para poder llamar a OpenAI y SMTP; no publica ningún puerto del host.
- El servicio one-shot `audit-writer` pertenece solo a la red `backend`, usa el rol `grumphya_audit_writer` por TLS y no publica puertos. El helper lo ejecuta con el perfil `audit-evidence` después de la migración y antes de confirmar la release; no forma parte de la API ni tiene acceso a Desarrollo Seguro.
- PostgreSQL mantiene separado el usuario bootstrap `postgres`, cuya contraseña está en `postgres_admin_settings`, del usuario de runtime configurado en `database_settings`. La inicialización crea el usuario de runtime como propietario de la base, sin privilegios de superusuario; la API y el aprovisionador de Jappy usan solo este rol limitado. El migrador es la única excepción: monta `postgres_admin_settings` durante su ejecución de una sola vez porque las tablas de auditoría pertenecen a un propietario `NOLOGIN` y el rol de la API no puede modificar su esquema. La contraseña bootstrap no se entrega a la API ni queda en el entorno de la aplicación.
- Los archivos de secretos permanecen `root:root` con modo `0600` en el VPS. Los entrypoints de API y migraciones los leen al arrancar como root y bajan inmediatamente al usuario `node` antes de ejecutar la aplicación. El entrypoint de PostgreSQL lee los secretos antes de ceder el proceso a `postgres`; el script inicial recibe solo los datos que necesita. No amplíes los permisos de los archivos para resolver errores de lectura.

Nginx publica la web desde `docker/nginx-spa.conf`: `/` sirve el HTML de la SPA
mediante `try_files /index.html =404;` y envía una precarga de la ilustración
principal de Home solo a viewports de al menos 768 px. El telón de escritorio se
precarga con prioridad alta solo en Home y viewports de al
menos 641 px, mediante el HTML prerenderizado de esa ruta. El telón móvil
`/assets/grumphya/stage-curtain-mobile-v1.webp` (640 × 58 px, 4.162 bytes) se
precarga con `media="(max-width: 640px)"` en Home y en las rutas públicas
prerenderizadas; reemplaza el telón de escritorio en Home y en el marco de las
páginas de sección. La imagen del público permanece oculta en móvil. En
escritorio, el público decorativo y el telón de las demás rutas se descubren
desde sus hojas de estilo, sin precarga global. No se ha medido aún el impacto
Lighthouse de esta nueva variante móvil. `/index.html` usa `Cache-Control: no-cache`; los
bundles JavaScript y CSS con nombre versionado
por hash usan `public, max-age=31536000, immutable`; el resto de `/assets/`
usa `public, max-age=2592000`. Los archivos inexistentes de `/assets/` devuelven
404 en vez de la página SPA. `/robots.txt` se sirve como archivo estático.
Nginx devuelve `308` desde las rutas heredadas `/desarrollo-seguro` y
`/desarrollo-seguro/*` hacia `https://desarrolloseguro.org/`. La imagen web ya no
incluye el prototipo estático: el sitio independiente tiene su propio repositorio
y despliegue. El sello del footer integra el widget de desarrolloseguro.org, que
Grumphya carga con el nonce de la CSP; si la página no tiene nonce, el widget no
se solicita. La ficha demostrativa local
`/acreditaciones/DS-GRUMPHYA-2026-001` continúa siendo una ruta de la SPA y
consulta el endpoint de acreditaciones de la API de Grumphya.
El healthcheck del servicio web solicita `/` por HTTPS directamente a Nginx,
valida la CA interna y el nombre `web`, y comprueba así la portada además de
que el proceso responda. Permite 30 segundos de arranque inicial antes de
contar fallos, para tolerar la carga fría del contenedor. El healthcheck de API
y la verificación de bootstrap del helper consultan también la API por HTTPS en
`127.0.0.1`, cuya dirección IP está incluida en su SAN y cuya CA se carga en
Node. El smoke de CI comprueba además `/` a través de Caddy y las rutas SPA por
el recorrido público local.

La red interna confía en el proxy Caddy por su dirección privada fija. Express usa `TRUST_PROXY=172.31.0.254/32`, la IP de Caddy en la red `backend`; Caddy determina la dirección remota del socket y la API no está expuesta a Internet. Si cambias las subredes o la IP de Caddy en Compose, actualiza esta allowlist. No configures `trust proxy=true` ni confíes en cabeceras reenviadas desde clientes. La API rechaza al arrancar los valores comodín `true`, `*` y `all`, porque permitirían suplantar la IP de cualquier cliente.

## Metadatos públicos y correo

El prerender de las rutas públicas asigna a cada página un título, descripción,
URL canónica absoluta de `https://grumphya.com` y etiquetas Open Graph/Twitter.
La portada y cada ruta pública usan su propia URL sin parámetros de consulta.
La imagen social compartida es el recurso local
`/assets/grumphya/home-grumpy-judge.webp`, de 400 × 400 px. El HTML de reserva
`app.html` para rutas privadas o desconocidas declara `noindex` y no publica
una URL canónica ni metadatos sociales públicos. El mapa de metadatos vive en
`apps/web/src/shared/prerendered-public-routes.json`; el mismo generador se usa
en desarrollo y en la build de producción. `/crear-cuenta/planes` tiene
metadatos para compartir el enlace durante el alta, aunque `robots.txt`
excluye `/crear-cuenta` y no se pretende indexar esa página. Tras publicar,
comprueba el HTML inicial de varias rutas, la imagen social y que Nginx/Caddy
no envíen la versión del servidor, incluido el redirect de `www`.
El `301` de `https://www.grumphya.com/` también publica una CSP restrictiva
(`default-src 'none'`) y `Cache-Control: no-store`: un scanner puede evaluar la
respuesta de redirección antes de seguirla, y no debe conservar una variante sin
CSP.
Los redirects HTTP de ambos hosts también incluyen esa CSP y `no-store` antes de
redirigir a HTTPS, para que el scanner reciba la cabecera incluso si evalúa la
respuesta inicial sin seguirla.

El DNS autoritativo del correo se administra en IONOS, fuera del VPS y de este
repositorio. Al salir de `p=none`, configura informes agregados y avanza
gradualmente a `p=quarantine`. Antes de aplicar la política a todo el correo
o pasar a `p=reject`, comprueba en esos informes que los emisores legítimos
(incluido el SMTP de la aplicación) pasan SPF o DKIM **alineados** con
`grumphya.com`. Comprueba el tipo de registro de
`_dmarc.grumphya.com` con `dig CNAME _dmarc.grumphya.com` y
`dig TXT _dmarc.grumphya.com`. Si es un CNAME a IONOS, sustitúyelo por un TXT
propio al fijar la política; no pueden coexistir en el mismo nombre. Comprueba
la propagación y valida un mensaje real recibido antes de endurecer más la
política. Un acceso root al VPS no modifica ese DNS autoritativo.

Comprobación del 15 de noviembre de 2026: `grumphya.com` apuntaba a
`31.70.130.181`. El panel de IONOS mostraba el DNS inverso personalizado sin
asignar, aunque la IP ya tenía el PTR genérico
`ip31-70-130-181.pbiaas.com`. Se asignó `grumphya.com` como PTR en el panel;
el DNS autoritativo de IONOS y los resolutores públicos 1.1.1.1 y 8.8.8.8
devolvieron `grumphya.com`, cuyo registro A apunta de vuelta a esa IP. Las
cachés DNS pueden mantener temporalmente el PTR anterior. SPF publicaba
`include:_spf-eu.ionos.com` con `~all`, los
selectores DKIM `s1-ionos` y `s2-ionos` resolvían a claves mediante CNAME, y
el CNAME DMARC apuntaba a `dmarc.ionos.es`, que publicaba `p=none`. La
configuración leída en el VPS entrega el correo de la aplicación a
`smtp.ionos.es:587` y usa una dirección `From` de `grumphya.com`; los DNS por
sí solos no prueban qué servidor efectúa la entrega final. Envía un correo real
desde la aplicación a un buzón de prueba y comprueba en `Received` la IP
que lo entregó, el PTR de **esa IP** (`dig -x <IP>`),
`Authentication-Results` (SPF, DKIM y DMARC) y la alineación con el dominio
visible en `From`. Al usar el relay SMTP de IONOS, el PTR relevante para la
entrega de esos mensajes es el de la IP de salida del relay, no el del VPS;
el cambio del PTR del VPS no demuestra por sí solo una mejora de entregabilidad.

Una muestra recibida por Gmail el 22 de octubre de 2026 desde la aplicación
confirma que `212.227.126.130` (`mout.kundenserver.de`) entregó el mensaje con
TLS 1.3. Gmail informó `spf=pass` para el remitente de sobre de
`grumphya.com`, `dkim=pass` con `d=grumphya.com` y selector `s1-ionos`, y
`dmarc=pass` alineado con el `From` de `grumphya.com`. El PTR del relay apunta
a `mout.kundenserver.de` y ese nombre resuelve de vuelta a la misma IP. Esta
muestra acredita ese flujo, pero no confirma otros emisores legítimos ni el
estado de todos los envíos posteriores. Revisa sus informes agregados antes de
ampliar la política.

El 15 de noviembre de 2026 se sustituyó solo el CNAME de `_dmarc` por el TXT
`v=DMARC1; p=quarantine; pct=10; rua=mailto:contacto@grumphya.com`. IONOS
confirmó el cambio y el TXT apareció tanto en un servidor autoritativo como
en `1.1.1.1` y `8.8.8.8`; el CNAME anterior dejó de publicarse. SPF y los
selectores DKIM siguieron presentes. Esta política pide poner en cuarentena
una fracción del correo que no supere DMARC; los receptores pueden aplicar su
propia política. Revisa los informes agregados recibidos en el buzón de
contacto, identifica cualquier emisor legítimo que falle y corrige su
autenticación antes de aumentar `pct` o pasar a `p=reject`.

## Transporte y límites del cifrado

Caddy termina HTTPS para el navegador y enruta `/api/*` al mismo origen seguro. Obtiene y renueva el certificado público automáticamente, redirige HTTP a HTTPS y limita TLS explícitamente a las versiones 1.2 y 1.3. La respuesta HTTPS incluye HSTS (`max-age=31536000; includeSubDomains`). Para verificar el borde desplegado, comprueba el certificado y las cabeceras en `https://<dominio>` y que `http://<dominio>` redirija a HTTPS; no uses esas comprobaciones como prueba de los tramos internos.

Compose cifra los tramos entre servicios y el cliente valida la identidad del servidor: Caddy usa HTTPS y valida la cadena de la CA interna y el nombre DNS de Nest (`api:3000`) y Nginx (`web:8443`); Nest usa TLS `verify-full` con esa CA hacia PostgreSQL (`db:5432`). Nginx y PostgreSQL tienen TLS 1.2 como versión mínima explícita. No se configura TLS mutuo ni certificados de cliente: TLS cifra la conexión y autentica el servidor frente al cliente, pero no sustituye el aislamiento de red ni la autenticación de la aplicación. PostgreSQL carga un certificado y una clave propios; su `pg_hba.conf` rechaza todas las conexiones TCP sin TLS y exige SCRAM al rol de runtime. La regla `local ... trust` solo permite conexiones por socket Unix dentro del contenedor para el bootstrap local de PostgreSQL; no abre acceso TCP. Los puertos internos siguen sin publicarse en el host. No se desactiva la validación de cadena ni nombre.

La CA privada y las claves de servicio no se incluyen en las imágenes ni en Git. Para preparar el primer despliegue, ejecuta `bash scripts/security/generate-internal-tls.sh /ruta/segura/grumphya-internal-tls` en una máquina administrativa confiable con OpenSSL y un directorio de salida nuevo y vacío. El script crea una CA y tres certificados de servidor con SAN `api`, `web` y `db`; los certificados de API y web incluyen además `127.0.0.1` para sus sondas locales. No sobrescribe material existente. Copia a `.secrets/` del VPS `internal_tls_ca.crt`, `api_tls.crt`, `api_tls.key`, `web_tls.crt`, `web_tls.key`, `postgres_tls.crt` y `postgres_tls.key`; conserva `internal_tls_ca.key` fuera del VPS y con una copia offline protegida. Después aplica los permisos de `.secrets/` descritos abajo y arranca Compose. La CA raíz dura diez años y los certificados de servicio 397 días.

Antes de que caduque el certificado de servicio más próximo, rota el conjunto completo en la máquina administrativa. El script actual siempre genera una CA nueva junto con los tres certificados; no ofrece renovación de certificados hoja bajo la CA existente. Usa un directorio de salida nuevo y vacío, y reemplaza juntos en `.secrets/` la CA y los tres pares de certificado/clave. No reemplaces certificados individualmente: todos los servicios deben confiar en la misma CA activa. Copiar el conjunto y ejecutar `docker compose ... up -d --force-recreate --wait` con los mismos argumentos de proyecto, archivo y entorno recrea los servicios activos y puede causar una interrupción breve. Verifica periódicamente las fechas de expiración con `openssl x509 -in .secrets/api_tls.crt -noout -enddate` (repite para `web_tls.crt` y `postgres_tls.crt`). Tras rotar, comprueba que todos los servicios estén saludables, que `/api/health` responda por HTTPS y que los certificados nuevos tengan margen antes de caducar; no hay alerta ni renovación automática para los certificados internos. El smoke de Compose de CI genera certificados efímeros y prueba la configuración sin depender de los secretos reales.

La aplicación usa `Authorization: Bearer` para el access token y cookies de refresh `HttpOnly`, `Secure` y `SameSite=Strict` en producción. Los tokens de verificación y recuperación se entregan en el fragmento de la URL, que el navegador no envía en la petición HTTP, y se remiten a la API en el cuerpo de solicitudes POST; las credenciales de login también se envían en POST. No añadas secretos, tokens ni datos personales a rutas o parámetros de consulta. La API evita incluir ideas, credenciales o mensajes de excepción sensibles en logs.

El cifrado de transporte protege cada conexión de red, pero no es cifrado de extremo a extremo: Caddy termina el TLS público y la API procesa los datos en claro. Quien controle el host Docker, los procesos de los servicios o sus claves puede acceder al contenido. El cifrado en reposo de PostgreSQL y sus copias de seguridad requiere controles separados. La API confía solo en la IP fija de Caddy mediante la allowlist `TRUST_PROXY`, no en todos los proxies.

Caddy publica `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy: require-corp`; los recursos de la app se sirven desde el mismo origen. La CSP de bloqueo aplica `default-src 'self'`, mantiene `base-uri 'self'`, `object-src 'none'`, `frame-ancestors 'none'` y `form-action 'self'`, y limita los scripts a un nonce aleatorio por respuesta junto con `strict-dynamic`. El widget externo del sello recibe el nonce y hereda esa confianza; `https://desarrolloseguro.org` solo está autorizado en `connect-src` para las peticiones de verificación. Caddy genera el nonce a partir de `http.request.uuid`, lo conserva en la cabecera interna `X-Grumphya-CSP-Nonce` y, con `templates` sobre `text/html`, sustituye en cada `<script nonce="{{placeholder ...}}">` del HTML el mismo valor de la respuesta. La cabecera no incluye `script-src 'self'` ni hashes estáticos.

Regla para el HTML prerenderizado: cualquier `<script>` emitido en las rutas públicas (bootstraps de `index.html`, módulo de la aplicación y los scripts de revelado en streaming de Suspense que React añade) debe llevar el placeholder del nonce. Sin él, `strict-dynamic` bloquea el script y el contenido de Suspense queda oculto hasta hidratar. `apps/web/src/shared/prerender-csp.mjs` añade el placeholder a los `<script>` sin `nonce`, y `apps/web/scripts/prerender-public-routes.mjs` falla el build si alguna ruta conserva un script sin nonce. Un script nuevo en `index.html` o en el marcado prerenderizado debe pasar por ese helper; no se usan hashes ni `unsafe-inline` para él.

Como Caddy procesa como plantilla todas las respuestas `text/html`, el marcado prerenderizado debe ser estático: `neutralizeTemplateDelimiters()` (`apps/web/src/shared/prerender-csp.mjs`) reescribe `{{` como `&#123;&#123;` en el marcado renderizado de cada ruta antes de añadir el nonce, en `apps/web/scripts/prerender-public-routes.mjs`, para que ningún texto de la aplicación se interprete como placeholder. El placeholder del nonce no se neutraliza. `addCspNonceToScripts` considera que un `<script>` tiene nonce solo si el atributo `nonce=` es independiente (un `data-nonce` no cuenta). `scripts/security/test-container-security-policy.mjs` comprueba ese orden de llamadas y el guardia `countScriptsWithoutNonce`. `style-src 'unsafe-inline'` es una excepción de estilos ya aceptada por los componentes React; `script-src` no admite `unsafe-inline`.

Decisión de confianza aceptada: el lector de sello `apps/web/src/shared/components/accreditation-seal.tsx` copia el nonce del primer `script[nonce]` de la página al script externo de desarrolloseguro.org. Bajo `strict-dynamic`, ese script hereda la confianza de la página; el riesgo se describe en [`desarrolloseguro.org.md`](desarrolloseguro.org.md). La política permite estilos inline necesarios para componentes React, imágenes propias o `blob:` para previsualizaciones de avatar, fuentes propias y conexiones al mismo origen y a `https://desarrolloseguro.org`. La misma política se conserva en `Content-Security-Policy-Report-Only` para detectar regresiones. Los informes se reciben en `/api/csp-reports` y se escriben en los logs de API como `csp_violation`; el receptor descarta consultas, fragmentos y cargas de datos antes de registrarlos. Revisa periódicamente los informes con `docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml logs --since=24h api | grep csp_violation`. Conserva fuera del repositorio una captura saneada cada día y antes de recrear la API, con marcas de tiempo, intervalo exacto, SHA activo y recuento incluso si es cero: los logs del contenedor anterior pueden desaparecer al retirarlo. Clasifica cualquier infracción legítima antes de añadir un origen y mantén la política mínima; no uses `unsafe-eval`, comodines ni orígenes de terceros para silenciar informes.

La API, las migraciones y el aprovisionamiento usan exclusivamente `PGSSL_MODE=verify-full` en producción. El pool exige la ruta a la CA y falla al arrancar si no puede leerla; no existe una excepción de TLS desactivado para PostgreSQL interno. Esta configuración Compose fija PostgreSQL en `db` y monta su CA interna. Un despliegue con una base externa queda fuera de esta topología; cada proceso que se conecte a ella debe configurar su entrypoint para que `PGSSL_CA_FILE` apunte a una CA legible que valide el certificado y nombre de `PGHOST`.

## Preparar el VPS y los archivos

Instala Docker Engine con Compose v2 en el VPS, clona esta rama en `/opt/grumphya` y trabaja desde ese directorio. Comprueba que las subredes `172.30.0.0/24` y `172.31.0.0/24` no colisionan con redes existentes en el host.

1. Crea los archivos reales a partir de las plantillas (los nombres de destino no llevan `.example`) y crea `.env.production` a partir de [production-domain.example](production-domain.example):

   ```sh
   cp .secrets/grumphya_env.example .secrets/grumphya_env
   cp .secrets/postgres_admin_settings.example .secrets/postgres_admin_settings
   cp .secrets/database_settings.example .secrets/database_settings
   cp .secrets/openai_settings.example .secrets/openai_settings
   cp .secrets/openai_key.example .secrets/openai_key
   cp .secrets/mail_settings.example .secrets/mail_settings
   cp .secrets/security_alert_settings.example .secrets/security_alert_settings
   cp .secrets/host_security_event_key.example .secrets/host_security_event_key
   cp .secrets/admin_settings.example .secrets/admin_settings
   cp .secrets/audit_writer_settings.example .secrets/audit_writer_settings
   cp doc/production-domain.example .env.production
   ```

2. Genera los certificados internos en una máquina administrativa confiable como se indica en [Transporte y límites del cifrado](#transporte-y-límites-del-cifrado), y copia los siete archivos requeridos a `.secrets/` del VPS. No copies allí `internal_tls_ca.key`.
3. Deja los archivos bajo control de `root` y con permisos privados: `chown -R root:root .secrets .env.production && chmod 700 .secrets && chmod 600 .secrets/* .env.production`. Ejecuta Compose como `root` en este VPS; el helper comprueba el propietario y los permisos antes de actualizar.
4. Rellena los archivos en el VPS con secretos nuevos y únicos. No los copies al repositorio ni a la imagen. No los pongas en comandos, historial de shell, argumentos de construcción, `VITE_*` ni registros.
5. En `postgres_admin_settings`, define una contraseña aleatoria y única para el usuario bootstrap `postgres`. En `database_settings`, define el nombre de la base, el usuario runtime dedicado y otra contraseña larga aleatoria. El usuario runtime no es superusuario. En `grumphya_env`, define `ACCESS_TOKEN_SECRET`, `LOGIN_CHALLENGE_SECRET` y `ANONYMOUS_IP_HMAC_SECRET` con al menos 32 bytes aleatorios cada uno. `LOGIN_CHALLENGE_SECRET` es obligatorio: la API no arranca sin él y no tiene valor por defecto ni reutiliza `ACCESS_TOKEN_SECRET`. Para recibir métricas sintéticas de Lighthouse, añade opcionalmente `QUALITY_METRICS_INGEST_TOKEN` con un valor aleatorio Base64URL de al menos 32 caracteres; configura el mismo valor como secreto `LIGHTHOUSE_INGEST_TOKEN` en GitHub Actions. No reutilices valores entre campos o entornos.
6. Completa `openai_key` con la clave de producción actual y `openai_settings` con `EVALUATION_PROVIDER=openai`, `OPENAI_API_REGION=global`, `OPENAI_MODEL=gpt-6-luna`, `OPENAI_REASONING_EFFORT=low` y `OPENAI_ROAST_MODEL=gpt-6-luna`. `global` corresponde al proyecto actual y permite que el modelo funcione sin fallback. Configura `OPENAI_API_REGION=eu` solo cuando el proyecto de la clave tenga habilitada la residencia UE. Mantén las claves fuera del checkout; el smoke manual de Actions usa únicamente su secreto `OPENAI_API_KEY` existente. La residencia UE y ZDR siguen pendientes. El responsable autorizó temporalmente el despliegue por Global mientras OpenAI tramita ambas solicitudes; cuando se habiliten, cambia `OPENAI_API_REGION` a `eu` y verifica la configuración antes de desplegar esa región. Completa `mail_settings` con las credenciales SMTP. `security_alert_settings` se reserva al destinatario operativo de las alertas y debe contener solo `SECURITY_ALERT_RECIPIENT=<dirección autorizada>`. Genera `host_security_event_key` con 32 bytes aleatorios codificados Base64URL y modo `600`; el futuro observador Linux y el monitor usarán el mismo archivo, pero la API no lo recibe. No actives las alertas hasta comprobar que el destinatario está cubierto por la finalidad de seguridad y privacidad vigente.
7. Crea `audit_writer_settings` con modo `600`, propietario `root:root`, `PGDATABASE`, `PGUSER=grumphya_audit_writer`, la contraseña rotada del escritor, la clave pública de atestación, los `kid` allowlisted y el proveedor/modelo. No pongas allí secretos de la API, OpenAI, SMTP, retención ni la privada de atestación. El helper exige este archivo antes de aceptar una release porque el escritor interno debe persistir la evidencia firmada aunque `AUDIT_ENABLED=false`.
8. `admin_settings` solo se monta en el comando explícito de aprovisionamiento de Jappy. No se carga al iniciar la API. Guarda ahí una contraseña inicial que cumpla 12–128 caracteres e incluya mayúscula, minúscula, número y símbolo.
9. En `.env.production`, configura `DOMAIN` como nombre DNS sin esquema ni ruta. `WEB_ORIGIN` puede quedar vacío para usar `https://$DOMAIN`, o contener el origen HTTPS exacto. `DEPLOY_SHA` puede quedar vacío para una instalación manual; antes del bootstrap de CI escribe ahí el SHA completo (40 caracteres) de la versión inicial que acabas de probar.

### Alertas operativas de seguridad

El servicio `security-monitor` está en el perfil Compose `security-alerts` y no arranca con el `up` habitual. El 29 de noviembre de 2026 se autorizó el buzón operativo de seguridad y el monitor SMTP quedó activo en la release `7bcb4d749e59ca070d736030e0b513dfbfbcdec5`. La aprobación queda registrada en el historial operativo; no se debe inferir para otro destinatario. El servicio usa la imagen fijada en `release.env`. Su entrypoint empieza como root con capacidades limitadas, copia los secretos montados a `/run/grumphya-security-secrets` (tmpfs, modo `0400`, propietario `node`) y arranca Node como `node` con todas las capacidades retiradas. No se deben conceder capacidades adicionales ni montar estos secretos en la API.

El 30 de noviembre, a las 15:13:19 UTC, el buzón recibió un aviso que declaraba el SHA `7bcb4d749e59ca070d736030e0b513dfbfbcdec5`, aunque la release `fd1c87ce81c4838d3e3ee0bffea15a7d7064af2d` se había desplegado a las 14:44 UTC. Ese SHA es el valor observado en el correo, no una comprobación de la imagen que ejecutaba el proceso. A las 17:26:19.061 UTC (18:26:19.061, Europe/Madrid) llegó otro correo cuyo cuerpo coincide con la plantilla metadata-only de la release `7bcb4d749e59ca070d736030e0b513dfbfbcdec5`; no incluye un ID `SEC-…` consultable. Esos mensajes son compatibles con una instancia del monitor que no se actualizó, pero no confirman por sí solos qué imagen/`DEPLOY_SHA` ejecutaba el proceso, el estado de su volumen ni la causa o destino de las alertas.

La CI de `main` inició a las 15:35 UTC y terminó a las 15:47 UTC publicando `c64f57b023e7103a2aed1a22d2acaba09c813596`; el health check de la API confirmó la release. El correo de las 17:26:19.061 UTC llegó después de esa CI. El smoke de IA ejecutado dentro de la API del VPS durante el despliegue puede crear tráfico egress real hacia los proveedores configurados, pero no hay evidencia para atribuirle estas alertas.

El helper v8 (`c64f57b`) se publicó por CI. En rollouts y rollbacks posteriores, detecta si `security-monitor` estaba activo al iniciar la operación: si estaba activo, aplica también el perfil `security-alerts` para actualizar el monitor con la release correspondiente; si estaba apagado, lo mantiene apagado. La release `28396e762ddc0757868357412931e81fe36418c5` añade una comprobación antes de confirmar el rollout: cuando el perfil estaba activo, exige que el proceso del monitor informe el `DEPLOY_SHA` candidato; un mismatch dispara el rollback. Al intentar desplegar `44651e2`, el helper encontró un mismatch del SHA del monitor activo y revirtió automáticamente; quedó restaurada la release previa `28396e7`. Esto confirma que la guarda se ejecutó y que el monitor estaba activo durante ese intento.

Dos consultas status-only consecutivas posteriores devolvieron `container_state=restarting`, `container_image=grumphya-api:28396e762ddc0757868357412931e81fe36418c5`, `DEPLOY_SHA=28396e762ddc0757868357412931e81fe36418c5` y `release_match=match`. Ambas informaron que el volumen `grumphya_security_alert_evidence` está montado en lectura/escritura. La repetición de `restarting` confirma que el servicio está inestable. Como no estaba `running`, el diario quedó en `journal_integrity=not_checked`; no se obtuvo ni el número de entradas ni el contenido y no se concluye si es íntegro. Antes de reintentar un despliegue, revisa los logs de arranque y del servicio `security-monitor` y determina la causa del reinicio. No se ha establecido la causa.

La activación inicial sigue siendo explícita y requiere autorización vigente del destinatario; el despliegue no activa el monitor por sí solo.

Las versiones 10 a 12 añaden diagnóstico del monitor de seguridad: la v10 informa del mismatch de revisión del monitor activo, la v11 de la fase de arranque del monitor y la v12 de los fallos de su entrypoint. La v13 guarda, antes de cualquier rollback automático, el estado (`ps -a`) y los últimos 300 registros de cada servicio de la release fallida en `state/failed-release-<sha>.log` del VPS, con modo `600`; conserva solo los tres más recientes. Ese fichero contiene detalles de configuración: no se imprime en el log de Actions y solo se lee por SSH como administrador. La v14 comprueba antes de tocar servicios que `grumphya_env` contiene `ACCESS_TOKEN_SECRET`, `LOGIN_CHALLENGE_SECRET` y `ANONYMOUS_IP_HMAC_SECRET`; solo mira el nombre de cada clave, nunca su valor. Al actualizar un VPS existente, compara `grumphya_env` con `.secrets/grumphya_env.example` y añade las claves nuevas antes de desplegar: `LOGIN_CHALLENGE_SECRET` faltó en el primer intento con la release que la introdujo, y la API no arrancó.

El helper v9 añade `security-monitor-status`, un comando root read-only y sin argumentos que el gateway SSH permite solo con ese nombre exacto. Dos consultas status-only posteriores al rollback devolvieron `container_state=restarting`, imagen/tag y `DEPLOY_SHA` `28396e762ddc0757868357412931e81fe36418c5`, `release_match=match` y el volumen `grumphya_security_alert_evidence` montado en lectura/escritura. Esto confirma la inestabilidad del monitor. Como el contenedor no estaba `running`, no se obtuvo cantidad ni contenido del diario y `journal_integrity=not_checked`; su integridad no está verificada. Antes de reintentar un despliegue, revisa los logs de arranque/servicio y determina la causa del reinicio. Para una única instancia del servicio, el comando recoge únicamente estos campos:

- `container_state`: estado de Docker validado (`created`, `restarting`, `running`, `removing`, `paused`, `exited`, `dead`) o `absent`, `unavailable`, `ambiguous` o `invalid`.
- `container_health`: `not-configured`, porque `security-monitor` no tiene Docker healthcheck. `running` no equivale a sano.
- `container_image`, `DEPLOY_SHA` y `release_match`: nombre de imagen con tag SHA validado, SHA configurado en el contenedor y si coinciden. No comprueba el digest real del contenido de imagen.
- `evidence_volume_type`, `evidence_volume_name`, `evidence_volume_mount`, `evidence_volume_read_write`: tipo, nombre, ruta y modo del mount de `/var/lib/grumphya-security-alerts`.
- `journal_entries` y `journal_integrity`: cantidad de entradas y verificación HMAC (`valid`, `invalid`, `unavailable`, `not_checked`). Solo verifica el diario si el contenedor está `running` y el directorio está montado como un volumen Docker. No devuelve eventos ni su contenido.

El informe no consulta el estado de `grumphya-egress-observer.service` en systemd, no confirma la salud de la aplicación dentro del monitor y no recupera alertas anteriores. No devuelve IPs, destinos ni secretos. Las alertas anteriores sin un ID `SEC-…` en el correo no son consultables por este comando.

Para consultar una alerta con ID desde el VPS autorizado, el correo proporciona un comando `docker exec` que no depende del directorio actual ni de que Compose encuentre un fichero de configuración:

```sh
docker exec --user node grumphya-security-monitor-1 node apps/api/dist/infrastructure/security-events/security-alert-evidence.cli.js show SEC-<UUID>
```

Sustituye `SEC-<UUID>` por el identificador completo del correo. El contenedor debe estar activo; el usuario `node` solo obtiene la salida de la CLI y no permisos de escritura sobre el diario.

Para solicitar el informe usa el workflow manual independiente **Security monitor status** (`.github/workflows/security-monitor-status.yml`), no `CI`. Selecciona `main` y proporciona la clave pública RSA-4096 obligatoria en Base64 (`monitor_status_public_key_b64`, hasta 8192 caracteres). El job solo corre para `fernandezpastoreduardo` cuando tanto `github.actor` como `github.triggering_actor` coinciden y `PRODUCTION_DEPLOY_ENABLED=true`. Usa la clave privada SSH guardada como secreto de Actions y llama por el gateway restringido únicamente a `security-monitor-status`; no despliega, hace rollback, activa ni recrea servicios. El alias local SSH `production` no resuelve y la clave privada de despliegue no está disponible fuera de Actions. Tras la consulta, el workflow cifra el informe con RSA-OAEP/SHA-256 y solo imprime `security_monitor_status_ciphertext` en Base64; no imprime el informe en claro ni contiene IPs o secretos. Mantén la clave privada RSA de descifrado bajo control del operador, fuera de Actions; descifra el ciphertext localmente y no compartas el resultado en logs o tickets. Una ejecución rechazada por los guards, una clave inválida o un fallo de la consulta no aporta estado del monitor.

Para reactivar el perfil tras detenerlo, confirma primero la autorización vigente del destinatario y la existencia, permisos `600 root:root` y formato de `mail_settings`, `security_alert_settings` y `host_security_event_key`. La API también debe recibir `SECURITY_EVENT_MONITOR_HOST=security-monitor`. Conserva la versión publicada y los mounts de la integración del sitio usando el Compose de la release activa:

```sh
cd /opt/grumphya
release="/opt/grumphya/releases/$(sed -n 's/^DEPLOY_SHA=//p' .env.production)"
GRUMPHYA_ADDITIONAL_SITES_DIR=/opt/grumphya/integrations/sites \
  docker compose --project-name grumphya --profile security-alerts \
  --env-file "$release/release.env" --env-file /opt/grumphya/.env.production \
  --file "$release/compose.production.yaml" \
  --file /opt/grumphya/integrations/compose.yaml \
  up -d --no-deps --force-recreate --wait api security-monitor
```

La API reenvía eventos JSON saneados por UDP en una red interna dedicada. El monitor recibe `mail_settings`, `security_alert_settings` y `host_security_event_key`; no se conecta a PostgreSQL ni monta el socket de Docker. El canal adicional del host escucha UDP 5515 dentro del contenedor y publica el puerto solo en `127.0.0.1:5515/udp`; verifica cada mensaje con HMAC-SHA256 antes de aceptar el evento. La plantilla antigua del correo incluye código de regla, estado, severidad, hora, ventana y SHA de release; la nueva añade ID `SEC-…`, consulta y disponibilidad de evidencia. En alertas egress incluye también IP:puerto de destino, protocolo y proyecto/servicio; indica que no se determina ni infiere dominio desde la IP. No incorpora contenido de comunicaciones ni datos de aplicación. Los correos recibidos el 30 de noviembre no llevan el ID `SEC-…`, así que no se pueden consultar por el identificador de investigación y su contenido histórico no permite reconstruir IP o destino. La notificación se entrega al destinatario operativo autorizado y es una copia controlada por quien la recibe; la retención de hasta 30 días y su eliminación deben aplicarse también al buzón y a las copias, pues la purga del diario no elimina los correos. En la prueba sintética del 29 de noviembre se comprobó la recepción en loopback y no se registró error SMTP; la recepción final en el buzón no se observó entonces.

El productor root-only ya existe en `scripts/security/security_egress_observer.py`; la unidad candidata está en `deploy/systemd/grumphya-egress-observer.service`. No se instala con Compose ni se ha iniciado en Linux. Consulta P1-09 en [el estado de implementación](security-incident-detection-implementation-status.md#p1-09--metadatos-de-egress) antes de activar esta ruta: la allowlist y los umbrales deben provenir de observaciones del host, y todavía falta validarla en Linux representativo. El fichero de política tiene la estructura de `.secrets/egress_observer_policy.example`: lista de proyectos Compose observados, destinos exactos proyecto/servicio/IP/puerto, umbral positivo en bytes por servicio y ventana de 10 a 60 segundos. El límite de 60 s mantiene los heartbeats dentro del timeout de 120 s del monitor, con margen para su ciclo de comprobación de 30 s. La plantilla vacía se rechaza intencionadamente; no se debe iniciar el servicio hasta que los proyectos, destinos y límites estén medidos y revisados.

La release `fd1c87ce81c4838d3e3ee0bffea15a7d7064af2d` incluye el código y el volumen Docker nombrado `security_alert_evidence` para almacenar evidencias, separados de PostgreSQL. Las consultas autenticadas confirmaron en el VPS la imagen/tag y `DEPLOY_SHA` `28396e762ddc0757868357412931e81fe36418c5`, `release_match=match` y el montaje RW del volumen. También confirmaron `container_state=restarting`; el diario no pudo verificarse porque el contenedor no estaba ejecutándose. No se debe tratar el flujo de investigación como plenamente operativo ni atribuirle correos históricos hasta revisar logs de arranque/servicio, resolver la inestabilidad y verificar la consulta del diario/CLI. El directorio tiene permisos `0700` para `node`; la cadena HMAC detecta alteraciones, pero no cifra los datos ni protege ante `root` del host. El monitor purga entradas vencidas al iniciar, antes de cada escritura y periódicamente; una parada puede retrasar la purga física hasta el siguiente inicio. No elimines el volumen al recrear contenedores ni uses `down -v` durante una actualización. Las IP de destino se conservan en el almacén/CLI internos y se incluyen en el correo egress enviado al destinatario autorizado, con retención máxima prevista de 30 días. El acceso debe limitarse a operadores autorizados; controla y elimina también la copia del buzón y sus copias dentro del mismo plazo. Verifica la purga real. Consulta el procedimiento y las limitaciones en [la mejora de alertas e investigación](security-alert-investigation-improvement.md).

Para preparar esa allowlist sin arrancar el servicio de alertas, usa una política temporal root-only que contenga los proyectos medidos, `allowlistedDestinations: []`, `highVolumeBytesByService: {}` y un intervalo entre 10 y 60 segundos. Comprueba primero los nombres de proyecto con `docker ps --filter label=com.docker.compose.project --format '{{.Label "com.docker.compose.project"}}' | sort -u`; selecciona los proyectos de Grumphya y del sitio de Desarrollo Seguro incluidos en el alcance de la auditoría, usando cada nombre exacto y manteniendo sus servicios separados. No incluyas otros proyectos del host. Con la política temporal en un archivo propiedad de `root:root` y modo `0600`, ejecuta varias muestras en una sesión administrativa controlada:

```sh
python3 /opt/grumphya/scripts/security_egress_observer.py \
  --policy /etc/grumphya/security-egress-baseline-policy.json \
  --baseline-only --samples 6
```

El modo de línea base exige root, lee el mismo inventario acotado de etiquetas e IP de contenedor y `/proc/net/nf_conntrack` o, si procfs no está disponible, mediante `conntrack -L -o extended` por Netlink. No necesita la clave HMAC, no envía UDP, no escribe ficheros y no crea alertas. Solo imprime JSON agregado con el intervalo configurado, proyecto/servicio, IP/puerto destino, observaciones de flujos activos y el pico de bytes por intervalo agregado por servicio. La primera muestra solo establece contadores; no contribuye bytes al pico. Junto al pico indica cuántas muestras posteriores tuvieron contadores completos; si cualquier flujo correlacionado de una muestra carece de contador, ningún perfil de servicio de esa muestra se presenta como completo, igual que en el detector activo. No muestra IP origen, IDs de contenedor, claves de flujo, contadores por destino, payloads, dominios ni datos de aplicación. Las observaciones son recuentos de flujos activos muestreados, no conexiones nuevas. Muestrea con el intervalo configurado entre comienzos de muestra, limita los intervalos configurados acumulados a una hora y la salida a 10.000 destinos únicos y 2.048 servicios. Repite en actividad representativa y revisa manualmente cada destino y pico antes de copiar los datos necesarios a la política final. Trata la salida como metadato operativo restringido: no la adjuntes a tickets ni la guardes en logs. Los resultados no prueban que se hayan observado todos los destinos, especialmente conexiones cortas o tráfico infrecuente.

La instalación futura requiere una tarea de activación separada: confirmar que el host dispone de Python 3.10 o posterior, Docker CLI y systemd; revisar la versión del productor; verificar que está disponible `/proc/net/nf_conntrack` o el comando `conntrack -L -o extended` por Netlink; para medir volumen, comprobar que `net.netfilter.nf_conntrack_acct=1` y validar contadores en flujos nuevos; preparar `/etc/grumphya/security-egress-policy.json` y `/etc/grumphya/host_security_event_key` como archivos regulares (sin enlaces simbólicos), con propietario `root:root` y permisos `0600`. La clave HMAC debe ser Base64URL canónica de 32 bytes (43 caracteres), con como máximo un LF o CRLF final; el productor rechaza archivos de clave mayores de 45 bytes. Instalar el script en `/opt/grumphya/scripts/` y la unidad en `/etc/systemd/system/`; validar la unidad con `systemd-analyze verify`; y coordinar el arranque del perfil `security-alerts` con `systemctl enable --now grumphya-egress-observer.service`. El productor lista los IDs activos con `docker ps` y pide con `docker inspect` solo las etiquetas de proyecto/servicio Compose y direcciones de red; las IP de todos los contenedores se usan únicamente para descartar flujos este-oeste, mientras solo los proyectos indicados por la política pueden ser origen de alertas. No lee variables de entorno ni montajes. El socket Docker equivale a acceso root y por eso el proceso, la unidad y ambos ficheros deben seguir bajo control de root. Si no está disponible ninguna interfaz de lectura de conntrack, el servicio falla cerrado. Un cambio temporal de `nf_conntrack_acct` requiere autorización operativa específica; no lo persistas ni cambies reglas de firewall como parte de esta activación. El observer envía heartbeat cada muestreo; si desaparece, el monitor emite `EGRESS_OBSERVER_MISSING`. No inicies el servicio con una política vacía, sin destinos de referencia o sin métricas; valida el lector y una carga representativa antes de iniciarlo.

Antes de habilitar el servicio, la tarea operativa debe registrar SHA probado, versión de Python/Docker/systemd, resultado de `systemd-analyze verify`, estado de conntrack, salud de los servicios, espacio libre y destinatario autorizado. Arranca el monitor y, antes de iniciar el observador, envía una única alerta sintética HMAC de host desde `/opt/grumphya`; confirma `EGRESS_NEW_DESTINATION` en el buzón autorizado. No envíes el canario si ya hay una alerta de egress activa, porque la deduplicación puede suprimir el correo. Si el canario falla, no inicies el observador.

```sh
cd /opt/grumphya
PYTHONPATH=/opt/grumphya/scripts python3 - <<'PY'
from pathlib import Path
from security_egress_observer import emit_event, read_secret_key

key = read_secret_key(Path('/etc/grumphya/host_security_event_key'))
emit_event('egress_unexpected_destination', key, '127.0.0.1', 5515)
PY
```

Después de recibir el correo, inicia el observador. Comprueba que `systemctl is-active grumphya-egress-observer.service` responde `active`, que el monitor permanece `running` con `docker compose --project-name grumphya --profile security-alerts --env-file .env.production -f compose.production.yaml ps security-monitor`, y que `journalctl -u grumphya-egress-observer.service --since=-3min --no-pager` no contiene `Egress observer sample failed`. Espera 150 segundos desde el inicio del observador y confirma que no llegó `EGRESS_OBSERVER_MISSING`; ese plazo supera el timeout de 120 segundos más un ciclo de comprobación de 30 segundos. Si falta alguno de esos criterios, no consideres activo el monitoreo egress. Si hay que revertir durante una ventana aprobada, este orden detiene primero las notificaciones y requiere Compose v2:

```sh
cd /opt/grumphya
docker compose --project-name grumphya --profile security-alerts --env-file .env.production -f compose.production.yaml stop security-monitor
systemctl disable --now grumphya-egress-observer.service
sed -i '/^SECURITY_EVENT_MONITOR_HOST=/d' .env.production
unset SECURITY_EVENT_MONITOR_HOST
docker compose --project-name grumphya --profile security-alerts --env-file .env.production -f compose.production.yaml up -d --no-deps --force-recreate api
docker compose --project-name grumphya --profile security-alerts --env-file .env.production -f compose.production.yaml rm -f security-monitor
```

El intervalo de rollback deja el monitoreo externo apagado; confirma `/api/health` y documenta SHA, resultado y causa sin copiar destinos a registros. No cambies firewall ni sysctls como rollback. Conserva la unidad y la política root-only hasta que se decida su retirada.

Los `.example` son plantillas vacías versionadas. Los archivos reales bajo `.secrets/` y `.env.production` están ignorados por Git. Verifica DNS antes de arrancar: el registro A (y AAAA si existe) debe apuntar al VPS; un AAAA incorrecto puede impedir el desafío ACME.

## Arrancar y comprobar

```sh
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml config --quiet
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml up -d --build --wait
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml ps
```

Este arranque manual construye la web estática, la API, PostgreSQL/pgvector y el proxy desde sus Dockerfiles; Caddy usa `docker/Caddy.Dockerfile`, que recompila la versión fijada con parches de Go y actualiza los paquetes Alpine de la imagen final. Espera a PostgreSQL, ejecuta las migraciones y solo entonces inicia la API. Si la migración falla, la API permanece detenida y Compose informa que su dependencia no completó. Revisa el estado con:

```sh
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml logs --tail=100 db migrate api proxy
curl --fail https://<tu-dominio>/api/health
curl --fail https://<tu-dominio>/
curl --fail https://<tu-dominio>/una-ruta-interna-de-la-spa
```

La respuesta de salud confirma PostgreSQL y pgvector. Comprueba también en el navegador que la página y `/api/*` usan HTTPS y que el HTML recibe `Permissions-Policy: camera=(), microphone=(self), geolocation=(), on-device-speech-recognition=(self)`. La disponibilidad del dictado depende además del navegador del usuario.

Las rutas `/crear-cuenta` y `/crear-cuenta/planes` deben responder `200` sin redirección. La segunda usa un HTML prerenderizado dentro de la carpeta `crear-cuenta`; Nginx no debe interpretar la primera como una URL de directorio ni exponer su nombre interno `web:8443` en un encabezado `Location`. El smoke de Compose comprueba ambas rutas a través de Caddy.

## Despliegue manual desde GitHub (opcional)

Los pull requests ejecutan las pruebas, construcción y escaneos, pero nunca reciben credenciales SSH ni despliegan. Un push a `main` no inicia el workflow. Para publicar, la cuenta `fernandezpastoreduardo` debe abrir Actions, seleccionar el workflow `CI`, elegir la rama `main` y marcar `approve_production_deploy` antes de pulsar “Run workflow”. El workflow también verifica que quien reejecuta el run sea esa misma cuenta. La publicación requiere que pasen las comprobaciones y que `PRODUCTION_DEPLOY_ENABLED` valga exactamente `true`.

La recuperación real del acceso SSH y del helper v2, incluida la vía live Grml y las comprobaciones posteriores, quedó registrada en [la incidencia del 28 de octubre de 2026](incident-vps-access-and-deployment-2026-10.md). Ese registro no sustituye la comprobación del resultado de cada ejecución de Actions ni la verificación de salud tras publicar.

### Preparación manual inicial del VPS

Haz primero la instalación y una puesta en marcha manual siguiendo las secciones anteriores. Prueba la web, `/api/health`, migraciones y persistencia. La automatización exige esa versión inicial sana para tener una release anterior a la que volver.

1. Usa `/opt/grumphya` como directorio raíz, instala Docker Compose v2 y configura dominio, secretos y `.env.production` en ese VPS. Deja el directorio raíz bajo control de root y no escribible por `grumphya-deploy`. No pongas secretos en el checkout ni en los archivos de release.
2. Crea un usuario SSH dedicado `grumphya-deploy` con contraseña bloqueada y shell `/bin/sh`; no le concedas acceso interactivo mediante SSH. No uses `nologin`, porque `sshd` necesita ejecutar el comando forzado a través del shell. No lo añadas al grupo `docker`: ese socket equivale en la práctica a acceso root. Instala el helper desde `docker/vps-deploy.sh` como root (`root:root`, modo `0755`), sin permiso de escritura para `grumphya-deploy`; por ejemplo, desde el checkout:

   ```sh
   useradd --create-home --shell /bin/sh grumphya-deploy
   passwd --lock grumphya-deploy
   chown root:root /opt/grumphya
   chmod 755 /opt/grumphya
   install -o root -g root -m 0755 /opt/grumphya/docker/vps-deploy.sh /usr/local/sbin/grumphya-deploy
   install -d -o grumphya-deploy -g grumphya-deploy -m 700 /home/grumphya-deploy/.ssh
   ```

   Configura `/etc/sudoers.d/grumphya-deploy` con `visudo -f` y limita la autorización a:

   ```sudoers
   Defaults:grumphya-deploy env_keep += "SSH_ORIGINAL_COMMAND"
   grumphya-deploy ALL=(root) NOPASSWD: /usr/local/sbin/grumphya-deploy gateway
   ```

   Genera una clave Ed25519 exclusiva para Actions y fija en `authorized_keys` esta clave con la opción `restrict` y el comando obligatorio:

   ```text
   restrict,command="sudo -n /usr/local/sbin/grumphya-deploy gateway" ssh-ed25519 <clave-publica>
   ```

   El gateway solo admite `preflight`, `deploy`, `rollback`, `status` y `helper-version` con argumentos validados; no acepta comandos arbitrarios. La clave no permite iniciar una sesión interactiva ni usar forwarding.

3. Arranca la versión manual con Compose y registra esa release inicial:

   ```sh
   cd /opt/grumphya
   git rev-parse HEAD
   # Escribe ese SHA completo de 40 caracteres en DEPLOY_SHA de .env.production.
   docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml up -d --build --wait
   curl --fail https://<tu-dominio>/api/health
   sudo /usr/local/sbin/grumphya-deploy bootstrap <sha-inicial-de-40-caracteres>
   ```

   `bootstrap` conserva referencias a las imágenes que están funcionando y registra Compose, migraciones y SHA inicial. El SHA debe coincidir con `DEPLOY_SHA`, que quedó incluido en la API y en `build.json` de la web. Rechaza una segunda inicialización. No lo ejecutes si no se ha probado la versión manual o si ya existe `state/current`.

4. Genera una clave Ed25519 exclusiva para GitHub Actions. Instala solo la clave pública en el usuario dedicado. Obtén la clave de host SSH desde la consola de IONOS o una fuente fuera de banda y compara su huella con la que muestra el proveedor. Guarda en `known_hosts` la entrada para el mismo host/IP que usarás en `PRODUCTION_SSH_HOST` (con `[host]:puerto` si no es el puerto `22`), no el resultado sin comprobar de `ssh-keyscan`.

   Tras añadir la línea forzada a `authorized_keys`, déjala propiedad de `grumphya-deploy` y con modo `0600`. Mantén la clave privada exclusivamente en el secreto `PRODUCTION_SSH_PRIVATE_KEY` de GitHub; nunca la copies al VPS o al repositorio.

5. En **Settings → Secrets and variables → Actions**, crea estos secretos:

   | Secreto                      | Contenido                                                                       |
   | ---------------------------- | ------------------------------------------------------------------------------- |
   | `PRODUCTION_SSH_HOST`        | Host o IP pública del VPS                                                       |
   | `PRODUCTION_SSH_USER`        | Usuario SSH dedicado (`grumphya-deploy`)                                        |
   | `PRODUCTION_SSH_PRIVATE_KEY` | Clave privada Ed25519 exclusiva de Actions                                      |
   | `PRODUCTION_SSH_KNOWN_HOSTS` | Línea `known_hosts` cuya huella contrastaste fuera de banda                     |
   | `OPENAI_API_KEY`             | Clave de OpenAI para el smoke sintético previo al despliegue                    |
   | `LIGHTHOUSE_INGEST_URL`      | `https://<PRODUCTION_DOMAIN>/api/internal/lighthouse-quality/ingest` (opcional) |
   | `LIGHTHOUSE_INGEST_TOKEN`    | Token Base64URL de ingesta sintética, igual al de `grumphya_env` (opcional)     |

   Actions usa `OPENAI_API_KEY` solo en el smoke sintético condicionado a una ejecución manual autorizada desde `main` que confirme el despliegue. No se pasa a los jobs de pull request ni al contenedor desplegado. La clave de runtime de OpenAI, junto con las credenciales de PostgreSQL y SMTP, permanece exclusivamente en `.secrets/` del VPS. El token Lighthouse solo llega al job opcional de ingesta posterior a un despliegue autorizado y debe coincidir con `QUALITY_METRICS_INGEST_TOKEN` del VPS; el laboratorio no lo recibe. El job exige que la URL coincida exactamente con el endpoint del dominio `PRODUCTION_DOMAIN` antes de enviar la cabecera Bearer. Para rotarlo, actualiza ambos extremos sin mostrar el valor, conserva los permisos privados de `grumphya_env` y publica una nueva release para que la API cargue el secreto. Una rotación por sí sola no activa el endpoint si la release actual aún no lo contiene; verifica después la ingesta y la pestaña **Calidad web**.

6. Crea estas variables de Actions:

   | Variable                    | Valor                                                                          |
   | --------------------------- | ------------------------------------------------------------------------------ |
   | `PRODUCTION_DEPLOY_ENABLED` | `false` inicialmente; cambia a `true` solo tras completar los pasos anteriores |
   | `PRODUCTION_DOMAIN`         | Dominio público sin esquema ni ruta                                            |
   | `PRODUCTION_SSH_PORT`       | Puerto SSH; si se omite, se usa `22`                                           |

La clave de host se fija en `known_hosts` y SSH usa `StrictHostKeyChecking=yes`, desactivando además el almacén global del runner para que solo cuente la huella guardada como secreto. Si el puerto SSH no es `22`, la entrada debe usar el formato `[host]:puerto`. El workflow no acepta una identidad nueva ni ejecuta `ssh-keyscan` para confiar en el servidor durante un despliegue.

### Cómo aprobar un despliegue de `main`

Al iniciar manualmente el workflow desde `main` con la confirmación marcada, `quality-and-e2e`, `e2e`, `performance-lab` y `dependency-audit` corren en paralelo. `supply-chain` solo comienza si los cuatro pasan. Compose construye API, web estática, PostgreSQL/pgvector y Caddy en paralelo con tags derivados de `github.sha`, y Trivy escanea cada imagen. El job empaqueta esas mismas imágenes y las envía al VPS; no reconstruye ni descarga tags mutables. En Compose, `PROXY_IMAGE` selecciona la imagen Caddy escaneada y el helper arranca la release con `--no-build`. El arranque manual sin `PROXY_IMAGE` usa `grumphya-proxy:production` y construye el proxy desde `docker/Caddy.Dockerfile`. El archivo de Actions anterior se generaba solo después de desplegar y validar la versión nueva, así que los fallos previos de CI ya dejaban cero artefactos de release. Se elimina ese archivo igualmente: el VPS conserva las dos releases necesarias para operar y hacer rollback, mientras que las copias de Actions ocupaban cuota redundante y podían convertir una publicación sana en un run fallido.

Si el último job de Actions falla durante las comprobaciones públicas, comprueba `https://<tu-dominio>/api/health` y `https://<tu-dominio>/build.json`. Si ambos anuncian el SHA del run y la salud indica `status: ok`, la publicación está activa; el helper restaura automáticamente la versión anterior cuando falla el healthcheck local del VPS. Actions ya no sube bundles, por lo que un problema de cuota de artefactos no puede fallar después de una publicación sana.

En un reintento, si el preflight encuentra que el SHA solicitado ya es el activo, Actions comprueba los endpoints públicos sin transferir el bundle ni recrear servicios. Una comprobación pública fallida de esa release preexistente no solicita rollback automáticamente: investiga la causa y consulta el SHA activo antes de intervenir. La ingesta Lighthouse es opcional; una URL o token inválidos, o un endpoint inaccesible, generan un aviso sin invalidar una publicación sana. Revisa ese aviso por separado si el panel sigue sin resultados.

La etapa de despliegue está dentro de `supply-chain` y solo se ejecuta en un `workflow_dispatch` autorizado desde `main`, con la confirmación manual marcada y `PRODUCTION_DEPLOY_ENABLED=true`. `supply-chain` depende de `quality-and-e2e`, `e2e`, `performance-lab` y `dependency-audit`, por lo que espera a la calidad, las pruebas de navegador y las auditorías. Los pull requests, otras ramas, fallos y variable ausente/desactivada no acceden a secretos SSH. El job final `deploy-production` solo confirma que el flujo integrado terminó con éxito. La concurrencia no cancela un run en curso; además, el helper del VPS usa un lock para excluir ejecuciones simultáneas.

Antes de sustituir servicios, el helper comprueba la release actual, configuración, espacio disponible y todos los secretos requeridos, incluidos los siete archivos TLS (`internal_tls_ca.crt` y los pares de certificado/clave de API, web y PostgreSQL). Exige que `.secrets/` y sus archivos sean propiedad de root, que el directorio y los archivos no den permisos a grupo u otros, y que los secretos requeridos sean archivos regulares, legibles y no enlaces simbólicos; aplica controles equivalentes a `.env.production`. También rechaza que `internal_tls_ca.key` esté presente en `.secrets/`, incluso si es un enlace simbólico, para mantener la clave privada de la CA fuera del VPS. El helper comprueba el tamaño y SHA-256 recibido, carga las imágenes inmutables de esa revisión y valida la configuración. Compose espera a las migraciones y a los healthchecks. Durante el bootstrap inicial, el helper consulta la API local por HTTPS en `127.0.0.1` con la CA interna y comprueba que la revisión servida coincide con el SHA previsto. Si `up --wait` falla porque un servicio todavía no está saludable (por ejemplo, un fallo temporal del healthcheck de la web), el helper restaura la release anterior y espera sus healthchecks antes de devolver un error; Actions comprueba entonces que vuelve a responder la revisión anterior. Si también falla la restauración, el helper lo informa y requiere inspección manual. Los tags y directorios de la release actual/anterior se retienen; PostgreSQL, avatares y certificados usan nombres de volumen estables. El despliegue y el rollback no llaman `down -v`, `volume prune` ni hacen restauraciones destructivas.

Tras arrancar, Actions consulta la web, una ruta SPA y `/api/health` por HTTPS y comprueba que la API anuncia el mismo SHA. Si la comprobación pública falla, el workflow pide al VPS volver a Compose de la release anterior y vuelve a probar el dominio. Si el propio SSH falla durante una transferencia no se cambia la release actual; si se corta una conexión después de activarla, la verificación del workflow fuerza el rollback. La anterior se conserva en el VPS para una recuperación manual.

Antes de confirmar la release, el helper ejecuta además un smoke de proveedores
de IA dentro de la API nueva: evalúa una propuesta sintética deliberadamente
incompleta y genera una respuesta de roast usando la configuración y credenciales
reales del VPS. La evaluación se reintenta una sola vez, con una pausa de
1 segundo, únicamente si falla con el
diagnóstico `visible_message`; otros errores no se reintentan. Cada llamada a
`evaluate` puede hacer también su propio reintento semántico, por lo que el
smoke puede generar hasta cuatro completions de evaluación en total y dos
solicitudes de roast en su presupuesto de 30 segundos. Estas solicitudes salen
desde la API del VPS y pueden producir tráfico de red egress real hacia el
proveedor configurado. Si el smoke sigue
fallando, el helper restaura la release anterior y no confirma la candidata.
Estas llamadas pueden generar coste en el proveedor.
Este smoke real del despliegue es distinto del smoke integrado local de Compose,
que usa secretos ficticios y no llama a OpenAI ni envía correo.

El job `supply-chain` de CI ejecuta también ese smoke con la imagen API
candidata, después del escaneo Trivy y antes de guardar y empaquetar las
imágenes para el despliegue. Solo lo hace para una ejecución autorizada desde
`main` que haya confirmado el despliegue; requiere el secreto `OPENAI_API_KEY`
de Actions y usa `gpt-6-luna` con razonamiento bajo para evaluación y roast
(razonamiento desactivado). Las rutas de IA usan actualmente el endpoint Global por autorización temporal; la residencia UE y ZDR se han solicitado y siguen pendientes; las
solicitudes Responses mantienen `store: false` y el smoke usa entradas
sintéticas fijas. La residencia de datos e inferencia UE y ZDR se han solicitado a OpenAI,
pero todavía no están activos. El responsable autorizó mantener Global
temporalmente mientras se tramitan; cuando OpenAI confirme la habilitación,
configura y verifica los controles antes de cambiar de región. El código no
puede activar esos controles. La residencia regional no cubre los metadatos de sistema, y OpenAI
documenta excepciones de seguridad en ZDR. Puede
consumir hasta cuatro completions de evaluación y dos solicitudes de roast por
los reintentos descritos arriba. Si falta la clave
o falla cualquiera de las operaciones, CI no continúa con el release. El smoke
del VPS se conserva para verificar además las credenciales reales que usa el
servicio desplegado.

### Migraciones y seguridad del rollback

Una reversión de imágenes no revierte PostgreSQL. Para cada migración nueva, crea el archivo `apps/api/migrations/*.sql`, regístralo también en `apps/api/src/infrastructure/database/run-migrations.ts` y añade la declaración exacta `-- deployment-rollback-compatible: true`. Desde la migración numerada `029_` inclusive, el preflight estático de CI verifica que todas las migraciones numeradas empiecen con esa declaración; se ejecuta justo después del checkout y antes de configurar pnpm o instalar dependencias. `pnpm migrations:check` compara ambos inventarios y forma parte de `pnpm quality:check`; si el archivo SQL queda fuera del registro, las pruebas de PostgreSQL crearían esquemas sin el cambio de estructura requerido por el código. Usa el patrón expand/contract: primero añade elementos compatibles con las dos versiones; elimina o renombra datos/columnas solo en una release posterior cuando la versión antigua ya no sea objetivo de rollback. El helper bloquea migraciones eliminadas o editadas y rechaza operaciones SQL reconocidas como destructivas, además de exigir la declaración.

Migración `047_admin_lighthouse_quality_descargate.sql`: solo amplía la restricción `page_code` (añade `descargate`), por lo que la base de datos es compatible con el rollback. Una reversión de la web a una compilación anterior sí tiene efectos en el panel: su validador admite como máximo 3 páginas y 6 ejecuciones, así que, mientras existan filas `descargate`, la pestaña **Calidad web · Lighthouse** falla cerrada (no muestra datos) hasta que esas filas caduquen. La purga de `admin_lighthouse_quality_runs` borra resultados de más de 90 días. No existe un procedimiento aprobado para retirar antes esas filas: hasta la purga, el panel queda sin datos de Lighthouse. No edites la migración ya aplicada.

Una actualización de major del motor no es una migración SQL y no debe apuntar a un volumen de una major anterior. Sigue el ensayo y el corte versionado descritos en [Preparar PostgreSQL 19](postgresql-19-major-upgrade.md); el rollback de la aplicación no revierte escrituras posteriores en un clúster nuevo.

La declaración es una revisión explícita del desarrollador, no una prueba matemática de compatibilidad; un análisis estático no puede demostrar que el comportamiento de una migración preserve todos los usos de la versión anterior. Revisa cada diff SQL y prueba migración, healthcheck y rollback de ambas imágenes con una base desechable antes de integrar una migración. Si una migración no puede ser compatible con la release anterior, no la publiques con el despliegue de producción: divide el cambio en releases expand/contract y conserva una copia externa reciente. Un fallo de migración bloquea el inicio de la nueva API; no se intenta reparar con `down -v` ni restaurar encima de los datos actuales.

La migración `034_illuminado_price_retroactive.sql` es una excepción de datos deliberada: fija `plans.monthly_price_eur` de Iluminado en 3 € y reexpresa a 3 € todos los `simulated_purchases` asociados a suscripciones Iluminado, incluidos los importes históricos que alimentan los KPI. No modifica el estado ni las fechas de las suscripciones. Un rollback de código o de imágenes no revierte esos valores de PostgreSQL; además, la API anterior seguirá leyendo el precio de 3 € para compras nuevas aunque su UI antigua aún muestre 2 €. Si se vuelve a desplegar una release anterior, hay que mantener el copy del precio en 3 € con un cambio compatible antes de atender tráfico. Solo si se decide volver deliberadamente al precio de 2 €, prepara y revisa una migración correctiva explícita que actualice tanto `plans.monthly_price_eur` como los `amount_eur` históricos de las compras Iluminado; no intentes revertirlo restaurando la migración ni con un rollback de código.

#### Actualizar y recuperar el helper persistente del VPS

`/usr/local/sbin/grumphya-deploy` es root-owned. Desde la versión 2, el preflight comprueba su versión antes de transferir el bundle y cada despliegue validado instala atómicamente el helper incluido en esa misma release, antes de arrancar sus servicios. Así el helper se mantiene alineado con el código revisado en los despliegues normales. El usuario `grumphya-deploy` sigue sin shell interactiva y no puede instalar código root por su cuenta.

La versión 3 incorpora los sitios opcionales de Caddy desde una ruta estable y la red externa `development-security-ingress`. La versión 4 añade la validación optativa de la atestación firmada de release cuando `AUDIT_ENABLED=true`. La versión 7 requiere el archivo `security_alert_settings`; la versión 8 conserva el estado activo/inactivo del perfil `security-alerts` al hacer rollout o rollback. La versión 9 añade la consulta root read-only `security-monitor-status`; el perfil sigue apagado salvo activación explícita. Antes de publicar la primera release que requiera cada capacidad, instala manualmente el helper nuevo y prepara los archivos de integración según [Caddy compartido con Desarrollo Seguro](shared-caddy-integration.md). El preflight bloqueará esa release mientras el helper activo sea anterior a la versión requerida.

Si Actions informa que el helper está desactualizado o no puede consultarlo, ese es un bloqueo de recuperación del host: hace falta acceso administrativo root por SSH o por la consola remota del proveedor para instalar la versión revisada una vez. No vuelvas a transferir el bundle ni cambies la migración para esquivar el detector. Desde un checkout confiable que esté en el commit revisado deseado, ejecuta como root:

```sh
cd /opt/grumphya
git fetch origin main
git checkout --detach <commit-revisado>
bash -n docker/vps-deploy.sh
grep -q 'is_approved_illuminado_repricing_migration' docker/vps-deploy.sh
install -o root -g root -m 0755 docker/vps-deploy.sh /usr/local/sbin/grumphya-deploy
/usr/local/sbin/grumphya-deploy helper-version
```

El último comando debe mostrar la versión requerida por la release (actualmente `12` en este checkout); `security-monitor-status` se incorporó en esa versión. Solo un informe cifrado obtenido correctamente por Actions acredita que el gateway remoto aceptó la consulta; un warning o la ausencia del informe no verifican la versión ni el estado del monitor. Para recuperar releases históricas que exigían una versión anterior, consulta el commit correspondiente. Las excepciones a la detección de SQL destructivo son específicas y comparan nombre, marcador y SQL normalizado exacto: `034_illuminado_price_retroactive.sql` permite solo las dos actualizaciones de precio previstas; `036_redact_application_error_context.sql` permite poner a `NULL` únicamente los contextos históricos de errores. La release anterior trata un contexto `NULL` como ausente, así que el rollback de aplicación sigue siendo compatible mientras se purgan esos datos sensibles. Las pruebas del helper rechazan cualquier SQL destructivo adicional dentro de estas migraciones. No relajes el detector general. Una vez recuperada la versión requerida, las siguientes releases actualizan el helper dentro del flujo normal.

### Errores y recuperación

Consulta el run de Actions para identificar qué control falló. Los fallos de tests, build o Trivy no abren SSH. Para errores del helper, revisa en el VPS `docker compose --project-name grumphya --env-file .env.production -f <release>/compose.production.yaml ps` y los logs de `migrate`, `api`, `web` y `proxy`; inspecciona también el estado y las últimas comprobaciones de salud del contenedor que falló con `docker inspect <id-del-contenedor>`. No compartas la salida de secretos. El helper solo informa estados, SHA y códigos de error.

Si el helper informa `new release failed; automatic rollback completed`, la activación no se confirmó y la release anterior se restauró automáticamente. En esa ruta, el helper puede eliminar la candidata fallida al limpiar releases antiguas; conserva el run y los logs del VPS para investigar. Si el run informa un fallo de verificación pública después de que el helper activara la nueva release, Actions solicita el rollback y comprueba la revisión anterior; la release fallida queda como anterior para permitir otro rollback. En ambos casos, confirma en el run que el dominio vuelve a responder con el SHA previo. Si informa que falló también el rollback, o el runner perdió contacto, inspecciona `status`, `ps` y los logs antes de reintentar; si la anterior sigue disponible, solicita `rollback` mediante el gateway. Las migraciones aditivas aplicadas permanecen en PostgreSQL, de modo que el código anterior debe tolerarlas. Para recuperación de datos usa el procedimiento de copia/restauración de abajo, solo después de parar API y proxy y comprobar la copia correspondiente; una restauración de base no forma parte del rollback de código.

### Alcance que requiere el VPS real

CI también ejecuta un smoke integrado de Compose con las cuatro imágenes exactas ya escaneadas, secretos y datos ficticios, HTTPS local con certificado interno, y volúmenes desechables etiquetados que elimina al terminar. Si falla, el smoke imprime el estado de Compose, la salud de base de datos, API y web, y los últimos 100 registros de web, API, migración y proxy para facilitar el diagnóstico. Puede repetirse en local con Docker, como se explica en [ci-cd.md](ci-cd.md); no llama a OpenAI ni envía correo. Esto comprueba la topología y persistencia del Compose, pero no equivale a publicar ni hacer rollback en un VPS. El 28 de octubre de 2026 se recuperó el acceso root por SSH y se verificó el helper v2 en el VPS real; esa recuperación no demuestra por sí sola que una release posterior se haya publicado. Para cada despliegue hay que comprobar el resultado de Actions, el SHA activo, la salud pública y, si procede, el comportamiento de rollback.

Después de que la migración inicial haya terminado, aprovisiona Jappy explícitamente:

```sh
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml run --rm admin-provision
```

El comando crea la cuenta si aún no existe y no cambia la contraseña en ejecuciones repetidas. Para cambiarla de forma deliberada, actualiza únicamente `ADMIN_PASSWORD` en `admin_settings`, protege el archivo, y ejecuta `docker compose ... run --rm admin-provision --change-password`. Esta acción reemplaza el hash y revoca las sesiones activas de Jappy; el reinicio ordinario de la API no afecta a la cuenta.

### Rotar contraseñas de PostgreSQL

La contraseña de `postgres_admin_settings` sirve para el usuario bootstrap `postgres` y se monta únicamente en `db` y en el migrador de una sola ejecución; `GRUMPHYA_DB_PASSWORD` es la del rol de runtime `PGUSER`. Cambiar un archivo no cambia el rol de un volumen PostgreSQL existente. Haz una copia antes, abre una sesión local de `psql` como bootstrap y usa el comando interactivo `\password` para evitar escribir la contraseña en el historial:

```sh
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml exec -it db psql -U postgres
```

En `psql`, ejecuta `\password postgres` para rotar la contraseña bootstrap, o `\password <PGUSER>` con el nombre configurado en `database_settings` para rotar el rol de runtime. Actualiza solo el archivo correspondiente y recrea los servicios que consumen ese secreto; `db` y `migrate` para la contraseña bootstrap, `api` y `admin-provision` para la contraseña runtime. Conserva los demás archivos y volúmenes.

## Actualizar manualmente y migrar (si el CI está desactivado)

Conserva `.secrets`, `.env.production` y los volúmenes. Actualiza el código a una revisión elegida y ejecuta:

```sh
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml up -d --build
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml ps
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml logs --tail=100 migrate api
```

El servicio `migrate` termina antes de que se atienda tráfico nuevo. Las migraciones actuales se aplican en una transacción y registran cada versión; una falla revierte el lote y bloquea el arranque de la API. No marques manualmente una migración como aplicada. Corrige el código o restaura una copia compatible, y vuelve a arrancar. Si la base tiene un estado parcial que no puede recuperarse hacia delante, detén los servicios y restaura PostgreSQL y avatares desde una misma ventana de copia.

No uses `docker compose down -v` en producción, ni como actualización ni como solución de errores: elimina los volúmenes de PostgreSQL y avatares. `docker compose down` sin `-v` conserva los volúmenes, aunque para actualizar basta con `up -d --build`.

## Copias y restauración

Guarda copias cifradas fuera del VPS y prueba la restauración periódicamente. Crea un directorio privado de respaldo fuera del repositorio. Detén primero el proxy y la API para que la base y el volumen de avatares correspondan al mismo momento. El helper de PostgreSQL lee los nombres de base y usuario desde el secreto montado; las tuberías cifran los datos directamente sin crear dumps SQL ni tar en claro:

La inspección de solo lectura del VPS del 2026-11-29 encontró además una tarea cron semanal que crea archivos locales `.cms` cifrados en `/var/backups/grumphya`. Ese mecanismo no aparece en los comandos de esta sección: no se verificaron copias externas ni una restauración desde esos archivos, y el directorio local no sustituye a una copia fuera del VPS. El formato `.cms` no es intercambiable con los archivos `.gpg` de abajo; no uses estos comandos de restauración con `.cms` sin un procedimiento correspondiente probado.

Esa inspección encontró `/var/log/grumphya-backup.log` con modo `0644 root:root`, legible por todos los usuarios locales y sin regla de rotación específica. En una tarea operativa separada, restringe el archivo a `0600 root:root` y configura rotación acotada; antes de aplicarla, revisa el script para confirmar cómo abre el archivo y valida la regla con `logrotate --debug`. No se ha cambiado el permiso del VPS como parte de este plan.

```sh
umask 077
backup_date=$(date +%F)
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml stop proxy api
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml exec -T db /usr/local/bin/grumphya-postgres-backup.sh dump | gpg --symmetric --cipher-algo AES256 --output /ruta/segura/grumphya-"$backup_date".sql.gpg
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml run --rm --entrypoint tar api -czf - -C /workspace/var/avatars . | gpg --symmetric --cipher-algo AES256 --output /ruta/segura/avatars-"$backup_date".tar.gz.gpg
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml start api proxy
```

GPG pide una frase de cifrado de forma interactiva; guárdala aparte de las copias. Comprueba que ambos archivos `.gpg` existen y se pueden descifrar antes de copiar solo esos archivos cifrados fuera del VPS.

Conserva cada copia externa solo mientras sea necesaria para prestar el servicio y recuperar datos ante incidencias. Cuando ya no sea necesaria para ese fin ni exista una obligación de conservación, elimina los archivos cifrados y sus copias. La rotación no está automatizada en este procedimiento: el operador debe revisar y retirar periódicamente las copias antiguas. Si restauras una copia que contiene datos ya vencidos o eliminados, el servicio de retención de la API los purgará en la siguiente ejecución; deja que termine y comprueba el estado antes de reabrir tráfico.

Para restaurar, detén API y proxy, confirma que tienes copias verificadas y recrea la base vacía antes de cargar el dump. Estos comandos eliminan los datos actuales de esa base; úsalos solo como parte de una restauración deliberada. No mezcles un dump antiguo con avatares de una fecha distinta:

```sh
docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml stop proxy api
gpg --decrypt /ruta/segura/grumphya-fecha.sql.gpg | docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml exec -T db /usr/local/bin/grumphya-postgres-backup.sh restore
gpg --decrypt /ruta/segura/avatars-fecha.tar.gz.gpg | docker compose --project-name grumphya --env-file .env.production -f compose.production.yaml run --rm --entrypoint tar api -xzf - -C /workspace/var/avatars
```

Si usas el despliegue desde GitHub, vuelve a arrancar la release activa para conservar exactamente sus imágenes: `sha=$(/usr/local/sbin/grumphya-deploy status)` y después `docker compose --project-name grumphya --env-file .env.production --env-file "/opt/grumphya/releases/$sha/release.env" -f "/opt/grumphya/releases/$sha/compose.production.yaml" up -d --no-build --wait`. En una instalación manual con CI desactivado, el `up -d` del bloque anterior es suficiente.

Para una restauración real sobre una base existente, crea una base limpia y restaura ahí, o sigue el procedimiento validado de `pg_restore`/`psql` para evitar duplicar objetos. Mantén una copia de la base y del archivo de avatares anterior hasta verificar `/api/health`, el acceso a cuentas y la lectura de avatares. El volumen Docker no sustituye a una copia externa.

## Límites operativos

- La compra de planes sigue simulada. Esta entrega no envía pagos.
- Una sola instancia mantiene el alcance de esta caja; los límites por IP no se distribuyen entre réplicas.
- Los logs no deben contener contraseñas, tokens ni texto de ideas. No uses `docker compose config` sin `--quiet` en terminales compartidas, aunque el Compose solo referencia rutas de secretos.
- DNS, certificados públicos, firewall, copias externas, restauración y comportamiento del hardware requieren comprobaciones operativas en el VPS. Esta guía no acredita que se hayan completado para la release activa; registra su evidencia y revisa el resultado tras cada despliegue.
