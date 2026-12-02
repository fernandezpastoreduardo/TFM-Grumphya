# Goal de implementación: detección de incidentes

## Encargo para Luna High

Implementar por incrementos la capacidad de Grumphya para **detectar y alertar sobre accesos ilegítimos, lecturas anómalas y posibles exfiltraciones aunque la aplicación siga saludable**, usando solo componentes gratuitos y autohospedados o servicios ya contratados. Cada incremento debe ser revisable, tener pruebas con datos sintéticos, respetar la [auditoría de partida](security-incident-detection-audit-2026-11-28.md), las políticas de privacidad vigentes y las instrucciones de `AGENTS.md`. No desplegar ni cambiar el VPS dentro de un incremento de código sin una tarea de activación independiente y aprobada.

**Resultado esperado:** eventos de seguridad saneados; señales de conexión y acceso a datos en PostgreSQL; límites y conservación de logs; alertas genéricas y comprobación del pipeline; visibilidad acotada del tráfico saliente; un procedimiento de investigación que distinga lo observado de lo inferido. Mantener documentados los casos aún imposibles de atribuir, especialmente el uso de pools y un compromiso root del VPS.

## Reglas de ejecución para todos los tickets

1. Antes de editar, leer la auditoría y comprobar la release/arquitectura actuales. Si cambió el código, actualizar el mapa de evidencias. No asumir que una propuesta ya está implementada.
2. Escribir primero una prueba que demuestre el comportamiento faltante; implementarlo y refactorizar. Separar contratos, reglas, acceso a datos y UI. El contrato transversal de eventos vive en `apps/api/src/infrastructure/security-events/`; eventos exclusivos de una feature se originan dentro de ella. No añadir un dashboard por defecto.
3. Registrar solo campos enumerados y valores normalizados: tipo de evento, severidad, resultado, plantilla de ruta/operación, clase de actor, timestamp UTC, identificador **aleatorio por petición**, estado y rango de cantidad. Ningún campo puede contener IP pública, ID estable de usuario/sesión, token, cookie, cabecera, query string, texto de ideas, mensaje, prompt, respuesta, embedding, SQL, parámetro o excepción cruda. El HMAC de IP existente sigue siendo dato personal seudonimizado y no debe copiarse a logs.
4. Conservar el propósito de seguridad ya declarado en la política v8. Si una solución necesita nuevos datos personales, finalidad, destinatario o plazo no cubiertos, detener **esa solución**, documentarla fuera del plan ejecutable y continuar con las demás. No cambiar políticas como atajo.
5. Cada ticket debe acabar con `pnpm lint`, `pnpm typecheck` y `pnpm test` cuando modifique código. Para cambios de Compose/producción, seguir la puerta local de `AGENTS.md`: sintaxis y contratos, tests dirigidos, `bash scripts/release/test-production-compose.sh <sha-de-40-caracteres> --audit-only` con `AUDIT_ENABLED=false` y recursos efímeros, luego batería relevante. Pedir `require_escalated` desde el primer intento para Docker, Git enlazado o tests con listeners locales. No ejecutar E2E si el cambio no afecta al navegador ni al runtime E2E; dejar constancia.
6. Un ticket equivale a un cambio coherente que puede desplegarse o revertirse sin depender de código incompleto. No publicar automáticamente. La activación en VPS y cualquier workflow de despliegue son tareas separadas con evidencia de puertas locales.

## Secuencia de tickets

### P0-01 — Inventario y presupuesto de registros

**Depende de:** ninguno. **Componentes:** documento de operación, `compose.production.yaml`, configuración observada del VPS.

