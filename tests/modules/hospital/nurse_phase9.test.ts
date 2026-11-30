import bcrypt from 'bcrypt';
import { prisma } from '../../../src/db/prisma';
import { getNurseDashboard } from '../../../src/modules/hospital/nurse/dashboard/dashboard.service';
import { getNurseRealtimeUpdates } from '../../../src/modules/hospital/nurse/updates/updates.service';
import {
  generateWardCensusPdf,
  generateMarSheetPdf,
  generateHandoverSummaryPdf,
  generateBelongingsAndBodyHandoverPdf,
} from '../../../src/modules/hospital/nurse/reports/reports.service';
import {
  recordDowntimeBatch,
  getDowntimeReconciliationLog,
} from '../../../src/modules/hospital/nurse/downtime/downtime.service';
import {
  runNurseMarScheduleGenerator,
  runNurseOverdueTasksChecker,
  runNurseCrashCartReminder,
} from '../../../src/jobs/hospital/nurseScheduledJobs';

describe('Nurse Portal Phase 9: Dashboard, Updates, Reports/PDF, Downtime & Jobs', () => {
  let hospitalId: string;
  let testNurse: any;
  let testDoctor: any;
  let testWard: any;
  let testBed: any;
  let testPatient: any;
  let testEncounter: any;
  let testHandover: any;

  beforeAll(async () => {
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    const hashedPassword = await bcrypt.hash('Password123!', 10);
    const futureExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    // 1. Staff users
    testNurse = await prisma.user.create({
      data: {
        hospitalId,
        email: `nurse.p9.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Nurse Rekha P9',
        passwordHash: hashedPassword,
        status: 'active',
        role: 'nurse',
        profile: {
          clinical: {
            registration_no: `NUR-P9-${Date.now()}`,
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    testDoctor = await prisma.user.create({
      data: {
        hospitalId,
        email: `dr.p9.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Dr. Suresh P9',
        passwordHash: hashedPassword,
        status: 'active',
        role: 'doctor',
      },
    });

    // 2. Ward and Bed
    testWard = await prisma.location.create({
      data: {
        hospitalId,
        code: `WARD-P9-${Date.now()}`,
        name: 'Phase 9 General Ward',
        locationType: 'ward',
        status: 'active',
      },
    });

    // Locations are ward → room → bed
    const testRoom = await prisma.location.create({
      data: { hospitalId, parentId: testWard.id, code: `RM-P9-${Date.now()}`, name: 'P9 Room 1', locationType: 'room', status: 'active' },
    });
    testBed = await prisma.location.create({
      data: {
        hospitalId,
        parentId: testRoom.id,
        code: `BED-P9-${Date.now()}`,
        name: 'P9 Bed 101',
        locationType: 'bed',
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    // 3. Patient & Encounter
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P9-${Date.now().toString().slice(-8)}`,
        title: 'Mr',
        fullName: 'Phase Nine Test Patient',
        gender: 'male',
        dob: new Date('1990-05-15'),
        mobile: '9888877777',
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterNo: `E9-${Date.now().toString().slice(-8)}`,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: testBed.id,
        admittedAt: new Date(),
      },
    });

    // Create active allergy
    await prisma.allergy.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        category: 'drug',
        substance: 'Penicillin',
        source: 'documented',
        status: 'active',
      },
    });

    // Create an active prescription & administration
    const medOrder = await prisma.medicationOrder.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        prescriptionNo: `RX-P9-${Date.now()}`,
        context: 'ipd',
        lineNo: 1,
        formPrefix: 'Inj',
        name: 'Paracetamol IV',
        dose: '1000',
        doseUnit: 'mg',
        route: 'IV',
        frequencyCode: 'TDS',
        orderKind: 'scheduled',
        status: 'signed',
        prescriberId: testDoctor.id,
      },
    });

    await prisma.medicationAdministration.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        medicationOrderId: medOrder.id,
        kind: 'scheduled',
        status: 'due',
        dueAt: new Date(Date.now() + 15 * 60 * 1000), // Due in 15 mins
        doseGiven: '1000 mg',
        route: 'IV',
      },
    });

    // Create a Handover
    testHandover = await prisma.handover.create({
      data: {
        hospitalId,
        scope: 'nurse_shift',
        fromUserId: testNurse.id,
        toUserId: testNurse.id,
        shiftName: 'Day Shift',
        shiftDate: new Date(),
        content: {
          patients: [
            {
              patientId: testPatient.id,
              patientName: testPatient.fullName,
              patientNo: testPatient.patientNo,
              bedName: testBed.name,
              situation: 'Post-op Day 1, hemodynamically stable',
              background: 'Admitted for routine appendectomy',
              assessment: 'Vitals stable, NEWS2 score 0',
              recommendation: 'Continue IV Paracetamol TDS',
            },
          ],
        },
      },
    });

    // Create belongings note
    await prisma.clinicalNote.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        noteType: 'belongings',
        freeText: 'Personal items handed over to next of kin',
        content: {
          items: [
            { item: 'Gold ring', qty: 1, remarks: 'Intact' },
            { item: 'Mobile phone', qty: 1, remarks: 'Working' },
          ],
          receiverName: 'Spouse',
          witnessNurse1: 'Nurse Rekha',
        },
        authorId: testNurse.id,
        authorRole: 'nurse',
        status: 'signed',
      },
    });
  });

  afterAll(async () => {
    // Cleanup specific entities created in this test suite
    if (testEncounter?.id) {
      await prisma.medicationAdministration.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.observation.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.task.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.alert.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.clinicalNote.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.medicationOrder.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.encounter.deleteMany({ where: { id: testEncounter.id } });
    }
    if (testHandover?.id) {
      await prisma.handover.deleteMany({ where: { id: testHandover.id } });
    }
    if (testPatient?.id) {
      await prisma.allergy.deleteMany({ where: { patientId: testPatient.id } });
      await prisma.patient.deleteMany({ where: { id: testPatient.id } });
    }
    await prisma.alert.deleteMany({ where: { alertType: 'crash_cart_inspection_due' } });
    if (testBed?.id) {
      await prisma.location.deleteMany({ where: { id: testBed.id } });
    }
    if (testWard?.id) {
      await prisma.nurseAssignment.deleteMany({ where: { wardId: testWard.id } });
      await prisma.location.deleteMany({ where: { parentId: testWard.id, locationType: 'room' } });
      await prisma.location.deleteMany({ where: { id: testWard.id } });
    }
    await prisma.location.deleteMany({ where: { hospitalId, name: 'Main ICU Ward' } });
    if (testNurse?.id || testDoctor?.id) {
      const ids = [testNurse?.id, testDoctor?.id].filter(Boolean);
      await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
      await prisma.nurseAssignment.deleteMany({ where: { nurseUserId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: [testNurse?.id, testDoctor?.id].filter(Boolean) } } });
    }
  });

  describe('1. Nurse Unit Dashboard Metrics', () => {
    it('should aggregate ward occupancy, due doses, and pending tasks correctly', async () => {
      // Dashboard, updates and back-entry are scoped to the viewing nurse's patients
      await prisma.nurseAssignment.create({
        data: {
          hospitalId,
          wardId: testWard.id,
          nurseUserId: testNurse.id,
          bedIds: [testBed.id],
          shiftDate: new Date(),
          shiftName: 'Morning',
          validFrom: new Date(Date.now() - 3600 * 1000),
          validTo: new Date(Date.now() + 8 * 3600 * 1000),
          assignmentType: 'primary',
          assignedBy: testNurse.id,
        },
      });
      const dashboard = await getNurseDashboard(hospitalId, testWard.id, testNurse.id);

      expect(dashboard).toBeDefined();
      expect(dashboard.occupancy.totalBeds).toBeGreaterThanOrEqual(1);
      expect(dashboard.occupancy.occupiedBeds).toBeGreaterThanOrEqual(1);
      expect(dashboard.activePatientsCount).toBeGreaterThanOrEqual(1);
      expect(dashboard.dueMedicationsNextHourCount).toBeGreaterThanOrEqual(1);
      expect(dashboard.dueMedicationsNextHour[0].patientNo).toBe(testPatient.patientNo);
    });
  });

  describe('2. Real-Time Polling Updates', () => {
    it('should fetch new alerts, upcoming doses, and tasks since timestamp', async () => {
      // Create a test alert
      await prisma.alert.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          alertType: 'vital_abnormal',
          level: 2,
          message: 'PEWS Score exceeded critical threshold',
          status: 'open',
        },
      });

      const updates = await getNurseRealtimeUpdates(hospitalId, new Date(Date.now() - 60 * 1000), testNurse.id);

      expect(updates).toBeDefined();
      expect(updates.alerts.length).toBeGreaterThanOrEqual(1);
      expect(updates.alerts.some((a) => a.alertType === 'vital_abnormal')).toBe(true);
      expect(updates.dosesDueCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('3. Reports & PDF Generation', () => {
    it('should generate Ward Census PDF report starting with valid PDF header', async () => {
      const pdfBuffer = await generateWardCensusPdf(hospitalId, testWard.id);

      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(500);
      expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
    });

    it('should generate Inpatient 24h MAR sheet PDF', async () => {
      const pdfBuffer = await generateMarSheetPdf(hospitalId, testEncounter.id);

      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(500);
      expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
    });

    it('should generate SBAR Shift Handover Summary PDF', async () => {
      const pdfBuffer = await generateHandoverSummaryPdf(hospitalId, testHandover.id);

      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(500);
      expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
    });

    it('should generate Personal Belongings Release Receipt PDF', async () => {
      const pdfBuffer = await generateBelongingsAndBodyHandoverPdf(hospitalId, testEncounter.id, 'belongings');

      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(500);
      expect(pdfBuffer.toString('utf-8', 0, 5)).toBe('%PDF-');
    });
  });

  describe('4. Offline Downtime Back-Entry & Reconciliation', () => {
    it('should record batch downtime entries with downtimeEntry=true flag', async () => {
      const backdatedTime = new Date(Date.now() - 2 * 3600 * 1000).toISOString();

      // Back-entry needs nurse access to the patient (assignment from test 1) and goes through the normal dose path
      const order = await prisma.medicationOrder.findFirstOrThrow({ where: { hospitalId, encounterId: testEncounter.id } });
      await prisma.medicationOrder.update({ where: { id: order.id }, data: { pharmacyStatus: 'dispensed' } });
      const dose = await prisma.medicationAdministration.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          medicationOrderId: order.id,
          kind: 'scheduled',
          status: 'due',
          dueAt: new Date(backdatedTime),
        },
      });

      const result = await recordDowntimeBatch(hospitalId, testNurse.id, 'nurse', {
        encounterId: testEncounter.id,
        downtimeReason: 'Emergency maintenance shutdown',
        observations: [
          {
            obsType: 'pulse',
            valueNum: 78,
            unit: 'bpm',
            note: 'Regular pulse noted on paper flow sheet',
            recordedAt: backdatedTime,
          },
          {
            obsType: 'spo2',
            valueNum: 98,
            unit: '%',
            recordedAt: backdatedTime,
          },
        ],
        clinicalNotes: [
          {
            noteType: 'nursing_note',
            freeText: 'Patient resting comfortably. Vitals charted on downtime paper chart.',
            content: { shift: 'Afternoon' },
            recordedAt: backdatedTime,
          },
        ],
        medications: [
          {
            administrationId: dose.id,
            status: 'given',
            doseGiven: '1000',
            doseUnit: 'mg',
            route: 'IV',
            batchNo: 'B-DOWNTIME-101',
            givenAt: backdatedTime,
          },
        ],
      });

      expect(result.results[0].items.filter((i) => !i.ok)).toEqual([]);
      expect(result.success).toBe(true);
      expect(result.recorded).toBe(4);
      expect(result.rejected).toBe(0);
      const items = result.results[0].items;

      // Verify records in DB
      const obsItem = items.find((i) => i.kind === 'observation')!;
      const obs = await prisma.observation.findFirstOrThrow({ where: { id: BigInt((obsItem.id as string[])[0]) } });
      expect(obs.downtimeEntry).toBe(true);

      const noteItem = items.find((i) => i.kind === 'clinical_note')!;
      const note = await prisma.clinicalNote.findUniqueOrThrow({ where: { id: noteItem.id as string } });
      expect(note.downtimeEntry).toBe(true);

      const med = await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: dose.id } });
      expect(med.downtimeEntry).toBe(true);
      expect(med.status).toBe('given');
    });

    it('should retrieve downtime reconciliation audit log', async () => {
      const log = await getDowntimeReconciliationLog(hospitalId, testEncounter.id);

      expect(log).toBeDefined();
      expect(log.totalDowntimeObservations).toBeGreaterThanOrEqual(2);
      expect(log.totalDowntimeNotes).toBeGreaterThanOrEqual(1);
      expect(log.totalDowntimeMedications).toBeGreaterThanOrEqual(1);
    });
  });

  describe('5. Scheduled Background Jobs', () => {
    it('should run MAR Schedule Generator job without error', async () => {
      const res = await runNurseMarScheduleGenerator(hospitalId);
      expect(res).toBeDefined();
      expect(res.encountersProcessed).toBeGreaterThanOrEqual(1);
    }, 120000); // shared test hospital: other suites leave admitted encounters for the job to walk

    it('should run Overdue Nursing Tasks Checker: alert raised, carriedOverCount untouched', async () => {
      // Create overdue task
      const pastDue = new Date(Date.now() - 2 * 3600 * 1000);
      const task = await prisma.task.create({
        data: {
          hospitalId,
          taskNo: `TASK-${Date.now()}`,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          title: 'Administer stat IV dose',
          taskType: 'nursing',
          status: 'pending',
          priority: 'urgent',
          dueAt: pastDue,
        },
      });

      const res = await runNurseOverdueTasksChecker();
      expect(res.overdueTasksChecked).toBeGreaterThanOrEqual(1);

      const updated = await prisma.task.findUniqueOrThrow({ where: { id: task.id } });
      expect(updated.carriedOverCount).toBe(0);
      const alerts = await prisma.alert.findMany({ where: { hospitalId, alertType: 'task_overdue', sourceId: task.id } });
      expect(alerts).toHaveLength(1);
    });

    it('should run Crash Cart Reminder job and create reminder alert when missing', async () => {
      // Create an ICU ward that has no inspection today
      // Crash-cart locations are matched by exact code; use a default code this hospital does not have yet
      const taken = new Set((await prisma.location.findMany({ where: { hospitalId, locationType: 'ward' }, select: { code: true } })).map((l) => l.code.toUpperCase()));
      const code = ['ICU', 'MICU', 'SICU', 'CCU', 'PICU', 'NICU', 'ER', 'ED', 'OT', 'EMERGENCY'].find((c) => !taken.has(c));
      if (!code) return;
      const icuWard = await prisma.location.create({
        data: {
          hospitalId,
          code,
          name: 'Main ICU Ward',
          locationType: 'ward',
          status: 'active',
        },
      });

      const res = await runNurseCrashCartReminder();
      expect(res.locationsChecked).toBeGreaterThanOrEqual(1);
      expect(res.remindersGenerated).toBeGreaterThanOrEqual(1);

      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          alertType: 'crash_cart_inspection_due',
          sourceId: icuWard.id,
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(1);
    });
  });
});
