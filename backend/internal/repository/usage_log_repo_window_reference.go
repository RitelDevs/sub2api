package repository

// Reference is the public Standard text-token equivalent for one observed
// Codex cycle. It is deliberately independent of the tier/long-context API
// estimate, local sales, per-attempt surcharges and customer/account rates.
// Use the shared public catalogue with the 2026-12-23 additions/corrections
// scoped to this view. UNION ALL branches are disjoint so each log joins once.
// https://developers.openai.com/codex/pricing#token-rates
// https://developers.openai.com/api/docs/models/gpt-6.3-astra
// https://developers.openai.com/api/docs/models/gpt-5.6-sol
const accountWindowReferenceRowsCTE = `,
 window_reference_prices(model, input_price, cache_price, output_price) AS (
  SELECT model, input_price, cache_price, output_price FROM api_equivalent_pricing
   WHERE model LIKE 'gpt-%' AND model NOT IN ('gpt-6.3-astra', 'gpt-5.6-sol')
  UNION ALL VALUES ('gpt-6.3-astra', 8, .4, 40), ('gpt-5.6-sol', 5, .5, 30)
 ), window_reference_rows AS (
  SELECT u.*,
   CASE WHEN valid.text_only AND COALESCE(u.billing_mode, '') IN ('', 'token')
     AND u.upstream_model_mismatch IS NOT TRUE
    -- Recorded input excludes cache reads and writes. Count a cache creation
    -- as input once; Codex has no separate 30m/12h write premium.
    THEN ((u.input_tokens::bigint + u.cache_creation_tokens) * p.input_price
      + u.cache_read_tokens * p.cache_price + u.output_tokens * p.output_price) / 1000000
   END AS reference_row_cost,
   (valid.text_only AND u.billing_mode = 'per_request' AND u.input_tokens = 0
     AND u.cache_creation_tokens = 0 AND u.cache_read_tokens = 0 AND u.output_tokens = 0)
     IS TRUE AS reference_excluded
  FROM api_equivalent_rows u
  CROSS JOIN LATERAL (SELECT (
    u.image_input_tokens = 0 AND u.image_output_tokens = 0 AND u.image_count = 0 AND u.video_count = 0
    AND u.input_tokens >= 0 AND u.output_tokens >= 0 AND u.cache_read_tokens >= 0 AND u.cache_creation_tokens >= 0
    AND u.cache_creation_5m_tokens >= 0 AND u.cache_creation_1h_tokens >= 0
    AND u.cache_creation_5m_tokens::bigint + u.cache_creation_1h_tokens <= u.cache_creation_tokens
    AND u.cache_creation_30m_tokens >= 0 AND u.cache_creation_12h_tokens >= 0
    AND u.cache_creation_30m_tokens::bigint + u.cache_creation_12h_tokens <= u.cache_creation_tokens
  ) AS text_only) valid
  -- Match the final sent ID, falling back to the recorded model for old logs.
  -- Strip only recognized suffixes; a new family or variant needs a real price.
  -- Keep the usual exact IDs off the per-row regexp path in busy windows.
  LEFT JOIN window_reference_prices p ON p.model = CASE
   WHEN u.upstream_model IN (SELECT model FROM window_reference_prices) THEN u.upstream_model
   ELSE REGEXP_REPLACE(
     REGEXP_REPLACE(LOWER(TRIM(SPLIT_PART(COALESCE(NULLIF(TRIM(u.upstream_model), ''), u.model), '/', -1))),
       '[-_[:space:]]+', '-', 'g'),
     '-(none|minimal|low|medium|high|xhigh|max|openai-compact|[0-9]{4}-[0-9]{2}-[0-9]{2})$', '')
  END
 ) `

// An empty cycle is known zero. If no request has usable pricing, preserve
// NULL. A partial subtotal always travels with both coverage counts.
const accountWindowReferenceAggregate = `,
 CASE WHEN COUNT(*) = 0 THEN 0::numeric ELSE SUM(reference_row_cost) END AS reference_cost,
 COUNT(*) FILTER (WHERE reference_row_cost IS NULL AND NOT reference_excluded) AS reference_unpriced_requests,
 COUNT(*) FILTER (WHERE reference_excluded) AS reference_excluded_requests`
