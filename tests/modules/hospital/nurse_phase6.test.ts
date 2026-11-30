import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { prisma } from '../../../src/db/prisma';
import { env } from '../../../src/config/env';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import {
  getEmergencyBoard,
  recordTriageAssessment,
  recordCodeBlueEvent,
  getCodeBlueEvent,
  recordCrashCartInspection,
  getCrashCartInspections,
} from '../../../src/modules/hospital/nurse/emergency/emergency.service';

describe('Nurse Portal Phase 6: Emergency, Triage, Code Blue & Crash Cart', () => {
  let hospitalId: string;
  let testBranch: any;
  let emergencyDept: any;
  let triageNurse: any;
  let secondNurse: any;
  let emergencyDoctor: any;
  let testPatientA: any;
  let testPatientB: any;
  let testPatientC: any;
  let encounterA: any;
  let encounterB: any;
  let encounterC: any;
  let cubicleBed: any;

  beforeAll(async () => {
    // 1. Hospital Tenant Setup
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Branch & Emergency Department
    cubicleBed = await prisma.location.create({
      data: {
        hospitalId,
        name: 'ER Resus Bed 01',
        code: `BED-ER-${Date.now().toString().slice(-6)}`,
        locationType: 'bed',
        bedStatus: 'available',
        status: 'active',
      },
    });

    emergencyDept = await prisma.department.findFirst({
      where: { hospitalId, status: 'active' },
    });

    if (!emergencyDept) {
      emergencyDept = await prisma.department.create({
        data: {
          hospitalId,
          name: 'Emergency & Trauma Department',
          code: `ER-${Date.now().toString().slice(-4)}`,
          deptType: 'clinical',
          status: 'active',
        },
      });
    }

    // 3. Nurse & Doctor Users with statutory registration
    const hashedPassword = await bcrypt.hash('Password123!', 10);
    const futureExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    triageNurse = await prisma.user.create({
      data: {
        hospitalId,
        email: `er.nurse.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Nurse Priya Sharma',
        role: 'nurse',
        passwordHash: hashedPassword,
        profile: {
          clinical: {
            registration_no: 'RN-ER-88219',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    secondNurse = await prisma.user.create({
      data: {
        hospitalId,
        email: `second.nurse.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Nurse John Doe',
        role: 'nurse',
        passwordHash: hashedPassword,
        profile: {
          clinical: {
            registration_no: 'RN-ER-99321',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    emergencyDoctor = await prisma.user.create({
      data: {
        hospitalId,
        email: `er.doc.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Dr. Siddharth Rao',
        role: 'doctor',
        passwordHash: hashedPassword,
      },
    });

    // 4. Patients
    testPatientA = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PA-ER-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Amit Verma',
        gender: 'male',
        dob: new Date('1988-06-15'),
        mobile: '9876543210',
      },
    });

    testPatientB = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PB-ER-${Date.now().toString().slice(-6)}`,
        title: 'Ms',
        fullName: 'Meena Patel',
        gender: 'female',
        dob: new Date('1994-09-20'),
        mobile: '9876543211',
      },
    });

    testPatientC = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PC-ER-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Rajesh Nair',
        gender: 'male',
        dob: new Date('1972-03-12'),
        mobile: '9876543212',
      },
    });

    // 5. Emergency Encounters
    // Encounter A: Untriaged, arrived 30 mins ago
    encounterA = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatientA.id,
        encounterType: 'emergency',
        encounterNo: `ENC-ERA-${Date.now().toString().slice(-6)}`,
        departmentId: emergencyDept.id,
        status: 'open',
        queueStatus: 'arrived',
        arrivedAt: new Date(Date.now() - 30 * 60 * 1000),
      },
    });

    // Encounter B: Pre-registered, arrived 45 mins ago
    encounterB = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatientB.id,
        encounterType: 'emergency',
        encounterNo: `ENC-ERB-${Date.now().toString().slice(-6)}`,
        departmentId: emergencyDept.id,
        status: 'open',
        queueStatus: 'arrived',
        arrivedAt: new Date(Date.now() - 45 * 60 * 1000),
      },
    });

    // Encounter C: Critical resus patient, arrived 10 mins ago, in resus bed
    encounterC = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatientC.id,
        encounterType: 'emergency',
        encounterNo: `ENC-ERC-${Date.now().toString().slice(-6)}`,
        departmentId: emergencyDept.id,
        currentBedId: cubicleBed.id,
        doctorUserId: emergencyDoctor.id,
        status: 'open',
        queueStatus: 'arrived',
        arrivedAt: new Date(Date.now() - 10 * 60 * 1000),
      },
    });
  });

  afterAll(async () => {
    // Cleanup created data
    // Only this suite's rows: the shared test hospital also holds other suites' data
    const encIds = [encounterA?.id, encounterB?.id, encounterC?.id].filter(Boolean);
    await prisma.complianceRecord.deleteMany({ where: { hospitalId, checklistCode: 'CRASH_CART_DAILY' } });
    await prisma.alert.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.observation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.clinicalNote.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.medicationAdministration.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.encounter.deleteMany({ where: { id: { in: [encounterA?.id, encounterB?.id, encounterC?.id].filter(Boolean) } } });
    await prisma.patient.deleteMany({ where: { id: { in: [testPatientA?.id, testPatientB?.id, testPatientC?.id].filter(Boolean) } } });
    const userIds = [triageNurse?.id, secondNurse?.id, emergencyDoctor?.id].filter(Boolean);
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    if (cubicleBed?.id) {
      await prisma.location.deleteMany({ where: { id: cubicleBed.id } });
    }
  });

  describe('1. Live Emergency Waiting Board', () => {
    test('getEmergencyBoard returns active emergency encounters with calculated wait times', async () => {
      const board = await getEmergencyBoard(hospitalId);
      expect(board).toBeDefined();
      expect(board.length).toBeGreaterThanOrEqual(3);

      const encA = board.find((e) => e.encounterId === encounterA.id);
      expect(encA).toBeDefined();
      expect(encA?.patient.fullName).toBe('Amit Verma');
      expect(encA?.waitTimeMinutes).toBeGreaterThanOrEqual(29);
      expect(encA?.triageRank).toBe(0); // untriaged is highest triage attention
    });
  });

  describe('2. Emergency Triage Assessment', () => {
    test('recordTriageAssessment records yellow acuity assessment with initial vitals', async () => {
      const result = await recordTriageAssessment(
        hospitalId,
        encounterB.id,
        triageNurse.id,
        'nurse',
        {
          category: 'yellow',
          chiefComplaint: 'Acute right lower quadrant abdominal pain with fever',
          painScore: 7,
          avpu: 'alert',
          gcs: 15,
          mobility: 'walking',
          vitals: {
            temp: 100.8,
            pulse: 98,
            bpSys: 124,
            bpDia: 82,
            rr: 20,
            spo2: 99,
          },
        },
      );

      expect(result.success).toBe(true);
      expect(result.triageNoteId).toBeDefined();
      expect(result.encounter.triageLevel).toBe('yellow');
      expect(result.encounter.priority).toBe('urgent');
      expect(result.encounter.queueStatus).toBe('waiting');

      // Verify clinical note created
      const note = await prisma.clinicalNote.findUnique({
        where: { id: result.triageNoteId },
      });
      expect(note).toBeDefined();
      expect(note?.noteType).toBe('triage');
      expect((note?.content as any)?.category).toBe('yellow');

      // Verify vitals stored in observations table
      const obs = await prisma.observation.findMany({
        where: { hospitalId, encounterId: encounterB.id },
      });
      expect(obs.length).toBeGreaterThanOrEqual(6);
      const pulseObs = obs.find((o) => o.obsType === 'pulse');
      expect(pulseObs).toBeDefined();
      expect(Number(pulseObs?.valueNum)).toBe(98);
    });

    test('recordTriageAssessment records red triage and triggers Level 2 emergency clinical alert', async () => {
      const result = await recordTriageAssessment(
        hospitalId,
        encounterC.id,
        triageNurse.id,
        'nurse',
        {
          category: 'red',
          chiefComplaint: 'Unresponsive polytrauma victim, severe respiratory distress',
          avpu: 'unresponsive',
          gcs: 5,
          mobility: 'immobile',
          vitals: {
            pulse: 142,
            bpSys: 78,
            bpDia: 44,
            rr: 34,
            spo2: 82,
          },
        },
      );

      expect(result.success).toBe(true);
      expect(result.encounter.triageLevel).toBe('red');
      expect(result.encounter.priority).toBe('stat');

      // Red triage: level 3 alert to the duty doctor
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          encounterId: encounterC.id,
          alertType: 'emergency_red_triage',
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(3);
      expect(alert?.message).toContain('TRIAGE RED');
    });

    test('recordTriageAssessment for MLC case assigns MLC number and triggers compliance alert', async () => {
      const result = await recordTriageAssessment(
        hospitalId,
        encounterA.id,
        triageNurse.id,
        'nurse',
        {
          category: 'orange',
          chiefComplaint: 'Assault with sharp weapon injury to left forearm',
          painScore: 8,
          mlc: true,
          mlcDetails: {
            policeStation: 'Central Police Station',
            officerName: 'SI R. Kumar',
            badgeNo: 'CPS-4421',
            incidentLocation: 'Sector 4 Market',
          },
        },
      );

      expect(result.success).toBe(true);
      expect(result.encounter.mlc).toBe(true);
      expect(result.encounter.mlcNo).toBeDefined();
      expect(result.encounter.mlcNo).toContain('MLC-');

      // Verify MLC alert created
      const mlcAlert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          encounterId: encounterA.id,
          alertType: 'mlc_case_registered',
        },
      });
      expect(mlcAlert).toBeDefined();
      expect(mlcAlert?.level).toBe(2);
      expect(mlcAlert?.toRoleCode).toBe('manager_on_duty');
    });

    test('getEmergencyBoard sorts red acuity patient ahead of yellow patient', async () => {
      const board = await getEmergencyBoard(hospitalId);
      expect(board.length).toBeGreaterThanOrEqual(3);

      const redIndex = board.findIndex((e) => e.encounterId === encounterC.id);
      const orangeIndex = board.findIndex((e) => e.encounterId === encounterA.id);
      const yellowIndex = board.findIndex((e) => e.encounterId === encounterB.id);

      // Red (rank 1) < Orange (rank 2) < Yellow (rank 3)
      expect(redIndex).toBeLessThan(orangeIndex);
      expect(orangeIndex).toBeLessThan(yellowIndex);
    });
  });

  describe('3. Resuscitation & Code Blue Documentation', () => {
    test('recordCodeBlueEvent documents CPR cycles, defibrillation shocks and STAT medications', async () => {
      const now = new Date();
      const t0 = new Date(now.getTime() - 8 * 60 * 1000).toISOString();
      const t1 = new Date(now.getTime() - 6 * 60 * 1000).toISOString();
      const t2 = new Date(now.getTime() - 4 * 60 * 1000).toISOString();
      const t3 = new Date(now.getTime() - 1 * 60 * 1000).toISOString();

      const result = await recordCodeBlueEvent(
        hospitalId,
        encounterC.id,
        triageNurse.id,
        'nurse',
        {
          eventAt: t0,
          teamLeaderId: emergencyDoctor.id,
          airwayNurseId: secondNurse.id,
          compressorId: triageNurse.id,
          initialRhythm: 'VF',
          cprCycles: [
            {
              cycleNumber: 1,
              startedAt: t0,
              endedAt: t1,
              rhythm: 'VF',
              compressionRate: 110,
              roscChecked: true,
              roscPresent: false,
            },
            {
              cycleNumber: 2,
              startedAt: t1,
              endedAt: t2,
              rhythm: 'VF',
              compressionRate: 114,
              roscChecked: true,
              roscPresent: false,
            },
            {
              cycleNumber: 3,
              startedAt: t2,
              endedAt: t3,
              rhythm: 'ROSC',
              compressionRate: 110,
              roscChecked: true,
              roscPresent: true,
            },
          ],
          defibrillations: [
            {
              shockNumber: 1,
              shockAt: t0,
              energyJoules: 200,
              rhythmPostShock: 'VF',
            },
            {
              shockNumber: 2,
              shockAt: t1,
              energyJoules: 200,
              rhythmPostShock: 'Fine VF',
            },
          ],
          medications: [
            {
              drug: 'Adrenaline (Epinephrine)',
              dose: '1mg (1:10000)',
              route: 'IV',
              givenAt: t0,
              givenBy: triageNurse.id,
            },
            {
              drug: 'Amiodarone',
              dose: '300mg',
              route: 'IV Bolus',
              givenAt: t1,
              givenBy: secondNurse.id,
            },
            {
              drug: 'Adrenaline (Epinephrine)',
              dose: '1mg (1:10000)',
              route: 'IV',
              givenAt: t2, // 4 mins later (within Q3-5min guideline)
              givenBy: triageNurse.id,
            },
          ],
          airway: {
            method: 'ET_tube',
            etTubeSize: '7.5',
            etDepthCm: 22,
            confirmedByEtCO2: true,
          },
          outcome: 'ROSC_achieved',
          notes: 'ROSC achieved after 3 cycles and 2 shocks. Carotid pulse palpable, BP 90/60.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.resuscitationNoteId).toBeDefined();
      expect(result.outcome).toBe('ROSC_achieved');
      expect(result.adrenalineTimer.intervalWarnings.length).toBe(0); // 4 mins apart, no warning

      // Verify STAT medication administrations were auto-created
      const statAdmins = await prisma.medicationAdministration.findMany({
        where: {
          hospitalId,
          encounterId: encounterC.id,
          kind: 'stat',
        },
      });
      expect(statAdmins.length).toBe(3);
      const adrenalineDoses = statAdmins.filter((a) => a.reason?.includes('Adrenaline'));
      expect(adrenalineDoses.length).toBe(2);

      // Verify ROSC alert created for ICU transfer
      const roscAlert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          encounterId: encounterC.id,
          alertType: 'code_blue_rosc',
        },
      });
      expect(roscAlert).toBeDefined();
    });

    test('getCodeBlueEvent retrieves complete resuscitation record and timers', async () => {
      const codeBlueData = await getCodeBlueEvent(hospitalId, encounterC.id);
      expect(codeBlueData).toBeDefined();
      expect(codeBlueData?.resuscitationNote).toBeDefined();
      expect((codeBlueData?.resuscitationNote.content as any)?.initialRhythm).toBe('VF');
      expect(codeBlueData?.recordedStatAdministrations.length).toBe(3);
    });

    test('recordCodeBlueEvent warns if Adrenaline dose given too early (<3 mins)', async () => {
      const now = new Date();
      const t0 = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
      const t1 = new Date(now.getTime() - 4 * 60 * 1000).toISOString(); // only 1 min apart!

      const result = await recordCodeBlueEvent(
        hospitalId,
        encounterA.id,
        triageNurse.id,
        'nurse',
        {
          eventAt: t0,
          initialRhythm: 'Asystole',
          medications: [
            {
              drug: 'Adrenaline',
              dose: '1mg',
              route: 'IV',
              givenAt: t0,
            },
            {
              drug: 'Adrenaline',
              dose: '1mg',
              route: 'IV',
              givenAt: t1,
            },
          ],
          outcome: 'ongoing',
        },
      );

      expect(result.success).toBe(true);
      expect(result.adrenalineTimer.intervalWarnings.length).toBeGreaterThan(0);
      expect(result.adrenalineTimer.intervalWarnings[0]).toContain('Q3-5 mins');
    });

    test('recordCodeBlueEvent on declared_dead leaves the death record to the doctor and alerts them', async () => {
      const outcomeTime = new Date().toISOString();
      const result = await recordCodeBlueEvent(
        hospitalId,
        encounterA.id,
        triageNurse.id,
        'nurse',
        {
          initialRhythm: 'Asystole',
          outcome: 'declared_dead',
          outcomeAt: outcomeTime,
          notes: 'Resuscitation terminated after 25 mins of refractory asystole.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.outcome).toBe('declared_dead');

      // A nurse never declares death: the encounter stays open until the doctor's death transaction
      const enc = await prisma.encounter.findUnique({
        where: { id: encounterA.id },
      });
      expect(enc?.status).not.toBe('closed');
      expect(enc?.expiredAt).toBeNull();

      const alert = await prisma.alert.findFirst({
        where: { hospitalId, encounterId: encounterA.id, alertType: 'death_declaration_pending' },
      });
      expect(alert?.level).toBe(3);
      expect(alert?.status).toBe('open');
    });
  });

  describe('4. Daily Crash Cart Inspection & Tamper Seal Verification', () => {
    test('recordCrashCartInspection passes routine daily check without seal break', async () => {
      const result = await recordCrashCartInspection(
        hospitalId,
        triageNurse.id,
        'nurse',
        {
          area: 'Emergency Resuscitation Bay',
          cartIdentifier: 'CRASH-CART-ER-01',
          tamperTagNo: 'SEAL-2026-9912',
          sealIntact: true,
          defibrillatorStatus: 'pass',
          defibrillatorBatteryPercent: 100,
          oxygenCylinderPsi: 1800,
          suctionWorking: true,
          airwayBoxChecked: true,
          emergencyDrugsChecked: true,
          narcoticsVerified: false,
        },
      );

      expect(result.success).toBe(true);
      expect(result.inspection).toBeDefined();
      expect(result.inspection.result).toBe('passed');
      expect(Number(result.inspection.scorePercent)).toBe(100);
      expect(result.inspection.checklistCode).toBe('CRASH_CART_DAILY');
    });

    test('recordCrashCartInspection rejects broken seal / narcotics check if second nurse token is missing', async () => {
      await expect(
        recordCrashCartInspection(
          hospitalId,
          triageNurse.id,
          'nurse',
          {
            area: 'Emergency Resuscitation Bay',
            cartIdentifier: 'CRASH-CART-ER-01',
            tamperTagNo: 'SEAL-NEW-1002',
            sealIntact: false, // seal was broken / opened during code blue!
            previousTagNo: 'SEAL-2026-9912',
            defibrillatorStatus: 'pass',
            oxygenCylinderPsi: 1500,
            suctionWorking: true,
            airwayBoxChecked: true,
            emergencyDrugsChecked: true,
            narcoticsVerified: true,
          },
        ),
      ).rejects.toThrow('Dual-nurse verification token is required');
    });

    test('recordCrashCartInspection accepts broken seal with valid second nurse confirmation token', async () => {
      // Generate confirmation token from second nurse
      const confirmToken = generateSecondPersonToken(
        hospitalId,
        secondNurse.id,
        'nurse',
        'crash_cart_seal_witness',
      );

      const result = await recordCrashCartInspection(
        hospitalId,
        triageNurse.id,
        'nurse',
        {
          area: 'Emergency Resuscitation Bay',
          cartIdentifier: 'CRASH-CART-ER-01',
          tamperTagNo: 'SEAL-NEW-1002',
          sealIntact: false,
          previousTagNo: 'SEAL-2026-9912',
          defibrillatorStatus: 'pass',
          defibrillatorBatteryPercent: 95,
          oxygenCylinderPsi: 1600,
          suctionWorking: true,
          airwayBoxChecked: true,
          emergencyDrugsChecked: true,
          narcoticsVerified: true,
          secondNurseConfirmationToken: confirmToken,
          checklistNotes: 'Seal replaced following Code Blue resus. Complete narcotic count reconciled.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.witnessNurseId).toBe(secondNurse.id);
      expect(result.inspection.result).toBe('passed');
    });

    test('recordCrashCartInspection records failed result and triggers Level 2 alert on defibrillator failure', async () => {
      const result = await recordCrashCartInspection(
        hospitalId,
        triageNurse.id,
        'nurse',
        {
          area: 'Emergency Minor OT',
          cartIdentifier: 'CRASH-CART-MOT-02',
          tamperTagNo: 'SEAL-MOT-771',
          sealIntact: true,
          defibrillatorStatus: 'fail', // Defibrillator failed self test!
          oxygenCylinderPsi: 1200,
          suctionWorking: true,
          airwayBoxChecked: true,
          emergencyDrugsChecked: true,
        },
      );

      expect(result.success).toBe(true);
      expect(result.inspection.result).toBe('failed');

      // Red triage: level 3 alert to the duty doctor for biomedical team
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          alertType: 'crash_cart_deficiency',
          sourceId: result.inspection.id,
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(2);
      expect(alert?.message).toContain('CRASH CART FAILED INSPECTION');
    });

    test('getCrashCartInspections lists recent inspections for auditing', async () => {
      const inspections = await getCrashCartInspections(hospitalId);
      expect(inspections.length).toBeGreaterThanOrEqual(3);
      expect(inspections[0].checklistCode).toBe('CRASH_CART_DAILY');
    });
  });
});
