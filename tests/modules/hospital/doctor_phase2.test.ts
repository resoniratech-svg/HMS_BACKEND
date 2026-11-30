import { prisma } from '../../../src/db/prisma';
import {
  createObservationSet,
  correctObservation,
  calculateEws,
  isReadingAbnormal,
  listObservations,
} from '../../../src/modules/hospital/clinical/observations/observations.service';
import {
  getPatientHeader,
  getPatientSummary,
  getEncounterTimeline,
  getEncounterVitals,
  getIntakeOutput,
  addEncounterDocument,
  getEncounterDocuments,
} from '../../../src/modules/hospital/doctor/workspace/workspace.service';
import {
  listPatientAllergies,
  createAllergy,
  updateAllergy,
} from '../../../src/modules/hospital/doctor/allergies/allergies.service';
import {
  listDiagnoses,
  createDiagnosis,
  updateDiagnosis,
} from '../../../src/modules/hospital/doctor/diagnoses/diagnoses.service';
import {
  getCareTeam,
  addCareTeamMember,
  removeCareTeamMember,
} from '../../../src/modules/hospital/doctor/workspace/careTeam.service';
import {
  getBillingSummary,
  requestOrApplyDiscount,
} from '../../../src/modules/hospital/doctor/workspace/billingSummary.service';
import { recordLastViewed } from '../../../src/modules/hospital/doctor/workspace/lastViewed.service';

