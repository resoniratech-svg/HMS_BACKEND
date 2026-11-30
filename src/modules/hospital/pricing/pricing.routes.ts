import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { validate } from '../../../middleware/validate';
import * as partiesController from './parties.controller';
import * as pricingController from './pricing.controller';
import * as schemas from './pricing.schemas';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(authenticate, tenantContext, requireHospitalActive);

// ─── Parties Endpoints (/parties) ───────────────────────────────────────────

router.get(
  '/parties',
  hospitalAuthorize(['pricing', 'marketing'], 'view'),
  partiesController.listParties,
);

router.post(
  '/parties',
  hospitalAuthorize(['pricing', 'marketing'], 'create'),
  validate(schemas.CreatePartySchema),
  partiesController.createParty,
);

router.get(
  '/parties/:id',
  hospitalAuthorize(['pricing', 'marketing'], 'view'),
  partiesController.getParty,
);

router.patch(
  '/parties/:id',
  hospitalAuthorize(['pricing', 'marketing'], 'edit'),
  validate(schemas.UpdatePartySchema),
  partiesController.updateParty,
);

router.put(
  '/parties/:id',
  hospitalAuthorize(['pricing', 'marketing'], 'edit'),
  validate(schemas.UpdatePartySchema),
  partiesController.updateParty,
);

// ─── Pricing Endpoints (/pricing) ───────────────────────────────────────────

router.get(
  '/pricing/export',
  hospitalAuthorize(['pricing', 'marketing'], 'export'),
  pricingController.exportPriceCatalog,
);

router.get(
  '/pricing/import/template',
  hospitalAuthorize('pricing', 'view'),
  pricingController.getPriceImportTemplate,
);

router.post(
  '/pricing/import',
  hospitalAuthorize('pricing', 'create'),
  upload.single('file'),
  pricingController.importPriceItems,
);

router.post(
  '/pricing/import/confirm',
  hospitalAuthorize('pricing', 'create'),
  pricingController.confirmImportPriceItems,
);

router.get(
  '/pricing/versions',
  hospitalAuthorize('pricing', 'view'),
  pricingController.listPriceVersions,
);

router.post(
  '/pricing/versions',
  hospitalAuthorize('pricing', 'create'),
  validate(schemas.CreatePriceVersionSchema),
  pricingController.createPriceVersion,
);

router.get(
  ['/pricing/rules', '/rules'],
  hospitalAuthorize(['pricing', 'marketing'], 'view'),
  pricingController.listPricingRules,
);

router.post(
  ['/pricing/rules', '/rules'],
  hospitalAuthorize(['pricing', 'marketing'], 'create'),
  validate(schemas.CreatePricingRuleSchema),
  pricingController.createPricingRule,
);

router.post(
  ['/pricing/copy-tariff', '/prices/copy-tariff'],
  hospitalAuthorize('pricing', 'create'),
  pricingController.copyTariff,
);

router.post(
  ['/pricing/:id/new-version', '/prices/:id/new-version'],
  hospitalAuthorize('pricing', 'create'),
  validate(schemas.CreatePriceVersionForIdSchema),
  pricingController.createPriceVersionForId,
);

router.get(
  ['/pricing/tariffs', '/prices/tariffs', '/pricing', '/prices'],
  hospitalAuthorize(['pricing', 'marketing'], 'view'),
  pricingController.listPriceItems,
);

router.post(
  ['/pricing', '/prices'],
  hospitalAuthorize('pricing', 'create'),
  validate(schemas.CreatePriceItemSchema),
  pricingController.createPriceItem,
);

router.get(
  ['/pricing/:id', '/prices/:id'],
  hospitalAuthorize(['pricing', 'marketing'], 'view'),
  pricingController.getPriceItem,
);

router.patch(
  ['/pricing/:id', '/prices/:id'],
  hospitalAuthorize('pricing', 'edit'),
  validate(schemas.UpdatePriceItemSchema),
  pricingController.updatePriceItem,
);

export default router;
