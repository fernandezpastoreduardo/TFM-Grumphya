# Mejora de alertas e investigación de seguridad

## Estado

La release API `fd1c87ce81c4838d3e3ee0bffea15a7d7064af2d` incluye el registro interno de evidencias y el volumen dedicado. La CI de `main` publicó `c64f57b023e7103a2aed1a22d2acaba09c813596` mediante helper v8 entre 15:35 y 15:47 UTC. Después de recibir el correo metadata-only de las 17:26:19 UTC, se publicó `28396e762ddc0757868357412931e81fe36418c5`; el workflow terminó a las 18:43:45 UTC y confirmó la salud pública de la API. Ese helper verifica el `DEPLOY_SHA` de `security-monitor` y revierte si no coincide, pero solo cuando el monitor estaba activo al iniciar el rollout. El workflow no registra si se tomó esa rama; no se verificaron directamente en el VPS la imagen, el `DEPLOY_SHA` ni el volumen efectivo del monitor. Por eso la operación del diario sigue sin confirmación directa.

La alerta aportada (`2026-11-30T09:16:48.704Z`, SHA `7bcb4d749e59ca070d736030e0b513dfbfbcdec5`) no aparece en los artefactos locales consultados. El correo recibido a las 15:13:19 UTC también declaraba ese SHA, aunque `fd1c87ce81c4838d3e3ee0bffea15a7d7064af2d` ya se había desplegado a las 14:44 UTC. Otro correo recibido a las 17:26:19.061 UTC (18:26:19.061, Europe/Madrid), después de la última ejecución de CI de `main` (inicio 15:35 UTC, fin 15:47 UTC), tenía cuerpo metadata-only idéntico a la plantilla de `7bcb4d749e59ca070d736030e0b513dfbfbcdec5`, sin IP ni destino y sin ID `SEC-…`; por ello no ofrece un identificador con que consultar el diario. La coincidencia de plantilla sugiere que el monitor que envió el correo no estaba usando la plantilla nueva, pero no verifica qué imagen/`DEPLOY_SHA` ni volumen ejecutaba, ni permite determinar la causa o el destino. No se puede atribuir servicio, IP, puerto, protocolo o bytes a las alertas sin evidencia histórica preservada.

La CI de despliegue ejecuta dentro de la API del VPS un smoke de evaluación y roast con entradas sintéticas y credenciales reales; puede generar conexiones egress hacia el proveedor configurado. Esto es una fuente posible de tráfico, no una explicación probada para ninguno de los correos: no se atribuye el evento al smoke sin evidencia correlacionada.

## Comportamiento de detección que permanece relevante

- `EGRESS_NEW_DESTINATION` significa que el flujo apareció en una muestra del proceso y el destino exacto no figura en la allowlist cargada. No prueba que nunca se hubiera visto ni que el firewall lo bloqueara. Un reinicio puede hacer parecer nuevo un flujo ya activo; el muestreo puede omitir flujos breves.
- La evidencia egress se refiere a una conexión saliente de un servicio. La IP registrada es de destino, no necesariamente la IP de un atacante ni evidencia de exfiltración.
- El observador agrupa por destino y protocolo, limita a 100 grupos por muestra e indica truncamiento. Suma bytes solo cuando las mediciones del grupo son fiables; lo desconocido se guarda como `null` y estado explícito, nunca como cero.
- El detector de extracción correlaciona una clave transitoria en memoria. Persiste recuento y rango del `Content-Length` declarado, no la clave ni el contenido. La ventana nominal de 600 segundos usa buckets de 10 segundos, así que sus bordes son aproximados y pueden incluir aproximadamente un bucket adicional.
- El transporte autenticado conserva validación HMAC, frescura y replay limitado en memoria. UDP carece de confirmación y reintento; algunos eventos pueden perderse antes de llegar al almacén.

## Diseño implementado

- Los eventos usan esquemas cerrados y validación estricta para evidencia egress, extracción, espacio de disco y eventos normalizados de PostgreSQL. No se admiten campos arbitrarios, texto de ideas, SQL, parámetros, cuentas o identificadores de sesión.
- El productor egress incluye proyecto, servicio, IP/puerto de destino, protocolo, cantidad de conexiones, estado de bytes, truncamiento, motivo, huella de política y SHA de release cuando está disponible. Los eventos se autentican con el sobre HMAC existente.
- El `security-monitor` escribe un diario JSONL persistente en un volumen Docker propio, con permisos privados para el usuario `node`, tamaño y número de entradas acotados y cadena HMAC append-only. La clave de integridad se deriva mediante HKDF con contexto separado de la clave de autenticación de eventos. La cadena detecta alteraciones; no cifra el archivo ni protege frente a root del host.
- Cada evento conserva su UUID, regla, estado técnico, severidad, hora, ventana, SHA y evidencia tipada. Las alertas reciben ID `SEC-…`; las evidencias correlacionadas se agregan mediante ID de evento, nunca por proximidad temporal. Las notificaciones repetidas por cooldown agregan evidencia sin volver a enviar correo.
- Durante todo el ciclo de una alerta se conservan como máximo 20 registros con evento: el ancla/disparador y hasta 19 eventos correlacionados recientes. Al alcanzar el tope no se añaden más muestras y la transición se marca degradada. En el burst de autenticación, `eventCount` y categorías describen el total medido de la ventana; la muestra persistida es acotada y no exhaustiva. Los eventos repetidos de autenticación se muestrean como máximo cada minuto y las reglas de un solo disparo cada cinco minutos; el correo repetido tiene cooldown de una hora.
- Persistencia y estado inicial `pending` preceden al correo. Los duplicados no generan otro correo. Se registra `submitted` tras aceptar SMTP (no acredita entrega en buzón) o `failed` al fallar el envío. No hay reintento SMTP automático.
- Si falla la persistencia inicial, se intenta enviar un aviso genérico sin evidencia disponible (`evidenceAvailable=false`) y con ID estable derivado del evento; la herramienta CLI no puede consultar esa alerta. Un fallo de persistencia en una alerta ya activa queda en registro interno y no genera correo adicional, para conservar la deduplicación.
- La CLI interna ofrece `list`, `show`, `verify`, `prune` y `update` con valores cerrados de estado, clasificación y justificación. No se añade una ruta pública ni conexión de base de datos al monitor.
- El correo está en español e incluye identificador, código, estado, severidad, horas UTC y Europe/Madrid, SHA, explicación, disponibilidad confirmada de evidencia, comando de consulta y límite de la conclusión. No contiene IP ni detalles técnicos privados.