- Inventariar por servicio: stdout/stderr, logs de Nginx/Caddy/PostgreSQL, auth/syslog/journal, volumen actual, propietarios, retención, accesos y destino. Fijar presupuesto explícito de tamaño y plazo por fuente: 30 días como máximo inicial para eventos de seguridad, ajustado por volumen medido; no prometer 30 días si el límite por bytes los expulsa antes.
- Definir una matriz de campos permitidos/prohibidos y ejemplos de eventos de cada caso. Incluir un canario sintético para comprobar ausencia de datos confidenciales. Preparar un mapa de quién puede leer/borrar cada fuente y qué se pierde al recrear contenedores.
- **Aceptación:** inventario reproduce las observaciones del VPS o explica diferencias; presupuesto enlaza tamaño, tasa y plazo; matriz aprobable sin modificar la política; se documenta la limitación de integridad ante root.
- **Verificación:** inspección estática, cálculo con muestra sintética y revisión de privacidad. **Rollback:** retirar el documento si queda obsoleto. **Riesgo residual:** el volumen futuro es una estimación.

### P0-02 — Acotar los logs de contenedores y sanear el acceso web

**Depende de:** P0-01. **Componentes:** Compose/Docker, Nginx, documentación de producción.

- Configurar rotación/tamaño en los cuatro servicios de Grumphya, preservando `docker logs` y evitando una modificación global que altere sin revisión los contenedores de Desarrollo Seguro del mismo host. Elegir `local` o `json-file` con límites explícitos tras comparar compatibilidad. No truncar manualmente logs activos.
- Quitar el query string del formato de acceso Nginx o desactivar las entradas innecesarias de la web; mantener solo metadatos necesarios. No habilitar logging general de Caddy con IP/URI completos.
- **Aceptación:** tras recreación en Compose aislado, `docker inspect` muestra los límites; una carga sintética que supera el tamaño rota y `docker logs` sigue funcionando; el canario de query, JWT/cookie y texto de idea no aparece en la salida Nginx; uso de disco acotado.
- **Pruebas:** contrato de configuración, prueba de rotación y de formato con web aislada; preflight de producción. **Rollback:** configuración anterior y recreación controlada. **Riesgo residual:** la rotación puede descartar evidencia antes del plazo deseado; el código no controla otros logs del host.

### P0-03 — Contrato único de evento y correlación por petición

**Depende de:** P0-01. **Componentes:** `infrastructure/security-events`, `main.ts`, guardas/servicios consumidores.

- Crear esquema runtime con catálogo cerrado de evento/severidad/resultado y un emisor JSON de una línea. Generar `requestId` nuevo al entrar en la API, con longitud limitada; ignorar cualquier valor arbitrario enviado por el cliente. Propagarlo solo dentro de esa petición. Separar evento de seguridad de error operativo y telemetría de IA.
- Rechazar valores de texto libre y normalizar nombres de rutas a plantillas. Asegurar que `\n`, caracteres de control y objetos arbitrarios no permiten log injection. El emisor nunca recibe un objeto Request/Response completo.
- **Aceptación:** cada evento cumple esquema; dos peticiones reciben IDs distintos; una misma petición comparte ID; no hay identificador entre peticiones ni datos prohibidos; un fallo de escritura de logging no revela contenido ni rompe una operación legítima.
- **Pruebas:** TDD de esquema, redacción y serialización; integración HTTP mínima; fuzz con canarios sintéticos. **Rollback:** desactivar el emisor por configuración, sin desactivar autenticación. **Riesgo residual:** solo se correlacionan eventos de la API instrumentada.

### P0-04 — Autenticación, autorización y operaciones administrativas

**Depende de:** P0-03. **Componentes:** autenticación, `security.middleware`, guard admin y servicios de cuenta/admin.

