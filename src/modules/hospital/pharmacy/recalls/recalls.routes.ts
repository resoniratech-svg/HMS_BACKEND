import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import {
  initiateRecall,
  listRecalls,
  getRecallDetails,
  closeRecall,
  printRecallDossier,
} from './recalls.controller';

const router = Router();

// Drug Recalls & Quarantine
router.get('/', hospitalAuthorize('pharmacy', 'view'), listRecalls);
router.get('/:recallId', hospitalAuthorize('pharmacy', 'view'), getRecallDetails);
router.post('/', hospitalAuthorize('pharmacy', 'approve'), initiateRecall);
router.post('/:recallId/close', hospitalAuthorize('pharmacy', 'approve'), closeRecall);
router.get('/:recallId/dossier', hospitalAuthorize('pharmacy', 'view'), printRecallDossier);

export default router;
