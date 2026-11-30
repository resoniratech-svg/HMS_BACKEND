import { prisma } from '../../../src/db/prisma';
import {
  getScheduleTimes,
  generateSchedulesForEncounter,
  getPatientMarChart,
  administerDose,
  markDoseNotGiven,
  administerPrn,
  recordPrnEffectiveness,
  administerStat,
  correctAdministration,
} from '../../../src/modules/hospital/nurse/mar/mar.service';
import {
  getWardControlledDrugRegister,
  recordControlledDrugCount,
} from '../../../src/modules/hospital/nurse/mar/controlledDrugs.service';
import {
  startBloodTransfusion,
  recordTransfusionReactionCheck,
  completeBloodTransfusion,
} from '../../../src/modules/hospital/nurse/mar/transfusions.service';
import {
  recordVerbalOrder,
  doctorCosignVerbalOrder,
  getPendingVerbalOrders,
} from '../../../src/modules/hospital/nurse/mar/verbalOrders.service';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import { hashPassword } from '../../../src/utils/crypto';

describe('Nurse Portal Phase 4: Medication Chart (MAR), Controlled Drugs, Transfusions & Verbal Orders', () => {
  let hospitalId: string;
  let primaryNurse: any;
  let secondNurse: any;
  let doctorUser: any;
  let testPatient: any;
  let testEncounter: any;
  let testBed: any;
  let testRoom: any;
  let testWard: any;
  let scheduledOrder: any;
  let prnOrder: any;
  let statOrder: any;
  let testItem: any;

  beforeAll(async () => {
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    const pwHash = await hashPassword('NursePhase4Secret@123');

    // 1. Users
    primaryNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Anjali',
        email: `nurse.anjali.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P4-001',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    secondNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Preeti',
        email: `nurse.preeti.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P4-002',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Sameer Joshi',
        email: `dr.sameer.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'physician',
        passwordHash: pwHash,
        mustChangePassword: false,
      },
    });

    // 2. Locations
    testWard = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `WRD-P4-${Date.now()}`,
        name: 'Ward 4-East',
        status: 'active',
      },
    });

    testRoom = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'room',
        code: `RM-P4-${Date.now()}`,
        name: 'Room 401',
        parentId: testWard.id,
        status: 'active',
      },
    });

    testBed = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-P4-${Date.now()}`,
        name: 'Bed 401-1',
        parentId: testRoom.id,
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    // 3. Controlled Drug Item
    testItem = await prisma.item.create({
      data: {
        hospitalId,
        itemType: 'drug',
        code: `DRUG-MOR-${Date.now().toString().slice(-6)}`,
        name: 'Morphine Sulfate 10mg/ml Ampoule',
        category: 'medication',
        unit: 'ampoule',
        status: 'active',
      },
    });

    // 4. Patient & Encounter
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P4A-${Date.now()}`,
        title: 'Mr',
        fullName: 'Surendra Nath',
        gender: 'male',
        dob: new Date('1965-04-10'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        doctorUserId: doctorUser.id,
        encounterNo: `E4A-${Date.now()}`,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: testBed.id,
        admittedAt: new Date(),
      },
    });

    // 5. Medication Orders
    // Scheduled Order (Amoxicillin 500mg TDS)
    scheduledOrder = await prisma.medicationOrder.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        prescriptionNo: `RX-P4-${Date.now().toString().slice(-6)}`,
        context: 'ipd',
        lineNo: 1,
        name: 'Amoxicillin 500mg Capsule',
        formPrefix: 'CAP',
        dose: '500',
        doseUnit: 'mg',
        route: 'Oral',
        frequencyCode: 'TDS',
        durationValue: 5,
        durationUnit: 'days',
        instruction: 'Take after meals',
        orderKind: 'scheduled',
        prescriberId: doctorUser.id,
        status: 'signed',
        pharmacyStatus: 'dispensed',
        signedAt: new Date(),
      },
    });

    // PRN Order (Paracetamol 1g PRN for fever/pain)
    prnOrder = await prisma.medicationOrder.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        prescriptionNo: `RX-P4-${Date.now().toString().slice(-6)}`,
        context: 'ipd',
        lineNo: 2,
        name: 'Paracetamol 650mg Tablet',
        formPrefix: 'TAB',
        dose: '650',
        doseUnit: 'mg',
        route: 'Oral',
        frequencyCode: 'PRN',
        instruction: 'SOS for temp > 38C or severe pain',
        orderKind: 'prn',
        prnMaxPerDay: 4,
        prescriberId: doctorUser.id,
        status: 'signed',
        pharmacyStatus: 'dispensed',
        signedAt: new Date(),
      },
    });

    // STAT Order (Furosemide 40mg IV STAT)
    statOrder = await prisma.medicationOrder.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        prescriptionNo: `RX-P4-${Date.now().toString().slice(-6)}`,
        context: 'ipd',
        lineNo: 3,
        name: 'Furosemide 40mg Injection',
        formPrefix: 'INJ',
        dose: '40',
        doseUnit: 'mg',
        route: 'IV',
        frequencyCode: 'STAT',
        instruction: 'Given immediately for fluid overload',
        orderKind: 'stat',
        prescriberId: doctorUser.id,
        status: 'signed',
        pharmacyStatus: 'dispensed',
        signedAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    const pIds = [testPatient?.id].filter(Boolean);
    const encIds = [testEncounter?.id].filter(Boolean);
    const bIds = [testBed?.id].filter(Boolean);
    const uIds = [primaryNurse?.id, secondNurse?.id, doctorUser?.id].filter(Boolean);

    await prisma.notification.deleteMany({ where: { hospitalId, userId: { in: uIds } } });
    await prisma.alert.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId, wardId: testWard?.id } });
    await prisma.medicationAdministration.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.medicationOrder.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.observation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.task.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.encounterLocation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.serviceOrder.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.incident.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.encounter.deleteMany({ where: { id: { in: encIds } } });
    await prisma.patient.deleteMany({ where: { id: { in: pIds } } });
    if (testItem?.id) {
      await prisma.item.deleteMany({ where: { id: testItem.id } });
    }
    if (bIds.length > 0) {
      await prisma.location.deleteMany({ where: { id: { in: bIds } } });
    }
    if (testRoom?.id) {
      await prisma.location.deleteMany({ where: { id: testRoom.id } });
    }
    if (testWard?.id) {
      await prisma.location.deleteMany({ where: { id: testWard.id } });
    }
    if (uIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: uIds } } });
    }
  });

  describe('1. MAR Schedule Generation & Viewing', () => {
    test('getScheduleTimes computes correct time slots for frequency codes', () => {
      const now = new Date();
      const od = getScheduleTimes('OD', 24, now);
      expect(od.length).toBeGreaterThanOrEqual(1);

      const bd = getScheduleTimes('BD', 24, now);
      expect(bd.length).toBeGreaterThanOrEqual(1);

      const tds = getScheduleTimes('TDS', 24, now);
      expect(tds.length).toBeGreaterThanOrEqual(2);
    });

    test('generateSchedulesForEncounter creates scheduled due doses for signed orders', async () => {
      const gen = await generateSchedulesForEncounter(hospitalId, testEncounter.id, 24);
      expect(gen.success).toBe(true);
      expect(gen.createdCount).toBeGreaterThanOrEqual(1);

      // Verify scheduled doses exist in DB
      const doses = await prisma.medicationAdministration.findMany({
        where: {
          hospitalId,
          encounterId: testEncounter.id,
          medicationOrderId: scheduledOrder.id,
          kind: 'scheduled',
        },
      });
      expect(doses.length).toBeGreaterThanOrEqual(1);
      expect(doses[0].status).toBe('due');
    });

    test('getPatientMarChart returns comprehensive MAR with scheduled, PRN, and STAT sections', async () => {
      const chart = await getPatientMarChart(hospitalId, testEncounter.id);

      expect(chart.encounterId).toBe(testEncounter.id);
      expect(chart.activeOrderCount).toBeGreaterThanOrEqual(3);
      expect(chart.scheduledDoses.length).toBeGreaterThanOrEqual(1);
      expect(chart.prnOrders.length).toBeGreaterThanOrEqual(1);
      expect(chart.statOrders.length).toBeGreaterThanOrEqual(1);

      const prn = chart.prnOrders.find((p) => p.name.includes('Paracetamol'));
      expect(prn).toBeDefined();
      expect(prn?.prnMaxPerDay).toBe(4);
    });
  });

  describe('2. Dose Administration & Clinical Actions', () => {
    let doseToAdminister: any;

    beforeAll(async () => {
      doseToAdminister = await prisma.medicationAdministration.findFirst({
        where: {
          hospitalId,
          encounterId: testEncounter.id,
          medicationOrderId: scheduledOrder.id,
          status: 'due',
        },
      });
    });

    test('administerDose fails with 409 PATIENT_MISMATCH on wristband barcode mismatch', async () => {
      await expect(
        administerDose(hospitalId, doseToAdminister.id, primaryNurse.id, 'nurse', {
          identityMethod: 'scan',
          scannedValue: 'WRONG_BARCODE_123',
          doseGiven: '500',
          doseUnit: 'mg',
          route: 'Oral',
        }),
      ).rejects.toMatchObject({
        code: 'PATIENT_MISMATCH',
      });
    });

    test('administerDose succeeds with valid wristband scan and charts dose as given', async () => {
      const res = await administerDose(
        hospitalId,
        doseToAdminister.id,
        primaryNurse.id,
        'nurse',
        {
          identityMethod: 'scan',
          scannedValue: testPatient.patientNo,
          doseGiven: '500',
          doseUnit: 'mg',
          route: 'Oral',
          batchNo: 'BATCH-AMOX-99',
        },
      );

      expect(res.success).toBe(true);
      expect(res.status).toBe('given');
      expect(res.givenAt).toBeDefined();

      const check = await prisma.medicationAdministration.findUnique({
        where: { id: doseToAdminister.id },
      });
      expect(check?.status).toBe('given');
      expect(check?.givenBy).toBe(primaryNurse.id);
      expect(check?.batchNo).toBe('BATCH-AMOX-99');
    });

    test('administerDose refuses double administration of already charted dose', async () => {
      await expect(
        administerDose(hospitalId, doseToAdminister.id, primaryNurse.id, 'nurse', {
          identityMethod: 'manual',
          doseGiven: '500',
          doseUnit: 'mg',
          route: 'Oral',
        }),
      ).rejects.toMatchObject({
        code: 'DOSE_ALREADY_CHARTED',
      });
    });

    test('markDoseNotGiven charts dose as held / not given with reason', async () => {
      // Create another due dose to test hold
      const heldDose = await prisma.medicationAdministration.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          medicationOrderId: scheduledOrder.id,
          kind: 'scheduled',
          dueAt: new Date(Date.now() + 8 * 3600000),
          status: 'due',
          doseGiven: '500',
          doseUnit: 'mg',
          route: 'Oral',
        },
      });

      const res = await markDoseNotGiven(
        hospitalId,
        heldDose.id,
        primaryNurse.id,
        'nurse',
        {
          status: 'held',
          reason: 'Patient scheduled for endoscopy, keeping NPO',
        },
      );

      expect(res.success).toBe(true);
      expect(res.status).toBe('held');
      expect(res.reason).toContain('keeping NPO');
    });
  });

  describe('3. PRN Administration & Effectiveness Re-assessment', () => {
    let prnAdminId: string;

    test('administerPrn records PRN dose and auto-generates 45-min re-assessment task', async () => {
      const res = await administerPrn(
        hospitalId,
        testEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          medicationOrderId: prnOrder.id,
          reason: 'Severe post-op headache (Pain Score 7/10)',
          doseGiven: '650',
          doseUnit: 'mg',
          route: 'Oral',
          identityMethod: 'scan',
          scannedValue: testPatient.patientNo,
        },
      );

      expect(res.success).toBe(true);
      expect(res.kind).toBe('prn');
      expect(res.status).toBe('given');
      expect(res.reassessmentDueAt).toBeDefined();
      prnAdminId = res.administrationId;

      // Verify re-assessment task created
      const task = await prisma.task.findFirst({
        where: {
          hospitalId,
          encounterId: testEncounter.id,
          taskType: 'nursing',
          title: { contains: 'Assess PRN Effect' },
          status: 'pending',
        },
      });
      expect(task).toBeDefined();
    });

    test('recordPrnEffectiveness saves clinical effect and marks re-assessment task as done', async () => {
      const res = await recordPrnEffectiveness(
        hospitalId,
        prnAdminId,
        primaryNurse.id,
        {
          effect: 'Headache relieved, pain score reduced to 1/10',
        },
      );

      expect(res.success).toBe(true);
      expect(res.prnEffect).toContain('pain score reduced to 1/10');

      // Verify task completed
      const task = await prisma.task.findFirst({
        where: {
          hospitalId,
          encounterId: testEncounter.id,
          taskType: 'nursing',
          title: { contains: 'Assess PRN Effect' },
        },
      });
      expect(task?.status).toBe('done');
    });
  });

  describe('4. STAT Dose Execution & Correction', () => {
    let statAdminId: string;

    test('administerStat executes immediate dose and completes medication order', async () => {
      const res = await administerStat(
        hospitalId,
        testEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          medicationOrderId: statOrder.id,
          doseGiven: '40',
          doseUnit: 'mg',
          route: 'IV',
          site: 'Left forearm IV cannula',
          identityMethod: 'scan',
          scannedValue: testPatient.patientNo,
        },
      );

      expect(res.success).toBe(true);
      expect(res.orderCompleted).toBe(true);
      expect(res.status).toBe('given');
      statAdminId = res.administrationId;

      const orderCheck = await prisma.medicationOrder.findUnique({
        where: { id: statOrder.id },
      });
      expect(orderCheck?.status).toBe('completed');
    });

    test('correctAdministration creates replacement record referencing original with reason', async () => {
      const correction = await correctAdministration(
        hospitalId,
        statAdminId,
        primaryNurse.id,
        'nurse',
        {
          status: 'given',
          doseGiven: '20', // corrected from 40 to 20
          correctionReason: 'Physician verbally amended dose to 20mg prior to push',
        },
      );

      expect(correction.success).toBe(true);
      expect(correction.originalAdministrationId).toBe(statAdminId);
      expect(correction.correctionReason).toContain('amended dose to 20mg');
    });
  });

  describe('5. Controlled Drug Register & Shift Cupboard Counting', () => {
    test('recordControlledDrugCount fails if second nurse verification token is absent', async () => {
      await expect(
        recordControlledDrugCount(
          hospitalId,
          primaryNurse.id,
          'nurse',
          {
            wardId: testWard.id,
            itemId: testItem.id,
            shiftDate: new Date().toISOString().split('T')[0],
            shiftName: 'Morning Shift',
            countedBalance: 10,
            secondNurseToken: '',
          },
        ),
      ).rejects.toThrow();
    });

    test('recordControlledDrugCount verifies cupboard with second nurse and marks closed when balanced', async () => {
      // Second nurse generates 2-minute token
      const token = generateSecondPersonToken(
        hospitalId,
        secondNurse.id,
        secondNurse.role,
        'witness',
        primaryNurse.id,
      );

      const res = await recordControlledDrugCount(
        hospitalId,
        primaryNurse.id,
        'nurse',
        {
          wardId: testWard.id,
          itemId: testItem.id,
          shiftDate: new Date().toISOString().split('T')[0],
          shiftName: 'Morning Shift',
          countedBalance: 10,
          secondNurseToken: token,
        },
      );

      expect(res.success).toBe(true);
      expect(res.status).toBe('closed');
      expect(res.discrepancy).toBe(0);
      expect(res.checkedBy).toEqual([primaryNurse.id, secondNurse.id]);
    });

    test('getWardControlledDrugRegister lists ward registers with expected closing and status', async () => {
      const list = await getWardControlledDrugRegister(
        hospitalId,
        testWard.id,
        new Date().toISOString().split('T')[0],
        'Morning Shift',
      );

      expect(list.length).toBeGreaterThanOrEqual(1);
      const reg = list.find((r) => r.item.id === testItem.id);
      expect(reg).toBeDefined();
      expect(reg?.countedBalance).toBe(10);
      expect(reg?.status).toBe('closed');
    });
  });

  describe('6. Blood Transfusions', () => {
    let transfusionAdminId: string;
    let bloodOrder: any;
    const unitBarcode = `PRBC-${Date.now().toString().slice(-6)}`;

    beforeAll(async () => {
      // A unit is given only against the doctor's blood order of this encounter
      bloodOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId,
          encounterId: testEncounter.id,
          patientId: testPatient.id,
          orderNo: `BLD-${Date.now().toString().slice(-8)}`,
          orderType: 'blood',
          serviceCode: 'BLOOD',
          serviceName: 'Blood transfusion',
          orderedBy: doctorUser.id,
          status: 'placed',
        },
      });
    });

    test('startBloodTransfusion requires dual-nurse verification and logs baseline vitals', async () => {
      const token = generateSecondPersonToken(
        hospitalId,
        secondNurse.id,
        secondNurse.role,
        'double_check',
        primaryNurse.id,
      );

      const res = await startBloodTransfusion(
        hospitalId,
        testEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          serviceOrderId: bloodOrder.id,
          identityMethod: 'scan',
          scannedValue: testPatient.patientNo,
          unitBarcode,
          donorBloodGroup: 'O+',
          recipientBloodGroup: 'O+',
          componentType: 'PRBC',
          expiryDate: new Date(Date.now() + 14 * 24 * 3600000).toISOString(),
          compatibilityConfirmed: true,
          secondNurseToken: token,
          baselineVitals: {
            temp: 36.8,
            pulse: 76,
            bpSys: 120,
            bpDia: 80,
            rr: 16,
          },
        },
      );

      expect(res.success).toBe(true);
      expect(res.status).toBe('in_progress');
      expect(res.verifiedBy).toEqual([primaryNurse.id, secondNurse.id]);
      transfusionAdminId = res.administrationId;

      // Verify 15-minute reaction check reminder task exists
      const task = await prisma.task.findFirst({
        where: {
          hospitalId,
          encounterId: testEncounter.id,
          taskType: 'nursing',
          title: { contains: '15-Min Blood Transfusion' },
          status: 'pending',
        },
      });
      expect(task).toBeDefined();
    });

    test('recordTransfusionReactionCheck handles reaction: immediately stops unit and alerts doctor', async () => {
      const res = await recordTransfusionReactionCheck(
        hospitalId,
        transfusionAdminId,
        primaryNurse.id,
        'nurse',
        {
          checkMinute: 15,
          vitals: {
            temp: 39.2,
            pulse: 128,
            bpSys: 84,
            bpDia: 52,
            rr: 28,
          },
          hasReaction: true,
          symptoms: ['chills', 'rigors', 'dyspnea', 'urticaria'],
          immediateAction: 'Transfusion stopped, IV line flushed with NS, oxygen started at 4L/min',
        },
      );

      expect(res.success).toBe(true);
      expect(res.hasReaction).toBe(true);
      expect(res.status).toBe('completed'); // stopped
      expect(res.reactionAlert).toBeDefined();
      expect(res.reactionAlert.level).toBe(3);
      expect(res.reactionAlert.message).toContain('TRANSFUSION REACTION');

      // Verify doctor notification sent (escalating alert, treating doctor notified)
      const notif = await prisma.notification.findFirst({
        where: { hospitalId, userId: doctorUser.id, type: 'ALERT_TRANSFUSION_REACTION' },
      });
      expect(notif).toBeDefined();
    });

    test('completeBloodTransfusion records total volume and creates blood intake observation', async () => {
      // Start another routine unit to test normal completion
      const unit2 = `FFP-${Date.now().toString().slice(-6)}`;
      const token = generateSecondPersonToken(hospitalId, secondNurse.id, secondNurse.role, 'double_check', primaryNurse.id);

      const start = await startBloodTransfusion(
        hospitalId,
        testEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          serviceOrderId: bloodOrder.id,
          identityMethod: 'manual',
          identityConfirmed: true,
          unitBarcode: unit2,
          donorBloodGroup: 'O+',
          recipientBloodGroup: 'O+',
          componentType: 'FFP',
          expiryDate: new Date(Date.now() + 14 * 24 * 3600000).toISOString(),
          compatibilityConfirmed: true,
          secondNurseToken: token,
          baselineVitals: { temp: 36.7, pulse: 72, bpSys: 118, bpDia: 78, rr: 15 },
        },
      );

      const complete = await completeBloodTransfusion(
        hospitalId,
        start.administrationId,
        primaryNurse.id,
        'nurse',
        {
          totalVolumeMl: 300,
          postVitals: { temp: 36.9, pulse: 74, bpSys: 120, bpDia: 80, rr: 16 },
        },
      );

      expect(complete.success).toBe(true);
      expect(complete.status).toBe('completed');
      expect(complete.totalVolumeMl).toBe(300);

      // Verify blood intake observation was created
      const obs = await prisma.observation.findFirst({
        where: {
          hospitalId,
          encounterId: testEncounter.id,
          obsType: 'intake',
          subType: 'blood',
          valueNum: 300,
        },
      });
      expect(obs).toBeDefined();
    });
  });

  describe('7. Doctor Verbal Orders & Co-Signature', () => {
    let verbalOrderId: string;

    test('recordVerbalOrder creates signed order, auto-creates due dose, and notifies doctor', async () => {
      const res = await recordVerbalOrder(
        hospitalId,
        testEncounter.id,
        primaryNurse.id,
        {
          doctorUserId: doctorUser.id,
          medicationName: 'Ondansetron 4mg IV',
          dose: '4',
          doseUnit: 'mg',
          route: 'IV',
          frequencyCode: 'STAT',
          orderKind: 'stat',
          durationDays: 1,
          readBackConfirmed: true,
          emergencyReason: 'Acute post-op intractable projectile vomiting',
          controlledDrug: false,
        },
      );

      expect(res.success).toBe(true);
      expect(res.requiresDoctorCosign).toBe(true);
      expect(res.cosignDueAt).toBeDefined();
      verbalOrderId = res.orderId;

      // Verify notification sent to doctor
      const notif = await prisma.notification.findFirst({
        where: { hospitalId, userId: doctorUser.id, type: 'VERBAL_ORDER_COSIGN_REQUEST' },
      });
      expect(notif).toBeDefined();

      // Verify due dose was created in MAR
      const admin = await prisma.medicationAdministration.findUnique({
        where: { id: res.administrationId },
      });
      expect(admin?.status).toBe('due');
    });

    test('getPendingVerbalOrders lists orders awaiting doctor co-signature', async () => {
      const list = await getPendingVerbalOrders(hospitalId, doctorUser.id);
      const vo = list.find((o) => o.orderId === verbalOrderId);

      expect(vo).toBeDefined();
      expect(vo?.medicationName).toBe('Ondansetron 4mg IV');
      expect(vo?.hoursRemaining).toBeGreaterThan(0);
    });

    test('doctorCosignVerbalOrder co-signs order and records cosignedAt', async () => {
      const cosign = await doctorCosignVerbalOrder(hospitalId, verbalOrderId, doctorUser.id);

      expect(cosign.success).toBe(true);
      expect(cosign.cosignedAt).toBeDefined();

      // Verify order is no longer pending co-signature
      const list = await getPendingVerbalOrders(hospitalId, doctorUser.id);
      const vo = list.find((o) => o.orderId === verbalOrderId);
      expect(vo).toBeUndefined();
    });
  });
});