- Emitir eventos de login éxito/fallo, bloqueo/reto/429, refresh/revocación, rechazo de access token, 401/403, intento de recurso ajeno, activación/cambio de plan, cambio de rol/permisos y acciones admin de lectura o exportación. Catalogar cada punto exacto antes de instrumentar; no duplicar el mismo fallo en middleware y guard.
- Para una respuesta 2xx sensible, emitir categoría y volumen **por petición** (rango de resultados y bytes de respuesta cuando se pueda contar sin retener contenido). No registrar valor de recurso ni cuenta. Las acciones admin con mensajes de contacto registran solo acción/resultado, nunca asunto/cuerpo.
- **Aceptación:** casos sintéticos de éxito, error y uso indebido producen un evento cada uno; una petición autorizada pero de volumen anómalo también deja señal; la matriz de rutas sensibles tiene cobertura y ninguna ruta pública se interpreta como acceso privado.
- **Pruebas:** integración HTTP y tests negativos de canarios de contraseña, JWT, cookie, idea, prompt, respuesta y email; teclado/E2E solo si se modifica UI. **Rollback:** flag de emisión; mantener controles de acceso. **Riesgo residual:** sin actor estable no se detecta por sí sola una serie lenta distribuida entre muchas peticiones.

### P0-05 — PostgreSQL: sesiones y cambios de privilegio sin SQL de negocio

**Depende de:** P0-02. **Componentes:** imagen/Compose DB, configuración PostgreSQL, procedimiento de rotación.

- Activar registros de conexión/desconexión y un prefijo con UTC, proceso/sesión, rol, base, `application_name` y origen **interno**. Diferenciar API, migrador, writer y aprovisionador mediante `application_name` fijo. Registrar cambios DDL/ROLE con el mecanismo nativo o pgAudit solo si se puede evitar sentencia/valores sensibles; no activar `log_statement=all`, parámetros ni resultados.
- Enumerar roles/orígenes esperados y marcar como señal de riesgo un nuevo rol, aplicación u origen. Verificar `log_min_error_statement` y logging de errores para que una consulta fallida no vuelque contenido privado.
- **Aceptación:** conexión conocida y desconocida, fallo SCRAM y cambio de privilegio dejan metadatos clasificados; un SELECT con canario no aparece en logs; una sesión del pool se identifica como servicio, sin fingir identidad de usuario.
- **Pruebas:** PostgreSQL desechable con TLS y datos sintéticos, aserción de ausencia de contenido; preflight de Compose. **Rollback:** revertir parámetros y reiniciar DB en ventana controlada. **Riesgo residual:** pool y superuser limitan la atribución; errores PostgreSQL pueden generar mensajes no controlados por la API.

### P0-06 — Alertas iniciales y salud del pipeline

**Depende de:** P0-02 a P0-05. **Componentes:** analizador local bajo systemd/rsyslog, SMTP ya existente, configuración/operación.

- Crear reglas configurables para ráfagas de autenticación/autorización fallida, nuevo origen/rol DB, cambios de privilegio, resultado sensible con volumen alto, desaparición de heartbeat de eventos y falta de espacio. Aplicar ventana, deduplicación, silencio temporal y estado de recuperación. Los correos contienen solo código de regla, hora, ventana, severidad y SHA activo.
- Antes de fijar umbrales, medir un baseline sintético y, tras activación, ajustar con agregados reales sin inspeccionar payloads. No añadir proveedor ni cookies de monitorización.
- **Aceptación:** cada regla dispara con input sintético y no dispara por debajo de umbral; una fuente parada avisa; una fuente restablecida genera resolución; el SMTP fallido queda como error operativo local sin provocar tormenta. Verificar que el propio analizador no pueda leer secretos de API ni datos de usuario.
- **Pruebas:** reglas unitarias, integración con logs sintéticos y servidor SMTP falso; prueba de ausencia de datos confidenciales en correo. **Rollback:** parar timer/reglas, conservar eventos. **Riesgo residual:** caída del VPS o SMTP puede impedir la alerta.

### P1-07 — Lecturas sensibles y pgAudit selectivo

**Depende de:** P0-02, P0-05, P0-06. **Componentes:** imagen PostgreSQL 17, roles/migraciones, parsing de eventos.

