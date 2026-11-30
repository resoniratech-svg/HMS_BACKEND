import { prisma } from '../../../src/db/prisma';
import {
  recordVitalsSet,
  getVitalsHistory,
  correctVitalReading,
  calculateNEWS2,
  calculatePEWS,
} from '../../../src/modules/hospital/nurse/vitals/vitals.service';
import {
  getOpdVitalsQueue,
  recordOpdVitals,
} from '../../../src/modules/hospital/nurse/opd-vitals/opdVitals.service';
import {
  recordIntake,
  recordOutput,
  getIntakeOutputBalance,
} from '../../../src/modules/hospital/nurse/intake-output/intakeOutput.service';
import {
  recordInfusionEvent,
  getInfusions,
} from '../../../src/modules/hospital/nurse/mar/infusions.service';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import { hashPassword } from '../../../src/utils/crypto';

describe('Nurse Portal Phase 3: Vitals, EWS, Alerts, OPD Vitals, I/O Balance, Infusions', () => {
  let hospitalId: string;
  let primaryNurseUser: any;
  let secondNurseUser: any;
  let doctorUser: any;
  let adultPatient: any;
  let pediatricPatient: any;
  let opdPatient: any;
  let ipdEncounter: any;
  let pediatricEncounter: any;
  let opdEncounter: any;
  let testBed: any;
  let testRoom: any;
  let testWard: any;

  beforeAll(async () => {
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    const pwHash = await hashPassword('NursePhase3Secret@123');

    // 1. Create Staff
    primaryNurseUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Nurse Kavita Sharma',
        email: `nurse.kavita.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P3-001',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    secondNurseUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Nurse Rekha Verma',
        email: `nurse.rekha.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_icu',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P3-002',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Vikram Seth',
        email: `dr.vikram.${Date.now()}@hms.local`,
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
        code: `WRD-P3-${Date.now()}`,
        name: 'Ward 3-Vitals',
        status: 'active',
      },
    });

    testRoom = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'room',
        code: `RM-P3-${Date.now()}`,
        name: 'Room 301',
        parentId: testWard.id,
        status: 'active',
      },
    });

    testBed = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-P3-${Date.now()}`,
        name: 'Bed 301-A',
        parentId: testRoom.id,
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    // 3. Patients (Adult, Pediatric, OPD)
    adultPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P3A-${Date.now()}`,
        title: 'Mr',
        fullName: 'Rameshwar Prasad',
        gender: 'male',
        dob: new Date('1970-05-15'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
      },
    });

    pediatricPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P3P-${Date.now()}`,
        title: 'Master',
        fullName: 'Aarav Patel',
        gender: 'male',
        dob: new Date(Date.now() - 5 * 365 * 24 * 3600000), // 5 years old
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
      },
    });

    opdPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P3O-${Date.now()}`,
        title: 'Ms',
        fullName: 'Deepika Rao',
        gender: 'female',
        dob: new Date('1994-08-20'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
      },
    });

    // 4. Encounters
    ipdEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: adultPatient.id,
        doctorUserId: doctorUser.id,
        encounterNo: `E3A-${Date.now()}`,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: testBed.id,
        admittedAt: new Date(),
      },
    });

    pediatricEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: pediatricPatient.id,
        doctorUserId: doctorUser.id,
        encounterNo: `E3P-${Date.now()}`,
        encounterType: 'ipd',
        status: 'admitted',
        admittedAt: new Date(),
      },
    });

    opdEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: opdPatient.id,
        doctorUserId: doctorUser.id,
        encounterNo: `E3O-${Date.now()}`,
        encounterType: 'opd',
        status: 'open',
        queueStatus: 'arrived',
        tokenNo: 101,
        arrivedAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    const pIds = [adultPatient?.id, pediatricPatient?.id, opdPatient?.id].filter(Boolean);
    const encIds = [ipdEncounter?.id, pediatricEncounter?.id, opdEncounter?.id].filter(Boolean);
    const bIds = [testBed?.id].filter(Boolean);
    const uIds = [primaryNurseUser?.id, secondNurseUser?.id, doctorUser?.id].filter(Boolean);

    await prisma.notification.deleteMany({ where: { hospitalId, userId: { in: uIds } } });
    await prisma.alert.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.medicationAdministration.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.medicationOrder.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.observation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.task.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.encounterLocation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.encounter.deleteMany({ where: { id: { in: encIds } } });
    await prisma.patient.deleteMany({ where: { id: { in: pIds } } });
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

  describe('1. Bedside Vitals, NEWS2 & Escalation Alerts', () => {
    test('calculateNEWS2 computes 0 for completely normal vitals', () => {
      const ews = calculateNEWS2({
        rr: 16,
        spo2: 98,
        o2Support: false,
        bpSys: 120,
        pulse: 75,
        avpu: 'A',
        temp: 36.8,
      });

      expect(ews).not.toBeNull();
      expect(ews?.score).toBe(0);
      expect(ews?.riskLevel).toBe('low');
      expect(ews?.singleParameterExtreme).toBe(false);
    });

    test('calculateNEWS2 identifies high risk and single parameter extreme (score 3)', () => {
      const ews = calculateNEWS2({
        rr: 28, // score 3
        spo2: 89, // score 3
        o2Support: true, // score 2
        bpSys: 85, // score 3
        pulse: 135, // score 3
        avpu: 'V', // score 3
        temp: 39.5, // score 2
      });

      expect(ews).not.toBeNull();
      expect(ews?.score).toBe(19);
      expect(ews?.riskLevel).toBe('high');
      expect(ews?.singleParameterExtreme).toBe(true);
    });

    test('recordVitalsSet saves normal vitals, auto-calculates BMI, and sets low EWS without alert', async () => {
      const res = await recordVitalsSet(
        hospitalId,
        ipdEncounter.id,
        primaryNurseUser.id,
        'nurse',
        {
          temp: 36.9,
          pulse: 78,
          bpSys: 122,
          bpDia: 82,
          rr: 15,
          spo2: 99,
          o2Support: false,
          avpu: 'A',
          height: 175,
          weight: 70,
        },
      );

      expect(res.setId).toBeDefined();
      expect(res.ewsResult?.score).toBe(0);
      expect(res.alert).toBeNull();

      // Check BMI was calculated: 70 / (1.75 * 1.75) = 22.9
      const bmiObs = res.observations.find((o) => o.obsType === 'bmi');
      expect(bmiObs).toBeDefined();
      expect(bmiObs?.valueNum).toBe(22.9);
    });

    test('recordVitalsSet triggers Level 2 clinical alert & notification on critical high EWS', async () => {
      const res = await recordVitalsSet(
        hospitalId,
        ipdEncounter.id,
        primaryNurseUser.id,
        'nurse',
        {
          temp: 39.4, // score 2
          pulse: 134, // score 3
          bpSys: 88, // score 3
          bpDia: 54,
          rr: 26, // score 3
          spo2: 88, // score 3
          o2Support: true, // score 2
          avpu: 'V', // score 3
          note: 'Patient disoriented and diaphoretic',
        },
      );

      expect(res.ewsResult?.score).toBeGreaterThanOrEqual(7);
      expect(res.ewsResult?.riskLevel).toBe('high');
      // One alert through the escalation chain: no duty doctor rostered, so it goes to the consultant
      expect(res.alert).not.toBeNull();
      expect(res.alert?.level).toBe(2);
      expect(res.alert?.status).toBe('open');
      expect(res.alert?.alertType).toBe('vital_abnormal');
      expect(res.alert?.message).toContain('NEWS2');
      expect(res.alert?.toUserId).toBe(doctorUser.id);

      // Check doctor notification was generated
      const notif = await prisma.notification.findFirst({
        where: { hospitalId, userId: doctorUser.id, type: 'ALERT_VITAL_ABNORMAL' },
      });
      expect(notif).not.toBeNull();
    });

    test('calculatePEWS and pediatric vitals recording generates PEWS alert', async () => {
      const pews = calculatePEWS({
        pewsBehavior: 2, // score 2
        pewsCardiovascular: 2, // score 2
        pewsRespiratory: 2, // score 2
      });

      expect(pews?.score).toBe(6);
      expect(pews?.riskLevel).toBe('high');

      const res = await recordVitalsSet(
        hospitalId,
        pediatricEncounter.id,
        primaryNurseUser.id,
        'nurse',
        {
          pewsBehavior: 2,
          pewsCardiovascular: 2,
          pewsRespiratory: 2,
          temp: 38.5,
          pulse: 140,
          spo2: 92,
        },
      );

      expect(res.ewsResult?.system).toBe('PEWS');
      expect(res.ewsResult?.score).toBe(6);
      expect(res.alert).toBeDefined();
    });

    test('recordVitalsSet auto-completes pending admission vitals task', async () => {
      // Create a pending admission vitals task
      const task = await prisma.task.create({
        data: {
          hospitalId,
          taskNo: `T3-${Date.now().toString().slice(-8)}`,
          taskType: 'nursing',
          title: 'Record First Vitals Set on Admission',
          encounterId: ipdEncounter.id,
          patientId: adultPatient.id,
          priority: 'high',
          status: 'pending',
          dueAt: new Date(),
        },
      });

      await recordVitalsSet(
        hospitalId,
        ipdEncounter.id,
        primaryNurseUser.id,
        'nurse',
        { temp: 37.0, pulse: 72 },
      );

      const updatedTask = await prisma.task.findUnique({
        where: { id: task.id },
      });
      expect(updatedTask?.status).toBe('done');
    });

    test('getVitalsHistory returns chronologically grouped vital sets', async () => {
      const history = await getVitalsHistory(hospitalId, ipdEncounter.id);
      expect(history.totalSets).toBeGreaterThanOrEqual(2);
      expect(history.latestSet).toBeDefined();
      expect(history.latestSet.readings.temp).toBeDefined();
    });

    test('correctVitalReading marks existing observation corrected and inserts replacement', async () => {
      const history = await getVitalsHistory(hospitalId, ipdEncounter.id);
      const tempReading = history.latestSet.readings.temp;
      expect(tempReading).toBeDefined();

      const correction = await correctVitalReading(
        hospitalId,
        tempReading.id,
        primaryNurseUser.id,
        'nurse',
        {
          correctedValueNum: 37.2,
          reason: 'Initial reading mistyped by 0.2 degrees',
        },
      );

      expect(correction.success).toBe(true);
      expect(correction.correctedObservation.valueNum).toBe(37.2);

      // Verify original is now status: 'corrected'
      const oldObs = await prisma.observation.findUnique({
        where: { id: BigInt(tempReading.id) },
      });
      expect(oldObs?.status).toBe('corrected');
      // The replacement points to the reading it corrects (same direction as the shared observations API)
      const newObs = await prisma.observation.findUnique({
        where: { id: BigInt(correction.correctedObservation.id) },
      });
      expect(newObs?.correctedById).toBe(BigInt(tempReading.id));
    });
  });

  describe('2. OPD Vitals Station Queue & Recording', () => {
    test('getOpdVitalsQueue lists today OPD encounters with vitalsDone initially false', async () => {
      const queue = await getOpdVitalsQueue(hospitalId, { status: 'all' });
      const item = queue.find((q) => q.encounterId === opdEncounter.id);

      expect(item).toBeDefined();
      expect(item?.tokenNo).toBe(101);
      expect(item?.patient.fullName).toBe(opdPatient.fullName);
      expect(item?.vitalsDone).toBe(false);
    });

    test('recordOpdVitals captures vitals, computes BMI, updates queueStatus to vitals_done', async () => {
      const res = await recordOpdVitals(
        hospitalId,
        opdEncounter.id,
        primaryNurseUser.id,
        'nurse',
        {
          height: 160,
          weight: 55,
          bpSys: 118,
          bpDia: 76,
          pulse: 74,
          temp: 36.7,
          spo2: 99,
        },
      );

      expect(res.success).toBe(true);
      expect(res.vitalsDone).toBe(true);
      expect(res.queueStatus).toBe('vitals_done');

      // Verify queue now displays vitals done
      const queue = await getOpdVitalsQueue(hospitalId, { status: 'all' });
      const item = queue.find((q) => q.encounterId === opdEncounter.id);
      expect(item?.vitalsDone).toBe(true);
      expect(item?.latestVitals.bp_sys.valueNum).toBe(118);
    });
  });

  describe('3. Fluid Balance (Intake / Output)', () => {
    test('records intake entries for oral, IV, and feeds', async () => {
      const i1 = await recordIntake(hospitalId, ipdEncounter.id, primaryNurseUser.id, 'nurse', {
        subType: 'oral',
        volumeMl: 300,
        note: 'Oral water and soup',
      });
      const i2 = await recordIntake(hospitalId, ipdEncounter.id, primaryNurseUser.id, 'nurse', {
        subType: 'iv',
        volumeMl: 500,
        note: 'IV Normal Saline',
      });
      const i3 = await recordIntake(hospitalId, ipdEncounter.id, primaryNurseUser.id, 'nurse', {
        subType: 'feed',
        volumeMl: 200,
        note: 'Enteral feed 200ml',
      });

      expect(i1.success).toBe(true);
      expect(i2.success).toBe(true);
      expect(i3.success).toBe(true);
    });

    test('records output entries for urine and surgical drain', async () => {
      const o1 = await recordOutput(hospitalId, ipdEncounter.id, primaryNurseUser.id, 'nurse', {
        subType: 'urine',
        volumeMl: 600,
        note: 'Clear yellow urine',
      });
      const o2 = await recordOutput(hospitalId, ipdEncounter.id, primaryNurseUser.id, 'nurse', {
        subType: 'drain',
        volumeMl: 150,
        note: 'Serosanguinous drain fluid',
      });

      expect(o1.success).toBe(true);
      expect(o2.success).toBe(true);
    });

    test('getIntakeOutputBalance calculates 24h rolling totals, shift totals, and subtype breakdown', async () => {
      const balance = await getIntakeOutputBalance(hospitalId, ipdEncounter.id);

      expect(balance.twentyFourHourRolling.totalIntakeMl).toBe(1000); // 300 + 500 + 200
      expect(balance.twentyFourHourRolling.totalOutputMl).toBe(750); // 600 + 150
      expect(balance.twentyFourHourRolling.netBalanceMl).toBe(250); // +250 mL positive balance

      expect(balance.breakdown24h.intake.oral).toBe(300);
      expect(balance.breakdown24h.intake.iv).toBe(500);
      expect(balance.breakdown24h.intake.feed).toBe(200);

      expect(balance.breakdown24h.output.urine).toBe(600);
      expect(balance.breakdown24h.output.drain).toBe(150);

      expect(balance.recentEntries.length).toBeGreaterThanOrEqual(5);
    });
  });

  describe('4. Infusions, Titrations & Rate Changes', () => {
    // Infusion events are recorded against the doctor's infusion order of the encounter
    let salineOrder: any;
    let heparinOrder: any;

    beforeAll(async () => {
      const base = {
        hospitalId,
        patientId: ipdEncounter.patientId,
        encounterId: ipdEncounter.id,
        context: 'ipd',
        formPrefix: 'INJ',
        dose: '1',
        doseUnit: 'bag',
        route: 'IV',
        frequencyCode: 'CONT',
        orderKind: 'infusion',
        prescriberId: doctorUser.id,
        status: 'signed',
        pharmacyStatus: 'dispensed',
        signedAt: new Date(),
      };
      salineOrder = await prisma.medicationOrder.create({
        data: { ...base, prescriptionNo: `RX-INF-${Date.now()}`, lineNo: 1, name: '0.9% Normal Saline' },
      });
      heparinOrder = await prisma.medicationOrder.create({
        data: { ...base, prescriptionNo: `RX-INF2-${Date.now()}`, lineNo: 1, name: 'Heparin infusion' },
      });
    });

    test('recordInfusionEvent records routine IV infusion start', async () => {
      const res = await recordInfusionEvent(
        hospitalId,
        ipdEncounter.id,
        primaryNurseUser.id,
        'nurse',
        {
          event: 'start',
          medicationOrderId: salineOrder.id,
          fluidName: '0.9% Normal Saline',
          rate: 100,
          rateUnit: 'ml/hr',
          site: 'Left forearm IV',
          identityMethod: 'scan',
          scannedValue: adultPatient.patientNo,
        },
      );

      expect(res.success).toBe(true);
      expect(res.status).toBe('in_progress');
      expect(res.rate).toBe('100 ml/hr');
    });

    test('recordInfusionEvent titrates rate and automatically records intake observation for infused volume', async () => {
      const res = await recordInfusionEvent(
        hospitalId,
        ipdEncounter.id,
        primaryNurseUser.id,
        'nurse',
        {
          event: 'rate_change',
          medicationOrderId: salineOrder.id,
          fluidName: '0.9% Normal Saline',
          rate: 125,
          rateUnit: 'ml/hr',
          volumeInfused: 250,
          site: 'Left forearm IV',
          recordIntake: true,
          reason: 'Hydration maintenance adjusted',
        },
      );

      expect(res.success).toBe(true);

      // Verify intake observation was created
      const autoIntake = await prisma.observation.findFirst({
        where: {
          hospitalId,
          encounterId: ipdEncounter.id,
          obsType: 'intake',
          subType: 'iv',
          valueNum: 250,
        },
      });
      expect(autoIntake).toBeDefined();
      expect(autoIntake?.note).toContain('0.9% Normal Saline');
    });

    test('high-alert infusion (hospital list, not the client) without a double check is refused', async () => {
      await expect(
        recordInfusionEvent(
          hospitalId,
          ipdEncounter.id,
          primaryNurseUser.id,
          'nurse',
          {
            event: 'start',
            medicationOrderId: heparinOrder.id,
            fluidName: 'Heparin',
            rate: 5,
            rateUnit: 'units/hr',
            site: 'Right Internal Jugular CVC',
            identityMethod: 'manual',
            identityConfirmed: true,
          },
        ),
      ).rejects.toMatchObject({
        code: 'SECOND_CHECK_REQUIRED',
      });
    });

    test('high-alert infusion with valid second-person token succeeds and records doubleCheckedBy', async () => {
      // Second nurse generates a 2-minute token for this nurse
      const token = generateSecondPersonToken(
        hospitalId,
        secondNurseUser.id,
        secondNurseUser.role,
        'double_check',
        primaryNurseUser.id,
      );

      const res = await recordInfusionEvent(
        hospitalId,
        ipdEncounter.id,
        primaryNurseUser.id,
        'nurse',
        {
          event: 'start',
          medicationOrderId: heparinOrder.id,
          fluidName: 'Heparin',
          rate: 5,
          rateUnit: 'units/hr',
          site: 'Right Internal Jugular CVC',
          confirmationToken: token,
          identityMethod: 'scan',
          scannedValue: adultPatient.patientNo,
        },
      );

      expect(res.success).toBe(true);
      expect(res.doubleCheckedBy).toBe(secondNurseUser.id);
    });

    test('getInfusions lists active running infusions and history', async () => {
      const list = await getInfusions(hospitalId, ipdEncounter.id);

      expect(list.totalEvents).toBeGreaterThanOrEqual(3);
      expect(list.activeInfusions.length).toBe(2);

      const heparin = list.activeInfusions.find((inf) => inf.medicationOrderId === heparinOrder.id);
      expect(heparin).toBeDefined();
      expect(heparin?.doubleCheckedBy).toBe(secondNurseUser.name);
    });

    test('infusion stop event stops running infusion and marks completed', async () => {
      const res = await recordInfusionEvent(
        hospitalId,
        ipdEncounter.id,
        primaryNurseUser.id,
        'nurse',
        {
          event: 'stop',
          medicationOrderId: heparinOrder.id,
          fluidName: 'Heparin',
          rate: 0,
          rateUnit: 'units/hr',
          site: 'Right Internal Jugular CVC',
          reason: 'aPTT in target; infusion stopped',
        },
      );

      expect(res.success).toBe(true);
      expect(res.status).toBe('completed');

      const list = await getInfusions(hospitalId, ipdEncounter.id);
      const heparin = list.activeInfusions.find((inf) => inf.medicationOrderId === heparinOrder.id);
      expect(heparin).toBeUndefined(); // stopped, no longer in active list
    });
  });
});
