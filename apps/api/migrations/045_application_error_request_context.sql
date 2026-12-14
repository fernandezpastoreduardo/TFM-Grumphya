-- deployment-rollback-compatible: true
CREATE OR REPLACE FUNCTION public.grumphya_application_error_request_context_is_valid(value jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $function$
  SELECT CASE
    WHEN jsonb_typeof(value) IS DISTINCT FROM 'object' THEN false
    ELSE
      value ?& ARRAY[
        'route', 'method', 'actorClass', 'clientClass', 'sourceClass', 'requestId'
      ]
      AND value - ARRAY[
        'route', 'method', 'actorClass', 'clientClass', 'sourceClass', 'requestId'
      ] = '{}'::jsonb
      AND jsonb_typeof(value->'route') = 'string'
      AND value->>'route' LIKE '/api/%'
      AND length(value->>'route') <= 100
      AND value->>'route' NOT LIKE '%?%'
      AND value->>'route' NOT LIKE '%#%'
      AND jsonb_typeof(value->'method') = 'string'
      AND value->>'method' ~ '^[A-Z]{1,16}$'
      AND jsonb_typeof(value->'actorClass') = 'string'
      AND value->>'actorClass' IN ('anonymous', 'account', 'admin')
      AND jsonb_typeof(value->'clientClass') = 'string'
      AND value->>'clientClass' IN ('crawler', 'monitor', 'browser', 'automation', 'unknown')
      AND jsonb_typeof(value->'sourceClass') = 'string'
      AND value->>'sourceClass' IN ('loopback', 'non_loopback', 'unknown')
      AND (
        value->'requestId' = 'null'::jsonb OR
        value->>'requestId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      )
  END
$function$;

ALTER TABLE application_error_events
  ADD COLUMN IF NOT EXISTS request_context_json jsonb;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'application_error_events_request_context_json_check'
  ) THEN
    ALTER TABLE application_error_events
      ADD CONSTRAINT application_error_events_request_context_json_check
      CHECK (
        request_context_json IS NULL OR (
          status_code = 503
          AND public.grumphya_application_error_request_context_is_valid(request_context_json)
        )
      );
  END IF;
END $$;