- Hacer una prueba de concepto aislada de pgAudit compatible con PG17. Medir latencia y bytes por 1.000 lecturas representativas de usuarios, contacto, sesiones, ideas rechazadas y embeddings. Configurar auditoría **por objeto** solo para relaciones cuya lectura aportaría evidencia; usar `pgaudit.log_statement=off`, `pgaudit.log_parameter=off`, `pgaudit.log_rows=on` si el volumen lo permite. No activar READ global.
- Decidir implantación tras la medición: si excede presupuesto/latencia, documentar alternativa de contadores de lectura por caso de uso y dejar pgAudit fuera de producción. La decisión debe explicar qué acceso directo a DB quedaría sin observar.
- **Aceptación:** lectura sensible produce clase, relación y filas sin SQL/valores; consulta no sensible no genera evento; alerta sobre volumen anómalo con entrada sintética; rollback de extensión ensayado. Umbrales de impacto fijados **antes** de medir con el presupuesto de P0-01.
- **Pruebas:** integración DB y CI con canarios; benchmark controlado; preflight Compose. **Rollback:** desactivar configuración y volver a imagen previa compatible. **Riesgo residual:** pgAudit es best-effort; no audita superuser con fiabilidad ni identifica usuario HTTP detrás del pool.

### P1-08 — Detección de extracción progresiva por cuenta

**Depende de:** P0-04 y P0-06. **Componentes:** infraestructura de contadores temporales y casos de uso que devuelven datos privados.

- Agregar en memoria por cuenta autenticada, ámbito y ventanas cortas el número de lecturas, filas y bytes devueltos, usando el `userId` que ya conoce el guard solo como clave interna transitoria. Fijar TTL, tamaño máximo y limpieza. No crear cookie, fingerprint ni fila persistente; no imprimir el ID, hash o HMAC en logs ni correo. Esta señal es seudónima mientras está en memoria y se trata bajo la finalidad de seguridad ya declarada.
- Detectar una secuencia de respuestas pequeñas que supere un umbral agregado, aun sin llegar al rate limit de cada minuto. Alertar con código de regla, ventana y rango de volumen, sin cuenta. Comprobar expresamente que usuarios detrás de una IP compartida no se mezclan y que el caso anónimo sigue limitado a señales agregadas sin identidad personal.
- **Aceptación:** una secuencia sintética bajo los límites por petición produce una sola alerta; dos cuentas separadas no se suman; al caducar TTL se borra la clave; el consumo de memoria permanece acotado; no hay identificador estable en eventos persistidos.
- **Pruebas:** TDD de ventanas/TTL/tamaño, integración HTTP con dos cuentas sintéticas y evento de alerta saneado. **Rollback:** desactivar el detector conservando las cuotas. **Riesgo residual:** reinicio o varias réplicas sin estado compartido pierden/simplifican la señal; un atacante por debajo del umbral sigue siendo difícil de detectar.

### P1-09 — Metadatos de egress por contenedor

**Depende de:** P0-01 y P0-06. **Componentes:** host/red Docker, reglas/alertas.

- Medir conexiones, destino/puerto y bytes por contenedor y ventana sin contenido ni descifrado TLS. Construir allowlist observada de API OpenAI, SMTP IONOS, ACME/Caddy y tráfico del sitio Desarrollo Seguro, sin mezclar identidades entre proyectos. Separar tráfico saliente API de respuestas HTTP legítimas al navegador; para estas usar contadores de respuesta de P0-04.
- Usar mecanismo nativo ligero del host si da identidad de contenedor fiable. No instalar sensor pesado ni bloquear IP/CDN dinámicas antes de demostrar estabilidad de destinos. Almacenar agregados 7–30 días con cuota.
- **Aceptación:** un destino sintético nuevo y una subida de bytes generan alerta, destinos conocidos no; ningún paquete/payload, IP de visitante, hostname de query o texto de aplicación aparece en registros. Medir CPU/memoria/almacenamiento.
- **Pruebas:** redes Compose aisladas, tráfico sintético de destinos conocidos/nuevo, tests de reglas; rollback por desactivar el observador. **Riesgo residual:** un atacante puede usar un destino legítimo o flujo de baja velocidad; metadatos no muestran qué datos salieron.

