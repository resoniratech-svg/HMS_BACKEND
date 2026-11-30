-- Migration: 20261006000000_v2_package_entitlements
-- Adds role_user_caps, access_features, unlimited_users to plans
-- Updates CHECK constraints on master_items, support_tickets, data_imports
-- Normalizes hospitals.limits and plans for backward compatibility

-- 1. Add columns to plans table
ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "role_user_caps" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "access_features" JSONB NOT NULL DEFAULT '["web_portal"]';
ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "unlimited_users" BOOLEAN NOT NULL DEFAULT false;

-- 2. Update master_items master_type CHECK constraint
ALTER TABLE "master_items" DROP CONSTRAINT IF EXISTS "master_items_master_type_check";
ALTER TABLE "master_items" ADD CONSTRAINT "master_items_master_type_check" 
  CHECK (master_type IN ('diagnosis','drug','lab_test','radiology','speciality','department','procedure','dosage_form','frequency','bed_type','inspection_checklist','expenditure_category','drug_schedule'));

-- 3. Update support_tickets category CHECK constraint
ALTER TABLE "support_tickets" DROP CONSTRAINT IF EXISTS "support_tickets_category_check";
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_category_check" 
  CHECK (category IN ('login','billing','bug','data','training','feature_request','other','clinical_workflow','roles_permissions','roster','printing','integrations','billing_cash_ledger','pharmacy_stock','inspections','live_tracking','package_limits'));

-- 4. Update data_imports import_type CHECK constraint
ALTER TABLE "data_imports" DROP CONSTRAINT IF EXISTS "data_imports_import_type_check";
ALTER TABLE "data_imports" ADD CONSTRAINT "data_imports_import_type_check" 
  CHECK (import_type IN ('patients','staff','price_list','drug_stock','wards_beds','referral_partners','inspections_history'));

-- 5. Backfill safe defaults for existing rows in plans
UPDATE "plans"
SET "role_user_caps" = '{}'::jsonb
WHERE "role_user_caps" IS NULL;

UPDATE "plans"
SET "access_features" = '["web_portal"]'::jsonb
WHERE "access_features" IS NULL;

UPDATE "plans"
SET "unlimited_users" = false
WHERE "unlimited_users" IS NULL;

-- 6. Backfill safe defaults for existing rows in hospitals.limits
UPDATE "hospitals"
SET "limits" = jsonb_set(
  jsonb_set(
    COALESCE("limits"::jsonb, '{}'::jsonb),
    '{role_user_caps}',
    COALESCE("limits"::jsonb->'role_user_caps', '{}'::jsonb)
  ),
  '{access_features}',
  COALESCE("limits"::jsonb->'access_features', '["web_portal"]'::jsonb)
)
WHERE "limits" IS NOT NULL;
