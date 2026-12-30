/*
# Public aggregate platform metrics RPC for landing page

Returns ONLY aggregate counts across the whole platform (no individual shop or customer data):
- total_clients: total registered shops on Business Buddy till now
- bills_per_day: aggregate daily bill prints across all shops (max of last 24h prints or active-day daily average)
- total_bills: cumulative bills generated across the platform
*/

CREATE OR REPLACE FUNCTION public.get_public_platform_stats()
RETURNS TABLE (
  total_clients bigint,
  bills_per_day bigint,
  total_bills bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_clients bigint := 0;
  v_total_bills bigint := 0;
  v_last_24h bigint := 0;
  v_avg_daily bigint := 0;
BEGIN
  SELECT COUNT(*)::bigint
  INTO v_clients
  FROM public.shops;

  SELECT
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE created_at >= now() - interval '24 hours')::bigint,
    COALESCE(
      ROUND(COUNT(*)::numeric / GREATEST(1, COUNT(DISTINCT DATE(created_at))))::bigint,
      0
    )
  INTO v_total_bills, v_last_24h, v_avg_daily
  FROM public.bills;

  RETURN QUERY
  SELECT
    v_clients,
    GREATEST(v_last_24h, v_avg_daily)::bigint,
    v_total_bills;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_platform_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_platform_stats() TO anon, authenticated;

