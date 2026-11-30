import { Router } from 'express';
import { excelMemoryUpload, ticketAttachmentUpload } from '../../../../middleware/upload';
import { itAuthorize, requireItAdmin, requireItHelpdesk } from '../common/itAuthorize';
import { DevicesController } from './devices.controller';

const router = Router();

// Device Register & Querying (Helpdesk + Admin)
router.get('/', requireItHelpdesk(), DevicesController.listDevices);
router.post('/', requireItAdmin(), DevicesController.createDevice);
router.get('/export', requireItHelpdesk(), DevicesController.exportExcel);

// Excel Bulk Import, Template & Confirmation (Admin / Helpdesk)
router.get('/import/template', requireItHelpdesk(), DevicesController.downloadTemplate);
router.post('/import', requireItAdmin(), excelMemoryUpload.single('file'), DevicesController.importExcel);
router.post('/import/:id/confirm', requireItAdmin(), DevicesController.confirmImport);

// HR Exit Clearance Collections (Rule G9)
router.get('/exit-collections', requireItHelpdesk(), DevicesController.getExitCollections);
router.post('/exit-collections/:employeeId/complete', requireItAdmin(), DevicesController.completeExitCollection);

// Specific Device Operations
router.get('/:id', requireItHelpdesk(), DevicesController.getDevice);
router.patch('/:id', requireItHelpdesk(), DevicesController.updateDevice);
router.post('/:id/move', requireItHelpdesk(), DevicesController.moveDevice);
router.post('/:id/issue', requireItHelpdesk(), DevicesController.issueDevice);
router.post('/:id/return', requireItHelpdesk(), DevicesController.returnDevice);
router.post('/:id/status', requireItHelpdesk(), DevicesController.changeStatus);
router.patch('/:id/status', requireItHelpdesk(), DevicesController.changeStatus);
router.post('/:id/repair', requireItAdmin(), DevicesController.sendToRepair);
router.post('/:id/repair/return', requireItAdmin(), DevicesController.returnFromRepair);
router.post('/:id/retire', requireItAdmin(), DevicesController.retireDevice);
router.post('/:id/documents', requireItHelpdesk(), ticketAttachmentUpload.single('file'), DevicesController.attachDocument);
router.get('/:id/history', requireItHelpdesk(), DevicesController.getHistory);

export default router;
