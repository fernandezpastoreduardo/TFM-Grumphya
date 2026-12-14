-- deployment-rollback-compatible: true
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
          AND jsonb_typeof(request_context_json) = 'object'
          AND jsonb_object_length(request_context_json) = 6
          AND request_context_json ?& ARRAY[
            'route', 'method', 'actorClass', 'clientClass', 'sourceClass', 'requestId'
          ]
          AND request_context_json - ARRAY[
            'route', 'method', 'actorClass', 'clientClass', 'sourceClass', 'requestId'
          ] = '{}'::jsonb
          AND jsonb_typeof(request_context_json->'route') = 'string'
          AND request_context_json->>'route' LIKE '/api/%'
          AND length(request_context_json->>'route') <= 100
          AND request_context_json->>'route' NOT LIKE '%?%'
          AND request_context_json->>'route' NOT LIKE '%#%'
          AND jsonb_typeof(request_context_json->'method') = 'string'
          AND request_context_json->>'method' ~ '^[A-Z]{1,16}$'
          AND jsonb_typeof(request_context_json->'actorClass') = 'string'
          AND request_context_json->>'actorClass' IN ('anonymous', 'account', 'admin')
          AND jsonb_typeof(request_context_json->'clientClass') = 'string'
          AND request_context_json->>'clientClass' IN ('crawler', 'monitor', 'browser', 'automation', 'unknown')
          AND jsonb_typeof(request_context_json->'sourceClass') = 'string'
          AND request_context_json->>'sourceClass' IN ('loopback', 'non_loopback', 'unknown')
          AND (
            request_context_json->'requestId' = 'null'::jsonb OR
            request_context_json->>'requestId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          )
        )
      );
  END IF;
END $$;
