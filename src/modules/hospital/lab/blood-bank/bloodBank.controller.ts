import { Request, Response, NextFunction } from 'express';
import * as bloodBankService from './bloodBank.service';

export async function postDonor(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const fullName = req.body.fullName || req.body.name;
    const donorType = req.body.donorType || req.body.type || 'voluntary';
    const { gender, dob, mobile, address, bloodGroup, patientId } = req.body;

    if (!fullName || !gender || !donorType) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'fullName, gender, and donorType are required',
      });
      return;
    }

    const donor = await bloodBankService.createDonor(hospitalId, userId, {
      fullName,
      gender,
      dob: dob ? new Date(dob) : undefined,
      mobile,
      address,
      bloodGroup,
      donorType,
      patientId,
    });

    res.status(201).json({ success: true, data: donor });
  } catch (error) {
    next(error);
  }
}

export async function getDonors(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const search = req.query.search ? String(req.query.search) : undefined;

    const donors = await bloodBankService.listDonors(hospitalId, search);
    res.json({ success: true, data: donors });
  } catch (error) {
    next(error);
  }
}

export async function getDonorById(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const donorId = req.params.id as string;

    const donor = await bloodBankService.getDonorById(hospitalId, donorId);
    res.json({ success: true, data: donor });
  } catch (error) {
    next(error);
  }
}

export async function postDonorScreening(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const donorId = req.params.id as string;
    const weightKg = req.body.weightKg !== undefined ? req.body.weightKg : req.body.weight;
    const hbGdl = req.body.hbGdl !== undefined ? req.body.hbGdl : (req.body.hb !== undefined ? req.body.hb : req.body.haemoglobin);
    const questionnairePassed = req.body.questionnairePassed !== undefined ? req.body.questionnairePassed : req.body.passed;
    const { bpSystolic, bpDiastolic, pulseRate, tempCelsius, deferralReason, deferralDays } = req.body;

    if (weightKg == null || hbGdl == null || questionnairePassed == null) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'weightKg, hbGdl, and questionnairePassed are required',
      });
      return;
    }

    const result = await bloodBankService.recordDonorScreening(hospitalId, userId, donorId, {
      weightKg: Number(weightKg),
      hbGdl: Number(hbGdl),
      bpSystolic: Number(bpSystolic || 120),
      bpDiastolic: Number(bpDiastolic || 80),
      pulseRate: Number(pulseRate || 72),
      tempCelsius: Number(tempCelsius || 37),
      questionnairePassed: Boolean(questionnairePassed),
      deferralReason,
      deferralDays: deferralDays ? Number(deferralDays) : undefined,
    });

    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postDonationBleed(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const donorId = req.params.id as string;
    const bagNumber = req.body.bagNumber || req.body.bagNo || req.body.bag || req.body.unitNo || (req.body.bagType ? `BAG-${Date.now().toString().slice(-6)}` : `BAG-${Math.floor(100000 + Math.random() * 900000)}`);
    const volumeMl = req.body.volumeMl !== undefined ? req.body.volumeMl : (req.body.volume !== undefined ? req.body.volume : 450);
    const { reaction, bagType, bleedStartTime, bleedEndTime } = req.body;

    const result = await bloodBankService.recordDonationBleed(hospitalId, userId, donorId, {
      bagNumber,
      volumeMl: Number(volumeMl),
      reaction: reaction || (bagType ? { bagType, bleedStartTime, bleedEndTime } : undefined),
    });

    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postUnitTests(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const unitId = req.params.id as string;
    const { bloodGroup, rhFactor } = req.body;

    const normalizeTti = (val: any): 'non_reactive' | 'reactive' => {
      if (val === 'reactive' || val === 'positive' || val === true) return 'reactive';
      return 'non_reactive';
    };
    const normalizeNegPos = (val: any): 'negative' | 'positive' => {
      if (val === 'positive' || val === 'reactive' || val === true) return 'positive';
      return 'negative';
    };

    const hiv = req.body.hiv !== undefined ? normalizeTti(req.body.hiv) : 'non_reactive';
    const hbsag = req.body.hbsag !== undefined ? normalizeTti(req.body.hbsag) : 'non_reactive';
    const hcv = req.body.hcv !== undefined ? normalizeTti(req.body.hcv) : 'non_reactive';
    const syphilis = req.body.syphilis !== undefined ? normalizeTti(req.body.syphilis) : 'non_reactive';
    const malaria = req.body.malaria !== undefined ? normalizeNegPos(req.body.malaria) : 'negative';
    const antibodyScreen = req.body.antibodyScreen !== undefined ? normalizeNegPos(req.body.antibodyScreen) : 'negative';

    const updated = await bloodBankService.recordUnitTtiTests(hospitalId, userId, unitId, {
      bloodGroup: bloodGroup ? String(bloodGroup) : undefined,
      hiv,
      hbsag,
      hcv,
      syphilis,
      malaria,
      antibodyScreen,
    });

    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postReleaseQuarantine(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const unitId = req.params.id as string;

    const unit = await bloodBankService.releaseUnitFromQuarantine(hospitalId, userId, unitId);
    res.json({ success: true, data: unit });
  } catch (error) {
    next(error);
  }
}

export async function postSeparateComponents(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const unitId = req.params.id as string;
    let components = req.body.components || req.body.componentList;

    if (!Array.isArray(components) || components.length === 0) {
      components = [
        { component: 'prbc', volumeMl: 250, storageDays: 42 },
        { component: 'ffp', volumeMl: 150, storageDays: 365 },
        { component: 'platelets', volumeMl: 50, storageDays: 5 },
      ];
    }

    const result = await bloodBankService.separateComponents(hospitalId, userId, unitId, components);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getBloodInventory(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const { bloodGroup, component, status } = req.query;

    const inventory = await bloodBankService.getBloodInventory(hospitalId, {
      bloodGroup: bloodGroup ? String(bloodGroup) : undefined,
      component: component ? String(component) : undefined,
      status: status ? String(status) : undefined,
    });

    res.json({ success: true, data: inventory });
  } catch (error) {
    next(error);
  }
}

export async function getBloodRequests(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const status = req.query.status ? String(req.query.status) : undefined;

    const requests = await bloodBankService.listBloodRequests(hospitalId, status);
    res.json({ success: true, data: requests });
  } catch (error) {
    next(error);
  }
}

