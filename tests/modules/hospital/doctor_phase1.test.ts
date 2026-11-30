import { prisma } from '../../../src/db/prisma';
import { hasValidClinicalRegistration } from '../../../src/modules/hospital/common/hospitalAuthorize';
import { evaluatePatientAccess } from '../../../src/modules/hospital/doctor/common/patientAccess';
import { requestBreakGlassAccess } from '../../../src/modules/hospital/doctor/workspace/breakGlass.service';
import { createDelegation, endDelegation } from '../../../src/modules/hospital/doctor/schedule/delegations.service';
import { createDutyRosterEntry, getCurrentDoctorDuty } from '../../../src/modules/hospital/clinical/duty-roster/dutyRoster.service';
import { recordLastViewed, getLastViewedMap } from '../../../src/modules/hospital/doctor/workspace/lastViewed.service';
import { getDoctorUpdates } from '../../../src/modules/hospital/doctor/dashboard/updates.service';

describe('Doctor Portal Phase 1: Models, Migrations, Access Control & Core Services', () => {
  let hospitalId: string;
  let doctorUser: any;
  let coveringDoctor: any;
  let testPatient: any;
  let testEncounter: any;
  let testWard: any;
  let testBed: any;

  beforeAll(async () => {
    // 1. Fetch an active hospital or create a test tenant
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Create or find test doctor with valid statutory clinical credentials
    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Test Phase1 Consultant',
        email: `dr.phase1.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-123456-A',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    coveringDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Covering Resident',
        email: `dr.covering.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'treating_doctor',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-654321-B',
            registration_expiry: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    // 3. Create test ward and bed
    testWard = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `WRD-${Date.now()}`,
        name: 'General Medical Ward',
        status: 'active',
      },
    });

    testBed = await prisma.location.create({
      data: {
        hospitalId,
        parentId: testWard.id,
        locationType: 'bed',
        code: `BED-${Date.now()}`,
        name: 'Bed 101',
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    // 4. Create test patient
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-PH1-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Phase 1 Test Patient',
        gender: 'male',
        mobile: '9876543210',
        status: 'active',
      },
    });

    // 5. Create test encounter
    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `IPD-PH1-${Date.now().toString().slice(-6)}`,
        doctorUserId: doctorUser.id,
        careTeam: [
          {
            user_id: doctorUser.id,
            care_role: 'primary_consultant',
            from: new Date().toISOString(),
            to: null,
          },
        ],
        currentBedId: testBed.id,
        status: 'admitted',
      },
    });
  });

  afterAll(async () => {
    // Clean up test records
    if (testEncounter?.id) {
      await prisma.clinicalNote.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.medicationOrder.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.observation.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.surgery.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.serviceOrder.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.lastViewed.deleteMany({ where: { encounterId: testEncounter.id } });
      await prisma.encounter.delete({ where: { id: testEncounter.id } }).catch(() => {});
    }
    if (testPatient?.id) {
      await prisma.accessGrant.deleteMany({ where: { patientId: testPatient.id } });
      await prisma.allergy.deleteMany({ where: { patientId: testPatient.id } });
      await prisma.diagnosis.deleteMany({ where: { patientId: testPatient.id } });
      await prisma.patient.delete({ where: { id: testPatient.id } }).catch(() => {});
    }
    if (testBed?.id) {
      await prisma.location.delete({ where: { id: testBed.id } }).catch(() => {});
    }
    if (testWard?.id) {
      await prisma.location.delete({ where: { id: testWard.id } }).catch(() => {});
    }
    if (coveringDoctor?.id) {
      await prisma.notification.deleteMany({ where: { userId: coveringDoctor.id } });
      await prisma.dutyRoster.deleteMany({ where: { userId: coveringDoctor.id } });
      await prisma.accessGrant.deleteMany({ where: { OR: [{ fromUserId: coveringDoctor.id }, { toUserId: coveringDoctor.id }] } });
      await prisma.user.delete({ where: { id: coveringDoctor.id } }).catch(() => {});
    }
    if (doctorUser?.id) {
      await prisma.notification.deleteMany({ where: { userId: doctorUser.id } });
      await prisma.dutyRoster.deleteMany({ where: { userId: doctorUser.id } });
      await prisma.accessGrant.deleteMany({ where: { OR: [{ fromUserId: doctorUser.id }, { toUserId: doctorUser.id }] } });
      await prisma.user.delete({ where: { id: doctorUser.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  describe('PART T3: Exactly 12 New Database Models Existence', () => {
    it('verifies all 12 doctor models are instantiated in Prisma Client', () => {
      expect(prisma.clinicalNote).toBeDefined();
      expect(prisma.diagnosis).toBeDefined();
      expect(prisma.allergy).toBeDefined();
      expect(prisma.medicationOrder).toBeDefined();
      expect(prisma.observation).toBeDefined();
      expect(prisma.surgery).toBeDefined();
      expect(prisma.handover).toBeDefined();
      expect(prisma.alert).toBeDefined();
      expect(prisma.favourite).toBeDefined();
      expect(prisma.lastViewed).toBeDefined();
      expect(prisma.accessGrant).toBeDefined();
      expect(prisma.dutyRoster).toBeDefined();
    });

    it('verifies existing table enhancements (service_orders & encounters)', () => {
      expect(prisma.serviceOrder).toBeDefined();
      expect(prisma.encounter).toBeDefined();
    });
  });

  describe('Database Trigger: Signed Immutability (PART T3)', () => {
    it('allows content update while clinical note is in draft status', async () => {
      const note = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          noteType: 'round',
          content: { subjective: 'Patient is stable', plan: 'Continue IV fluids' },
          authorId: doctorUser.id,
          authorRole: 'primary_consultant',
          status: 'draft',
        },
      });

      const updated = await prisma.clinicalNote.update({
        where: { id: note.id },
        data: {
          content: { subjective: 'Patient is afebrile and stable', plan: 'Continue IV fluids' },
        },
      });

      expect((updated.content as any).subjective).toBe('Patient is afebrile and stable');

      // Cleanup
      await prisma.clinicalNote.delete({ where: { id: note.id } });
    });

    it('blocks content update via database trigger once clinical note is signed', async () => {
      const note = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          noteType: 'round',
          content: { subjective: 'Signed clinical findings' },
          authorId: doctorUser.id,
          authorRole: 'primary_consultant',
          status: 'signed',
          signedAt: new Date(),
        },
      });

      // Attempting to modify content on a signed note should trigger database exception
      await expect(
        prisma.clinicalNote.update({
          where: { id: note.id },
          data: {
            content: { subjective: 'Tampered content after signing' },
          },
        }),
      ).rejects.toThrow();

      // Cleanup
      await prisma.clinicalNote.delete({ where: { id: note.id } });
    });
  });

  describe('Statutory Clinical Writing / Credential Check (Rule 1 & PART T2)', () => {
    it('validates active registration with future expiry passes', () => {
      const validProfile = {
        clinical: {
          registration_no: 'MCI-998877',
          registration_expiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
      };
      expect(hasValidClinicalRegistration(validProfile)).toBe(true);
    });

    it('rejects registration when registration_no is missing', () => {
      const missingReg = {
        clinical: {
          registration_expiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
      };
      expect(hasValidClinicalRegistration(missingReg as any)).toBe(false);
    });

    it('rejects registration when expired', () => {
      const expiredProfile = {
        clinical: {
          registration_no: 'MCI-998877',
          registration_expiry: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        },
      };
      expect(hasValidClinicalRegistration(expiredProfile)).toBe(false);
    });
  });

  describe('patientAccess: Access Paths, Break-Glass & Restricted Patients (PART T2)', () => {
    it('Path 1: Grants full access to primary consultant of open encounter', async () => {
      const result = await evaluatePatientAccess(hospitalId, doctorUser.id, {
        patientId: testPatient.id,
      });

      expect(result.allowed).toBe(true);
      expect(result.accessPath).toBe('primary_doctor');
    });

    it('Path 2: Grants access to duty doctor covering the patient ward', async () => {
      const now = new Date();
      const startsAt = new Date(now.getTime() - 2 * 60 * 60 * 1000);
      const endsAt = new Date(now.getTime() + 6 * 60 * 60 * 1000);

      const roster = await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: coveringDoctor.id,
          roleGroup: 'duty_doctor',
          dutyDate: new Date(),
          shiftName: 'Night Duty',
          startsAt,
          endsAt,
          wardIds: [testWard.id],
          status: 'published',
        },
      });

      const result = await evaluatePatientAccess(hospitalId, coveringDoctor.id, {
        encounterId: testEncounter.id,
      });

      expect(result.allowed).toBe(true);
      expect(result.accessPath).toBe('duty_roster_ward');

      await prisma.dutyRoster.delete({ where: { id: roster.id } });
    });

    it('Path 4: Grants access to specialist consultant on open consult order', async () => {
      const specialistDoctor = await prisma.user.create({
        data: {
          hospitalId,
          name: 'Dr. Cardiologist',
          email: `dr.cardio.${Date.now()}@hms.local`,
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          role: 'doctor',
          subRole: 'consultant',
          passwordHash: 'hashed_pw',
        },
      });

      const consultOrder = await prisma.serviceOrder.create({
        data: {
          hospitalId,
          encounterId: testEncounter.id,
          patientId: testPatient.id,
          orderNo: `ORD-CON-${Date.now().toString().slice(-6)}`,
          orderType: 'consult',
          serviceCode: 'CARDIO_CONSULT',
          serviceName: 'Cardiology Consult',
          consultToUserId: specialistDoctor.id,
          status: 'placed',
        },
      });

      const result = await evaluatePatientAccess(hospitalId, specialistDoctor.id, {
        patientId: testPatient.id,
      });

      expect(result.allowed).toBe(true);
      expect(result.accessPath).toBe('consult_order');

      // Cleanup
      await prisma.serviceOrder.delete({ where: { id: consultOrder.id } });
      await prisma.user.delete({ where: { id: specialistDoctor.id } });
    });

    it('Path 5: Grants access via active delegation from doctor with access', async () => {
      const now = new Date();
      const delegation = await prisma.accessGrant.create({
        data: {
          hospitalId,
          grantType: 'delegation',
          fromUserId: doctorUser.id,
          toUserId: coveringDoctor.id,
          validFrom: new Date(now.getTime() - 60 * 1000),
          validTo: new Date(now.getTime() + 4 * 60 * 60 * 1000),
          status: 'active',
        },
      });

      const result = await evaluatePatientAccess(hospitalId, coveringDoctor.id, {
        patientId: testPatient.id,
      });

      expect(result.allowed).toBe(true);
      expect(result.accessPath).toBe('delegation');

      await prisma.accessGrant.delete({ where: { id: delegation.id } });
    });

    it('Break-Glass: Grants emergency 4-hour clinical access with reason and audit', async () => {
      const outsiderDoctor = await prisma.user.create({
        data: {
          hospitalId,
          name: 'Dr. Outside Surgeon',
          email: `dr.outsider.${Date.now()}@hms.local`,
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          role: 'doctor',
          subRole: 'opd_consultant',
          passwordHash: 'hashed_pw',
        },
      });

      // Initially outsider has no access
      const initialAccess = await evaluatePatientAccess(hospitalId, outsiderDoctor.id, {
        patientId: testPatient.id,
      });
      expect(initialAccess.allowed).toBe(false);

      // Invoke break-glass
      const grant = await requestBreakGlassAccess(
        hospitalId,
        outsiderDoctor.id,
        testPatient.id,
        'Patient presented with acute desaturation and primary consultant is in OT',
      );

      expect(grant.status).toBe('active');
      expect(grant.grantType).toBe('break_glass');
      const diffHours = (grant.validTo.getTime() - grant.validFrom.getTime()) / (1000 * 60 * 60);
      expect(Math.round(diffHours)).toBe(4);

      // Verify access now passes via break-glass
      const accessAfter = await evaluatePatientAccess(hospitalId, outsiderDoctor.id, {
        patientId: testPatient.id,
      });
      expect(accessAfter.allowed).toBe(true);
      expect(accessAfter.accessPath).toBe('break_glass');

      // Cleanup
      await prisma.accessGrant.delete({ where: { id: grant.id } });
      await prisma.user.delete({ where: { id: outsiderDoctor.id } });
    });
  });

  describe('Delegations Service (PART T2, T4)', () => {
    it('creates, verifies, and ends a doctor delegation', async () => {
      const now = new Date();
      const validFrom = new Date(now.getTime() + 60 * 1000).toISOString();
      const validTo = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();

      const delegation = await createDelegation(hospitalId, doctorUser.id, {
        toUserId: coveringDoctor.id,
        validFrom,
        validTo,
        scope: { patients: true, cosign: true, alerts: true },
        reason: 'Attending National Medical Conference',
      });

      expect(delegation.id).toBeDefined();
      expect(delegation.fromUserId).toBe(doctorUser.id);
      expect(delegation.toUserId).toBe(coveringDoctor.id);
      expect(delegation.status).toBe('active');

      const ended = await endDelegation(hospitalId, doctorUser.id, delegation.id);
      expect(ended.status).toBe('ended');

      await prisma.accessGrant.delete({ where: { id: delegation.id } });
    });
  });

  describe('Duty Roster Service (PART T3, T4)', () => {
    it('creates and retrieves active duty roster coverage', async () => {
      const now = new Date();
      const startsAt = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      const endsAt = new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString();

      const roster = await createDutyRosterEntry(hospitalId, doctorUser.id, {
        userId: doctorUser.id,
        roleGroup: 'duty_doctor',
        dutyDate: now.toISOString().slice(0, 10),
        shiftName: 'Day Shift A',
        startsAt,
        endsAt,
        wardIds: [testWard.id],
        onCall: false,
      });

      expect(roster.id).toBeDefined();
      expect(roster.userId).toBe(doctorUser.id);
      expect(roster.wardIds).toContain(testWard.id);

      const current = await getCurrentDoctorDuty(hospitalId, doctorUser.id);
      expect(current.onDuty).toBe(true);
      expect(current.shift?.shiftName).toBe('Day Shift A');
      expect(current.coveredWards.some((w: any) => w.id === testWard.id)).toBe(true);
      expect(current.coveredPatients.some((p: any) => p.id === testEncounter.id)).toBe(true);

      await prisma.dutyRoster.delete({ where: { id: roster.id } });
    });
  });

  describe('Last Viewed & Updates Service (PART T3, T4)', () => {
    it('records and updates encounter last_viewed timestamp', async () => {
      const viewed = await recordLastViewed(hospitalId, doctorUser.id, testEncounter.id);
      expect(viewed.userId).toBe(doctorUser.id);
      expect(viewed.encounterId).toBe(testEncounter.id);

      const map = await getLastViewedMap(hospitalId, doctorUser.id, [testEncounter.id]);
      expect(map.has(testEncounter.id)).toBe(true);
    });

    it('returns updates since timestamp', async () => {
      const since = new Date(Date.now() - 60 * 60 * 1000);
      const updates = await getDoctorUpdates(hospitalId, doctorUser.id, since);

      expect(updates).toBeDefined();
      expect(updates.counts).toBeDefined();
      expect(Array.isArray(updates.alerts)).toBe(true);
      expect(Array.isArray(updates.newResults)).toBe(true);
      expect(Array.isArray(updates.cosignItems.notes)).toBe(true);
    });
  });
});
