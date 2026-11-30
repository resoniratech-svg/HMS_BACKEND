import { Router } from 'express';
import { visitsController } from './visits.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';
import { marketingPhotoUpload } from '../../../../middleware/upload';

const router = Router();

// List planned and executed visits
router.get(
  '/',
  marketingAuthorize(['pro', 'marketing_manager']),
  visitsController.listVisits
);

// Plan a new visit
router.post(
  '/plan',
  marketingAuthorize(['pro', 'marketing_manager']),
  visitsController.planVisit
);

// Offline sync of visits (idempotent with client_ref)
router.post(
  '/sync',
  marketingAuthorize(['pro', 'marketing_manager']),
  visitsController.syncVisits
);

// Arrive / Check-in at visit location
router.post(
  '/:id/arrive',
  marketingAuthorize(['pro', 'marketing_manager']),
  visitsController.arriveVisit
);

router.post(
  '/:id/arrival',
  marketingAuthorize(['pro', 'marketing_manager']),
  visitsController.arriveVisit
);

// Complete / Check-out visit
router.post(
  '/:id/complete',
  marketingAuthorize(['pro', 'marketing_manager']),
  visitsController.completeVisit
);

// Cancel planned visit
router.post(
  '/:id/cancel',
  marketingAuthorize(['pro', 'marketing_manager']),
  visitsController.cancelVisit
);

// Upload visit photos
router.post(
  '/:id/photos',
  marketingAuthorize(['pro', 'marketing_manager']),
  marketingPhotoUpload.array('photos', 5),
  visitsController.uploadPhotos
);

router.post(
  '/:id/photo',
  marketingAuthorize(['pro', 'marketing_manager']),
  marketingPhotoUpload.array('photos', 5),
  visitsController.uploadPhotos
);

export default router;