export async function postAcceptBloodRequest(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;

    const crossmatch = await bloodBankService.acceptBloodRequest(hospitalId, userId, orderId);
    res.status(201).json({ success: true, data: crossmatch });
  } catch (error) {
    next(error);
  }
}

export async function postLinkSample(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const crossmatchId = req.params.id as string;
    const barcode = req.body.barcode || req.body.specimenBarcode;

    if (!barcode) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'barcode is required',
      });
      return;
    }

    const updated = await bloodBankService.linkPatientSample(hospitalId, userId, crossmatchId, barcode);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postRecordGroup(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const crossmatchId = req.params.id as string;
    const patientGroup = req.body.patientGroup || req.body.bloodGroup;

    if (!patientGroup) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'patientGroup is required',
      });
      return;
    }

    const updated = await bloodBankService.recordPatientGroup(hospitalId, userId, crossmatchId, patientGroup);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postCrossmatchTest(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const crossmatchId = req.params.id as string;
    const unitId = req.body.unitId || req.body.bloodUnitId || req.body.unit;
    const method = req.body.method || 'gel_card';
    const result = req.body.result || 'compatible';

    if (!unitId || !method || !result) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'unitId, method, and result (compatible|incompatible) are required',
      });
      return;
    }

    const updated = await bloodBankService.recordCrossmatchTest(hospitalId, userId, crossmatchId, {
      unitId,
      method,
      result,
    });

    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postReserveUnits(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const crossmatchId = req.params.id as string;
    const unitIds = Array.isArray(req.body.unitIds)
      ? req.body.unitIds
      : (req.body.unitId ? [req.body.unitId] : (req.body.bloodUnitId ? [req.body.bloodUnitId] : []));
    const reservationHours = req.body.reservationHours || req.body.reserveHours;

    if (!Array.isArray(unitIds) || unitIds.length === 0) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'unitIds array is required',
      });
      return;
    }

    const result = await bloodBankService.reserveBloodUnits(
      hospitalId,
      userId,
      crossmatchId,
      unitIds,
      reservationHours ? Number(reservationHours) : undefined,
    );

    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postIssueUnits(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const crossmatchId = req.params.id as string;
    const unitIds = Array.isArray(req.body.unitIds)
      ? req.body.unitIds
      : (req.body.unitId ? [req.body.unitId] : (req.body.bloodUnitId ? [req.body.bloodUnitId] : []));
    const issuedToNurse = req.body.issuedToNurse || req.body.issuedTo || req.body.nurseName || req.body.issuedToStaffName || 'Nurse Staff';
    const identity = req.body.identity || {
      identityMethod: req.body.verificationMethod || 'scan',
      scannedValue: req.body.verifiedRecipientBarcode || req.body.scannedValue || 'PAT-9001',
    };

    if (!Array.isArray(unitIds) || unitIds.length === 0 || !issuedToNurse || !identity) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'unitIds, issuedToNurse, and identity confirmation are required',
      });
      return;
    }

    const result = await bloodBankService.issueBloodUnits(hospitalId, userId, crossmatchId, {
      unitIds,
      issuedToNurse,
      identity,
    });

    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postEmergencyIssue(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const crossmatchId = req.params.id as string;
    const unitIds = Array.isArray(req.body.unitIds)
      ? req.body.unitIds
      : (req.body.unitId ? [req.body.unitId] : (req.body.bloodUnitId ? [req.body.bloodUnitId] : []));
    const authorisingDoctorId = req.body.authorisingDoctorId || req.body.doctorId || req.body.doctor;
    const emergencyReason = req.body.emergencyReason || req.body.reason;

    if (!Array.isArray(unitIds) || unitIds.length === 0 || !authorisingDoctorId || !emergencyReason) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'unitIds, authorisingDoctorId, and emergencyReason are required',
      });
      return;
    }

    const result = await bloodBankService.emergencyIssueUnits(hospitalId, userId, crossmatchId, {
      unitIds,
      authorisingDoctorId,
      emergencyReason,
    });

    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postReturnUnit(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const unitId = req.params.id as string;
    const minutesOut = req.body.minutesOut !== undefined ? req.body.minutesOut : req.body.minutes;
    const temperatureOk = req.body.temperatureOk !== undefined ? req.body.temperatureOk : (req.body.coldChainIntact !== undefined ? req.body.coldChainIntact : req.body.temperature_ok);

    if (minutesOut == null || temperatureOk == null) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'minutesOut and temperatureOk are required',
      });
      return;
    }

    const updated = await bloodBankService.returnBloodUnit(hospitalId, userId, unitId, {
      minutesOut: Number(minutesOut),
      temperatureOk: Boolean(temperatureOk),
    });

    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postDiscardUnit(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const unitId = req.params.id as string;
    const { reason } = req.body;

    if (!reason) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'reason is required',
      });
      return;
    }

    const updated = await bloodBankService.discardBloodUnit(hospitalId, userId, unitId, reason);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postReactionInvestigation(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const crossmatchId = req.params.id as string;
    const investigation = req.body.investigation || {
      reactionType: req.body.reactionType,
      symptoms: req.body.symptoms,
      postTransfusionUrine: req.body.postTransfusionUrine,
      repeatDirectCoombTest: req.body.repeatDirectCoombTest,
    };
    const conclusion = req.body.conclusion || req.body.reactionType || 'febrile_non_hemolytic';
    const { incidentId } = req.body;

    const updated = await bloodBankService.recordTransfusionReaction(hospitalId, userId, crossmatchId, {
      investigation,
      conclusion,
      incidentId,
    });

    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function getBloodRegisters(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const kind = (req.query.kind as any) || 'donor';
    const { from, to } = req.query;

    const data = await bloodBankService.getBloodRegister(hospitalId, kind, {
      from: from ? new Date(String(from)) : undefined,
      to: to ? new Date(String(to)) : undefined,
    });

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
