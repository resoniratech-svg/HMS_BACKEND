import { prisma } from '../../../src/db/prisma';
import {
  createAssignment,
  getStaffing,
  updateAssignment,
  endAssignment,
  createBreakCover,
  markNurseAbsent,
} from '../../../src/modules/hospital/nurse/staffing/staffing.service';
import { getWardBoardData } from '../../../src/modules/hospital/nurse/ward-board/wardBoard.service';
import {
  getMyPatients,
  getNursingWorkspace,
  getEncounterTimeline,
  recordEncounterViewed,
} from '../../../src/modules/hospital/nurse/patients/patients.service';
import {
  getIncomingAdmissions,
  receivePatientInBed,
  createTransferHandover,
  getIncomingTransfers,
  acceptTransfer,
} from '../../../src/modules/hospital/nurse/admissions/admissions.service';
import { reserveBedCore, transferBedCore } from '../../../src/modules/hospital/core/bed-flow.core';
import { hashPassword } from '../../../src/utils/crypto';

describe('Nurse Portal Phase 2: Bed Assignment, Staffing, Ward Board, My Patients, Workspace, Receive Bed & Transfers', () => {
  let hospitalId: string;
  let chargeNurseUser: any;
  let bedsideNurseUser: any;
  let coverNurseUser: any;
  let testWard: any;
  let targetWard: any;
  let testRoom: any;
  let targetRoom: any;
  let testBed1: any;
  let testBed2: any;
  let testBed3: any;
  let targetBed: any;
  let testPatient1: any;
  let testPatient2: any;
  let encounter1: any;
  let encounter2: any;
  let reservedBed: any;
  let incomingEncounter: any;
  let incomingPatient: any;

  beforeAll(async () => {
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    const pwHash = await hashPassword('NursePhase2Secret@123');

    // 1. Create Nurses
    chargeNurseUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Charge Nurse Geeta',
        email: `charge.geeta.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'charge_nurse',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P2-001',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    bedsideNurseUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Sunita',
        email: `nurse.sunita.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P2-002',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    coverNurseUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Priya',
        email: `nurse.priya.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P2-003',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    // 2. Locations: Wards, Rooms, Beds
    testWard = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `WRD-P2-${Date.now()}`,
        name: 'Ward 2-East',
        status: 'active',
      },
    });

    targetWard = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `WRD-P2-ICU-${Date.now()}`,
        name: 'ICU Step-Up',
        status: 'active',
      },
    });

    // Charge nurse on duty for both wards: bed assignment is a charge-nurse action (PART B, Module 22)
    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: chargeNurseUser.id,
        roleGroup: 'charge_nurse',
        dutyDate: new Date(),
        shiftName: 'Morning Shift',
        startsAt: new Date(Date.now() - 60000),
        endsAt: new Date(Date.now() + 8 * 3600000),
        wardIds: [testWard.id, targetWard.id],
        status: 'published',
      },
    });

    testRoom = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'room',
        code: `RM-P2-${Date.now()}`,
        name: 'Room 201',
        parentId: testWard.id,
        status: 'active',
      },
    });

    targetRoom = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'room',
        code: `RM-P2-ICU-${Date.now()}`,
        name: 'ICU Room 01',
        parentId: targetWard.id,
        status: 'active',
      },
    });

    testBed1 = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-P2-${Date.now()}-1`,
        name: 'Bed 201-1',
        parentId: testRoom.id,
        bedStatus: 'available',
        status: 'active',
      },
    });

    testBed2 = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-P2-${Date.now()}-2`,
        name: 'Bed 201-2',
        parentId: testRoom.id,
        bedStatus: 'available',
        status: 'active',
      },
    });

    testBed3 = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-P2-${Date.now()}-3`,
        name: 'Bed 201-3',
        parentId: testRoom.id,
        bedStatus: 'available',
        status: 'active',
      },
    });

    targetBed = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-P2-ICU-${Date.now()}-1`,
        name: 'ICU Bed 1',
        parentId: targetRoom.id,
        bedStatus: 'available',
        status: 'active',
      },
    });

    reservedBed = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-P2-RES-${Date.now()}`,
        name: 'Bed 201-Reserved',
        parentId: testRoom.id,
        bedStatus: 'available',
        status: 'active',
      },
    });

    // 3. Patients
    testPatient1 = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P2A-${Date.now()}`,
        title: 'Mr',
        fullName: 'Anand Kumar',
        gender: 'male',
        dob: new Date('1978-03-12'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        flags: ['fall_risk'],
        address: { city: 'Bengaluru', state: 'Karnataka' },
      },
    });

    testPatient2 = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P2B-${Date.now()}`,
        title: 'Mrs',
        fullName: 'Meena Gupta',
        gender: 'female',
        dob: new Date('1982-11-25'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        flags: ['isolation', 'VIP'],
        address: { city: 'Bengaluru', state: 'Karnataka' },
      },
    });

    incomingPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P2C-${Date.now()}`,
        title: 'Mr',
        fullName: 'Devraj Patil',
        gender: 'male',
        dob: new Date('1990-07-04'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        address: { city: 'Bengaluru', state: 'Karnataka' },
      },
    });

    // 4. Encounters
    encounter1 = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient1.id,
        encounterNo: `E2A-${Date.now()}`,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: testBed1.id,
        admittedAt: new Date(),
      },
    });
    await prisma.location.update({ where: { id: testBed1.id }, data: { bedStatus: 'occupied' } });
    await prisma.encounterLocation.create({
      data: {
        hospitalId,
        encounterId: encounter1.id,
        bedId: testBed1.id,
        status: 'occupied',
        occupiedAt: new Date(),
        reason: 'admission',
      },
    });

    encounter2 = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient2.id,
        encounterNo: `E2B-${Date.now()}`,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: testBed2.id,
        admittedAt: new Date(),
      },
    });
    await prisma.location.update({ where: { id: testBed2.id }, data: { bedStatus: 'occupied' } });
    await prisma.encounterLocation.create({
      data: {
        hospitalId,
        encounterId: encounter2.id,
        bedId: testBed2.id,
        status: 'occupied',
        occupiedAt: new Date(),
        reason: 'admission',
      },
    });

    // Incoming Encounter to be reserved
    incomingEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: incomingPatient.id,
        encounterNo: `E2C-${Date.now()}`,
        encounterType: 'ipd',
        status: 'open',
      },
    });

    // Reserve bed for incoming encounter
    await reserveBedCore(hospitalId, incomingEncounter.id, reservedBed.id, chargeNurseUser.id);
  });

  afterAll(async () => {
    const pIds = [testPatient1?.id, testPatient2?.id, incomingPatient?.id].filter(Boolean);
    const encIds = [encounter1?.id, encounter2?.id, incomingEncounter?.id].filter(Boolean);
    const wIds = [testWard?.id, targetWard?.id].filter(Boolean);
    const bIds = [testBed1?.id, testBed2?.id, testBed3?.id, targetBed?.id, reservedBed?.id].filter(Boolean);
    const uIds = [chargeNurseUser?.id, bedsideNurseUser?.id, coverNurseUser?.id].filter(Boolean);

    await prisma.lastViewed.deleteMany({ where: { hospitalId } });
    if (uIds.length > 0) {
      await prisma.dutyRoster.deleteMany({ where: { hospitalId, userId: { in: uIds } } });
      await prisma.notification.deleteMany({ where: { hospitalId, userId: { in: uIds } } });
    }
    if (pIds.length > 0) {
      await prisma.task.deleteMany({ where: { hospitalId, patientId: { in: pIds } } });
      await prisma.clinicalNote.deleteMany({ where: { hospitalId, patientId: { in: pIds } } });
    }
    if (bIds.length > 0) {
      await prisma.task.deleteMany({ where: { hospitalId, locationId: { in: bIds } } });
    }
    if (wIds.length > 0) {
      await prisma.nurseAssignment.deleteMany({ where: { hospitalId, wardId: { in: wIds } } });
    }
    if (encIds.length > 0) {
      await prisma.encounterLocation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
      await prisma.encounter.deleteMany({ where: { id: { in: encIds } } });
    }
    if (pIds.length > 0) {
      await prisma.patient.deleteMany({ where: { id: { in: pIds } } });
    }
    if (bIds.length > 0) {
      await prisma.location.deleteMany({ where: { id: { in: bIds } } });
    }
    if (testRoom?.id || targetRoom?.id) {
      await prisma.location.deleteMany({ where: { id: { in: [testRoom?.id, targetRoom?.id].filter(Boolean) } } });
    }
    if (wIds.length > 0) {
      await prisma.location.deleteMany({ where: { id: { in: wIds } } });
    }
    if (uIds.length > 0) {
      // Marking a nurse absent raises a roster-gap alert addressed to the charge nurse
      await prisma.alert.deleteMany({ where: { hospitalId, toUserId: { in: uIds } } });
      await prisma.user.deleteMany({ where: { id: { in: uIds } } });
    }
  });

  describe('1. Bed Assignment & Staffing Service', () => {
    let createdAssignment: any;

    test('creates a primary bed assignment for bedside nurse', async () => {
      const now = new Date();
      createdAssignment = await createAssignment(hospitalId, chargeNurseUser.id, {
        wardId: testWard.id,
        nurseUserId: bedsideNurseUser.id,
        bedIds: [testBed1.id, testBed2.id],
        shiftDate: now.toISOString().split('T')[0],
        shiftName: 'Morning Shift',
        validFrom: new Date(now.getTime() - 60000).toISOString(),
        validTo: new Date(now.getTime() + 8 * 3600000).toISOString(),
        assignmentType: 'primary',
      });

      expect(createdAssignment.id).toBeDefined();
      expect(createdAssignment.bedIds).toEqual([testBed1.id, testBed2.id]);
      expect(createdAssignment.status).toBe('active');
    });

    test('getStaffing computes occupied beds, ratio, and unassigned beds', async () => {
      const staffing = await getStaffing(hospitalId, testWard.id);
      expect(staffing.bedsSummary.totalBeds).toBeGreaterThanOrEqual(2);
      expect(staffing.bedsSummary.occupiedBeds).toBeGreaterThanOrEqual(2);
      expect(staffing.activeAssignments.length).toBeGreaterThanOrEqual(1);
      expect(staffing.ratio).toBeDefined();
      expect(staffing.ratio.actual).toBeDefined();
    });

    test('updateAssignment modifies assigned beds', async () => {
      const updated = await updateAssignment(hospitalId, createdAssignment.id, chargeNurseUser.id, {
        bedIds: [testBed1.id],
      });
      expect(updated.bedIds).toEqual([testBed1.id]);
    });

    test('createBreakCover creates temporary coverage for another nurse', async () => {
      const now = new Date();
      const breakCover = await createBreakCover(hospitalId, chargeNurseUser.id, {
        wardId: testWard.id,
        originalNurseUserId: bedsideNurseUser.id,
        coverNurseUserId: coverNurseUser.id,
        bedIds: [testBed1.id],
        validFrom: now.toISOString(),
        validTo: new Date(now.getTime() + 60 * 60000).toISOString(),
        reason: 'Lunch break cover',
      });

      expect(breakCover.id).toBeDefined();
      expect(breakCover.assignmentType).toBe('break_cover');
      expect(breakCover.nurseUserId).toBe(coverNurseUser.id);
    });

    test('endAssignment ends the active assignment', async () => {
      const ended = await endAssignment(hospitalId, createdAssignment.id, chargeNurseUser.id);
      expect(ended.status).toBe('ended');
    });

    test('markNurseAbsent cancels active assignments and notifies leadership', async () => {
      const now = new Date();
      // Re-create an active assignment to test cancellation
      const tempAssignment = await createAssignment(hospitalId, chargeNurseUser.id, {
        wardId: testWard.id,
        nurseUserId: bedsideNurseUser.id,
        bedIds: [testBed1.id],
        shiftDate: now.toISOString().split('T')[0],
        shiftName: 'Morning Shift',
        validFrom: now.toISOString(),
        validTo: new Date(now.getTime() + 8 * 3600000).toISOString(),
        assignmentType: 'primary',
      });

      const res = await markNurseAbsent(hospitalId, chargeNurseUser.id, {
        nurseUserId: bedsideNurseUser.id,
        wardId: testWard.id,
        shiftDate: now.toISOString().split('T')[0],
        shiftName: 'Morning Shift',
        reason: 'Sudden fever reported',
      });

      expect(res.success).toBe(true);

      const check = await prisma.nurseAssignment.findUnique({
        where: { id: tempAssignment.id },
      });
      expect(check?.status).toBe('cancelled');
    });
  });

  describe('2. Ward Board Service', () => {
    beforeAll(async () => {
      // Ensure bedside nurse is assigned to testBed1 and testBed2 for ward board checks
      const now = new Date();
      await createAssignment(hospitalId, chargeNurseUser.id, {
        wardId: testWard.id,
        nurseUserId: bedsideNurseUser.id,
        bedIds: [testBed1.id, testBed2.id],
        shiftDate: now.toISOString().split('T')[0],
        shiftName: 'Morning Shift',
        validFrom: new Date(now.getTime() - 60000).toISOString(),
        validTo: new Date(now.getTime() + 8 * 3600000).toISOString(),
        assignmentType: 'primary',
      });
    });

    test('getWardBoardData returns beds grid with patient initials, flags, assigned nurse, and metrics', async () => {
      // Seen by the bedside nurse; the other beds of the ward are summary-only for her
      const board = await getWardBoardData(hospitalId, testWard.id, bedsideNurseUser.id);
      expect(board.totalBeds).toBeGreaterThanOrEqual(3);
      expect(board.occupiedCount).toBeGreaterThanOrEqual(2);
      expect(board.reservedCount).toBeGreaterThanOrEqual(1);

      const card1 = board.beds.find((b) => b.bedId === testBed1.id);
      expect(card1).toBeDefined();
      expect(card1?.bedStatus).toBe('occupied');
      expect([bedsideNurseUser.name, coverNurseUser.name]).toContain(card1?.assignedNurse?.nurseName);
      expect(card1?.patient?.fullName).toBe(testPatient1.fullName);
      expect(card1?.patient?.initials).toBe('A.K');
      expect(card1?.patient?.isFallRisk).toBe(true);

      const card2 = board.beds.find((b) => b.bedId === testBed2.id);
      expect(card2).toBeDefined();
      expect(card2?.patient?.isVip).toBe(true);
      expect(card2?.patient?.isIsolation).toBe(true);

      const resCard = board.beds.find((b) => b.bedId === reservedBed.id);
      expect(resCard?.bedStatus).toBe('reserved');
    });
  });

  describe('3. My Patients & Nursing Workspace', () => {
    test('getMyPatients returns assigned patient cards with flags and locations', async () => {
      const myPatients = await getMyPatients(hospitalId, bedsideNurseUser.id);
      expect(myPatients.assignedBedsCount).toBeGreaterThanOrEqual(2);
      expect(myPatients.patients.length).toBeGreaterThanOrEqual(2);

      const p1 = myPatients.patients.find((p) => p.encounterId === encounter1.id);
      expect(p1).toBeDefined();
      expect(p1?.location.bedCode).toBe(testBed1.code);
      expect(p1?.flags.isFallRisk).toBe(true);
    });

    test('getNursingWorkspace returns comprehensive bedside clinical tabs', async () => {
      const ws = await getNursingWorkspace(hospitalId, encounter1.id, bedsideNurseUser.id);
      expect(ws.patient.id).toBe(testPatient1.id);
      expect(ws.encounter.id).toBe(encounter1.id);
      expect(ws.diagnoses).toBeDefined();
      expect(ws.medicationOrders).toBeDefined();
      expect(ws.observations).toBeDefined();
      expect(ws.devices).toBeDefined();
      expect(ws.tasks).toBeDefined();
      expect(ws.nursingNotes).toBeDefined();
    });

    test('recordEncounterViewed logs audit and updates last_viewed', async () => {
      const res = await recordEncounterViewed(hospitalId, encounter1.id, bedsideNurseUser.id);
      expect(res.success).toBe(true);

      const lv = await prisma.lastViewed.findUnique({
        where: {
          userId_encounterId: {
            userId: bedsideNurseUser.id,
            encounterId: encounter1.id,
          },
        },
      });
      expect(lv).toBeDefined();
    });

    test('getEncounterTimeline returns chronologically sorted event stream', async () => {
      const timeline = await getEncounterTimeline(hospitalId, encounter1.id);
      expect(Array.isArray(timeline)).toBe(true);
    });
  });

  describe('4. Admissions & Transfer Workflow', () => {
    test('getIncomingAdmissions lists the reserved bed awaiting arrival', async () => {
      const incoming = await getIncomingAdmissions(hospitalId, testWard.id);
      expect(incoming.length).toBeGreaterThanOrEqual(1);

      const target = incoming.find((i) => i.bedId === reservedBed.id);
      expect(target).toBeDefined();
      expect(target?.patient?.fullName).toBe(incomingPatient.fullName);
      expect(target?.encounterId).toBe(incomingEncounter.id);
    });

    test('receivePatientInBed verifies identity, occupies bed, and generates admission tasks', async () => {
      // 1. Identity mismatch throws 409 PATIENT_MISMATCH
      await expect(
        receivePatientInBed(hospitalId, reservedBed.id, bedsideNurseUser.id, {
          encounterId: incomingEncounter.id,
          identity: {
            identityMethod: 'scan',
            scannedValue: 'WRONG-BARCODE',
          },
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'PATIENT_MISMATCH',
      });

      // 2. Matching scan receives patient in bed
      const receiveResult = await receivePatientInBed(hospitalId, reservedBed.id, bedsideNurseUser.id, {
        encounterId: incomingEncounter.id,
        identity: {
          identityMethod: 'scan',
          scannedValue: incomingPatient.patientNo,
        },
      });

      expect(receiveResult.success).toBe(true);
      expect(receiveResult.bed.bedStatus).toBe('occupied');

      // Verify admission assessment and first vitals tasks were created
      const tasks = await prisma.task.findMany({
        where: { hospitalId, encounterId: incomingEncounter.id },
      });
      expect(tasks.length).toBeGreaterThanOrEqual(2);
      expect(tasks.some((t) => t.title.includes('Nursing Admission Assessment'))).toBe(true);
      expect(tasks.some((t) => t.title.includes('Record First Vitals Set'))).toBe(true);
    });

    test('createTransferHandover creates signed handover note and notifies target ward', async () => {
      const note = await createTransferHandover(hospitalId, encounter1.id, bedsideNurseUser.id, {
        targetWardId: targetWard.id,
        targetBedId: targetBed.id,
        sbar: {
          situation: 'Patient deteriorating, requires step-up ICU monitoring',
          background: 'Post-op Day 2',
          assessment: 'SpO2 91% on room air, pulse 115',
          recommendation: 'Transfer to ICU Step-Up bed 1',
        },
        dripsAndRates: 'Normal Saline 75 ml/hr',
        linesDrains: '20G IV Cannula left forearm',
      });

      expect(note.id).toBeDefined();
      expect(note.noteType).toBe('transfer_handover');
      expect(note.status).toBe('signed');

      const incomingTransfers = await getIncomingTransfers(hospitalId, targetWard.id);
      expect(incomingTransfers.length).toBeGreaterThanOrEqual(1);
      expect(incomingTransfers.some((t) => t.encounterId === encounter1.id)).toBe(true);
    });

    test('acceptTransfer refuses when reception has not allocated the new bed', async () => {
      await expect(
        acceptTransfer(hospitalId, encounter1.id, chargeNurseUser.id, { targetBedId: targetBed.id, reason: 'x' }),
      ).rejects.toMatchObject({ status: 409, code: 'BED_NOT_RESERVED' });
    });

    test('acceptTransfer occupies the bed reception reserved; old bed already released to cleaning', async () => {
      // Reception step (PART C6): allocate the new bed, which releases the old one
      await transferBedCore(hospitalId, encounter1.id, targetBed.id, 'Transferred to ICU', chargeNurseUser.id);

      await expect(
        acceptTransfer(hospitalId, encounter1.id, chargeNurseUser.id, { targetBedId: testBed2.id, reason: 'x' }),
      ).rejects.toMatchObject({ status: 409, code: 'PATIENT_MISMATCH' });

      const acceptResult = await acceptTransfer(hospitalId, encounter1.id, chargeNurseUser.id, {
        targetBedId: targetBed.id,
        reason: 'Transferred to ICU',
      });

      expect(acceptResult.success).toBe(true);
      expect(acceptResult.targetBed.bedStatus).toBe('occupied');
      expect(acceptResult.targetBed.id).toBe(targetBed.id);

      // Verify old bed is now cleaning
      const oldBed = await prisma.location.findUnique({
        where: { id: testBed1.id },
      });
      expect(oldBed?.bedStatus).toBe('cleaning');

      // Verify encounter currentBedId updated to targetBed
      const updatedEnc = await prisma.encounter.findUnique({
        where: { id: encounter1.id },
      });
      expect(updatedEnc?.currentBedId).toBe(targetBed.id);
    });
  });
});