describe('Doctor Portal Phase 2: Patient Workspace & Shared Observations', () => {
  let hospitalId: string;
  let doctorUser: any;
  let consultantUser: any;
  let testPatient: any;
  let testEncounter: any;
  let testWard: any;
  let testBed: any;

  beforeAll(async () => {
    // 1. Fetch active hospital
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Create primary doctor and consultant
    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Phase 2 Lead Consultant',
        email: `dr.ph2.lead.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-998877-PH2',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Cardiology',
          },
        },
      },
    });

    consultantUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Phase 2 Nephrologist',
        email: `dr.ph2.nephro.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-112233-PH2',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Nephrology',
          },
        },
      },
    });

    // 3. Create ward and bed
    testWard = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `WRD-PH2-${Date.now().toString().slice(-6)}`,
        name: 'ICU Ward 2',
        status: 'active',
      },
    });

    testBed = await prisma.location.create({
      data: {
        hospitalId,
        parentId: testWard.id,
        locationType: 'bed',
        code: `BED-PH2-${Date.now().toString().slice(-6)}`,
        name: 'ICU Bed 04',
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    // 4. Create patient
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-PH2-${Date.now().toString().slice(-6)}`,
        title: 'Mrs',
        fullName: 'Phase 2 Test Patient',
        gender: 'female',
        dob: new Date('1985-06-15'),
        bloodGroup: 'B+',
        flags: ['MLC', 'fall_risk'],
        payer: {
          type: 'tpa',
          tpaName: 'Star Health TPA',
          claimNo: 'CLM-987654',
          preAuthAmount: 50000,
        },
        status: 'active',
      },
    });

    // 5. Create encounter
    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `IPD-PH2-${Date.now().toString().slice(-6)}`,
        doctorUserId: doctorUser.id,
        currentBedId: testBed.id,
        mlc: true,
        admittedAt: new Date(Date.now() - 36 * 60 * 60 * 1000), // admitted 36 hours ago
        status: 'admitted',
        payer: testPatient.payer as any,
        careTeam: [
          {
            user_id: doctorUser.id,
            care_role: 'primary_consultant',
            from: new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString(),
            to: null,
            added_by: doctorUser.id,
          },
        ],
      },
    });
  });

  afterAll(async () => {
    // Cleanup created test records
    await prisma.alert.deleteMany({ where: { hospitalId, patientId: testPatient.id } });
    await prisma.observation.deleteMany({ where: { hospitalId, patientId: testPatient.id } });
    await prisma.diagnosis.deleteMany({ where: { hospitalId, patientId: testPatient.id } });
    await prisma.allergy.deleteMany({ where: { hospitalId, patientId: testPatient.id } });
    await prisma.charge.deleteMany({ where: { hospitalId, patientId: testPatient.id } });
    await prisma.payment.deleteMany({ where: { hospitalId, patientId: testPatient.id } });
    await prisma.approval.deleteMany({ where: { hospitalId, requestedBy: doctorUser.id } });
    await prisma.lastViewed.deleteMany({ where: { hospitalId, encounterId: testEncounter.id } });
    await prisma.encounter.deleteMany({ where: { id: testEncounter.id } });
    await prisma.patient.deleteMany({ where: { id: testPatient.id } });
    await prisma.location.deleteMany({ where: { id: { in: [testBed.id, testWard.id] } } });
    await prisma.notification.deleteMany({ where: { userId: { in: [doctorUser.id, consultantUser.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [doctorUser.id, consultantUser.id] } } });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. SHARED CLINICAL OBSERVATIONS TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Shared Clinical Observations', () => {
    let createdSetId: string;
    let firstObsId: string;

    it('1.1 should correctly calculate EWS score from vitals readings', () => {
      const normalVitals = [
        { obsType: 'rr', valueNum: 16 },
        { obsType: 'spo2', valueNum: 98 },
        { obsType: 'bp_sys', valueNum: 120 },
        { obsType: 'pulse', valueNum: 72 },
        { obsType: 'temp', valueNum: 37.0 },
        { obsType: 'gcs', valueNum: 15 },
      ];
      expect(calculateEws(normalVitals)).toBe(0);

      const severeVitals = [
        { obsType: 'rr', valueNum: 26 }, // score 3
        { obsType: 'spo2', valueNum: 90 }, // score 3
        { obsType: 'bp_sys', valueNum: 85 }, // score 3
        { obsType: 'pulse', valueNum: 135 }, // score 3
        { obsType: 'temp', valueNum: 34.5 }, // score 3
        { obsType: 'gcs', valueNum: 12 }, // score 3
      ];
      expect(calculateEws(severeVitals)).toBe(18);
    });

    it('1.2 should post observation set, auto-compute BMI, EWS and flags', async () => {
      const result = await createObservationSet(hospitalId, doctorUser.id, 'doctor', {
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        items: [
          { obsType: 'weight', valueNum: 70, unit: 'kg' },
          { obsType: 'height', valueNum: 175, unit: 'cm' },
          { obsType: 'temp', valueNum: 37.2, unit: 'C' },
          { obsType: 'bp_sys', valueNum: 120, unit: 'mmHg' },
          { obsType: 'bp_dia', valueNum: 80, unit: 'mmHg' },
          { obsType: 'pulse', valueNum: 75, unit: 'bpm' },
          { obsType: 'spo2', valueNum: 98, unit: '%' },
          { obsType: 'rr', valueNum: 16, unit: '/min' },
        ],
      });

      expect(result.setId).toBeDefined();
      createdSetId = result.setId;
      expect(result.observations.length).toBeGreaterThanOrEqual(9); // includes auto-calculated BMI and EWS

      const bmiObs = result.observations.find((o: any) => o.obsType === 'bmi');
      expect(bmiObs).toBeDefined();
      expect(Number(bmiObs?.valueNum)).toBeCloseTo(22.9, 1);

      const ewsObs = result.observations.find((o: any) => o.obsType === 'ews');
      expect(ewsObs).toBeDefined();
      expect(Number(ewsObs?.valueNum)).toBe(0);

      firstObsId = String(result.observations[0].id);
    });

    it('1.3 should trigger a clinical alert for critical/severe vitals', async () => {
      const criticalResult = await createObservationSet(hospitalId, doctorUser.id, 'doctor', {
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        items: [
          { obsType: 'spo2', valueNum: 88, unit: '%' }, // Severe abnormal
          { obsType: 'pulse', valueNum: 145, unit: 'bpm' }, // Severe abnormal
          { obsType: 'bp_sys', valueNum: 75, unit: 'mmHg' }, // Severe abnormal
          { obsType: 'rr', valueNum: 28, unit: '/min' },
        ],
      });

      expect(criticalResult.alert).toBeDefined();
      expect(criticalResult.alert?.level).toBe(2);
      expect(criticalResult.alert?.alertType).toBe('vital_abnormal');
      expect(criticalResult.alert?.status).toBe('open');

      // Verify alert stored in DB
      const dbAlert = await prisma.alert.findFirst({
        where: { hospitalId, patientId: testPatient.id, status: 'open' },
      });
      expect(dbAlert).toBeTruthy();
    });

    it('1.4 should correct an observation, marking old as corrected and inserting replacement', async () => {
      expect(firstObsId).toBeDefined();

      const corrected = await correctObservation(hospitalId, firstObsId, doctorUser.id, 'doctor', {
        valueNum: 72,
        correctionReason: 'Typo during weighing station input, actual weight 72kg',
      });

      expect(corrected).toBeDefined();
      expect(corrected.status).toBe('valid');
      expect(corrected.correctedById).toBe(firstObsId);
      expect(Number(corrected.valueNum)).toBe(72);

      // Verify original is marked as corrected
      const original = await prisma.observation.findUnique({
        where: { id: BigInt(firstObsId) },
      });
      expect(original?.status).toBe('corrected');
    });

    it('1.5 should list valid observations filtering out corrected ones by default', async () => {
      const validObs = await listObservations(hospitalId, {
        encounterId: testEncounter.id,
      });

      expect(validObs.length).toBeGreaterThan(0);
      validObs.forEach((o) => {
        expect(o.status).toBe('valid');
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. ALLERGIES MANAGEMENT TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Allergies Management', () => {
    let createdAllergyId: string;

    it('2.1 should create a new drug allergy for the patient', async () => {
      const allergy = await createAllergy(hospitalId, testPatient.id, doctorUser.id, {
        category: 'drug',
        substance: 'Amoxicillin / Clavulanate',
        drugCode: 'AMOX-CLAV-01',
        reaction: 'Anaphylaxis and generalized urticaria',
        severity: 'severe',
        source: 'patient_told',
        verified: true,
      });

      expect(allergy.id).toBeDefined();
      expect(allergy.substance).toBe('Amoxicillin / Clavulanate');
      expect(allergy.severity).toBe('severe');
      expect(allergy.verifiedBy).toBe(doctorUser.id);
      expect(allergy.status).toBe('active');
      createdAllergyId = allergy.id;
    });

    it('2.2 should list patient active allergies', async () => {
      const list = await listPatientAllergies(hospitalId, testPatient.id, 'active');
      expect(list.length).toBeGreaterThanOrEqual(1);
      expect(list.some((a) => a.id === createdAllergyId)).toBe(true);
    });

    it('2.3 should update allergy status to inactive/refuted', async () => {
      const updated = await updateAllergy(hospitalId, createdAllergyId, doctorUser.id, {
        status: 'inactive',
      });
      expect(updated.status).toBe('inactive');

      // Re-activate for workspace header banner testing
      await updateAllergy(hospitalId, createdAllergyId, doctorUser.id, {
        status: 'active',
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. DIAGNOSES / PROBLEM LIST TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Diagnoses Management', () => {
    let provisionalDxId: string;
    let finalDxId: string;

    it('3.1 should create provisional diagnosis', async () => {
      const dx = await createDiagnosis(hospitalId, doctorUser.id, {
        encounterId: testEncounter.id,
        code: 'I21.9',
        text: 'Acute myocardial infarction, unspecified',
        dxType: 'provisional',
        isPrimary: false,
      });

      expect(dx.id).toBeDefined();
      expect(dx.text).toBe('Acute myocardial infarction, unspecified');
      expect(dx.dxType).toBe('provisional');
      provisionalDxId = dx.id;
    });

    it('3.2 should create final primary diagnosis and unset any existing primary', async () => {
      const finalDx = await createDiagnosis(hospitalId, doctorUser.id, {
        encounterId: testEncounter.id,
        code: 'I21.0',
        text: 'ST elevation myocardial infarction (STEMI) of anterior wall',
        dxType: 'final',
        isPrimary: true,
      });

      expect(finalDx.isPrimary).toBe(true);
      finalDxId = finalDx.id;

      // Verify provisional is not primary
      const provCheck = await prisma.diagnosis.findUnique({ where: { id: provisionalDxId } });
      expect(provCheck?.isPrimary).toBe(false);
    });

    it('3.3 should update diagnosis to resolved with resolvedAt set', async () => {
      const resolved = await updateDiagnosis(hospitalId, provisionalDxId, doctorUser.id, {
        status: 'resolved',
      });
      expect(resolved.status).toBe('resolved');
      expect(resolved.resolvedAt).toBeInstanceOf(Date);
    });

    it('3.4 should list active diagnoses for the encounter', async () => {
      const list = await listDiagnoses(hospitalId, {
        encounterId: testEncounter.id,
        status: 'active',
      });
      expect(list.length).toBe(1);
      expect(list[0].id).toBe(finalDxId);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. CARE TEAM MANAGEMENT TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Care Team Management', () => {
    it('4.1 should retrieve current care team with primary doctor enriched', async () => {
      const team = await getCareTeam(hospitalId, testEncounter.id);
      expect(team.primaryDoctor).toBeDefined();
      expect(team.primaryDoctor?.fullName).toBe(doctorUser.name);
      expect(team.members.length).toBeGreaterThanOrEqual(1);
    });

    it('4.2 should add a new consultant to the care team', async () => {
      const updated = await addCareTeamMember(hospitalId, testEncounter.id, doctorUser.id, {
        userId: consultantUser.id,
        careRole: 'consultant',
      });

      expect(updated.careTeam).toBeDefined();
      const teamAfter = await getCareTeam(hospitalId, testEncounter.id);
      const found = teamAfter.members.find((m) => m.userId === consultantUser.id);
      expect(found).toBeDefined();
      expect(found?.careRole).toBe('consultant');
      expect(found?.speciality).toBe('Nephrology');
    });

    it('4.3 should remove / end a care team member role', async () => {
      await removeCareTeamMember(hospitalId, testEncounter.id, doctorUser.id, consultantUser.id);
      const teamAfter = await getCareTeam(hospitalId, testEncounter.id);
      const found = teamAfter.members.find((m) => m.userId === consultantUser.id);
      expect(found?.to).toBeTruthy();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. PATIENT WORKSPACE VIEWS TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Patient Workspace Views', () => {
    it('5.1 should generate sticky workspace header with demographics, red banner, flags, location', async () => {
      const header = await getPatientHeader(hospitalId, testPatient.id, testEncounter.id);

      expect(header.patient.uhid).toBe(testPatient.patientNo);
      expect(header.patient.age).toBeDefined();
      expect(header.patient.bloodGroup).toBe('B+');

      // Red Banner Allergies
      expect(header.redBannerAllergies.length).toBeGreaterThanOrEqual(1);
      expect(header.redBannerAllergies[0].isSevere).toBe(true);

      // Active flags
      expect(header.flags).toContain('MLC');
      expect(header.flags).toContain('fall_risk');

      // Location hierarchy
      expect(header.encounter?.location.bed.name).toBe('ICU Bed 04');
      expect(header.encounter?.location.ward.name).toBe('ICU Ward 2');
      expect(header.encounter?.primaryConsultant?.fullName).toBe(doctorUser.name);
    });

    it('5.2 should generate patient summary with active diagnoses and latest vitals', async () => {
      const summary = await getPatientSummary(hospitalId, testPatient.id, testEncounter.id, doctorUser.id);

      expect(summary.diagnoses.length).toBeGreaterThanOrEqual(1);
      expect(summary.vitals.latest).toBeDefined();
      expect(summary.pendingItems).toBeDefined();
      expect(typeof summary.pendingItems.ordersAwaitingResults).toBe('number');
    });

    it('5.3 should generate encounter timeline and compute visual "NEW" badging relative to lastViewed', async () => {
      // Record last viewed at past timestamp
      await recordLastViewed(hospitalId, doctorUser.id, testEncounter.id);

      // Add a diagnosis after last viewed to test isNew
      await new Promise((r) => setTimeout(r, 50));
      const newDx = await createDiagnosis(hospitalId, doctorUser.id, {
        encounterId: testEncounter.id,
        text: 'Secondary Hypertension',
        dxType: 'secondary',
      });

      const timeline = await getEncounterTimeline(hospitalId, testEncounter.id, doctorUser.id, {});
      expect(timeline.events.length).toBeGreaterThan(0);

      const dxEvent = timeline.events.find((e) => e.id === newDx.id);
      expect(dxEvent).toBeDefined();
      expect(dxEvent?.isNew).toBe(true);
    });

    it('5.4 should retrieve vitals table and charts data', async () => {
      const vitals = await getEncounterVitals(hospitalId, testEncounter.id);
      expect(vitals.sets.length).toBeGreaterThan(0);
      expect(vitals.sets[0].readings).toBeDefined();
    });

    it('5.5 should calculate 24h intake/output running balance and shift breakdowns', async () => {
      // Post intake and output readings
      await createObservationSet(hospitalId, doctorUser.id, 'doctor', {
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        items: [
          { obsType: 'intake', valueNum: 1000, unit: 'mL', valueText: 'IV Normal Saline' },
          { obsType: 'output', valueNum: 650, unit: 'mL', valueText: 'Foley Catheter' },
        ],
      });

      const io = await getIntakeOutput(hospitalId, testEncounter.id);
      expect(io.totalIntake).toBeGreaterThanOrEqual(1000);
      expect(io.totalOutput).toBeGreaterThanOrEqual(650);
      expect(io.balance24h).toBe(io.totalIntake - io.totalOutput);
      expect(io.shifts).toHaveProperty('morning');
      expect(io.shifts).toHaveProperty('evening');
      expect(io.shifts).toHaveProperty('night');
    });

    it('5.6 should upload and retrieve clinical documents for encounter', async () => {
      const doc = await addEncounterDocument(hospitalId, testEncounter.id, doctorUser.id, {
        title: 'Pre-op ECG 12-lead Scan',
        category: 'ecg',
        fileUrl: 'https://storage.hms.local/docs/ecg-preop-01.pdf',
        notes: 'Sinus rhythm, normal axis',
      });

      expect(doc.id).toBeDefined();

      const docsList = await getEncounterDocuments(hospitalId, testEncounter.id);
      expect(docsList.documents.length).toBeGreaterThanOrEqual(1);
      expect(docsList.documents.some((d: any) => d.title === 'Pre-op ECG 12-lead Scan')).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. BILLING SUMMARY & DOCTOR DISCOUNTS TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Billing Summary & Doctor Discounts', () => {
    let testCharge: any;

    beforeAll(async () => {
      // Create test unbilled charges
      testCharge = await prisma.charge.create({
        data: {
          hospitalId,
          encounterId: testEncounter.id,
          patientId: testPatient.id,
          sourceType: 'consultation',
          serviceCode: 'SRV-CONSULT',
          serviceName: 'Specialist Consultation',
          serviceDate: new Date(),
          qty: 1,
          rate: 1500,
          gross: 1500,
          discount: 0,
          net: 1500,
          patientShare: 1500,
          payerShare: 0,
          status: 'unbilled',
        },
      });

      // Create test deposit payment
      await prisma.payment.create({
        data: {
          hospitalId,
          encounterId: testEncounter.id,
          patientId: testPatient.id,
          paymentNo: `PAY-DEP-${Date.now().toString().slice(-6)}`,
          paymentType: 'deposit',
          amount: 5000,
          splits: [{ mode: 'card', amount: 5000 }],
          status: 'done',
        },
      });
    });

    it('6.1 should retrieve read-only billing summary with charges, deposits, balance due', async () => {
      const summary = await getBillingSummary(hospitalId, testEncounter.id);

      expect(summary.totals.totalGross).toBeGreaterThanOrEqual(1500);
      expect(summary.totals.depositBalance).toBe(5000);
      expect(summary.payer.type).toBe('tpa');
      expect(summary.payer.approvalLimit).toBe(50000);
      expect(summary.categories.length).toBeGreaterThan(0);
    });

    it('6.2 should apply doctor discount directly when within discretionary limit (<= ₹1,000 and <= 10%)', async () => {
      const result = await requestOrApplyDiscount(
        hospitalId,
        testEncounter.id,
        doctorUser.id,
        'doctor',
        {
          chargeId: testCharge.id,
          amount: 150, // 10% of 1500, within ₹1,000 and <= 10%
          reason: 'Courtesy discount for senior citizen',
        },
      );

      expect(result.applied).toBe(true);
      expect(result.type).toBe('direct_discount');
      expect(result.discountAmount).toBe(150);

      // Verify charge was updated in DB
      const updated = await prisma.charge.findUnique({ where: { id: testCharge.id } });
      expect(Number(updated?.discount)).toBe(150);
      expect(Number(updated?.net)).toBe(1350);
    });

    it('6.3 should create approval request when discount exceeds doctor discretionary limit', async () => {
      const result = await requestOrApplyDiscount(
        hospitalId,
        testEncounter.id,
        doctorUser.id,
        'doctor',
        {
          chargeId: testCharge.id,
          amount: 500, // 33.3%, exceeds 10% limit
          reason: 'Significant hardship waiver requested by patient family',
        },
      );

      expect(result.applied).toBe(false);
      expect(result.type).toBe('approval_requested');
      expect(result.approvalId).toBeDefined();
      expect(result.approvalNo).toBeDefined();

      // Verify approval entry created in approvals table
      const approval = await prisma.approval.findUnique({
        where: { id: result.approvalId },
      });
      expect(approval).toBeTruthy();
      expect(approval?.status).toBe('pending');
      expect(approval?.approvalType).toBe('discount');
      expect(Number(approval?.amount)).toBe(500);
    });
  });
});
