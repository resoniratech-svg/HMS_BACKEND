import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import * as ledgerCtrl from './ledger.controller';

const router = Router();

// Open pharmacy counter shift (supports both /shifts/open and /open)
router.post('/shifts/open', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.openShift);
router.post('/open', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.openShift);

// Get current open shift and live drawer balance (supports both /shifts/current and /current)
router.get('/shifts/current', hospitalAuthorize('pharmacy', 'view'), ledgerCtrl.getCurrentShift);
router.get('/current', hospitalAuthorize('pharmacy', 'view'), ledgerCtrl.getCurrentShift);

// Close shift with counted cash & denominations (supports /shifts/:ledgerId/close, /:ledgerId/close, /shifts/close, /close)
router.post('/shifts/:ledgerId/close', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.closeShift);
router.post('/:ledgerId/close', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.closeShift);
router.post('/shifts/close', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.closeShift);
router.post('/close', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.closeShift);

// Shift handover
router.post('/shifts/:ledgerId/handover', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.handoverShift);
router.post('/:ledgerId/handover', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.handoverShift);
router.post('/shifts/handover', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.handoverShift);
router.post('/handover', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.handoverShift);

// Record petty expense or float adjustment
router.post('/shifts/:ledgerId/entries', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.recordEntry);
router.post('/:ledgerId/entries', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.recordEntry);
router.post('/shifts/entries', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.recordEntry);
router.post('/entries', hospitalAuthorize('pharmacy', 'create'), ledgerCtrl.recordEntry);

export default router;
