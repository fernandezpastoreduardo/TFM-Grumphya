# POC de conntrack para flujos de contenedor

## Entorno y método

Prueba sintética ejecutada con el daemon Docker local: host macOS `Darwin 27.3.0 arm64`; Docker Desktop; kernel invitado `7.0.14-linuxkit`; `overlayfs`; cgroups v2. No es el kernel/daemon del VPS ni un host Linux bare metal.

Se creó una red bridge Docker efímera, un contenedor servidor Node que devolvía únicamente el cuerpo fijo `synthetic-egress-response` repetido 1.024 veces y un contenedor cliente separado. El cliente hizo un GET al alias sintético `flow-target:8080`; recibió HTTP 200 y 25.600 bytes. La IP del cliente se obtuvo de `docker inspect`; un contenedor de observación efímero con el namespace de red `host` leyó `/proc/net/nf_conntrack` y filtró solo esa IP y el puerto 8080.

## Observación

- conntrack expuso una entrada que coincidía con el IP origen asignado por Docker y `dport=8080` (`matchedFlows=1`). Esto acredita que, en este daemon local, una observación puede correlacionar un flujo bridge sintético con la IP de un contenedor y su destino/puerto.
- La entrada no contenía `bytes=` (`hasCounters=false`). Los sysctl consultados sin cambiarlos fueron `nf_conntrack_acct=0` y `nf_conntrack_timestamp=0`.
- Repetí una prueba aislada de contadores agregados con [test-egress-docker-stats-poc.mjs](../scripts/security/test-egress-docker-stats-poc.mjs): 10 respuestas HTTP 200 de 65.536 bytes (655.360 bytes de cuerpo total) elevaron `docker stats` en 660.198 bytes recibidos y 4.586 bytes enviados para el contenedor cliente. Los bytes adicionales son tráfico HTTP/TCP de la prueba; es un contador acumulado por contenedor, no por flujo.
- El script obtiene una muestra de `docker stats --no-stream` antes y después, exige que el delta RX cubra el cuerpo sintético y borra por UUID sus dos contenedores y red aunque falle la medición. No abre puertos publicados, usa sockets host, modifica sysctls ni escribe reglas de firewall.
- Los 25.600 bytes de la primera prueba anterior siguen siendo el tamaño HTTP observado por el cliente, no un contador de conntrack.
- El flujo fue este-oeste dentro de una red bridge local, no una conexión saliente a Internet. La prueba no acredita allowlists de OpenAI/SMTP/ACME, comportamiento de otros proyectos, costo sostenido ni persistencia de agregados.
- Se eliminaron los contenedores y la red de prueba; una consulta posterior no encontró nombres de prueba residuales. No se cambió ningún sysctl, tabla nftables/iptables, regla de firewall o servicio persistente.

La observación de bytes se repitió el 29-11-2026, en la misma máquina macOS/Docker Desktop/LinuxKit; no cambia el alcance del kernel representativo.

## Conclusión

Las dos pruebas muestran fuentes complementarias: conntrack expone origen/destino/puerto del flujo sin bytes; `docker stats` mide RX/TX acumulado por contenedor, sin desglose por destino. Su combinación podría detectar un destino/puerto observado junto con un aumento global de bytes del contenedor dentro de la misma ventana; no permite atribuir cada byte a un destino cuando hay flujos simultáneos. Esto es prometedor para medir bytes por contenedor, pero todavía no satisface P1-09: faltan correlación repetida en ventanas, destinos externos conocidos/nuevos, costes CPU/memoria/almacenamiento y validación en Linux representativo. No hace falta habilitar `nf_conntrack_acct` para el contador agregado de Docker; tampoco lo activé. El siguiente paso verificable es repetir en una VM Linux desechable, no en el VPS productivo.
