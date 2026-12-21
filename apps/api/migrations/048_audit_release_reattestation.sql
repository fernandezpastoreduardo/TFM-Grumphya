-- deployment-rollback-compatible: true
-- deployment-schema-change: allow-release-reattestation
-- Permite re-firmar la atestación de un mismo release con una nueva ventana de
-- observación. Antes, deployment_sha era la clave primaria y una segunda
-- atestación del mismo SHA fallaba como duplicada. Ahora la identidad de una
-- atestación es (deployment_sha, observed_at): repetir exactamente la misma
-- observación sigue siendo un duplicado. La lectura ya toma la más reciente
-- por observed_at.
ALTER TABLE audit.release_attestations
  DROP CONSTRAINT IF EXISTS release_attestations_pkey;
ALTER TABLE audit.release_attestations
  ADD CONSTRAINT release_attestations_pkey PRIMARY KEY (deployment_sha, observed_at);
