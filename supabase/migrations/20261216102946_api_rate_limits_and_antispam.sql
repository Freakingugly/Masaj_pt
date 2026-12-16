CREATE TABLE public.api_rate_limits (
  bucket_key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  hit_count integer NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.api_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_api_rate_limit(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (
  allowed boolean,
  retry_after_seconds integer,
  remaining integer
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_window interval;
  v_window_started_at timestamptz;
  v_hit_count integer;
BEGIN
  IF p_bucket_key IS NULL OR pg_catalog.length(p_bucket_key) = 0 OR pg_catalog.length(p_bucket_key) > 200
     OR p_limit IS NULL OR p_limit < 1
     OR p_window_seconds IS NULL OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid rate limit arguments';
  END IF;

  v_window := pg_catalog.make_interval(secs => p_window_seconds::double precision);

  INSERT INTO public.api_rate_limits AS stored (bucket_key, window_started_at, hit_count, updated_at)
  VALUES (p_bucket_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
  SET window_started_at = CASE
        WHEN stored.window_started_at + v_window <= v_now THEN v_now
        ELSE stored.window_started_at
      END,
      hit_count = CASE
        WHEN stored.window_started_at + v_window <= v_now THEN 1
        ELSE stored.hit_count + 1
      END,
      updated_at = v_now
  RETURNING stored.window_started_at, stored.hit_count
  INTO v_window_started_at, v_hit_count;

  allowed := v_hit_count <= p_limit;
  retry_after_seconds := CASE
    WHEN allowed THEN 0
    ELSE GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_window_started_at + v_window - v_now)))::integer)
  END;
  remaining := GREATEST(0, p_limit - v_hit_count);
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit(text, integer, integer) TO service_role;
