import { prisma } from '../../../src/db/prisma';
import {
  createHandover,
  acknowledgeHandover,
  listIncomingHandovers,
  escalateOverdueHandovers,
} from '../../../src/modules/hospital/clinical/handovers/handovers.service';
import {
  getEmergencyBoard,
  takeEmergencyPatient,
  recordEmergencyDisposition,
} from '../../../src/modules/hospital/doctor/emergency/emergency.service';
import {
  getWardRoundsList,
  createRoundNote,
  replyToRoundNote,
} from '../../../src/modules/hospital/doctor/rounds/rounds.service';
import { getDutyShiftSnapshot } from '../../../src/modules/hospital/doctor/duty/dutySnapshot.service';

describe('Doctor Portal Phase 6: Emergency & Ward Care / Rounds / Handover', () => {
  let hospitalId: string;
  let primaryConsultant: any;
  let treatingResident: any;
  let coveringDoctor: any;
  let emergencyDoctor: any;
  let testWard: any;
  let testBed: any;
  let ipdPatient: any;
  let ipdEncounter: any;

  beforeAll(async () => {
    // 1. Fetch active hospital
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Primary Consultant Doctor
    primaryConsultant = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Primary Phase 6 Consultant',
        email: `dr.ph6.consultant.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-PH6-CONS-001',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'General Surgery',
          },
        },
      },
    });

    // 3. Treating Resident Doctor
    treatingResident = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Junior Phase 6 Resident',
        email: `dr.ph6.resident.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'treating_doctor',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-PH6-RES-002',
            registration_expiry: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Surgical Resident',
          },
        },
      },
    });

    // 4. Covering Doctor
    coveringDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Covering Phase 6 Doctor',
        email: `dr.ph6.covering.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'treating_doctor',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-PH6-COV-003',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Internal Medicine',
          },
        },
      },
    });

    // 5. Emergency Doctor
    emergencyDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Emergency Phase 6 Specialist',
        email: `dr.ph6.em.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'emergency_doctor',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-PH6-EM-004',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Emergency Medicine',
          },
        },
      },
    });

    // 6. Ward & Bed Location
    testWard = await prisma.location.create({
      data: {
        hospitalId,
        code: `WARD-PH6-${Date.now().toString().slice(-4)}`,
        name: 'Phase 6 Surgical Male Ward',
        locationType: 'ward',
        status: 'active',
      },
    });

    testBed = await prisma.location.create({
      data: {
        hospitalId,
        parentId: testWard.id,
        code: `BED-PH6-${Date.now().toString().slice(-4)}`,
        name: 'Bed 601',
        locationType: 'bed',
        bedStatus: 'available',
        status: 'active',
      },
    });

    // 7. Admitted IPD Patient & Encounter
    ipdPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-PH6-IPD-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Phase 6 Inpatient Rounds Subject',
        gender: 'male',
        dob: new Date('1975-08-20'),
        bloodGroup: 'O+',
        status: 'active',
      },
    });

    ipdEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: ipdPatient.id,
        encounterType: 'ipd',
        encounterNo: `IPD-PH6-${Date.now().toString().slice(-6)}`,
        doctorUserId: primaryConsultant.id,
        currentBedId: testBed.id,
        status: 'open',
        admittedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), // Day 3 of stay
      },
    });
  });

  describe('1. Clinical Shift Handover (SBAR)', () => {
    let handoverId: string;

    it('creates an SBAR shift handover from doctor to covering doctor with alert', async () => {
      const handover = await createHandover(hospitalId, primaryConsultant.id, {
        scope: 'doctor_shift',
        toUserId: coveringDoctor.id,
        wardIds: [testWard.id],
        shiftName: 'Evening to Night Handover',
        ackDueMinutes: 30,
        content: {
          situation: '3 postoperative patients stable; Bed 601 spike in temp (100.4 F).',
          background: 'Bed 601 underwent laparoscopic cholecystectomy POD-1.',
          assessment: 'Likely mild atelectasis vs early surgical site collection.',
          recommendation: 'Incentive spirometry; repeat temp at 22:00. If > 101 F, take blood cultures.',
          pendingItems: ['Repeat CBC for Bed 601', 'Serum electrolytes pending'],
          precautions: ['Bed 601 fall risk', 'Bed 603 penicillin allergy'],
        },
      });

      expect(handover.id).toBeDefined();
      expect(handover.status).toBe('pending');
      expect(handover.fromUserId).toBe(primaryConsultant.id);
      expect(handover.toUserId).toBe(coveringDoctor.id);
      expect((handover.content as any).situation).toContain('Bed 601');
      handoverId = handover.id;

      // Verify alert created for covering doctor
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'handover',
          sourceId: handover.id,
          toUserId: coveringDoctor.id,
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.alertType).toBe('handover_pending');
      expect(alert?.status).toBe('open');
    });

    it('lists incoming pending handovers for the covering doctor', async () => {
      const incoming = await listIncomingHandovers(hospitalId, coveringDoctor.id, [testWard.id]);
      expect(incoming.length).toBeGreaterThanOrEqual(1);

      const found = incoming.find((h) => h.id === handoverId);
      expect(found).toBeDefined();
      expect(found?.fromUser.name).toBe('Dr. Primary Phase 6 Consultant');
    });

    it('acknowledges handover with clinical note and marks alert acknowledged', async () => {
      const acked = await acknowledgeHandover(hospitalId, handoverId, coveringDoctor.id, {
        note: 'Handover accepted. Will review Bed 601 at 22:00 rounds.',
      });

      expect(acked.status).toBe('acknowledged');
      expect(acked.acknowledgedBy).toBe(coveringDoctor.id);
      expect(acked.acknowledgedAt).toBeDefined();

      // Verify alert acknowledged
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'handover',
          sourceId: handoverId,
        },
      });
      expect(alert?.status).toBe('acknowledged');
      expect(alert?.actionNote).toContain('Will review Bed 601');
    });

    it('escalates overdue handovers to Level 3 alert past 30-minute deadline', async () => {
      // Create an overdue handover
      const overdueHandover = await createHandover(hospitalId, primaryConsultant.id, {
        scope: 'doctor_shift',
        shiftName: 'Overdue Test Shift',
        ackDueMinutes: 30,
        content: {
          situation: 'Test overdue situation',
          background: 'Background test',
          assessment: 'Assessment test',
          recommendation: 'Recommendation test',
        },
      });

      // Force ackDueAt into the past
      await prisma.handover.update({
        where: { id: overdueHandover.id },
        data: { ackDueAt: new Date(Date.now() - 60 * 60 * 1000) },
      });

      const res = await escalateOverdueHandovers(hospitalId);
      expect(res.escalatedCount).toBeGreaterThanOrEqual(1);
      expect(res.escalatedIds).toContain(overdueHandover.id);

      // Verify Level 3 alert created
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'handover',
          sourceId: overdueHandover.id,
          alertType: 'handover_escalated',
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(3);
    });
  });

  describe('2. Emergency Department Board & Acuity Sorting', () => {
    let pRed: any, pOrange: any, pYellow: any, pGreen: any;
    let encRed: any, encOrange: any, encYellow: any, encGreen: any;

    beforeAll(async () => {
      // Create 4 emergency patients
      pRed = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-EM-RED-${Date.now().toString().slice(-4)}`,
          title: 'Mr',
          fullName: 'Emergency Red Trauma Patient',
          gender: 'male',
          status: 'active',
        },
      });
      pOrange = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-EM-ORG-${Date.now().toString().slice(-4)}`,
          title: 'Mrs',
          fullName: 'Emergency Orange Chest Pain Patient',
          gender: 'female',
          status: 'active',
        },
      });
      pYellow = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-EM-YEL-${Date.now().toString().slice(-4)}`,
          title: 'Mr',
          fullName: 'Emergency Yellow Abdominal Pain Patient',
          gender: 'male',
          status: 'active',
        },
      });
      pGreen = await prisma.patient.create({
        data: {
          hospitalId,
          patientNo: `PAT-EM-GRN-${Date.now().toString().slice(-4)}`,
          title: 'Ms',
          fullName: 'Emergency Green Minor Laceration Patient',
          gender: 'female',
          status: 'active',
        },
      });

      // Arrived at varying times: Red arrived 10 mins ago, Green arrived 60 mins ago
      encRed = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: pRed.id,
          encounterType: 'emergency',
          encounterNo: `EM-RED-${Date.now().toString().slice(-4)}`,
          triageLevel: '1',
          status: 'open',
          arrivedAt: new Date(Date.now() - 10 * 60 * 1000),
        },
      });
      encOrange = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: pOrange.id,
          encounterType: 'emergency',
          encounterNo: `EM-ORG-${Date.now().toString().slice(-4)}`,
          triageLevel: '2',
          status: 'open',
          arrivedAt: new Date(Date.now() - 25 * 60 * 1000),
        },
      });
      encYellow = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: pYellow.id,
          encounterType: 'emergency',
          encounterNo: `EM-YEL-${Date.now().toString().slice(-4)}`,
          triageLevel: '3',
          status: 'open',
          arrivedAt: new Date(Date.now() - 40 * 60 * 1000),
        },
      });
      encGreen = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: pGreen.id,
          encounterType: 'emergency',
          encounterNo: `EM-GRN-${Date.now().toString().slice(-4)}`,
          triageLevel: '4',
          status: 'open',
          arrivedAt: new Date(Date.now() - 60 * 60 * 1000),
        },
      });
    });

    it('sorts emergency board strictly by triage acuity (Red first, regardless of arrival sequence)', async () => {
      const board = await getEmergencyBoard(hospitalId);

      const redIdx = board.findIndex((b) => b.encounterId === encRed.id);
      const orangeIdx = board.findIndex((b) => b.encounterId === encOrange.id);
      const yellowIdx = board.findIndex((b) => b.encounterId === encYellow.id);
      const greenIdx = board.findIndex((b) => b.encounterId === encGreen.id);

      expect(redIdx).toBeLessThan(orangeIdx);
      expect(orangeIdx).toBeLessThan(yellowIdx);
      expect(yellowIdx).toBeLessThan(greenIdx);

      const redItem = board[redIdx];
      expect(redItem.triageColor).toBe('Red');
      expect(redItem.triageLevel).toBe(1);
      expect(redItem.elapsedMinutes).toBeGreaterThanOrEqual(9);
    });

    it('assigns emergency doctor to patient (Take Patient)', async () => {
      const taken = await takeEmergencyPatient(hospitalId, encRed.id, emergencyDoctor.id);

      expect(taken.doctorUserId).toBe(emergencyDoctor.id);
      expect(taken.doctorUser?.name).toBe('Dr. Emergency Phase 6 Specialist');

      const careTeam = taken.careTeam as any[];
      const emMember = careTeam.find((m) => m.care_role === 'emergency_doctor');
      expect(emMember).toBeDefined();
      expect(emMember?.user_id).toBe(emergencyDoctor.id);
    });

    it('dispositions patient to OT (Emergency Stat Surgery)', async () => {
      const res = await recordEmergencyDisposition(
        hospitalId,
        encRed.id,
        emergencyDoctor.id,
        'emergency_doctor',
        {
          action: 'ot',
          otSurgeryName: 'Emergency Exploratory Laparotomy for Hemoperitoneum',
          otPriority: 'emergency',
          clinicalNotes: 'Unstable blunt abdominal trauma with positive FAST scan. Rushed to OT.',
        },
      );

      expect(res.action).toBe('ot');
      expect(res.surgery).toBeDefined();
      expect(res.surgery?.priority).toBe('emergency');
      expect(res.note).toBeDefined();
      expect(res.note?.noteType).toBe('pre_anaesthesia');
    });

    it('dispositions patient to Inpatient Ward Admission', async () => {
      const res = await recordEmergencyDisposition(
        hospitalId,
        encOrange.id,
        emergencyDoctor.id,
        'emergency_doctor',
        {
          action: 'admit',
          admissionWardId: testWard.id,
          admissionSpeciality: 'Cardiology',
          clinicalNotes: 'Troponin positive ACS. Admitted to ICCU for telemetry.',
        },
      );

      expect(res.action).toBe('admit');
      expect(res.note?.noteType).toBe('admission');

      // Verify encounter type became IPD
      const enc = await prisma.encounter.findUnique({ where: { id: encOrange.id } });
      expect(enc?.encounterType).toBe('ipd');
    });

    it('dispositions patient to Referral Out', async () => {
      const res = await recordEmergencyDisposition(
        hospitalId,
        encYellow.id,
        emergencyDoctor.id,
        'emergency_doctor',
        {
          action: 'refer_out',
          referralFacility: 'Apex Tertiary Neurosurgical Center',
          referralReason: 'Subdural hematoma requiring urgent craniotomy not available locally',
        },
      );

      expect(res.action).toBe('refer_out');
      expect(res.note?.noteType).toBe('referral_out');

      const enc = await prisma.encounter.findUnique({ where: { id: encYellow.id } });
      expect(enc?.status).toBe('discharged');
    });

    it('dispositions patient to Discharge Home', async () => {
      const res = await recordEmergencyDisposition(
        hospitalId,
        encGreen.id,
        emergencyDoctor.id,
        'emergency_doctor',
        {
          action: 'discharge_home',
          dischargeSummary: 'Superficial wound sutured under local anaesthesia. Discharged with analgesics.',
        },
      );

      expect(res.action).toBe('discharge_home');
      expect(res.note?.noteType).toBe('emergency');

      const enc = await prisma.encounter.findUnique({ where: { id: encGreen.id } });
      expect(enc?.status).toBe('completed');
    });
  });

  describe('3. Ward Care & Inpatient Rounds', () => {
    let roundNoteId: string;

    it('lists inpatients for ward rounds with metrics (LOS, bed, primary consultant, seen today)', async () => {
      const rounds = await getWardRoundsList(hospitalId, primaryConsultant.id);
      expect(rounds.length).toBeGreaterThanOrEqual(1);

      const found = rounds.find((r) => r.encounterId === ipdEncounter.id);
      expect(found).toBeDefined();
      expect(found?.patient.fullName).toBe('Phase 6 Inpatient Rounds Subject');
      expect(found?.bed?.name).toBe('Bed 601');
      expect(found?.losDays).toBeGreaterThanOrEqual(3);
      expect(found?.seenToday).toBe(false);
    });

    it('creates a signed round note and automatically posts daily doctor visit charge', async () => {
      const res = await createRoundNote(hospitalId, treatingResident.id, 'treating_doctor', {
        encounterId: ipdEncounter.id,
        subjective: 'Patient reports mild incision site pain. Bowel sounds present.',
        examination: {
          general: 'Conscious, oriented, afebrile',
          wound: 'Clean, dressing dry, no active soakage',
          drains: 'Serosanguinous fluid 25ml in 24 hours',
          pa: 'Soft, mild tenderness at subcostal port site',
        },
        assessment: 'POD-3 post lap cholecystectomy progressing well.',
        plan: 'Remove surgical drain. Start soft oral diet. Plan discharge tomorrow.',
        rate: 800,
      });

      expect(res.note).toBeDefined();
      expect(res.note.noteType).toBe('round');
      expect(res.note.status).toBe('signed');
      roundNoteId = res.note.id;

      // Verify daily doctor_visit charge posted automatically
      expect(res.charge).toBeDefined();
      expect(res.charge?.sourceType).toBe('doctor_visit');
      expect(Number(res.charge?.net)).toBe(800);
      expect(res.charge?.status).toBe('unbilled');

      // Verify primary consultant received notification alert
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'clinical_note',
          sourceId: res.note.id,
          toUserId: primaryConsultant.id,
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.alertType).toBe('round_note_documented');
    });

    it('does NOT double-post a doctor visit charge for subsequent round note on the same day', async () => {
      const res2 = await createRoundNote(hospitalId, treatingResident.id, 'treating_doctor', {
        encounterId: ipdEncounter.id,
        subjective: 'Evening check: Drain removed successfully. Tolerated soft diet.',
        assessment: 'Stable evening status.',
        plan: 'Continue oral analgesics.',
        rate: 800,
      });

      expect(res2.note).toBeDefined();
      // No duplicate charge posted
      expect(res2.charge).toBeNull();
    });

    it('allows primary consultant to reply to round note with threaded instructions', async () => {
      const reply = await replyToRoundNote(hospitalId, roundNoteId, primaryConsultant.id, 'primary_consultant', {
        content: {
          comment: 'Reviewed wound findings and labs. Drain removal approved.',
          orders: ['Tab Paracetamol 650mg SOS', 'Discharge summary drafting approved for tomorrow morning'],
        },
        freeText: 'Agreed with resident plan. Prepare discharge summary.',
      });

      expect(reply.id).toBeDefined();
      expect(reply.parentNoteId).toBe(roundNoteId);
      expect(reply.noteType).toBe('round');
      expect(reply.authorId).toBe(primaryConsultant.id);
    });

    it('updates seenToday flag to true on rounds list after round note is written', async () => {
      const rounds = await getWardRoundsList(hospitalId, primaryConsultant.id);
      const found = rounds.find((r) => r.encounterId === ipdEncounter.id);
      expect(found?.seenToday).toBe(true);
      expect(found?.latestRoundNote).toBeDefined();
    });
  });

  describe('4. Ward Duty Shift Intake Snapshot', () => {
    it('aggregates duty shift info, covered patients, handovers, alerts, and pending consults', async () => {
      const snapshot = await getDutyShiftSnapshot(hospitalId, primaryConsultant.id);

      expect(snapshot).toBeDefined();
      expect(snapshot.coveredPatientsCount).toBeGreaterThanOrEqual(0);
      expect(snapshot.incomingHandoversCount).toBeDefined();
      expect(snapshot.openAlertsCount).toBeDefined();
      expect(snapshot.pendingConsultsCount).toBeDefined();
    });
  });
});
