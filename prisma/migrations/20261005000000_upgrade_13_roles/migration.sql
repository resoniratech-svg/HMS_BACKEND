-- Migration: 20261005000000_upgrade_13_roles
-- Adds hospitals.config and updates CHECK constraints on master_items, templates, support_tickets, data_imports

-- 1. Add config column to hospitals
ALTER TABLE "hospitals" ADD COLUMN IF NOT EXISTS "config" JSONB NOT NULL DEFAULT '{}';

-- 2. Update master_items master_type CHECK constraint
ALTER TABLE "master_items" DROP CONSTRAINT IF EXISTS "master_items_master_type_check";
ALTER TABLE "master_items" ADD CONSTRAINT "master_items_master_type_check" 
  CHECK (master_type IN ('diagnosis','drug','lab_test','radiology','speciality','department','procedure','dosage_form','frequency','bed_type'));

-- 3. Update templates type CHECK constraint
ALTER TABLE "templates" DROP CONSTRAINT IF EXISTS "templates_type_check";
ALTER TABLE "templates" ADD CONSTRAINT "templates_type_check" 
  CHECK (type IN ('email','sms','whatsapp','print','role','in_app'));

-- 4. Update support_tickets category CHECK constraint
ALTER TABLE "support_tickets" DROP CONSTRAINT IF EXISTS "support_tickets_category_check";
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_category_check" 
  CHECK (category IN ('login','billing','bug','data','training','feature_request','other','clinical_workflow','roles_permissions','roster','printing','integrations'));

-- 5. Update data_imports import_type CHECK constraint
ALTER TABLE "data_imports" DROP CONSTRAINT IF EXISTS "data_imports_import_type_check";
ALTER TABLE "data_imports" ADD CONSTRAINT "data_imports_import_type_check" 
  CHECK (import_type IN ('patients','staff','price_list','drug_stock','wards_beds','referral_partners'));
