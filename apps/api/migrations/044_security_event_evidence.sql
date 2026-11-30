-- deployment-rollback-compatible: true
CREATE OR REPLACE FUNCTION public.grumphya_notify_unexpected_database_session()
RETURNS event_trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
DECLARE
  role_class text;
BEGIN
  IF coalesce(pg_catalog.current_setting('application_name', true), '') NOT IN (
    'grumphya-api',
    'grumphya-migrate',
    'grumphya-audit-writer',
    'grumphya-admin-provision'
  ) THEN
    role_class := CASE
      WHEN pg_catalog.current_setting('application_name', true) = 'grumphya-migrate' THEN 'migration'
      WHEN pg_catalog.current_setting('application_name', true) = 'grumphya-admin-provision' THEN 'operator'
      WHEN current_user = 'grumphya_runtime' THEN 'runtime'
      WHEN current_user = 'grumphya_audit_writer' THEN 'operator'
      ELSE 'unknown'
    END;
    PERFORM pg_catalog.pg_notify(
      'grumphya_security_events',
      'database_unexpected_session:unknown:' || role_class
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RETURN;
END;
$function$;

CREATE OR REPLACE FUNCTION public.grumphya_notify_database_privilege_change()
RETURNS event_trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
DECLARE
  operation text;
  role_class text;
BEGIN
  operation := CASE TG_TAG
    WHEN 'GRANT' THEN 'grant'
    WHEN 'REVOKE' THEN 'revoke'
    ELSE 'unknown'
  END;
  role_class := CASE
    WHEN pg_catalog.current_setting('application_name', true) = 'grumphya-migrate' THEN 'migration'
    WHEN pg_catalog.current_setting('application_name', true) = 'grumphya-admin-provision' THEN 'operator'
    WHEN current_user = 'grumphya_runtime' THEN 'runtime'
    WHEN current_user = 'grumphya_audit_writer' THEN 'operator'
    ELSE 'unknown'
  END;
  PERFORM pg_catalog.pg_notify(
    'grumphya_security_events',
    'database_privilege_change:' || operation || ':' || role_class
  );
EXCEPTION
  WHEN OTHERS THEN
    RETURN;
END;
$function$;
