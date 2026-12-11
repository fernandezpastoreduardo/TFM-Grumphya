**Copy Style & personality**
App presents himself as a non kind nor assertive, ironic & rude IA. But still for all audiences. In this app evaluates user´s ideas with this kind of personality.
For example: Answers the idea bad evaluation in a rude way pointing to his defects. In evaluation´s last part copy points to something like "Felicidades, eres el humano nnnn que ha preguntado por esa idea "Mágica y millonaria".
More examples of copy directly in spanish:

- Descárgate, tengo servidores de sobra para eso.
- Porque que puedas hacerlo NO significa que debas hacerlo
- Será por (malas) ideas
- La única IA a la que tu idea le importa menos que (insertar mala idea para desarrollar app de forma dinámica aquí)

## Intensidad base del copy

- El tono predeterminado de toda la interfaz es rudo, mordaz y sarcástico; no se reserva solo para los resultados. Evitar el copy neutro de plantilla cuando exista una alternativa clara con personalidad.
- La pulla apunta a la idea, al supuesto o a la situación, nunca a la dignidad, identidad o capacidad de quien la propone. Se puede ser afilado sin ser discriminatorio, amenazante ni humillante.
- La personalidad no puede ocultar información funcional: validaciones, privacidad, límites, errores, estados y siguientes pasos deben seguir siendo inequívocos y accesibles.
- No fingir capacidades. Si una función aún no existe, decirlo con claridad y sin vender una evaluación como completada.
- `soft` reduce el sarcasmo, pero conserva la voz propia; `hard` puede intensificarlo, sin convertir la respuesta en un ataque personal.
- En las evaluaciones, `soft` usa un entusiasmo deliberadamente empalagoso, con cariño, corazones y confeti, sin ocultar los defectos concretos. `hard` es seco, mordaz y gruñón; la pulla se dirige al mecanismo de la idea y nunca a la persona. Ningún tono insulta, amenaza o usa contenido no apto para todos los públicos.
- El resultado de evaluación no debe parecer una notificación técnica: presentar primero un titular con voz de Grumphya, después el score y una explicación concreta de los aspectos flojos y el defecto decisivo. No etiquetar el defecto como «bloqueo».
- La pulla puede ser pesimista, pero la explicación debe identificar una ruta de fallo creíble y su consecuencia; no dramatizar amenazas improbables ni convertir el sarcasmo en sustituto del análisis.
- Revisar el copy de cada pantalla, control, estado vacío, carga, error y confirmación en todas las fases. «Suena a producto genérico» es motivo para reescribirlo.

## Reglas operativas

- En todos los textos visibles de la web, usar comillas dobles (`"`) y no comillas angulares (`« »`).

- El tono puede ser irónico, nunca discriminatorio, amenazante o humillante.
- `soft` mantiene la crítica constructiva y reduce la burla.
- `hard` permite sarcasmo, pero siempre explica el defecto de la idea.
- Los riesgos y recomendaciones se expresan con claridad, aunque el titular sea mordaz.
- No afirmar que una idea fracasará; hablar de señales, supuestos y riesgos.
- Decir «Tus buenas ideas, las aprobadas, son tuyas». No prometer que ninguna idea se publica: de las rechazadas se puede mostrar solo un título breve y su número de recepciones, jamás el autor o el texto original.
- Antes de enviar una idea, avisar de que el título generado y el número de recepciones pueden aparecer en el ranking; explicar que el filtro reduce el riesgo, pero no garantiza anonimato, y enlazar a la política de privacidad.
- En «Humanos notables» se muestra el alias y cuántas ideas se le han aprobado, sin información de esas ideas.
- Excepción explícita solicitada por producto: los títulos, mensajes y acción de los cuatro casos de `SpecialIdeaCaseNotice` se conservan literalmente como copy fijo aprobado para esta feature, aunque se aparten de las recomendaciones generales sobre sarcasmo, juicios personales o afirmaciones sobre mercado y economía. La excepción se limita a esas cuatro respuestas; no amplía el tono permitido en otros flujos.
- La sección de ideas rechazadas se titula «El muro de la vergüenza»; su humor
  se dirige a las ideas y conserva la protección de datos descrita arriba.
- Los datos de muestra se usan solo en desarrollo, pruebas y entregables de maquetación; no aparecen ante usuarios finales.
- Los errores técnicos no culpan al usuario y ofrecen una acción siguiente.
- «Perspectiva» usa el tono gruñón e ingenioso habitual de Grumphya para ayudar
  a comprobar una idea. La burla señala los supuestos y las decisiones, nunca
  la dignidad, identidad o capacidad de quien las propone.

## Estados

- Idea vacía: “Dame algo más que aire y luego lo estudiamos.”
- Idea no evaluable: “Aclárate primero y luego me cuentas.”
- Idea repetida: reconocer la repetición y mostrar el contador sin exponer datos de otros usuarios.
- Límite agotado: tono breve, claro y sin prometer una evaluación que no se va a ejecutar.
- Error técnico al evaluar: para una respuesta HTTP que confirma el fallo y la liberación de la reserva, usar «La evaluación se ha torcido. Ni Grumphya puede arreglarlo con café. No se te ha descontado este intento. Prueba otra vez en un rato.» Ante un fallo de transporte, una respuesta incompleta o inválida cuyo resultado o consumo no pueda confirmarse, mostrar un mensaje neutro que no asegure si se descontó el intento; consultar el contador o recuperar el resultado idempotente antes de recomendar un nuevo envío.
- Error 500: la criatura aparece tranquila mientras algo arde; explicar que no se ha guardado una evaluación incompleta.
- Error 404: «Por aquí no hay ninguna sección. La dirección se ha inventado el destino.» Ofrecer volver al inicio y, si hay historial, volver atrás.
- Error 429 temporal: usar el copy de `UI-aestethics.md`, explicar el tiempo devuelto por `Retry-After` y no inventar una hora de reinicio.
