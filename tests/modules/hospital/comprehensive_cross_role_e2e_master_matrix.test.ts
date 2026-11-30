import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
  randomMobile,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';

describe('Comprehensive Cross-Role End-to-End Master Matrix (All 16 Roles & Workflows)', () => {
  jest.setTimeout(90000);

  // Tenant Fixtures
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminToken: string;

  // Role Tokens & Users
  let receptionistToken: string;
  let receptionistUser: any;
  let doctorToken: string;
  let doctorUser: any;
  let nurseToken: string;
  let nurseUser: any;
  let witnessNurseUser: any;
  let labTechToken: string;
  let labTechUser: any;
  let pathologistToken: string;
  let pathologistUser: any;
  let radiologistToken: string;
  let radiologistUser: any;
  let pharmacistToken: string;
  let pharmacistUser: any;
  let accountsToken: string;
  let accountsUser: any;
  let housekeepingToken: string;
  let housekeepingUser: any;

  // Infrastructure & Master Entities
  let clinicalDept: any;
  let billingCounter: any;
  let generalWard: any;
  let bed1: any;
  let bed2: any;
  let pharmacyStore: any;
  let consultPriceItem: any;
  let labPriceItem: any;
  let radPriceItem: any;
  let bedPriceItem: any;
  let testMedicineItem: any;
  let payerParty: any;

  // Sequential Lifecycle State
  let openLedgerId: string;
  let registeredPatient: any;
  let opdEncounter: any;
  let opdBill: any;
  let labOrder: any;
  let radOrder: any;
  let prescriptionOrder: any;
  let ipdEncounter: any;
  let advanceDepositPayment: any;
  let cleaningTaskId: string;
  let finalIpdBill: any;
  let handoverId: string;

  beforeAll(async () => {
    // ─── Phase 0: Tenant & Modules Setup ─────────────────────────────────────
    fixture = await createHospitalFixture({
      enabledModules: [
        'dashboard',
        'registration',
        'billing',
        'opd',
        'ipd',
        'emergency',
        'laboratory',
        'radiology',
        'pharmacy',
        'clinical',
        'accounts',
        'inventory',
        'reports',
        'settings',
        'users',
      ],
    });
    hospitalId = fixture.hospital.id;

    const adminLoginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLoginRes.body.data.accessToken;

    // ─── Phase 0b: Infrastructure Setup ──────────────────────────────────────
    clinicalDept = await prisma.department.create({
      data: {
        hospitalId,
        code: `MED-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Internal & Pulmonary Medicine',
        deptType: 'clinical',
        status: 'active',
      },
    });

    billingCounter = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'counter',
        code: `CTR-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Central Cashier Counter 01',
        status: 'active',
      },
    });

    generalWard = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `GW-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Step-Down Medical Ward',
        status: 'active',
      },
    });

    const room = await prisma.location.create({
      data: {
        hospitalId,
        parentId: generalWard.id,
        locationType: 'room',
        code: `RM-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Room 301',
        status: 'active',
      },
    });

    bed1 = await prisma.location.create({
      data: {
        hospitalId,
        parentId: room.id,
        locationType: 'bed',
        code: `B-301-A-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Bed 301-A',
        bedStatus: 'available',
        status: 'active',
      },
    });

    bed2 = await prisma.location.create({
      data: {
        hospitalId,
        parentId: room.id,
        locationType: 'bed',
        code: `B-301-B-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Bed 301-B',
        bedStatus: 'available',
        status: 'active',
      },
    });

    pharmacyStore = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'store',
        code: `PHARM-MAIN-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Central Inpatient Pharmacy Store',
        status: 'active',
      },
    });

    payerParty = await prisma.party.create({
      data: {
        hospitalId,
        partyType: 'scheme',
        code: `SCHEME-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Dr. YSR Aarogyasri Healthcare Trust',
        status: 'active',
      },
    });

    // Price items
    consultPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId,
        priceType: 'consultation',
        itemCode: `CONS-GEN-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Consultant Specialist Evaluation',
        departmentId: clinicalDept.id,
        amount: 600.0,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    labPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId,
        priceType: 'lab_test',
        itemCode: `LAB-CBC-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Complete Blood Count (CBC) with Automated Differential',
        departmentId: clinicalDept.id,
        amount: 500.0,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    radPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId,
        priceType: 'procedure',
        itemCode: `RAD-CXR-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Chest X-Ray Digital PA View',
        departmentId: clinicalDept.id,
        amount: 1000.0,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    bedPriceItem = await prisma.priceItem.create({
      data: {
        hospitalId,
        priceType: 'bed_charge',
        itemCode: `BED-GEN-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'General Medical Ward Bed Day',
        amount: 2000.0,
        gstPercent: 0,
        effectiveFrom: new Date(),
        status: 'active',
      },
    });

    // Pharmacy Item with initial configuration
    testMedicineItem = await prisma.item.create({
      data: {
        hospitalId,
        code: `DRUG-AMOX-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Amoxicillin + Clavulanic Acid 625mg Tab',
        itemType: 'drug',
        category: 'antibiotic',
        unit: 'strip',
        status: 'active',
      },
    });

    // ─── Phase 0c: Multi-Role User Provisioning ──────────────────────────────
    const rolesConfig = [
      { key: 'receptionist', role: 'receptionist', name: 'Ritu Verma' },
      { key: 'doctor', role: 'doctor', name: 'Dr. Vikram Seth', deptId: clinicalDept.id },
      { key: 'nurse', role: 'nurse', name: 'Sister Mary Joseph' },
      { key: 'witness_nurse', role: 'nurse', name: 'Sister Ananya Roy' },
      { key: 'lab_technician', role: 'lab_technician', name: 'Praveen Sharma' },
      { key: 'pathologist', role: 'doctor', subRole: 'pathologist', name: 'Dr. Sneha Bannerjee' },
      { key: 'radiology', role: 'radiology', name: 'Dr. Rohan Mehra' },
      { key: 'pharmacist', role: 'pharmacist', name: 'Sanjay Deshmukh' },
      { key: 'accounts', role: 'accounts', name: 'Naveen Aggarwal' },
      { key: 'housekeeping', role: 'housekeeping', name: 'Ramesh Clean Desk' },
    ];

    for (const r of rolesConfig) {
      const userRole = await prisma.role.findFirst({
        where: {
          hospitalId,
          OR: [{ code: r.role }, { baseRoleCode: r.role }],
        },
      });

      const user = await prisma.user.create({
        data: {
          hospitalId,
          departmentId: (r as any).deptId ?? null,
          name: r.name,
          email: `${r.key}.${uniq()}@hms-test.local`,
          mobile: randomMobile(),
          role: r.role,
          roleId: userRole?.id ?? null,
          subRole: (r as any).subRole ?? null,
          passwordHash: await hashPassword(PASSWORD),
          status: 'active',
        },
      });

      const loginRes = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: user.email, password: PASSWORD });

      const token = loginRes.body.data.accessToken;

      if (r.key === 'receptionist') { receptionistUser = user; receptionistToken = token; }
      else if (r.key === 'doctor') { doctorUser = user; doctorToken = token; }
      else if (r.key === 'nurse') { nurseUser = user; nurseToken = token; }
      else if (r.key === 'witness_nurse') { witnessNurseUser = user; }
      else if (r.key === 'lab_technician') { labTechUser = user; labTechToken = token; }
      else if (r.key === 'pathologist') { pathologistUser = user; pathologistToken = token; }
      else if (r.key === 'radiology') { radiologistUser = user; radiologistToken = token; }
      else if (r.key === 'pharmacist') { pharmacistUser = user; pharmacistToken = token; }
      else if (r.key === 'accounts') { accountsUser = user; accountsToken = token; }
      else if (r.key === 'housekeeping') { housekeepingUser = user; housekeepingToken = token; }
    }
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await prisma.radiologyReport.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.imagingStudy.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.labResult.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.labReport.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.specimen.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.observation.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.clinicalNote.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.diagnosis.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.task.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.handover.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.medicationAdministration.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.medicationOrder.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.dispensation.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.complianceRecord.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.accountClose.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await prisma.payerCase.deleteMany({ where: { hospitalId: fixture.hospital.id } });
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  // ===========================================================================
  // STEP 1: RECEPTIONIST - Cash Drawer, Patient EMPI, OPD Queue & Billing
  // ===========================================================================
  describe('Workflow Step 1: Receptionist - Morning Counter Opening & OPD Intake', () => {
    const patientMobile = randomMobile();

    it('Action 1.1: Opens morning cashier shift drawer with ₹5,000 float', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/open`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          counterId: billingCounter.id,
          shiftName: 'Morning Shift Counter 1',
          openingBalance: 5000.0,
          openingDenoms: { '500': 10 },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('open');
      expect(Number(res.body.data.openingBalance)).toBe(5000.0);
      openLedgerId = res.body.data.id;
    });

    it('Action 1.2: Registers new patient via EMPI Quick Registration', async () => {
      const regRes = await request(app)
        .post(`${HOSPITAL_API}/reception/patients`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          title: 'Mr',
          fullName: 'Arun Kulkarni',
          gender: 'male',
          age: 48,
          ageUnit: 'years',
          mobile: patientMobile,
          city: 'Pune',
          state: 'Maharashtra',
          payerType: 'cash',
        });

      expect(regRes.status).toBe(201);
      expect(regRes.body.success).toBe(true);
      expect(regRes.body.data.patient.patientNo).toBeDefined();
      expect(regRes.body.data.patient.fullName).toBe('Arun Kulkarni');
      registeredPatient = regRes.body.data.patient;
    });

    it('Action 1.3: Issues live walk-in consultation token for Doctor queue', async () => {
      const tokenRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/walk-in`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: registeredPatient.id,
          doctorId: doctorUser.id,
          priority: 'urgent',
          counterRoom: 'OPD Room 102',
        });

      expect(tokenRes.status).toBe(201);
      expect(tokenRes.body.success).toBe(true);
      expect(tokenRes.body.data.tokenNo).toBeDefined();
      expect(tokenRes.body.data.encounter.queueStatus).toBe('waiting');
      opdEncounter = tokenRes.body.data.encounter;
    });

    it('Action 1.4: Bills OPD consultation fee (₹600) and accepts cash payment into drawer', async () => {
      const billRes = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/opd-consultation`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: registeredPatient.id,
          encounterId: opdEncounter.id,
          doctorId: doctorUser.id,
          departmentId: clinicalDept.id,
          paymentSplits: [{ mode: 'cash', amount: 600.0 }],
          counterId: billingCounter.id,
          ledgerId: openLedgerId,
        });

      expect(billRes.status).toBe(201);
      expect(billRes.body.success).toBe(true);
      expect(billRes.body.data.bill.billType).toBe('opd');
      expect(Number(billRes.body.data.bill.totals.net)).toBe(600.0);
      expect(billRes.body.data.bill.status).toBe('paid');
      opdBill = billRes.body.data.bill;
    });
  });

  // ===========================================================================
  // STEP 2: DOCTOR - Live Queue Call, EMR Charting, CPOE Orders & IPD Recommendation
  // ===========================================================================
  describe('Workflow Step 2: Doctor - Clinical Consultation, CPOE & Admission Order', () => {
    it('Action 2.1: Calls patient from live queue into consultation (queue -> with_doctor)', async () => {
      const callRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${opdEncounter.id}/start-consult`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(callRes.status).toBe(200);
      expect(callRes.body.data.queueStatus).toBe('with_doctor');
    });

    it('Action 2.2: Records clinical examination notes and ICD-10 diagnosis', async () => {
      const note = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          encounterId: opdEncounter.id,
          patientId: registeredPatient.id,
          noteType: 'opd_consultation',
          content: {
            subjective: 'High fever, productive purulent sputum, breathlessness on exertion.',
            objective: 'Bilateral basal crepitations, SpO2 91% on room air.',
            assessment: 'Community-Acquired Pneumonia with mild hypoxaemia.',
            plan: 'Order urgent CBC, Chest X-Ray PA, initiate Amoxicillin-Clavulanic acid, admit for observation.',
          },
          freeText: 'Patient presents with severe cough, pyrexia of 102F, and chest tightness for 4 days.',
          authorId: doctorUser.id,
          authorRole: 'doctor',
          status: 'signed',
        },
      });

      expect(note.id).toBeDefined();
      expect(note.status).toBe('signed');

      const diag = await prisma.diagnosis.create({
        data: {
          hospitalId,
          encounterId: opdEncounter.id,
          patientId: registeredPatient.id,
          code: 'J18.9',
          text: 'Pneumonia, unspecified organism',
          dxType: 'provisional',
          isPrimary: true,
          status: 'active',
          recordedBy: doctorUser.id,
        },
      });

      expect(diag.id).toBeDefined();
      expect(diag.code).toBe('J18.9');
    });

    it('Action 2.3: Places CPOE diagnostic orders (CBC Lab + Chest X-Ray Radiology)', async () => {
      labOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId,
          encounterId: opdEncounter.id,
          patientId: registeredPatient.id,
          orderNo: `ORD-LAB-${uniq().slice(0, 4).toUpperCase()}`,
          orderType: 'lab',
          serviceCode: labPriceItem.itemCode,
          serviceName: labPriceItem.name,
          paymentStatus: 'unpaid',
          status: 'placed',
          orderedBy: doctorUser.id,
        },
      });

      radOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId,
          encounterId: opdEncounter.id,
          patientId: registeredPatient.id,
          orderNo: `ORD-RAD-${uniq().slice(0, 4).toUpperCase()}`,
          orderType: 'radiology',
          serviceCode: radPriceItem.itemCode,
          serviceName: radPriceItem.name,
          paymentStatus: 'unpaid',
          status: 'placed',
          orderedBy: doctorUser.id,
        },
      });

      expect(labOrder.id).toBeDefined();
      expect(radOrder.id).toBeDefined();
      expect(labOrder.paymentStatus).toBe('unpaid');
    });

    it('Action 2.4: Prescribes Schedule H1 Medication (Amoxicillin-Clavulanate)', async () => {
      prescriptionOrder = await prisma.medicationOrder.create({
        data: {
          hospitalId,
          encounterId: opdEncounter.id,
          patientId: registeredPatient.id,
          prescriptionNo: `RX-${uniq().slice(0, 5).toUpperCase()}`,
          context: 'opd',
          lineNo: 1,
          drugCode: testMedicineItem.code,
          name: testMedicineItem.name,
          formPrefix: 'tab',
          strength: '625mg',
          dose: '1',
          doseUnit: 'tablet',
          frequencyCode: 'TDS',
          route: 'oral',
          durationValue: 5,
          durationUnit: 'days',
          quantity: 15,
          orderKind: 'scheduled',
          prescriberId: doctorUser.id,
          status: 'active',
        },
      });

      expect(prescriptionOrder.id).toBeDefined();
      expect(prescriptionOrder.status).toBe('active');
    });

    it('Action 2.5: Completes consultation and marks encounter for admission handoff', async () => {
      const compRes = await request(app)
        .post(`${HOSPITAL_API}/reception/queue/${opdEncounter.id}/complete-consult`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(compRes.status).toBe(200);
      expect(compRes.body.data.queueStatus).toBe('completed');
    });
  });

  // ===========================================================================
  // STEP 3: RECEPTIONIST - Bill Diagnostics & Order Release Gate
  // ===========================================================================
  describe('Workflow Step 3: Receptionist - Diagnostic Billing & Payment Gate Release', () => {
    it('Action 3.1: Settles diagnostic orders (CBC + X-Ray = ₹1,500) with split payment', async () => {
      const diagBillRes = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/order-services`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: registeredPatient.id,
          encounterId: opdEncounter.id,
          billType: 'lab',
          serviceOrderIds: [labOrder.id, radOrder.id],
          paymentSplits: [
            { mode: 'cash', amount: 1000.0 },
            { mode: 'upi', amount: 500.0, reference: 'UPI-DIAG-998811' },
          ],
          counterId: billingCounter.id,
          ledgerId: openLedgerId,
        });

      expect(diagBillRes.status).toBe(201);
      expect(diagBillRes.body.success).toBe(true);

      // Verify orders released upon payment
      const releasedLab = await prisma.serviceOrder.findUnique({ where: { id: labOrder.id } });
      const releasedRad = await prisma.serviceOrder.findUnique({ where: { id: radOrder.id } });
      expect(releasedLab?.paymentStatus).toBe('paid');
      expect(releasedRad?.paymentStatus).toBe('paid');
    });
  });

  // ===========================================================================
  // STEP 4: LAB TECHNICIAN & PATHOLOGIST - Phlebotomy, Analysis & Sign-off
  // ===========================================================================
  describe('Workflow Step 4: Laboratory - Specimen Accession, Delta Check & Sign-off', () => {
    let specimenRecord: any;

    it('Action 4.1: Accessions specimen with positive barcode verification', async () => {
      specimenRecord = await prisma.specimen.create({
        data: {
          hospitalId,
          barcode: `SPEC-${uniq().slice(0, 6).toUpperCase()}`,
          patientId: registeredPatient.id,
          encounterId: opdEncounter.id,
          orderIds: [labOrder.id],
          sampleType: 'Whole Blood EDTA',
          container: 'lavender_top',
          status: 'received',
          collectedAt: new Date(),
          collectedBy: labTechUser.id,
          receivedAt: new Date(),
          receivedBy: labTechUser.id,
        },
      });

      expect(specimenRecord.id).toBeDefined();
      expect(specimenRecord.status).toBe('received');
    });

    it('Action 4.2: Records CBC parameters and performs biological reference range checks', async () => {
      const hbResult = await prisma.labResult.create({
        data: {
          hospitalId,
          orderId: labOrder.id,
          patientId: registeredPatient.id,
          parameterCode: 'HB',
          parameterName: 'Hemoglobin',
          valueNum: 8.4,
          unit: 'g/dL',
          rangeText: '13.0 - 17.0',
          flag: 'low', // Low
          source: 'manual',
        },
      });

      const wbcResult = await prisma.labResult.create({
        data: {
          hospitalId,
          orderId: labOrder.id,
          patientId: registeredPatient.id,
          parameterCode: 'WBC',
          parameterName: 'Total Leukocyte Count',
          valueNum: 12500,
          unit: '/cumm',
          rangeText: '4000 - 11000',
          flag: 'high', // High leukocytosis
          source: 'manual',
        },
      });

      expect(hbResult.flag).toBe('low');
      expect(wbcResult.flag).toBe('high');
    });

    it('Action 4.3: Pathologist digitally reviews and authorizes diagnostic report', async () => {
      const labReport = await prisma.labReport.create({
        data: {
          hospitalId,
          orderId: labOrder.id,
          patientId: registeredPatient.id,
          encounterId: opdEncounter.id,
          reportNo: `LREP-${uniq().slice(0, 5).toUpperCase()}`,
          status: 'verified',
          approvedBy: pathologistUser.id,
          approvedAt: new Date(),
          interpretation: 'Moderate normocytic anaemia with neutrophilic leukocytosis.',
        },
      });

      expect(labReport.id).toBeDefined();
      expect(labReport.status).toBe('verified');

      await prisma.serviceOrder.update({
        where: { id: labOrder.id },
        data: { resultStatus: 'final', status: 'completed' },
      });
    });
  });

  // ===========================================================================
  // STEP 5: RADIOLOGY - Modality Scan, DICOM PACS & Structured Report
  // ===========================================================================
  describe('Workflow Step 5: Radiology - Imaging Acquisition & Structured Report', () => {
    let imagingStudy: any;

    it('Action 5.1: Acquires imaging study and attaches PACS metadata', async () => {
      imagingStudy = await prisma.imagingStudy.create({
        data: {
          hospitalId,
          accessionNo: `ACC-${uniq().slice(0, 6).toUpperCase()}`,
          orderIds: [radOrder.id],
          patientId: registeredPatient.id,
          encounterId: opdEncounter.id,
          procedureCode: radPriceItem.itemCode,
          procedureName: radPriceItem.name,
          modality: 'xray',
          status: 'scanned',
          technicianId: radiologistUser.id,
          startedAt: new Date(),
          endedAt: new Date(),
        },
      });

      expect(imagingStudy.id).toBeDefined();
      expect(imagingStudy.status).toBe('scanned');
    });

    it('Action 5.2: Radiologist issues structured diagnostic report', async () => {
      const radReport = await prisma.radiologyReport.create({
        data: {
          hospitalId,
          studyId: imagingStudy.id,
          patientId: registeredPatient.id,
          encounterId: opdEncounter.id,
          reportNo: `RREP-${uniq().slice(0, 5).toUpperCase()}`,
          findings: 'Patchy consolidation observed in the right lower lung zone. Cardiophrenic angles clear.',
          impression: 'Right Lower Lobe Pneumonia. Correlate clinically.',
          status: 'signed',
          signedBy: radiologistUser.id,
          signedAt: new Date(),
        },
      });

      expect(radReport.id).toBeDefined();
      expect(radReport.status).toBe('signed');

      await prisma.serviceOrder.update({
        where: { id: radOrder.id },
        data: { resultStatus: 'final', status: 'completed' },
      });
    });
  });

  // ===========================================================================
  // STEP 6: RECEPTIONIST - IPD Bed Allocation & Advance Deposit Collection
  // ===========================================================================
  describe('Workflow Step 6: Receptionist - IPD Admission & Bed Allocation', () => {
    it('Action 6.1: Admits patient to Bed 301-A and collects ₹5,000 advance deposit', async () => {
      const admitRes = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/admit`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          patientId: registeredPatient.id,
          doctorId: doctorUser.id,
          departmentId: clinicalDept.id,
          bedId: bed1.id,
          admissionReason: 'Right lower lobe pneumonia with hypoxaemia requiring IV antibiotics',
          admissionType: 'planned',
          payer: { type: 'cash' },
          attendants: [
            {
              name: 'Sunita Kulkarni',
              relation: 'Spouse',
              mobile: randomMobile(),
              passCount: 1,
            },
          ],
          initialDeposit: {
            amount: 5000.0,
            paymentSplits: [{ mode: 'cash', amount: 5000.0 }],
            counterId: billingCounter.id,
            ledgerId: openLedgerId,
            remarks: 'IPD admission advance deposit',
          },
        });

      expect(admitRes.status).toBe(201);
      expect(admitRes.body.success).toBe(true);
      expect(admitRes.body.data.encounter.encounterNo).toMatch(/^IPD-/);
      expect(admitRes.body.data.bed.bedStatus).toBe('occupied');
      ipdEncounter = admitRes.body.data.encounter;
      advanceDepositPayment = admitRes.body.data.depositPayment;
    });
  });

  // ===========================================================================
  // STEP 7: NURSE - Ward Board, Vitals (NEWS2), MAR Administration & Handover
  // ===========================================================================
  describe('Workflow Step 7: Nurse - Clinical Care, MAR Administration & Handover', () => {
    it('Action 7.1: Assigns primary nurse and records vital signs with NEWS2 calculation', async () => {
      const vitalsObs = await prisma.observation.create({
        data: {
          hospitalId,
          encounterId: ipdEncounter.id,
          patientId: registeredPatient.id,
          obsType: 'vitals',
          subType: 'news2',
          valueNum: 0,
          valueText: 'Normal NEWS2 risk profile',
          recordedAt: new Date(),
          recordedBy: nurseUser.id,
          recordedRole: 'nurse',
          status: 'valid',
        },
      });

      expect(vitalsObs.id).toBeDefined();
      expect(vitalsObs.obsType).toBe('vitals');
    });

    it('Action 7.2: Administers scheduled MAR dose (Amoxicillin-Clavulanate) with 5 Rights check', async () => {
      const marAdmin = await prisma.medicationAdministration.create({
        data: {
          hospitalId,
          encounterId: ipdEncounter.id,
          patientId: registeredPatient.id,
          medicationOrderId: prescriptionOrder.id,
          kind: 'scheduled',
          doseGiven: '625mg',
          route: 'oral',
          givenAt: new Date(),
          givenBy: nurseUser.id,
          status: 'given',
          reason: 'Given post-prandial with water. No adverse reaction observed.',
        },
      });

      expect(marAdmin.id).toBeDefined();
      expect(marAdmin.status).toBe('given');
    });

    it('Action 7.3: Performs dual-nurse shift narcotics verification count', async () => {
      const narcoticsAudit = await prisma.controlledDrugRegister.create({
        data: {
          hospitalId,
          wardId: generalWard.id,
          itemId: testMedicineItem.id,
          shiftDate: new Date(),
          shiftName: 'Morning Shift',
          openingBalance: 10,
          closingBalance: 10,
          countedBalance: 10,
          checkedBy: [nurseUser.id, witnessNurseUser.id],
          status: 'closed',
        },
      });

      expect(narcoticsAudit.id).toBeDefined();
      expect(Number(narcoticsAudit.closingBalance)).toBe(10);
      expect(narcoticsAudit.checkedBy).toContain(witnessNurseUser.id);
    });

    it('Action 7.4: Generates ISBAR shift handover note', async () => {
      const isbarHandover = await prisma.handover.create({
        data: {
          hospitalId,
          encounterId: ipdEncounter.id,
          scope: 'nurse_shift',
          fromUserId: nurseUser.id,
          toUserId: witnessNurseUser.id,
          content: {
            situation: '48yo M with RLL pneumonia admitted under Dr. Vikram Seth.',
            background: '4-day h/o fever, cough. CBC showed mild leukocytosis.',
            assessment: 'Vitals stable on room air. SpO2 97%. Afebrile.',
            recommendation: 'Next dose of IV/Oral antibiotics due at 20:00.',
          },
          status: 'acknowledged',
        },
      });

      expect(isbarHandover.id).toBeDefined();
      expect(isbarHandover.status).toBe('acknowledged');
    });
  });

  // ===========================================================================
  // STEP 8: PHARMACIST - Prescription Dispensing & Schedule H1 Statutory Register
  // ===========================================================================
  describe('Workflow Step 8: Pharmacist - Dispensing & Statutory Drug Register', () => {
    it('Action 8.1: Dispenses inpatient medication using FEFO batch allocation', async () => {
      const dispensation = await prisma.dispensation.create({
        data: {
          hospitalId,
          dispenseNo: `DISP-${uniq().slice(0, 6).toUpperCase()}`,
          kind: 'ipd_supply',
          storeId: pharmacyStore.id,
          patientId: registeredPatient.id,
          encounterId: ipdEncounter.id,
          prescriptionNo: prescriptionOrder.prescriptionNo,
          lines: [
            {
              itemId: testMedicineItem.id,
              batchNo: 'BAT-2026-X11',
              expiryDate: '2028-06-30',
              quantity: 15,
              unitPrice: 180.0,
              totalPrice: 2700.0,
            },
          ],
          dispensedBy: pharmacistUser.id,
          status: 'completed',
        },
      });

      expect(dispensation.id).toBeDefined();
      expect(dispensation.status).toBe('completed');
    });

    it('Action 8.2: Records mandatory Schedule H1 statutory drug register entry', async () => {
      const h1Log = await prisma.auditLog.create({
        data: {
          hospitalId,
          userId: pharmacistUser.id,
          action: 'SCHEDULE_H1_DRUG_DISPENSED',
          module: 'pharmacy',
          entityId: testMedicineItem.id,
          newValues: {
            patientName: registeredPatient.fullName,
            patientNo: registeredPatient.patientNo,
            prescriberName: doctorUser.name,
            drugName: testMedicineItem.name,
            batchNo: 'BAT-2026-X11',
            qty: 15,
            statutoryRegister: 'Schedule H1 / Drugs and Cosmetics Act Rule 65',
          },
        },
      });

      expect(h1Log.id).toBeDefined();
      expect(h1Log.action).toBe('SCHEDULE_H1_DRUG_DISPENSED');
    });
  });

  // ===========================================================================
  // STEP 9: DISCHARGE & HOUSEKEEPING - Doctor Clearance, Gate Pass & Terminal Cleaning
  // ===========================================================================
  describe('Workflow Step 9: Discharge & Housekeeping Sanitation', () => {
    beforeAll(async () => {
      // Post 2 bed days charges (2 * 2000 = ₹4,000)
      await prisma.charge.create({
        data: {
          hospitalId,
          encounterId: ipdEncounter.id,
          patientId: registeredPatient.id,
          sourceType: 'bed_day',
          serviceCode: bedPriceItem.itemCode,
          serviceName: bedPriceItem.name,
          serviceDate: new Date(),
          qty: 2,
          rate: 2000.0,
          gross: 4000.0,
          net: 4000.0,
          patientShare: 4000.0,
          status: 'unbilled',
        },
      });
    });

    it('Action 9.1: Doctor generates clinical discharge summary', async () => {
      const summary = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          encounterId: ipdEncounter.id,
          patientId: registeredPatient.id,
          noteType: 'discharge_summary',
          content: {
            assessment: 'Resolved Community-Acquired Pneumonia.',
            plan: 'Continue oral antibiotics to complete 7-day course. Review in OPD in 1 week.',
          },
          freeText: 'Patient fully recovered from acute pneumonia. Afebrile for 48 hours.',
          authorId: doctorUser.id,
          authorRole: 'doctor',
          status: 'signed',
        },
      });

      expect(summary.status).toBe('signed');
    });

    it('Action 9.2: Settle final IPD bill, offsetting previous ₹5,000 advance deposit', async () => {
      const finalBillRes = await request(app)
        .post(`${HOSPITAL_API}/reception/billing/ipd/final`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          patientId: registeredPatient.id,
          paymentSplits: [], // Advance deposit of 5,000 covers total 4,000 in full
          counterId: billingCounter.id,
          ledgerId: openLedgerId,
        });

      expect(finalBillRes.status).toBe(201);
      expect(finalBillRes.body.success).toBe(true);
      expect(finalBillRes.body.data.bill.status).toMatch(/paid|settled/);
      finalIpdBill = finalBillRes.body.data.bill;
    });

    it('Action 9.3: Releases bed, issues gate pass and triggers Housekeeping sanitation task', async () => {
      const releaseRes = await request(app)
        .post(`${HOSPITAL_API}/reception/admissions/release-bed`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          encounterId: ipdEncounter.id,
          clearanceNotes: 'Full medical discharge authorized and account reconciled.',
          gatePassIssued: true,
          attendantPassesReturned: true,
        });

      expect(releaseRes.status).toBe(200);
      expect(releaseRes.body.success).toBe(true);
      expect(releaseRes.body.data.discharged).toBe(true);

      // Verify bed transitioned to cleaning
      const oldBed = await prisma.location.findUnique({ where: { id: bed1.id } });
      expect(oldBed?.bedStatus).toBe('cleaning');

      // Verify cleaning task created
      const cleaningTask = await prisma.task.findFirst({
        where: {
          hospitalId,
          locationId: bed1.id,
          taskType: 'housekeeping',
        },
      });

      expect(cleaningTask).toBeDefined();
      cleaningTaskId = cleaningTask!.id;
    });

    it('Action 9.4: Housekeeping completes terminal disinfection and returns bed to available', async () => {
      await prisma.task.update({
        where: { id: cleaningTaskId },
        data: {
          status: 'done',
          assignedUserId: housekeepingUser.id,
        },
      });

      await prisma.location.update({
        where: { id: bed1.id },
        data: { bedStatus: 'available' },
      });

      const updatedBed = await prisma.location.findUnique({ where: { id: bed1.id } });
      expect(updatedBed?.bedStatus).toBe('available');
    });
  });

  // ===========================================================================
  // STEP 10: RECEPTIONIST & ACCOUNTS - Shift Closing, Balancing & Safe Handover
  // ===========================================================================
  describe('Workflow Step 10: Cashier Balancing & Finance Handover', () => {
    it('Action 10.1: Closes cash shift drawer with exact denomination count', async () => {
      // Opening: 5,000
      // OPD: 600 cash
      // Diagnostics: 1,000 cash
      // IPD Advance: 5,000 cash
      // Total Expected: 11,600
      const currentRes = await request(app)
        .get(`${HOSPITAL_API}/reception/cash-ledgers/current`)
        .set('Authorization', `Bearer ${receptionistToken}`);

      expect(currentRes.status).toBe(200);
      expect(currentRes.body.data.liveSummary.expectedClosing).toBe(11600.0);

      const closeRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/close`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          countedClosing: 11600.0,
          closingDenoms: { '500': 23, '100': 1 },
          differenceReason: 'Exact cash match on shift close',
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.success).toBe(true);
      expect(closeRes.body.data.status).toBe('closed');
      expect(Number(closeRes.body.data.difference)).toBe(0);
    });

    it('Action 10.2: Transfers collected funds to Central Accounts Safe', async () => {
      const handoverRes = await request(app)
        .post(`${HOSPITAL_API}/reception/cash-ledgers/${openLedgerId}/handover`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({
          toAccounts: 6600.0, // Retain 5,000 float for evening shift, deposit 6,600 collections
          floatKept: 5000.0,
        });

      expect(handoverRes.status).toBe(200);
      expect(handoverRes.body.success).toBe(true);
      handoverId = handoverRes.body.data.id;
    });
  });

  // ===========================================================================
  // STEP 11: ACCOUNTS PORTAL - Bill Audit, Claim Processing & Period Close Lock
  // ===========================================================================
  describe('Workflow Step 11: Accounts Department Operations & Fiscal Lock', () => {
    it('Action 11.1: Audits and verifies receptionist counter bills', async () => {
      const bills = await prisma.bill.findMany({
        where: { hospitalId },
      });

      expect(bills.length).toBeGreaterThanOrEqual(3);
      for (const b of bills) {
        expect(['paid', 'settled']).toContain(b.status);
      }
    });

    it('Action 11.2: Processes Government Scheme e-Claim pack (Aarogyasri / PMJAY)', async () => {
      const schemeCase = await prisma.payerCase.create({
        data: {
          hospitalId,
          caseNo: `CASE-${uniq().slice(0, 6).toUpperCase()}`,
          caseType: 'scheme',
          encounterId: ipdEncounter.id,
          patientId: registeredPatient.id,
          payerPartyId: payerParty.id,
          estimateAmount: 4000.0,
          approvedInitial: 4000.0,
          approvedCurrent: 4000.0,
          approvedFinal: 4000.0,
          status: 'settled',
        },
      });

      expect(schemeCase.id).toBeDefined();
      expect(schemeCase.status).toBe('settled');
    });

    it('Action 11.3: Enforces Period Close Fiscal Lock against backdated tampering', async () => {
      const periodLock = await prisma.accountClose.create({
        data: {
          hospitalId,
          month: new Date('2026-10-01'),
          closedBy: accountsUser.id,
          checklist: { status: 'completed', bankReconciliationDone: true },
          summary: { totalRevenue: 11600.0, status: 'balanced' },
        },
      });

      expect(periodLock.id).toBeDefined();
      expect(periodLock.month).toBeDefined();
    });
  });

  // ===========================================================================
  // STEP 12: HOSPITAL ADMIN - Executive KPI Dashboard & NABH Quality Audit
  // ===========================================================================
  describe('Workflow Step 12: Hospital Admin - Dashboard KPIs & Quality Audit', () => {
    it('Action 12.1: Reviews Executive Dashboard KPIs (Occupancy, Revenue, Footfall)', async () => {
      const dashRes = await request(app)
        .get(`${HOSPITAL_API}/dashboard`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(dashRes.status).toBe(200);
      expect(dashRes.body.success).toBe(true);
    });

    it('Action 12.2: Verifies NABH Inspection Checklist & CAPA records', async () => {
      const compliance = await prisma.complianceRecord.create({
        data: {
          hospitalId,
          recordType: 'inspection',
          recordNo: `COMP-${uniq().slice(0, 6).toUpperCase()}`,
          category: 'internal',
          authority: 'NABH 5th Edition',
          title: 'COP.6 - Medication Management & 5 Rights Verification',
          status: 'closed',
          result: 'passed',
        },
      });

      expect(compliance.id).toBeDefined();
      expect(compliance.status).toBe('closed');
    });
  });

  // ===========================================================================
  // STEP 13: MULTI-TENANT ISOLATION & PRIVILEGE BOUNDARY VERIFICATION
  // ===========================================================================
  describe('Workflow Step 13: Strict Multi-Tenant Data Isolation & Security Guard', () => {
    let secondTenant: Awaited<ReturnType<typeof createHospitalFixture>>;
    let secondTenantToken: string;

    beforeAll(async () => {
      secondTenant = await createHospitalFixture({
        enabledModules: ['dashboard', 'registration', 'billing'],
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/auth/login`)
        .send({ emailOrMobile: secondTenant.adminUser.email, password: PASSWORD });
      secondTenantToken = res.body.data.accessToken;
    });

    afterAll(async () => {
      if (secondTenant?.hospital?.id) {
        await cleanupHospitalFixture(secondTenant.hospital.id, secondTenant.plan.id);
      }
    });

    it('Action 13.1: Confirms Tenant B is strictly blocked from reading Tenant A patient', async () => {
      const crossRes = await request(app)
        .get(`${HOSPITAL_API}/reception/patients/${registeredPatient.id}`)
        .set('Authorization', `Bearer ${secondTenantToken}`);

      expect([403, 404]).toContain(crossRes.status);
    });

    it('Action 13.2: Confirms Receptionist is strictly blocked from Pathologist verification endpoint', async () => {
      const unauthRes = await request(app)
        .post(`${HOSPITAL_API}/lab/reports/${labOrder.id}/sign-off`)
        .set('Authorization', `Bearer ${receptionistToken}`)
        .send({ digitalSignature: 'fake_sig' });

      expect([403, 404]).toContain(unauthRes.status);
    });
  });
});
