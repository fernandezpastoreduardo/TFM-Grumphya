-- deployment-rollback-compatible: true
CREATE OR REPLACE FUNCTION public.grumphya_notify_unexpected_database_session()
RETURNS event_trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  IF coalesce(pg_catalog.current_setting('application_name', true), '') NOT IN (
    'grumphya-api',
    'grumphya-migrate',
    'grumphya-audit-writer',
    'grumphya-admin-provision'
  ) THEN
    PERFORM pg_catalog.pg_notify(
      'grumphya_security_events',
      'database_unexpected_session'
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
BEGIN
  PERFORM pg_catalog.pg_notify(
    'grumphya_security_events',
    'database_privilege_change'
  );
EXCEPTION
  WHEN OTHERS THEN
    RETURN;
END;
$function$;

DO $event_triggers$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_event_trigger
    WHERE evtname = 'grumphya_security_unexpected_login'
  ) THEN
    EXECUTE $create_login_trigger$
      CREATE EVENT TRIGGER grumphya_security_unexpected_login
      ON login
      EXECUTE FUNCTION public.grumphya_notify_unexpected_database_session()
    $create_login_trigger$;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_event_trigger
    WHERE evtname = 'grumphya_security_privilege_change'
  ) THEN
    EXECUTE $create_privilege_trigger$
      CREATE EVENT TRIGGER grumphya_security_privilege_change
      ON ddl_command_end
      WHEN TAG IN ('GRANT', 'REVOKE')
      EXECUTE FUNCTION public.grumphya_notify_database_privilege_change()
    $create_privilege_trigger$;
  END IF;
END;
$event_triggers$;
