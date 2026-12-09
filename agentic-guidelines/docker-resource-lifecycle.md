# Ciclo de vida de los recursos Docker

Aplica estas reglas al cambiar Dockerfiles, Compose, scripts, pruebas o automatizaciones que creen o eliminen recursos Docker. El objetivo es prevenir acumulaciones desde su causa sin poner en riesgo datos ni otros entornos.

## Antes de cambiar recursos

- Lee la documentación operativa pertinente de `/doc` y revisa todas las configuraciones y rutas de ejecución afectadas.
- Comprueba el estado del worktree y conserva los cambios existentes.
- Distingue los recursos del proyecto de los del resto del equipo. Las cifras globales de Docker no demuestran que un volumen pertenezca a este proyecto; atribúyelo solo mediante configuración, nombres, etiquetas u otra evidencia verificable.
- Si inspeccionas el daemon, empieza con consultas de solo lectura y limita los resultados al proyecto, entorno o worktree identificable. No accedas a datos de bases de datos ni expongas secretos para averiguar la procedencia.

## Define la política por recurso

Clasifica cada volumen o recurso persistente como:

- **Persistente crítico:** contiene datos de usuario o estado de aplicación que deben sobrevivir a la recreación de contenedores. Conserva su identidad estable y nunca lo elimines como parte de una limpieza rutinaria.
- **Persistente regenerable:** cachés, dependencias o artefactos reutilizables. Decide si compartirlos es seguro; aísla los que puedan causar incompatibilidad, contaminación o carreras entre worktrees.
- **Efímero:** pertenece a una prueba o ejecución temporal. Identifícalo de forma inequívoca, limita su alcance a esa ejecución y programa su retirada tanto al terminar correctamente como al fallar o interrumpirse.
- **Desconocido:** su finalidad o pertenencia no está demostrada. Consérvalo y no automatices su eliminación.

Usa nombres deterministas cuando el recurso deba reutilizarse; evita volúmenes anónimos reiterados sin una razón técnica. Mantén separados desarrollo, pruebas y producción. Los arranques y paradas repetidos deben ser idempotentes: no crear recursos nuevos innecesarios ni borrar datos persistentes.

## Limpieza segura

- Elimina automáticamente solo recursos efímeros creados por la ejecución o entorno que los elimina y cuya pertenencia se pueda comprobar. Usa etiquetas o identificadores acotados cuando faciliten esa comprobación.
- No ejecutes `docker system prune`, `docker volume prune`, eliminaciones globales ni `docker compose down -v` sobre entornos con datos persistentes.
- No elimines volúmenes históricos, recursos desconocidos ni recursos de otros proyectos o worktrees activos. Si se sospecha que están huérfanos, prepara un inventario verificable para revisión manual; no los borres.
- No cambies la configuración global de Docker Desktop para resolver un problema local del proyecto.

## Implementación y validación

- Corrige causas comprobadas con el cambio más sencillo; no fuerces la reutilización si perjudica aislamiento o reproducibilidad.
- Centraliza la gestión solo si la lógica está realmente duplicada. Integra la creación y retirada con el ciclo de vida existente de pruebas o worktrees cuando corresponda.
- Prueba aislamiento entre worktrees, persistencia tras recrear servicios y retirada de recursos temporales incluso cuando falla una prueba, usando datos y recursos aislados.
- Actualiza `/doc` para describir la política realmente implementada, los comandos habituales y sus límites de seguridad. Esta guía fija el criterio para agentes; no sustituye el procedimiento operativo humano.
- Informa qué recursos se atribuyeron al proyecto, con qué evidencia, qué validaciones se ejecutaron y qué no se pudo comprobar. No presentes estimaciones globales del daemon como resultados del proyecto.
