import { prisma } from '../../../src/db/prisma';
import {
  createPrescription,
  checkSafetyPrePrescribing,
  listEncounterMedications,
  listActivePatientMedications,
  getPrescriptionByNo,
  modifyMedicationOrder,
  stopMedicationOrder,
  holdMedicationOrder,
  resumeMedicationOrder,
  savePrescriptionTemplate,
  listPrescriptionTemplates,
  deletePrescriptionTemplate,
  applyPrescriptionTemplate,
} from '../../../src/modules/hospital/clinical/medication-orders/medicationOrders.service';
import { generatePrescriptionPdf } from '../../../src/modules/hospital/doctor/prescriptions/prescriptions.pdf';

describe('Doctor Portal Phase 5: Prescriptions & Drug Safety Engine', () => {
  let hospitalId: string;
  let certifiedDoctor: any;
  let uncredentialedDoctor: any;
  let testPatient: any;
  let testEncounter: any;
  let patientAllergy: any;

  beforeAll(async () => {
    // 1. Fetch active hospital
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Doctor with valid statutory clinical credentials
    certifiedDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Certified Phase 5 Physician',
        email: `dr.ph5.certified.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-PH5-VALID-12345',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Internal Medicine',
          },
        },
      },
    });

    // 3. Doctor without valid clinical credentials
    uncredentialedDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. No Credential Phase 5',
        email: `dr.ph5.nocred.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'treating_doctor',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            speciality: 'General Practitioner',
            // Missing registration_no
          },
        },
      },
    });

    // 4. Test Patient
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-PH5-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Phase 5 Medication Patient',
        gender: 'male',
        dob: new Date('1980-05-10'),
        bloodGroup: 'A+',
        status: 'active',
      },
    });

    // 5. Test IPD Encounter
    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `IPD-PH5-${Date.now().toString().slice(-6)}`,
        doctorUserId: certifiedDoctor.id,
        status: 'open',
      },
    });

    // 6. Record documented allergy to Amoxicillin
    patientAllergy = await prisma.allergy.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        category: 'drug',
        substance: 'Amoxicillin',
        drugCode: 'DRUG-AMOX',
        reaction: 'Anaphylaxis and generalized urticaria',
        severity: 'severe',
        source: 'documented',
        status: 'active',
        verifiedBy: certifiedDoctor.id,
        verifiedAt: new Date(),
      },
    });

    // 7. Record an elevated serum creatinine observation (renal impairment)
    await prisma.observation.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        obsType: 'serum_creatinine',
        valueNum: 2.4,
        unit: 'mg/dL',
        abnormal: true,
        recordedBy: certifiedDoctor.id,
        recordedRole: 'doctor',
        recordedAt: new Date(),
        status: 'valid',
      },
    });
  });

  describe('1. Pre-Prescribing Drug Safety Evaluation', () => {
    it('detects severe allergy clash against documented patient allergy', async () => {
      const safety = await checkSafetyPrePrescribing(hospitalId, {
        encounterId: testEncounter.id,
        items: [
          {
            name: 'Amoxicillin-Clavulanate 625mg',
            formPrefix: 'TAB',
            frequencyCode: 'BD',
            route: 'oral',
            composition: 'Amoxicillin 500mg + Clavulanic Acid 125mg',
          },
        ],
      });

      expect(safety.safe).toBe(false);
      expect(safety.blockingAlerts.length).toBe(1);
      expect(safety.blockingAlerts[0].code).toBe('ALLERGY_CLASH');
      expect(safety.blockingAlerts[0].matchedWith).toBe('Amoxicillin');
    });

    it('detects renal dose advisory when serum creatinine is elevated', async () => {
      const safety = await checkSafetyPrePrescribing(hospitalId, {
        encounterId: testEncounter.id,
        items: [
          {
            name: 'Vancomycin 1g Injection',
            formPrefix: 'INJ',
            frequencyCode: 'BD',
            route: 'iv',
          },
        ],
      });

      const renalAlert = safety.alerts.find((a) => a.code === 'RENAL_DOSE_ADVISORY');
      expect(renalAlert).toBeDefined();
      expect(renalAlert?.severity).toBe('warning');
    });

    it('flags scheduled / controlled substances', async () => {
      const safety = await checkSafetyPrePrescribing(hospitalId, {
        encounterId: testEncounter.id,
        items: [
          {
            name: 'Morphine Sulphate 10mg',
            formPrefix: 'INJ',
            frequencyCode: 'SOS',
            route: 'iv',
            controlledDrug: true,
          },
        ],
      });

      const ctrlAlert = safety.alerts.find((a) => a.code === 'SCHEDULED_DRUG');
      expect(ctrlAlert).toBeDefined();
      expect(ctrlAlert?.severity).toBe('info');
    });
  });

  describe('2. Prescription Creation & Safety Enforcement', () => {
    it('blocks signed prescription when critical allergy clash is unacknowledged', async () => {
      await expect(
        createPrescription(hospitalId, certifiedDoctor.id, {
          encounterId: testEncounter.id,
          context: 'ipd',
          signed: true,
          items: [
            {
              name: 'Amoxicillin 500mg',
              formPrefix: 'CAP',
              frequencyCode: 'TDS',
              route: 'oral',
              durationValue: 5,
            },
          ],
        }),
      ).rejects.toThrow('SAFETY_ALERT_BLOCKING');
    });

    it('rejects signing when doctor lacks statutory medical registration credentials', async () => {
      await expect(
        createPrescription(hospitalId, uncredentialedDoctor.id, {
          encounterId: testEncounter.id,
          context: 'ipd',
          signed: true,
          items: [
            {
              name: 'Paracetamol 650mg',
              formPrefix: 'TAB',
              frequencyCode: 'TDS',
              route: 'oral',
              durationValue: 3,
            },
          ],
        }),
      ).rejects.toThrow('CREDENTIAL_INVALID');
    });

    it('allows signed prescription when critical allergy clash is accompanied by clinical override', async () => {
      const res = await createPrescription(hospitalId, certifiedDoctor.id, {
        encounterId: testEncounter.id,
        context: 'ipd',
        signed: true,
        items: [
          {
            name: 'Amoxicillin-Clavulanate 625mg',
            formPrefix: 'TAB',
            frequencyCode: 'BD',
            route: 'oral',
            durationValue: 5,
            overrides: [
              {
                code: 'ALLERGY_CLASH',
                reason: 'Patient completed desensitization protocol in ICU. Benefits outweigh risk.',
              },
            ],
          },
        ],
      });

      expect(res.signed).toBe(true);
      expect(res.prescriptionNo).toBeDefined();
      expect(res.orders).toHaveLength(1);
      expect(res.orders[0].status).toBe('signed');
      expect(res.orders[0].pharmacyStatus).toBe('pending');
      expect((res.orders[0].overrides as any)[0].reason).toContain('desensitization');
    });

    it('creates draft prescription without requiring credential check', async () => {
      const draft = await createPrescription(hospitalId, uncredentialedDoctor.id, {
        encounterId: testEncounter.id,
        context: 'ipd',
        signed: false,
        items: [
          {
            name: 'Pantoprazole 40mg',
            formPrefix: 'TAB',
            frequencyCode: 'OD',
            route: 'oral',
            timing: 'empty_stomach',
            durationValue: 7,
          },
        ],
      });

      expect(draft.signed).toBe(false);
      expect(draft.orders[0].status).toBe('draft');
      expect(draft.orders[0].pharmacyStatus).toBeNull();
    });
  });

  describe('3. Multi-Line Prescription & Duplicate Therapy Detection', () => {
    let prescriptionNo: string;

    it('creates a standard multi-line signed prescription', async () => {
      const res = await createPrescription(hospitalId, certifiedDoctor.id, {
        encounterId: testEncounter.id,
        context: 'ipd',
        signed: true,
        items: [
          {
            drugCode: 'DRUG-PCM-650',
            name: 'Paracetamol 650mg',
            formPrefix: 'TAB',
            strength: '650 mg',
            dose: '1 tab',
            pattern: '1-1-1',
            frequencyCode: 'TDS',
            route: 'oral',
            timing: 'after_food',
            durationValue: 3,
            durationUnit: 'days',
            instruction: 'Take after meals for fever or body ache',
          },
          {
            drugCode: 'DRUG-AZI-500',
            name: 'Azithromycin 500mg',
            formPrefix: 'TAB',
            strength: '500 mg',
            dose: '1 tab',
            pattern: '1-0-0',
            frequencyCode: 'OD',
            route: 'oral',
            timing: 'before_food',
            durationValue: 3,
            durationUnit: 'days',
            instruction: 'Once daily 1 hour before meal',
          },
          {
            drugCode: 'DRUG-NS-100',
            name: 'Normal Saline 0.9%',
            formPrefix: 'INJ',
            dose: '500 ml',
            frequencyCode: 'STAT',
            route: 'iv',
            orderKind: 'infusion',
            infusion: { rate_ml_hr: 100 },
          },
        ],
      });

      expect(res.orders).toHaveLength(3);
      expect(res.orders[0].lineNo).toBe(1);
      expect(res.orders[1].lineNo).toBe(2);
      expect(res.orders[2].lineNo).toBe(3);
      expect(res.orders[2].orderKind).toBe('infusion');
      prescriptionNo = res.prescriptionNo;
    });

    it('detects duplicate therapy when prescribing same active drug', async () => {
      const safety = await checkSafetyPrePrescribing(hospitalId, {
        encounterId: testEncounter.id,
        items: [
          {
            drugCode: 'DRUG-PCM-650',
            name: 'Paracetamol 650mg',
            formPrefix: 'TAB',
            frequencyCode: 'SOS',
            route: 'oral',
          },
        ],
      });

      const dupAlert = safety.alerts.find((a) => a.code === 'DUPLICATE_THERAPY');
      expect(dupAlert).toBeDefined();
      expect(dupAlert?.severity).toBe('warning');
    });

    it('fetches full prescription details by prescription number', async () => {
      const orders = await getPrescriptionByNo(hospitalId, prescriptionNo);
      expect(orders).toHaveLength(3);
      expect(orders[0].patient.fullName).toBe('Phase 5 Medication Patient');
      expect(orders[0].prescriber.name).toBe('Dr. Certified Phase 5 Physician');
    });

    it('lists medications for the encounter', async () => {
      const meds = await listEncounterMedications(hospitalId, testEncounter.id);
      expect(meds.length).toBeGreaterThanOrEqual(3);
    });

    it('lists active medications across encounters for the patient', async () => {
      const activeMeds = await listActivePatientMedications(hospitalId, testPatient.id);
      expect(activeMeds.length).toBeGreaterThanOrEqual(3);
      expect(activeMeds.every((m) => m.status === 'signed' || m.status === 'active')).toBe(true);
    });
  });

  describe('4. Medication Modification, Stop, Hold & Resume', () => {
    let orderToModify: any;
    let orderToStop: any;
    let orderToHold: any;

    beforeAll(async () => {
      const res = await createPrescription(hospitalId, certifiedDoctor.id, {
        encounterId: testEncounter.id,
        context: 'ipd',
        signed: true,
        items: [
          {
            name: 'Metformin 500mg',
            formPrefix: 'TAB',
            dose: '500 mg',
            pattern: '1-0-0',
            frequencyCode: 'OD',
            route: 'oral',
            durationValue: 30,
          },
          {
            name: 'Aspirin 75mg',
            formPrefix: 'TAB',
            dose: '75 mg',
            frequencyCode: 'OD',
            route: 'oral',
            durationValue: 30,
          },
          {
            name: 'Atorvastatin 20mg',
            formPrefix: 'TAB',
            dose: '20 mg',
            frequencyCode: 'HS',
            route: 'oral',
            durationValue: 30,
          },
        ],
      });

      orderToModify = res.orders[0];
      orderToStop = res.orders[1];
      orderToHold = res.orders[2];
    });

    it('modifies an active medication order, creates linked replacement and nurse alert', async () => {
      const replacement = await modifyMedicationOrder(hospitalId, orderToModify.id, certifiedDoctor.id, {
        dose: '1000 mg',
        pattern: '1-0-1',
        frequencyCode: 'BD',
        reason: 'HbA1c remains elevated; dose escalation indicated',
      });

      expect(replacement.id).toBeDefined();
      expect(replacement.dose).toBe('1000 mg');
      expect(replacement.pattern).toBe('1-0-1');
      expect(replacement.status).toBe('signed');

      // Verify previous order marked modified
      const prev = await prisma.medicationOrder.findUnique({
        where: { id: orderToModify.id },
      });
      expect(prev?.status).toBe('modified');
      expect(prev?.stopReason).toBe('HbA1c remains elevated; dose escalation indicated');
      expect(prev?.replacedById).toBe(replacement.id);

      // Verify alert generated for ward nursing team
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'medication_order',
          sourceId: replacement.id,
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.alertType).toBe('medication_modified');
    });

    it('stops an active medication order and creates nurse alert', async () => {
      const stopped = await stopMedicationOrder(hospitalId, orderToStop.id, certifiedDoctor.id, {
        reason: 'Patient developed minor upper GI bleeding; antiplatelet withheld',
      });

      expect(stopped.status).toBe('stopped');
      expect(stopped.stopReason).toBe('Patient developed minor upper GI bleeding; antiplatelet withheld');
      expect(stopped.stopAt).toBeDefined();

      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'medication_order',
          sourceId: orderToStop.id,
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.alertType).toBe('medication_stopped');
    });

    it('holds and resumes a medication order', async () => {
      // 1. Hold
      const held = await holdMedicationOrder(hospitalId, orderToHold.id, certifiedDoctor.id, {
        reason: 'Pre-procedure NPO protocol',
      });
      expect(held.status).toBe('held');
      expect(held.stopReason).toBe('Pre-procedure NPO protocol');

      // 2. Resume
      const resumed = await resumeMedicationOrder(hospitalId, orderToHold.id, certifiedDoctor.id);
      expect(resumed.status).toBe('active');
      expect(resumed.stopReason).toBeNull();
    });
  });

  describe('5. Prescription Templates (Favourites)', () => {
    let templateId: string;

    it('saves a prescription template', async () => {
      const template = await savePrescriptionTemplate(hospitalId, certifiedDoctor.id, {
        name: 'Adult Acute Bronchitis Protocol',
        shared: true,
        items: [
          {
            name: 'Cefuroxime Axetil 500mg',
            formPrefix: 'TAB',
            frequencyCode: 'BD',
            route: 'oral',
            durationValue: 5,
          },
          {
            name: 'Levosalbutamol + Ipratropium Respules',
            formPrefix: 'RESP',
            frequencyCode: 'TDS',
            route: 'inhalation',
            durationValue: 3,
          },
        ],
      });

      expect(template.id).toBeDefined();
      expect(template.name).toBe('Adult Acute Bronchitis Protocol');
      templateId = template.id;
    });

    it('lists templates available to the doctor', async () => {
      const list = await listPrescriptionTemplates(hospitalId, certifiedDoctor.id);
      expect(list.length).toBeGreaterThanOrEqual(1);
      expect(list.find((t) => t.id === templateId)).toBeDefined();
    });

    it('applies a prescription template to an encounter', async () => {
      const res = await applyPrescriptionTemplate(
        hospitalId,
        testEncounter.id,
        templateId,
        certifiedDoctor.id,
      );

      expect(res.orders).toHaveLength(2);
      expect(res.orders[0].name).toBe('Cefuroxime Axetil 500mg');
      expect(res.orders[1].name).toBe('Levosalbutamol + Ipratropium Respules');
    });

    it('deletes a prescription template', async () => {
      const delRes = await deletePrescriptionTemplate(hospitalId, templateId, certifiedDoctor.id);
      expect(delRes.success).toBe(true);
    });
  });

  describe('6. Prescription PDF Generation', () => {
    it('generates an official prescription PDF document buffer', async () => {
      // Create a clean prescription for PDF testing
      const rx = await createPrescription(hospitalId, certifiedDoctor.id, {
        encounterId: testEncounter.id,
        context: 'opd',
        signed: true,
        items: [
          {
            name: 'Telmisartan 40mg',
            formPrefix: 'TAB',
            strength: '40 mg',
            dose: '1 tab',
            pattern: '1-0-0',
            frequencyCode: 'OD',
            route: 'oral',
            timing: 'morning_after_food',
            durationValue: 30,
            durationUnit: 'days',
            instruction: 'Monitor BP weekly; report dizziness',
          },
        ],
      });

      const pdfBuffer = await generatePrescriptionPdf(hospitalId, rx.prescriptionNo);

      expect(pdfBuffer).toBeDefined();
      expect(pdfBuffer.length).toBeGreaterThan(1000);
      // Valid PDF documents start with %PDF-
      expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
    });
  });
});
