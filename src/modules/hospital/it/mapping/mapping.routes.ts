import { Router } from 'express';
import { requireItAdmin, requireItHelpdesk } from '../common/itAuthorize';
import { MappingController } from './mapping.controller';

const router = Router();

// Static routes (must precede parameterized /:locationId routes)
router.get(['/', '/places'], requireItHelpdesk(), MappingController.listPlaces);
router.get('/resolve', requireItHelpdesk(), MappingController.resolve);
router.post(['/bulk-copy', '/copy'], requireItAdmin(), MappingController.copyMapping);

// Parameterized location routes
router.get(['/:locationId', '/places/:locationId'], requireItHelpdesk(), MappingController.getPlaceMapping);
router.put(['/:locationId', '/places/:locationId'], requireItHelpdesk(), MappingController.updatePlaceMapping);
router.post(['/:locationId/test-print', '/places/:locationId/test-print'], requireItHelpdesk(), MappingController.testPrint);

export default router;
