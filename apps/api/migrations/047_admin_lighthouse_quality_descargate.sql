-- deployment-rollback-compatible: true
-- Widens the page allowlist of the Lighthouse quality summaries to include
-- descargate. Existing rows only hold the previous codes, so the new check
-- validates them without rewriting data. Rollback-compatible: the previous
-- application never writes descargate rows.
ALTER TABLE admin_lighthouse_quality_runs
  DROP CONSTRAINT IF EXISTS admin_lighthouse_quality_runs_page_code_check;

ALTER TABLE admin_lighthouse_quality_runs
  ADD CONSTRAINT admin_lighthouse_quality_runs_page_code_check
  CHECK (page_code IN ('home', 'precios', 'lo-peor-de-lo-peor', 'descargate'));