## Privacidad y retención

El responsable autorizó documentar el uso limitado de la IP de destino para investigar posible abuso o fraude bajo el interés legítimo declarado, con acceso restringido y retención máxima de 30 días. La dirección IP sin redactar solo debe estar disponible en el almacén/CLI internos; se excluye de los correos. El aviso visible y las nuevas aceptaciones pasan a versión `v9`; aceptaciones previas `v8` no se reescriben.

El almacén purga evidencia caducada al inicio, antes de añadir evidencia nueva y de forma periódica. La purga efectiva, acceso de operadores, copias y despliegue deben verificarse en producción. Si el monitor permanece detenido, el borrado físico puede retrasarse hasta su siguiente inicio; el volumen no está cifrado y un administrador root del host puede acceder a él. La revisión jurídica de necesidad, ponderación y proporcionalidad también queda pendiente. El cambio no afirma cumplimiento legal.

## Verificación local completada

- `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build` pasan en el checkout actual. Vitest informó 1.309 pruebas API aprobadas, 26 omitidas y 449 pruebas web aprobadas; la suite API tuvo 13 archivos omitidos.
- `bash -n docker/vps-deploy.sh scripts/test-vps-deploy.sh`, `bash scripts/test-vps-deploy.sh`, `node scripts/test-deploy-policy.mjs` y `node scripts/test-deploy-workflow.mjs` pasan. La suite del helper incluye mismatch del `DEPLOY_SHA` del monitor activo y rollback verificado.
- `python3 scripts/test_security_egress_observer.py` pasa 29 pruebas; `node scripts/test-container-security-policy.mjs`, `bash -n scripts/test-production-compose.sh` y `git diff --check` pasan.
- El preflight `bash scripts/test-production-compose.sh b8b614250599d407708aba92fa4508ab7c282b80 --audit-only` pasa con imágenes construidas desde este checkout. Usa SMTP falso, PostgreSQL, volúmenes, redes, certificados y secretos efímeros, mantiene `AUDIT_ENABLED=false` y no contacta el VPS. Se confirmó después que no quedaron contenedores, redes ni volúmenes de prueba.
- El preflight valida inventario/detección egress sintética, HMAC/UDP, correo para ambas reglas egress, ausencia de la IP `203.0.113.10` en el correo, consulta CLI de la IP sintética, cadena de integridad, estado inicial `pending`, envío `submitted`, actualización investigativa, aislamiento de red y las comprobaciones del audit-writer. La verificación es local y no acredita que `security-monitor` use el volumen/imagen con el journal en producción.
- Se ejecutó E2E (60/60 aprobados) por el hook previo al push. La CI publicó `c64f57b` y `28396e7`; el segundo despliegue pasó su comprobación condicional del monitor si este estaba activo y confirmó salud pública de API. La CI no indica si el monitor estaba activo, así que el contenedor/SHA/volumen aún requieren inspección autenticada del VPS.

## Pendientes antes de producción

- Verificar en VPS la versión instalada del helper, la imagen y el `DEPLOY_SHA` de `security-monitor`, su volumen `security_alert_evidence` y la disponibilidad de `SEC-ID` en alertas nuevas. Si el monitor activo no se actualizó, recrearlo con Compose de la release correcta sin borrar el volumen.
- Confirmar límites de retención durante una parada prolongada, borrado en backups, acceso administrativo y persistencia tras recrear el contenedor.
- Completar revisión profesional de necesidad, ponderación y proporcionalidad del interés legítimo declarado.
- Evaluar una cola durable de reintentos SMTP y, si se necesitan garantías de transporte más fuertes, diseñar ACK/outbox para UDP.
- Investigar la alerta de producción del 30 de noviembre solo con registros históricos preservados; esta rama no puede reconstruirla ni atribuirla.

Los commits de la mejora, el helper v8 y la comprobación de SHA del monitor se publicaron en `main`; la CI confirmó la salud de API y la condición del helper para el monitor activo, pero no registró si ese perfil estaba activo durante el rollout. La recepción del correo antiguo no constituye una investigación resuelta y no permite recuperar IP o destino. No reutilizar IPs, nombres de servicios, política egress o configuración de Grumphya en los ejemplos genéricos de Desarrollo Seguro.
