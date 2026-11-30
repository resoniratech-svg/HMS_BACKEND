import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import {
  getScheduleH1Register,
  getScheduleXRegister,
  exportStatutoryRegister,
} from './registers.controller';

const router = Router();

// Statutory Drug Registers
router.get('/h1', hospitalAuthorize('pharmacy', 'view'), getScheduleH1Register);
router.get('/x', hospitalAuthorize('pharmacy', 'view'), getScheduleXRegister);
router.get('/export', hospitalAuthorize('pharmacy', 'view'), exportStatutoryRegister);

export default router;
