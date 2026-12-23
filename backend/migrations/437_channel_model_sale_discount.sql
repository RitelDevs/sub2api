-- The scalar prices remain the effective prices for existing billing readers.
-- Adding metadata must not reprice existing cards or rewrite usage history.
ALTER TABLE channel_model_pricing
    ADD COLUMN IF NOT EXISTS sale_discount JSONB;

COMMENT ON COLUMN channel_model_pricing.sale_discount IS
    'Optional original token prices and sale multiplier. Scalar price columns already include this discount.';