### P1-10 — Reconciliar host, backups y perímetro externo

**Depende de:** P0-01. **Componentes:** procedimiento operativo, VPS e IONOS. Es una tarea de verificación y endurecimiento planificado, separada del código.

- Verificar en el panel IONOS reglas efectivas de entrada/salida y conservar evidencia sin secretos. Confirmar que el host solo expone puertos previstos; revisar UFW inactivo y políticas `input accept` antes de proponer un cambio con recuperación SSH garantizada.
- Inventariar backups cifrados reales, ubicación externa, ACL, retención, accesos/descargas y prueba de restauración con copia de prueba. Identificar el contenedor `inspiring_carver` sin asumir compromiso. Verificar permisos de `/var/log`, journal y archivos Docker tras cada release.
- **Aceptación:** evidencia fechada para firewall y backups, dueño de cada activo, anomalías resueltas o registradas como riesgo; no se inspeccionan datos productivos ni secretos. **Pruebas:** revisión operativa y restore de datos sintéticos. **Rollback:** plan de vuelta a reglas anteriores y acceso de emergencia antes de tocar firewall. **Riesgo residual:** logs del proveedor pueden no estar disponibles.

### P2-11 — Ejercicio integrado de investigación y cierre

**Depende de:** todos los tickets implantados o descartados con motivo.

- Repetir los 13 escenarios de la auditoría **solo en entorno aislado** con entradas y datos sintéticos. Para cada uno registrar prevención, evento, alerta, evidencia obtenible y laguna. Incluir BOLA 200, cuenta comprometida bajo límites, SELECT masivo, conexión DB directa desde red de prueba, token reutilizado, egress nuevo, alteración de logs en copia aislada y salud verde durante la extracción.
- Verificar retención/rotación, ausencia de secretos/PII en todos los logs/correos, ajuste de falsos positivos, impacto CPU/latencia/disco, capacidad de restaurar servicio y rollback. Actualizar la matriz de auditoría con estados nuevos solo cuando haya evidencia de producción; las pruebas aisladas acreditan implementación, no operación real.
- **Aceptación:** cada escenario tiene resultado reproducible y referencia a evidencia; los fallos quedan como riesgo residual o ticket nuevo; manual de incidente distingue hechos de hipótesis y protege cadena de custodia. **Pruebas:** integración/seguridad y E2E únicamente cuando el caso cruza navegador. **Rollback:** revertir incrementos por separado.

## Orden de entrega y puertas

1. **Base P0:** P0-01 → P0-02 y P0-03 → P0-04 y P0-05 → P0-06. Cada ticket debe ser un commit pequeño y estado operativo por sí mismo.
2. **Cobertura P1:** P1-07, P1-08 y P1-09 pueden desarrollarse tras P0-06; P1-10 es verificación operativa independiente. No activar pgAudit en producción antes de medir su volumen y latencia en entorno aislado.
3. **Demostración P2:** P2-11 cierra solo con evidencia de los 13 escenarios y matriz actualizada. Donde se requiera una nueva fuente de datos personales o servicio, registrar incompatibilidad fuera del plan ejecutable.
4. **Puerta de publicación:** ejecutar preflight local equivalente, revisión humana del diff y de privacidad, smoke de API real en imagen candidata según `AGENTS.md`; activar cambios de VPS solo en una ventana y release aprobada. Confirmar después SHA, salud, reglas, evento sintético seguro, entrega de alerta, espacio libre y rollback disponible.

## Límites aceptados del goal

El plan no promete identificar las filas exactas entregadas a un cliente, atribuir una sentencia de un pool a una persona sin datos adicionales ni conservar evidencia resistente a un root comprometido en el mismo VPS. Esas limitaciones deben seguir visibles en la documentación y en los avisos operativos.
