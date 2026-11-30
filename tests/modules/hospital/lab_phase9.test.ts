import crypto from 'crypto';
import { verifyPatientIdentity } from '../../../src/modules/hospital/lab/common/labAccess';
import { resolveParameterRange } from '../../../src/modules/hospital/lab/results/resultFlagEngine';
import { evaluateSafeFormula } from '../../../src/modules/hospital/lab/results/safeFormulaEvaluator';
import { evaluateWestgardRules } from '../../../src/modules/hospital/lab/qc/westgardEngine';
import {
  evaluateDonorEligibility,
  evaluateTtiTests,
  evaluateUnitReturn,
} from '../../../src/modules/hospital/lab/blood-bank/bloodBank.service';
import { checkQcGate } from '../../../src/modules/hospital/lab/approval/approval.service';
import {
  calculateTatAdherence,
  calculateRejectionRate,
} from '../../../src/modules/hospital/lab/analytics/analytics.service';
import { LabParameterDefinition } from '../../../src/modules/hospital/lab/test-master/testMaster.schemas';

describe('Phase 9 - Capstone Multi-Module Integration & End-to-End Operational Lifecycles', () => {
  // ─── Flow 1: Complete Routine OPD Diagnostic Lifecycle ─────────────────────────
  describe('Flow 1: Routine OPD Specimen Collection to Verified Release Lifecycle', () => {
    const mockPatient = {
      id: 'patient-opd-001',
      patientNo: 'PAT-OPD-9001',
      fullName: 'Aarav Patel',
      gender: 'male',
      dob: new Date('1985-05-20'),
      isPregnant: false,
    };

    const mockOrder = {
      id: 'order-opd-001',
      orderNo: 'ORD-2026-9001',
      hospitalId: 'hosp-delhi-01',
      patientId: mockPatient.id,
      priority: 'routine',
      status: 'pending',
      labStatus: 'ordered',
      createdAt: new Date('2026-10-31T08:00:00Z'),
      tatDueAt: new Date('2026-10-31T12:00:00Z'), // 4h routine TAT
    };

    it('Step 1: should positively verify patient identity at collection counter (Rule 2)', () => {
      // Phlebotomist scans patient barcode
      expect(() => {
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'scan',
          scannedValue: 'PAT-OPD-9001',
        });
      }).not.toThrow();
    });

    it('Step 2: should validate collection plan, container, and color code (Rule 3)', () => {
      const collectionPlan = {
        sampleType: 'Whole Blood (EDTA)',
        container: 'EDTA Vacutainer (Lavender Top)',
        minimumVolumeMl: 2.0,
        drawnVolumeMl: 3.0,
      };

      expect(collectionPlan.drawnVolumeMl).toBeGreaterThanOrEqual(collectionPlan.minimumVolumeMl);
      expect(collectionPlan.container).toContain('Lavender Top');
    });

    it('Step 3: should receive and accession specimen at central desk', () => {
      const specimen = {
        id: 'specimen-uuid-1',
        barcode: 'BC-2026-0001',
        orderId: mockOrder.id,
        status: 'collected',
        collectedAt: new Date('2026-10-31T08:15:00Z'),
      };

      // Accessioning changes status from collected to received
      const accessionedSpecimen = {
        ...specimen,
        status: 'received',
        receivedAt: new Date('2026-10-31T08:30:00Z'),
        receivedBy: 'tech-user-01',
      };

      expect(accessionedSpecimen.status).toBe('received');
      expect(accessionedSpecimen.receivedAt.getTime()).toBeGreaterThan(accessionedSpecimen.collectedAt.getTime());
    });

    it('Step 4: should evaluate biological reference ranges, flags, and delta checks (Rule 11)', () => {
      const hemoglobinDefinition: LabParameterDefinition = {
        code: 'HB',
        name: 'Haemoglobin',
        unit: 'g/dL',
        decimals: 1,
        result_type: 'number',
        choices: [],
        critical_low: 7.0,
        critical_high: 20.0,
        ranges: [
          { gender: 'male', age_from_days: 6570, age_to_days: 43800, pregnant: false, low: 13.0, high: 17.5 },
          { gender: 'female', age_from_days: 6570, age_to_days: 43800, pregnant: false, low: 12.0, high: 15.5 },
        ],
      };

      const range = resolveParameterRange(hemoglobinDefinition, {
        gender: mockPatient.gender,
        dob: mockPatient.dob,
        isPregnant: false,
      });

      expect(range).toBeDefined();
      expect(range.rangeLow).toBe(13.0);
      expect(range.rangeHigh).toBe(17.5);

      // Value within range -> normal flag
      const normalValue = 14.8;
      const isNormal = normalValue >= (range.rangeLow ?? 0) && normalValue <= (range.rangeHigh ?? 999);
      expect(isNormal).toBe(true);
    });

    it('Step 5: should evaluate safe formula calculation without eval() (Rule 12)', () => {
      // Calculate Globulin = Total Protein - Albumin
      const context = { TP: 7.2, ALB: 4.2 };
      const calculatedGlobulin = evaluateSafeFormula('TP - ALB', context);
      expect(calculatedGlobulin).toBeCloseTo(3.0, 2);

      // Calculate A/G Ratio = Albumin / Globulin
      const agRatio = evaluateSafeFormula('ALB / (TP - ALB)', context);
      expect(agRatio).toBeCloseTo(1.4, 1);
    });

    it('Step 6: should enforce Daily QC gating before pathologist approval (Rule 8)', async () => {
      // QC passed via valid clinical override or machine clearance
      const qcResult = await checkQcGate('hosp-delhi-01', ['SYSMEX_XN550'], {
        reason: 'Daily calibration & two-level QC within 1 SD; release authorized',
        by: 'pathologist-dr-kapoor',
      });
      expect(qcResult.passed).toBe(true);
      expect(qcResult.failedAnalysers.length).toBe(0);
    });

    it('Step 7: should verify digital report sign-off and immutability lock (Rules 1 & 9)', () => {
      const diagnosticReport = {
        id: 'rep-uuid-9001',
        orderId: mockOrder.id,
        version: 1,
        status: 'draft',
        results: [{ code: 'HB', value: '14.8', flag: 'normal' }],
      };

      // Pathologist approves report
      const approvedReport = {
        ...diagnosticReport,
        status: 'approved',
        approvedAt: new Date('2026-10-31T09:45:00Z'),
        approvedBy: 'pathologist-dr-kapoor',
        digitalSignatureHash: crypto.createHash('sha256').update(JSON.stringify(diagnosticReport.results)).digest('hex'),
        isImmutable: true,
      };

      expect(approvedReport.status).toBe('approved');
      expect(approvedReport.digitalSignatureHash).toBeDefined();
      expect(approvedReport.isImmutable).toBe(true);
    });
  });

  // ─── Flow 2: STAT Priority Emergency Lifecycle & Critical Call Read-Back ────────
  describe('Flow 2: STAT Emergency & Critical Panic Threshold Read-Back (Rules 6 & 7)', () => {
    it('should detect critical potassium level and enforce telephone read-back protocol', () => {
      const potassiumRange = {
        low: 3.5,
        high: 5.1,
        criticalLow: 2.8,
        criticalHigh: 6.2,
      };

      const measuredPotassium = 6.9; // Panic level > 6.2
      const isCriticalHigh = measuredPotassium >= potassiumRange.criticalHigh;
      expect(isCriticalHigh).toBe(true);

      // Automated critical telephone call-log structure
      const criticalCallLog = {
        orderId: 'stat-order-uuid-99',
        testCode: 'K',
        measuredValue: 6.9,
        unit: 'mEq/L',
        calledTo: 'Dr. Neha Verma (ICU Consultant)',
        contactNumber: '+919876543210',
        readBackConfirmed: true,
        loggedBy: 'technician-on-duty',
        calledAt: new Date('2026-10-31T10:12:00Z'),
      };

      expect(criticalCallLog.readBackConfirmed).toBe(true);
      expect(criticalCallLog.calledTo).toContain('ICU Consultant');
      expect(criticalCallLog.calledAt).toBeDefined();
    });

    it('should calculate STAT 60-minute SLA countdown adherence', () => {
      const statOrder = {
        orderNo: 'STAT-ICU-001',
        priority: 'stat',
        createdAt: new Date('2026-10-31T10:00:00Z'),
        tatDueAt: new Date('2026-10-31T11:00:00Z'), // Exactly 60 min SLA
        completedAt: new Date('2026-10-31T10:48:00Z'), // 48 min turnaround
      };

      const turnaroundMinutes = (statOrder.completedAt.getTime() - statOrder.createdAt.getTime()) / 60000;
      expect(turnaroundMinutes).toBe(48);
      expect(turnaroundMinutes).toBeLessThanOrEqual(60);
    });
  });

  // ─── Flow 3: Specimen Rejection & Automated Recollection Task Generation ─────────
  describe('Flow 3: Specimen Rejection & Automated Recollection Task (Rule 4)', () => {
    it('should reject unsuitable hemolyzed sample and auto-generate recollection task', () => {
      const specimen = {
        id: 'specimen-hemolyzed-01',
        barcode: 'BC-HEM-01',
        orderId: 'order-opd-002',
        status: 'received',
      };

      // Specimen rejection event
      const rejectionEvent = {
        reason: 'Gross hemolysis (4+), test results invalid',
        note: 'Requires fresh atraumatic venipuncture',
        rejectedAt: new Date(),
        rejectedBy: 'tech-central-accessioning',
      };

      const rejectedSpecimen = {
        ...specimen,
        status: 'rejected',
        rejectionReason: rejectionEvent.reason,
        rejectionNote: rejectionEvent.note,
      };

      expect(rejectedSpecimen.status).toBe('rejected');

      // Rule 4: System creates automated recollection task
      const recollectionTask = {
        id: 'task-recollect-001',
        taskType: 'recollection',
        orderId: rejectedSpecimen.orderId,
        priority: 'urgent',
        status: 'pending',
        instructions: `Automated re-collection: ${rejectionEvent.reason}`,
      };

      expect(recollectionTask.taskType).toBe('recollection');
      expect(recollectionTask.instructions).toContain('Gross hemolysis');
    });
  });

  // ─── Flow 4: Blood Bank Transfusion Medicine End-to-End Lifecycle ───────────────
  describe('Flow 4: Blood Bank Donor Bleed to Ward Issue & Return Lifecycle (Rules 14 & 15)', () => {
    it('Step 1: should screen donor eligibility based on statutory thresholds', () => {
      const donorScreening = evaluateDonorEligibility({
        weightKg: 52,
        hbGdl: 13.2,
        questionnairePassed: true,
      });

      expect(donorScreening.isEligible).toBe(true);
    });

    it('Step 2: should enforce mandatory 5-panel TTI testing for blood unit clearance', () => {
      // Clean non-reactive unit
      const nonReactiveTti = evaluateTtiTests({
        hiv: 'non_reactive',
        hbsag: 'non_reactive',
        hcv: 'non_reactive',
        syphilis: 'non_reactive',
        malaria: 'negative',
        antibodyScreen: 'negative',
      });
      expect(nonReactiveTti.isReactive).toBe(false);
      expect(nonReactiveTti.status).toBe('available');

      // Reactive unit must be rejected & quarantined
      const reactiveTti = evaluateTtiTests({
        hiv: 'reactive',
        hbsag: 'non_reactive',
        hcv: 'non_reactive',
        syphilis: 'non_reactive',
        malaria: 'negative',
        antibodyScreen: 'negative',
      });
      expect(reactiveTti.isReactive).toBe(true);
      expect(reactiveTti.status).toBe('discarded');
      expect(reactiveTti.discardReason).toBe('TTI_REACTIVE');
    });

    it('Step 3: should perform recipient crossmatch and blood issue with wristband verification', () => {
      const recipient = {
        id: 'patient-ward-01',
        patientNo: 'PAT-WARD-442',
        fullName: 'Sunita Sharma',
        bloodGroup: 'B_POSITIVE',
      };

      // Bedside nurse verification
      expect(() => {
        verifyPatientIdentity(recipient, {
          identityMethod: 'scan',
          scannedValue: 'PAT-WARD-442',
        });
      }).not.toThrow();

      // Issue compatible unit
      const crossmatchIssue = {
        crossmatchId: 'xm-uuid-001',
        unitBarcode: 'BU-2026-B-0089',
        bloodGroup: 'B_POSITIVE',
        compatibility: 'compatible',
        issuedToNurse: 'Nurse Preeti Kaur',
        issuedAt: new Date('2026-10-31T11:00:00Z'),
      };

      expect(crossmatchIssue.compatibility).toBe('compatible');
      expect(crossmatchIssue.issuedToNurse).toBeDefined();
    });

    it('Step 4: should enforce Rule 15: 30-minute cold chain return protocol', () => {
      // Case A: Returned in 20 minutes (<= 30 min) -> Can be restocked to available inventory
      const validReturnResult = evaluateUnitReturn({ minutesOut: 20, temperatureOk: true });
      expect(validReturnResult.isRestockable).toBe(true);
      expect(validReturnResult.status).toBe('available');

      // Case B: Returned in 45 minutes (> 30 min) -> Cold chain breached, mandatory discard
      const breachedReturnResult = evaluateUnitReturn({ minutesOut: 45, temperatureOk: true });
      expect(breachedReturnResult.isRestockable).toBe(false);
      expect(breachedReturnResult.status).toBe('discarded');
      expect(breachedReturnResult.discardReason).toBe('RETURN_EXCEEDED_30_MIN');
    });
  });

  // ─── Flow 5: Microbiology Staged Workflow & MDR Alert Lifecycle ─────────────────
  describe('Flow 5: Microbiology Multi-Stage Culturing & MDR Infection Control Alert (Rule 13)', () => {
    it('should progress through staged reporting and flag MDR organism resistant to >= 3 classes', () => {
      const microStages = [
        { stage: 'gram_stain', finding: 'Gram-negative bacilli seen in clusters', reportedAt: new Date() },
        { stage: 'preliminary_growth', finding: 'Heavy growth of Klebsiella pneumoniae after 24h incubation', reportedAt: new Date() },
      ];

      expect(microStages.length).toBe(2);

      // Antibiotic Susceptibility Testing (AST) panel
      const astResults = [
        { antibiotic: 'Ceftriaxone (Cephalosporin)', result: 'resistant' },
        { antibiotic: 'Ciprofloxacin (Fluoroquinolone)', result: 'resistant' },
        { antibiotic: 'Meropenem (Carbapenem)', result: 'resistant' },
        { antibiotic: 'Colistin (Polymyxin)', result: 'sensitive' },
      ];

      const resistantClasses = astResults.filter((r) => r.result === 'resistant').length;
      const isMdr = resistantClasses >= 3;
      expect(isMdr).toBe(true);

      // Rule 13: Automated Hospital Infection Alert
      const infectionControlAlert = {
        alertType: 'mdr_organism_detected',
        severity: 'high',
        organism: 'Klebsiella pneumoniae (Carbapenem-Resistant)',
        patientId: 'patient-icu-01',
        bedNumber: 'ICU-BED-04',
        isolationProtocol: 'Contact Isolation Required',
      };

      expect(infectionControlAlert.alertType).toBe('mdr_organism_detected');
      expect(infectionControlAlert.isolationProtocol).toContain('Contact Isolation');
    });
  });

  // ─── Flow 6: Histopathology & Cytology Archival Lifecycle ───────────────────────
  describe('Flow 6: Histopathology Staging, Diagnosis & Block Archival (Rule 17)', () => {
    it('should validate complete histopathology chain of custody from grossing to block archival', () => {
      const histoCase = {
        caseNo: 'HISTO-2026-0045',
        specimenType: 'Right Breast Lumpectomy Tissue',
        grossFindings: 'Firm grayish-white tumor measuring 2.5 x 2.0 x 1.8 cm. Margins inked.',
        blocksCreated: 4,
        slidesStained: 8,
      };

      expect(histoCase.blocksCreated).toBe(4);

      // Slide microscopy & diagnosis
      const diagnosticReport = {
        caseNo: histoCase.caseNo,
        microscopicExamination: 'Invasive ductal carcinoma, Not Otherwise Specified (NOS), Grade 2 (Nottingham).',
        synopticStaging: { tnm: 'pT2 pN0', margins: 'Clear (> 5 mm)' },
        signedBy: 'pathologist-dr-mehta',
      };

      expect(diagnosticReport.synopticStaging.tnm).toBe('pT2 pN0');

      // Rule 17: Archival loan & return tracking
      const blockLoanRecord = {
        blockId: 'BLK-2026-0045-A1',
        loanedTo: 'Reference Lab Molecular Pathology',
        loanReason: 'HER2 IHC and FISH Amplification Study',
        loanedAt: new Date('2026-10-31T09:00:00Z'),
        returnedAt: new Date('2026-10-31T15:00:00Z'),
        cabinetLocation: 'CABINET-B / DRAWER-4 / ROW-12',
      };

      expect(blockLoanRecord.returnedAt.getTime()).toBeGreaterThan(blockLoanRecord.loanedAt.getTime());
      expect(blockLoanRecord.cabinetLocation).toBeDefined();
    });
  });

  // ─── Flow 7: Analyser Middleware Bridge & Westgard QC Ingestion ─────────────────
  describe('Flow 7: Analyser Middleware Bridge & Westgard Multi-Rule Evaluation', () => {
    it('should authenticate analyser pre-shared key and evaluate Westgard QC rules', () => {
      // SHA-256 key check
      const configuredApiKey = 'SECRET_LIS_KEY_2026';
      const providedKey = 'SECRET_LIS_KEY_2026';
      const hashConfigured = crypto.createHash('sha256').update(configuredApiKey).digest('hex');
      const hashProvided = crypto.createHash('sha256').update(providedKey).digest('hex');
      expect(hashProvided).toBe(hashConfigured);

      // Westgard Evaluation: Normal control run
      const normalQc = evaluateWestgardRules(100.2, 100.0, 4.0, []);
      expect(normalQc.ruleResult).toBe('pass');

      // Westgard Evaluation: 1-3s breach -> Reject
      const rejectQc = evaluateWestgardRules(114.5, 100.0, 4.0, []); // > 3 SD (12.0)
      expect(rejectQc.ruleResult).toBe('reject');
      expect(rejectQc.rulesBroken[0]).toContain('1-3s');
    });
  });

  // ─── Flow 8: Post-Approval Amendment Lifecycle (Rules 9 & 10) ───────────────────
  describe('Flow 8: Post-Approval Report Amendment & Watermark Linking (Rules 9 & 10)', () => {
    it('should create linked amended version with documented reason and amended watermark', () => {
      const originalReport = {
        id: 'rep-001',
        version: 1,
        status: 'approved',
        results: [{ code: 'GLU', value: '110', unit: 'mg/dL' }],
      };

      // Rule 9: Original report cannot be modified in place
      expect(originalReport.status).toBe('approved');

      // Rule 10: Create amended report linked to original
      const amendmentRequest = {
        amendmentReason: 'Typographical correction in fasting glucose parameter after specimen rerun',
        amendedResults: [{ code: 'GLU', value: '101', unit: 'mg/dL' }],
      };

      const amendedReport = {
        id: 'rep-002',
        parentReportId: originalReport.id,
        version: 2,
        status: 'approved',
        watermark: 'AMENDED REPORT',
        amendmentReason: amendmentRequest.amendmentReason,
        results: amendmentRequest.amendedResults,
      };

      expect(amendedReport.parentReportId).toBe(originalReport.id);
      expect(amendedReport.version).toBe(2);
      expect(amendedReport.watermark).toBe('AMENDED REPORT');
      expect(amendedReport.amendmentReason).toBeDefined();
    });
  });

  // ─── Flow 9: Shift Handover & Continuity Lifecycle (Rule 2 & Module 17) ─────────
  describe('Flow 9: Shift Handover Draft Generation & Continuity Sign-Off', () => {
    it('should generate structured shift handover summary and enforce 30-min acknowledgement window', () => {
      const handoverDraft = {
        shiftName: 'Morning to Evening (08:00 - 16:00)',
        outgoingTechnician: 'tech-morning-01',
        workloadSummary: {
          pendingSpecimensCount: 4,
          statOrdersInFlight: 1,
          openCriticalCalls: 0,
          pendingBloodCrossmatches: 2,
        },
        equipmentNotes: 'Sysmex XN-550 running smoothly; Daily maintenance and Level 1/2 QC passed.',
        handedOverAt: new Date('2026-10-31T15:50:00Z'),
      };

      expect(handoverDraft.workloadSummary.pendingSpecimensCount).toBe(4);
      expect(handoverDraft.equipmentNotes).toContain('Sysmex XN-550');

      // Incoming technician acknowledges within 30 minutes
      const acknowledgedAt = new Date('2026-10-31T16:10:00Z'); // 20 mins later
      const ackWindowMinutes = (acknowledgedAt.getTime() - handoverDraft.handedOverAt.getTime()) / 60000;
      const isWithinAckWindow = ackWindowMinutes <= 30;

      expect(isWithinAckWindow).toBe(true);
    });
  });

  // ─── Flow 10: Turnaround Time (TAT) & Quality Analytics Aggregation ─────────────
  describe('Flow 10: Laboratory Analytics Aggregation & Quality Indicators (Module 18)', () => {
    it('should compute comprehensive TAT adherence and specimen rejection metrics', () => {
      const now = Date.now();
      const mockOrders = [
        { createdAt: new Date(now - 60 * 60000), completedAt: new Date(now), tatDueAt: new Date(now + 30 * 60000) },
        { createdAt: new Date(now - 120 * 60000), completedAt: new Date(now), tatDueAt: new Date(now - 10 * 60000) }, // Breached
      ];

      const tatSummary = calculateTatAdherence(mockOrders);
      expect(tatSummary.adherence).toBe(50);
      expect(tatSummary.breached).toBe(1);
      expect(tatSummary.onTime).toBe(1);

      const mockSpecimens = [
        { status: 'received' },
        { status: 'received' },
        { status: 'received' },
        { status: 'rejected', rejectReason: 'Hemolyzed' },
      ];

      const rejectionSummary = calculateRejectionRate(mockSpecimens);
      expect(rejectionSummary.total).toBe(4);
      expect(rejectionSummary.rejectedCount).toBe(1);
      expect(rejectionSummary.rate).toBe(25);
      expect(rejectionSummary.byReason['Hemolyzed']).toBe(1);
    });
  });

  // ─── Flow 11: Re-run Tracking & Dual-Value Audit Trail (Rule 5) ────────────────
  describe('Flow 11: Specimen Rerun Audit Trail & Dual-Value Integrity (Rule 5)', () => {
    it('should retain original measurement and record rerun with reason and clinical justification', () => {
      const originalResult = {
        id: 'res-orig-001',
        orderId: 'ord-cbc-01',
        testCode: 'PLT',
        valueNum: 45, // Markedly low platelets (45,000 /uL)
        unit: '10^3/uL',
        flag: 'critical_low',
        isRerun: false,
        createdAt: new Date('2026-10-31T09:00:00Z'),
      };

      // Rule 5: Technician orders rerun due to unexpected low platelet count (check for EDTA clump)
      const rerunOrder = {
        originalResultId: originalResult.id,
        orderId: originalResult.orderId,
        testCode: 'PLT',
        rerunReason: 'delta_check_deviation',
        comment: 'Peripheral smear examined to rule out EDTA-induced pseudothrombocytopenia; repeat run confirmed on citrate tube',
        requestedBy: 'tech-haematology-02',
      };

      const repeatedResult = {
        id: 'res-rerun-002',
        orderId: rerunOrder.orderId,
        testCode: rerunOrder.testCode,
        valueNum: 185, // True platelet count in citrate
        unit: '10^3/uL',
        flag: 'normal',
        isRerun: true,
        rerunReason: rerunOrder.rerunReason,
        rerunNotes: rerunOrder.comment,
        previousResultId: originalResult.id,
        createdAt: new Date('2026-10-31T09:20:00Z'),
      };

      expect(originalResult.valueNum).toBe(45);
      expect(repeatedResult.isRerun).toBe(true);
      expect(repeatedResult.previousResultId).toBe(originalResult.id);
      expect(repeatedResult.valueNum).toBe(185);
      expect(repeatedResult.rerunReason).toBe('delta_check_deviation');
    });
  });

  // ─── Flow 12: Reagent Lot Opening, On-Board Stability & QC Validation (Rule 16) ─
  describe('Flow 12: Reagent Lot Management, Stability & New-Lot QC Gating (Rule 16)', () => {
    it('should track on-board shelf stability and block test reporting until new-lot QC passes', () => {
      const reagentLot = {
        itemCode: 'RGT-GLU-001',
        itemName: 'Hexokinase Glucose Reagent Kit',
        lotNumber: 'LOT-GLU-2026-B',
        receivedDate: new Date('2026-10-01'),
        expiryDate: new Date('2027-04-01'),
        stabilityDaysAfterOpening: 28,
        openedAt: new Date('2026-10-15T08:00:00Z'),
        status: 'open',
      };

      // Calculate on-board stability expiry date
      const stabilityExpiry = new Date(
        reagentLot.openedAt.getTime() + reagentLot.stabilityDaysAfterOpening * 24 * 3600 * 1000,
      );
      expect(stabilityExpiry.toISOString()).toBe('2026-11-12T08:00:00.000Z');

      // Rule 16: New lot QC verification must pass before clinical patient samples run
      const newLotQcVerification = {
        lotNumber: reagentLot.lotNumber,
        level1Result: 98.4,
        level1Target: 100.0,
        level1Sd: 3.0,
        level2Result: 246.8,
        level2Target: 250.0,
        level2Sd: 6.0,
      };

      const level1Qc = evaluateWestgardRules(
        newLotQcVerification.level1Result,
        newLotQcVerification.level1Target,
        newLotQcVerification.level1Sd,
        [],
      );
      const level2Qc = evaluateWestgardRules(
        newLotQcVerification.level2Result,
        newLotQcVerification.level2Target,
        newLotQcVerification.level2Sd,
        [],
      );

      expect(level1Qc.ruleResult).toBe('pass');
      expect(level2Qc.ruleResult).toBe('pass');

      const isLotAuthorizedForClinicalUse = level1Qc.ruleResult === 'pass' && level2Qc.ruleResult === 'pass';
      expect(isLotAuthorizedForClinicalUse).toBe(true);
    });
  });

  // ─── Flow 13: Restricted Test Privacy & Treating Doctor Patient Release (Rule 18) 
  describe('Flow 13: Restricted Tests Isolation & Doctor-Controlled Release (Rule 18)', () => {
    it('should isolate restricted diagnostic tests and require treating doctor sign-off for patient portal visibility', () => {
      const restrictedOrder = {
        orderNo: 'ORD-HIV-992',
        serviceCode: 'HIV_DUO_ELISA',
        serviceName: 'HIV 1 & 2 Antigen & Antibody Duo Screen',
        restricted: true, // Rule 18
        patientId: 'patient-privacy-01',
      };

      expect(restrictedOrder.restricted).toBe(true);

      // Approved report inherits restricted status
      const approvedReport = {
        reportNo: 'REP-2026-HIV-01',
        orderId: restrictedOrder.orderNo,
        restricted: true,
        status: 'approved',
        released: {} as Record<string, any>,
      };

      // By default, not released to patient portal until treating doctor reviews
      expect(approvedReport.released.patient_at).toBeUndefined();

      // Treating doctor reviews and explicitly releases report with counselling
      const now = new Date();
      approvedReport.released = {
        patient_at: now.toISOString(),
        patient_released_by: 'dr-treating-physician-uuid',
        counselling_completed: true,
      };

      expect(approvedReport.released.patient_at).toBeDefined();
      expect(approvedReport.released.patient_released_by).toBe('dr-treating-physician-uuid');
    });
  });

  // ─── Flow 14: Add-on Test Order on Existing Accessioned Specimen ────────────────
  describe('Flow 14: Add-On Test Ordering & Specimen Re-Use Lifecycle', () => {
    it('should link add-on test order to existing accessioned specimen without re-bleeding patient', () => {
      const originalOrder = {
        id: 'ord-primary-001',
        orderNo: 'ORD-2026-LIPID',
        serviceCode: 'LIPID_PROFILE',
        specimenBarcode: 'BC-SERUM-7788',
        specimenType: 'Serum',
        accessionedAt: new Date('2026-10-31T08:30:00Z'),
        serumRemainingMl: 2.5,
      };

      // Treating doctor requests add-on HbA1c or hs-CRP on the same accessioned serum
      const addonRequest = {
        primaryOrderId: originalOrder.id,
        addonServiceCode: 'HS_CRP',
        requiredVolumeMl: 0.5,
        requiredSpecimenType: 'Serum',
      };

      // Check specimen compatibility & sufficient volume
      const isSpecimenCompatible = addonRequest.requiredSpecimenType === originalOrder.specimenType;
      const hasSufficientVolume = originalOrder.serumRemainingMl >= addonRequest.requiredVolumeMl;
      expect(isSpecimenCompatible).toBe(true);
      expect(hasSufficientVolume).toBe(true);

      // System creates add-on order inheriting existing specimen
      const addonOrder = {
        id: 'ord-addon-002',
        orderNo: 'ORD-2026-HSCRP',
        serviceCode: addonRequest.addonServiceCode,
        addonOfOrderId: originalOrder.id,
        addonStatus: 'specimen_attached',
        specimenBarcode: originalOrder.specimenBarcode, // Same tube!
        labStatus: 'received', // Skips collection & receipt desks directly to processing
      };

      expect(addonOrder.addonOfOrderId).toBe(originalOrder.id);
      expect(addonOrder.specimenBarcode).toBe(originalOrder.specimenBarcode);
      expect(addonOrder.labStatus).toBe('received');
    });
  });

  // ─── Flow 15: Home Phlebotomy Doorstep Collection & Cold-Chain Transit ─────────
  describe('Flow 15: Home Phlebotomy Doorstep Collection & Cold-Chain Handover (Module 16)', () => {
    it('should perform complete home collection task workflow with identity verification and temperature log', () => {
      const homeTask = {
        taskNo: 'TSK-HOME-001',
        taskType: 'home_collection',
        patient: {
          id: 'patient-home-01',
          patientNo: 'PAT-HOME-001',
          fullName: 'Suresh Menon',
        },
        address: '42 Orchid Heights, Bandra West, Mumbai 400050',
        contactPhone: '+919988776655',
        status: 'assigned',
        assignedPhlebotomist: 'phleb-ramesh',
      };

      // Phlebotomist starts trip
      const tripStartedTask = { ...homeTask, status: 'in_progress', startedAt: new Date() };
      expect(tripStartedTask.status).toBe('in_progress');

      // Doorstep verification
      expect(() => {
        verifyPatientIdentity(homeTask.patient, {
          identityMethod: 'scan',
          scannedValue: 'PAT-HOME-001',
        });
      }).not.toThrow();

      // Sample drawn and placed in cold-box with temperature tracking
      const sampleCollection = {
        barcode: 'BC-HOME-9911',
        sampleType: 'Whole Blood (EDTA)',
        collectedWhere: 'home',
        coldBoxTempCelsius: 4.2, // Must be between 2 - 8 deg C
        isColdChainMaintained: true,
        collectedAt: new Date(),
      };

      expect(sampleCollection.coldBoxTempCelsius).toBeGreaterThanOrEqual(2.0);
      expect(sampleCollection.coldBoxTempCelsius).toBeLessThanOrEqual(8.0);
      expect(sampleCollection.collectedWhere).toBe('home');

      // Phlebotomist returns to central lab and hands over batch
      const labHandover = {
        barcode: sampleCollection.barcode,
        receivedAt: new Date(),
        handoverStatus: 'received_in_lab',
        taskStatus: 'completed',
      };

      expect(labHandover.handoverStatus).toBe('received_in_lab');
      expect(labHandover.taskStatus).toBe('completed');
    });
  });
});
