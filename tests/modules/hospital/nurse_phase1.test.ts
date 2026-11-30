import { prisma } from '../../../src/db/prisma';
import { hasValidClinicalRegistration } from '../../../src/modules/hospital/common/hospitalAuthorize';
import { evaluateNurseAccess } from '../../../src/modules/hospital/nurse/common/nurseAccess';
import { verifyPatientIdentity } from '../../../src/modules/hospital/nurse/common/identityConfirmation';
import {
  generateSecondPersonToken,
  verifyAndConsumeSecondPersonToken,
} from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import { requestNurseBreakGlassAccess } from '../../../src/modules/hospital/nurse/patients/breakGlass.service';
import { hashPassword } from '../../../src/utils/crypto';

describe('Nurse Portal Phase 1: Models, Migrations, Access Control, Credentials, Identity & Second-Person Tokens', () => {
  let hospitalId: string;
  let primaryNurse: any;
  let secondNurse: any;
  let unassignedNurse: any;
  let chargeNurse: any;
  let superintendentNurse: any;
  let otNurse: any;
  let emergencyNurse: any;
  let testPatient: any;
  let testEncounter: any;
  let emergencyPatient: any;
  let emergencyEncounter: any;
  let testWard: any;
  let testRoom: any;
  let testBed: any;
  let testBed2: any;

  beforeAll(async () => {
    // 1. Fetch active hospital
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    const pwHash = await hashPassword('NurseSecret@123');

    // 2. Create test nurses
    primaryNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Primary',
        email: `nurse.primary.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-112233-A',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    secondNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Witness',
        email: `nurse.witness.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-445566-B',
            registration_expiry: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    unassignedNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Unassigned',
        email: `nurse.unassigned.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-778899-C',
            registration_expiry: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    chargeNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Charge Nurse Supervisor',
        email: `nurse.charge.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'charge_nurse',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-990011-D',
            registration_expiry: new Date(Date.now() + 200 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    superintendentNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Nursing Superintendent Leader',
        email: `nurse.super.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'nursing_superintendent',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-001122-E',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    otNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse OT',
        email: `nurse.ot.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ot',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-334455-F',
            registration_expiry: new Date(Date.now() + 300 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    emergencyNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Emergency',
        email: `nurse.er.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_emergency',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-556677-G',
            registration_expiry: new Date(Date.now() + 150 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    // 3. Create Ward Hierarchy: Ward -> Room -> Bed
    testWard = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `WRD-${Date.now()}`,
        name: 'Medical Ward A',
        status: 'active',
      },
    });

    testRoom = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'room',
        code: `RM-${Date.now()}`,
        name: 'Room 101',
        parentId: testWard.id,
        status: 'active',
      },
    });

    testBed = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-${Date.now()}-A`,
        name: 'Bed 101-A',
        parentId: testRoom.id,
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    testBed2 = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-${Date.now()}-B`,
        name: 'Bed 101-B',
        parentId: testRoom.id,
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    // 4. Create Patients & Encounters
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-${Date.now()}`,
        title: 'Mr',
        fullName: 'Ramesh Sharma',
        gender: 'male',
        dob: new Date('1985-05-15'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        address: { city: 'Bengaluru', state: 'Karnataka' },
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterNo: `ENC-${Date.now()}`,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: testBed.id,
        admittedAt: new Date(),
      },
    });

    emergencyPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-ER-${Date.now()}`,
        title: 'Ms',
        fullName: 'Anita Desai',
        gender: 'female',
        dob: new Date('1992-08-20'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        address: { city: 'Bengaluru', state: 'Karnataka' },
      },
    });

    emergencyEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: emergencyPatient.id,
        encounterNo: `ENC-ER-${Date.now()}`,
        encounterType: 'emergency',
        status: 'open',
      },
    });
  });

  afterAll(async () => {
    // Cleanup created test records
    await prisma.accessGrant.deleteMany({ where: { hospitalId, patientId: testPatient?.id } });
    await prisma.medicationAdministration.deleteMany({ where: { hospitalId, patientId: testPatient?.id } });
    await prisma.nurseAssignment.deleteMany({ where: { hospitalId, wardId: testWard?.id } });
    await prisma.dutyRoster.deleteMany({ where: { hospitalId, userId: { in: [primaryNurse.id, chargeNurse.id, superintendentNurse.id, otNurse.id, emergencyNurse.id] } } });
    await prisma.encounter.deleteMany({ where: { id: { in: [testEncounter?.id, emergencyEncounter?.id] } } });
    await prisma.patient.deleteMany({ where: { id: { in: [testPatient?.id, emergencyPatient?.id] } } });
    await prisma.location.deleteMany({ where: { id: { in: [testBed?.id, testBed2?.id, testRoom?.id, testWard?.id] } } });
    // Break-glass notifies the ward's charge nurse and the superintendents
    await prisma.notification.deleteMany({ where: { userId: { in: [primaryNurse.id, secondNurse.id, unassignedNurse.id, chargeNurse.id, superintendentNurse.id, otNurse.id, emergencyNurse.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [primaryNurse.id, secondNurse.id, unassignedNurse.id, chargeNurse.id, superintendentNurse.id, otNurse.id, emergencyNurse.id] } } });
  });

  describe('1. Database Schema & Tables Validation', () => {
    test('all 5 new tables exist and can perform basic operations', async () => {
      // 1. medication_administrations
      const admin = await prisma.medicationAdministration.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          kind: 'stat',
          dueAt: new Date(),
          status: 'due',
        },
      });
      expect(admin.id).toBeDefined();
      expect(admin.status).toBe('due');

      // 2. nurse_assignments
      const now = new Date();
      const assignment = await prisma.nurseAssignment.create({
        data: {
          hospitalId,
          wardId: testWard.id,
          nurseUserId: primaryNurse.id,
          bedIds: [testBed.id],
          shiftDate: now,
          shiftName: 'Morning Shift',
          validFrom: new Date(now.getTime() - 60000),
          validTo: new Date(now.getTime() + 8 * 3600000),
          assignmentType: 'primary',
          assignedBy: chargeNurse.id,
          status: 'active',
        },
      });
      expect(assignment.id).toBeDefined();
      expect(assignment.bedIds).toContain(testBed.id);

      // 3. patient_devices
      const device = await prisma.patientDevice.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          deviceType: 'iv_cannula',
          site: 'Left forearm',
          size: '20G',
          insertedAt: now,
          insertedBy: primaryNurse.id,
          reviewDueAt: new Date(now.getTime() + 72 * 3600000),
          status: 'active',
        },
      });
      expect(device.id).toBeDefined();
      expect(device.deviceType).toBe('iv_cannula');

      // 4. incidents
      const incident = await prisma.incident.create({
        data: {
          hospitalId,
          incidentNo: `INC-${Date.now()}`,
          incidentType: 'fall',
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          occurredAt: now,
          description: 'Patient slipped near washroom, no visible injuries',
          harmLevel: 'none',
          reportedBy: primaryNurse.id,
          status: 'reported',
        },
      });
      expect(incident.id).toBeDefined();
      expect(incident.harmLevel).toBe('none');

      // Clean up test device, incident, admin
      await prisma.medicationAdministration.delete({ where: { id: admin.id } });
      await prisma.patientDevice.delete({ where: { id: device.id } });
      await prisma.incident.delete({ where: { id: incident.id } });
    });

    test('altered columns on observations, clinical_notes and tasks exist', async () => {
      // 1. Observation with sub_type, note, and downtime_entry
      const obs = await prisma.observation.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          obsType: 'intake',
          subType: 'oral',
          valueNum: 250,
          unit: 'ml',
          note: 'Water intake by patient',
          downtimeEntry: false,
          recordedAt: new Date(),
          recordedBy: primaryNurse.id,
          recordedRole: 'staff_nurse',
        },
      });
      expect(obs.subType).toBe('oral');
      expect(obs.note).toBe('Water intake by patient');

      // 2. ClinicalNote with nursing note_type and downtime_entry
      const note = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          noteType: 'nursing_admission_assessment',
          content: { vitalsStable: true, allergiesChecked: true },
          authorId: primaryNurse.id,
          authorRole: 'staff_nurse',
          downtimeEntry: false,
        },
      });
      expect(note.noteType).toBe('nursing_admission_assessment');

      // 3. Task with nursing fields
      const task = await prisma.task.create({
        data: {
          hospitalId,
          taskNo: `TSK-${Date.now()}`,
          taskType: 'nursing',
          title: 'Check blood glucose q4h',
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          carePlanNoteId: note.id,
          carriedOverCount: 0,
        },
      });
      expect(task.taskType).toBe('nursing');
      expect(task.patientId).toBe(testPatient.id);

      // Clean up
      await prisma.task.delete({ where: { id: task.id } });
      await prisma.clinicalNote.delete({ where: { id: note.id } });
      await prisma.observation.delete({ where: { id: obs.id } });
    });
  });

  describe('2. Statutory Clinical Credential Validation', () => {
    test('nurse with active future registration passes validation', () => {
      expect(hasValidClinicalRegistration(primaryNurse.profile as any)).toBe(true);
    });

    test('nurse with missing registration fails validation', () => {
      const invalidProfile = { clinical: {} };
      expect(hasValidClinicalRegistration(invalidProfile as any)).toBe(false);
    });

    test('nurse with expired registration fails validation', () => {
      const expiredProfile = {
        clinical: {
          registration_no: 'NUR-EXPIRED',
          registration_expiry: new Date(Date.now() - 24 * 3600000).toISOString(),
        },
      };
      expect(hasValidClinicalRegistration(expiredProfile as any)).toBe(false);
    });
  });

  describe('3. Nurse Access Evaluation (evaluateNurseAccess)', () => {
    test('assigned nurse with active nurse_assignments gets full access (Path 1)', async () => {
      const access = await evaluateNurseAccess(hospitalId, primaryNurse.id, {
        patientId: testPatient.id,
        encounterId: testEncounter.id,
      });

      expect(access.allowed).toBe(true);
      expect(access.accessPath).toBe('assigned_bed');
    });

    test('unassigned nurse without duty or assignment gets denied (NO_PATIENT_ACCESS)', async () => {
      const access = await evaluateNurseAccess(hospitalId, unassignedNurse.id, {
        patientId: testPatient.id,
        encounterId: testEncounter.id,
      });

      expect(access.allowed).toBe(false);
    });

    test('charge nurse on duty for the ward gets full access (Path 2)', async () => {
      const now = new Date();
      // Schedule duty roster for charge nurse
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: chargeNurse.id,
          roleGroup: 'charge_nurse',
          dutyDate: now,
          shiftName: 'Morning Shift',
          startsAt: new Date(now.getTime() - 60000),
          endsAt: new Date(now.getTime() + 8 * 3600000),
          wardIds: [testWard.id],
          status: 'published',
        },
      });

      const access = await evaluateNurseAccess(hospitalId, chargeNurse.id, {
        patientId: testPatient.id,
        encounterId: testEncounter.id,
      });

      expect(access.allowed).toBe(true);
      expect(access.accessPath).toBe('charge_nurse_ward');
    });

    test('nursing superintendent on duty gets access to all wards (Path 2)', async () => {
      const now = new Date();
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: superintendentNurse.id,
          roleGroup: 'superintendent',
          dutyDate: now,
          shiftName: 'General Shift',
          startsAt: new Date(now.getTime() - 60000),
          endsAt: new Date(now.getTime() + 8 * 3600000),
          wardIds: [], // Superintendent covers all wards
          status: 'published',
        },
      });

      const access = await evaluateNurseAccess(hospitalId, superintendentNurse.id, {
        patientId: testPatient.id,
        encounterId: testEncounter.id,
      });

      expect(access.allowed).toBe(true);
      expect(access.accessPath).toBe('nursing_superintendent');
    });

    test('emergency nurse on duty in emergency gets access to emergency encounter (Path 3)', async () => {
      const now = new Date();
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: emergencyNurse.id,
          roleGroup: 'emergency_nurse',
          dutyDate: now,
          shiftName: 'Emergency Shift',
          startsAt: new Date(now.getTime() - 60000),
          endsAt: new Date(now.getTime() + 8 * 3600000),
          wardIds: [],
          status: 'published',
        },
      });

      const access = await evaluateNurseAccess(hospitalId, emergencyNurse.id, {
        patientId: emergencyPatient.id,
        encounterId: emergencyEncounter.id,
      });

      expect(access.allowed).toBe(true);
      expect(access.accessPath).toBe('emergency_nurse');
    });
  });

  describe('4. Patient Identity Confirmation (verifyPatientIdentity)', () => {
    test('identity confirmation succeeds when scannedValue matches patientNo', async () => {
      await expect(
        verifyPatientIdentity(
          hospitalId,
          testPatient.id,
          primaryNurse.id,
          {
            identityMethod: 'scan',
            scannedValue: testPatient.patientNo,
          },
        ),
      ).resolves.toBeUndefined();
    });

    test('identity confirmation throws 409 PATIENT_MISMATCH on incorrect scan', async () => {
      await expect(
        verifyPatientIdentity(
          hospitalId,
          testPatient.id,
          primaryNurse.id,
          {
            identityMethod: 'scan',
            scannedValue: 'WRONG-PATIENT-NO',
          },
        ),
      ).rejects.toMatchObject({
        status: 409,
        code: 'PATIENT_MISMATCH',
      });
    });

    test('identity confirmation succeeds in manual mode', async () => {
      await expect(
        verifyPatientIdentity(
          hospitalId,
          testPatient.id,
          primaryNurse.id,
          {
            identityMethod: 'manual',
          },
        ),
      ).resolves.toBeUndefined();
    });
  });

  describe('5. Second-Person Confirmation Tokens (Double-Check / Witness)', () => {
    test('generates valid 2-minute token and consumes it once with different user', () => {
      const token = generateSecondPersonToken(hospitalId, secondNurse.id, secondNurse.role, 'double_check');
      expect(token).toBeDefined();

      const verified = verifyAndConsumeSecondPersonToken(token, hospitalId, primaryNurse.id);
      expect(verified.secondUserId).toBe(secondNurse.id);
    });

    test('rejects token when current user is identical to the second nurse (same user refused)', () => {
      const token = generateSecondPersonToken(hospitalId, primaryNurse.id, primaryNurse.role, 'double_check');

      expect(() => {
        verifyAndConsumeSecondPersonToken(token, hospitalId, primaryNurse.id);
      }).toThrow();
    });

    test('rejects replay / reuse of the same confirmation token (single-use enforced)', () => {
      const token = generateSecondPersonToken(hospitalId, secondNurse.id, secondNurse.role, 'witness');

      // First use succeeds
      const firstUse = verifyAndConsumeSecondPersonToken(token, hospitalId, primaryNurse.id);
      expect(firstUse.secondUserId).toBe(secondNurse.id);

      // Second use must fail
      expect(() => {
        verifyAndConsumeSecondPersonToken(token, hospitalId, primaryNurse.id);
      }).toThrow();
    });
  });

  describe('6. Nurse Break-Glass Emergency Access', () => {
    test('unassigned nurse invokes break-glass and obtains full 4-hour clinical access', async () => {
      // Initially, unassignedNurse has no access
      const initialAccess = await evaluateNurseAccess(hospitalId, unassignedNurse.id, {
        patientId: testPatient.id,
      });
      expect(initialAccess.allowed).toBe(false);

      // Request break-glass access
      const grant = await requestNurseBreakGlassAccess(
        hospitalId,
        unassignedNurse.id,
        testPatient.id,
        'Patient having sudden desaturation in Ward A, attending urgently',
      );

      expect(grant.id).toBeDefined();
      expect(grant.grantType).toBe('break_glass');
      expect(grant.status).toBe('active');

      // Now unassignedNurse has access via break_glass
      const postBreakGlassAccess = await evaluateNurseAccess(hospitalId, unassignedNurse.id, {
        patientId: testPatient.id,
      });
      expect(postBreakGlassAccess.allowed).toBe(true);
      expect(postBreakGlassAccess.accessPath).toBe('break_glass');
    });

    test('rejects break-glass request with reason shorter than 5 characters', async () => {
      await expect(
        requestNurseBreakGlassAccess(
          hospitalId,
          unassignedNurse.id,
          testPatient.id,
          'help',
        ),
      ).rejects.toMatchObject({
        status: 400,
        code: 'REASON_REQUIRED',
      });
    });
  });
});
