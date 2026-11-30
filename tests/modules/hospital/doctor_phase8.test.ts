import { prisma } from '../../../src/db/prisma';
import {
  recordDischargeAdvice,
  getDischargeReadiness,
  getDischargeSummaryDraft,
  recordDischargeSummary,
} from '../../../src/modules/hospital/doctor/discharge/discharge.service';
import {
  listCosignPendingNotes,
  actionCosignNote,
} from '../../../src/modules/hospital/doctor/cosign/cosign.service';
import { getDoctorDashboard } from '../../../src/modules/hospital/doctor/dashboard/dashboard.service';

describe('Doctor Portal Phase 8: Discharge Engine, Co-Sign Queue & Consolidated Dashboard', () => {
  let hospitalId: string;
  let consultantDoctor: any;
  let residentDoctor: any;
  let normalPatient: any;
  let normalEncounter: any;
  let lamaPatient: any;
  let lamaEncounter: any;
  let deathPatient: any;
  let deathEncounter: any;

  beforeAll(async () => {
    // 1. Fetch active hospital
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Consultant Doctor
    consultantDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Anand Mahindra MS FACS',
        email: `consultant.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-CONS-889900',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Surgical Oncology',
          },
        },
      },
    });

    // 3. Resident Doctor
    residentDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Tarun Verma MBBS',
        email: `resident.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'treating_doctor',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-RES-112233',
            registration_expiry: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Junior Surgical Resident',
          },
        },
      },
    });

    // 4. Patients & Encounters
    normalPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-DIS-NORM-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Phase 8 Elective Discharge Patient',
        gender: 'male',
        dob: new Date('1980-05-15'),
        bloodGroup: 'B+',
        status: 'active',
      },
    });

    normalEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: normalPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-DIS-NORM-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: consultantDoctor.id,
        revenueDoctorId: consultantDoctor.id,
        careTeam: [
          {
            user_id: consultantDoctor.id,
            care_role: 'primary_consultant',
            from: new Date().toISOString(),
            to: null,
          },
          {
            user_id: residentDoctor.id,
            care_role: 'treating_doctor',
            from: new Date().toISOString(),
            to: null,
          },
        ],
      },
    });

    lamaPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-DIS-LAMA-${Date.now().toString().slice(-6)}`,
        title: 'Mrs',
        fullName: 'Phase 8 LAMA Patient',
        gender: 'female',
        dob: new Date('1972-02-10'),
        bloodGroup: 'O+',
        status: 'active',
      },
    });

    lamaEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: lamaPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-DIS-LAMA-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: consultantDoctor.id,
      },
    });

    deathPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-DIS-DTH-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Phase 8 Expired Inpatient',
        gender: 'male',
        dob: new Date('1945-12-01'),
        bloodGroup: 'AB+',
        status: 'active',
      },
    });

    deathEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: deathPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-DIS-DTH-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: consultantDoctor.id,
      },
    });

    // 5. Add primary diagnosis and discharge prescription to normal encounter for summary pre-population
    await prisma.diagnosis.create({
      data: {
        hospitalId,
        patientId: normalPatient.id,
        encounterId: normalEncounter.id,
        code: 'K80.0',
        text: 'Calculus of gallbladder with acute cholecystitis',
        dxType: 'final',
        isPrimary: true,
        status: 'active',
        recordedBy: consultantDoctor.id,
      },
    });

    await prisma.medicationOrder.create({
      data: {
        hospitalId,
        patientId: normalPatient.id,
        encounterId: normalEncounter.id,
        prescriptionNo: `RX-DIS-${Date.now().toString().slice(-6)}`,
        context: 'discharge',
        lineNo: 1,
        name: 'Tablet Cefuroxime Axetil 500mg',
        formPrefix: 'TAB',
        dose: '500',
        doseUnit: 'mg',
        frequencyCode: 'BD',
        route: 'oral',
        durationValue: 5,
        durationUnit: 'days',
        instruction: 'After food',
        orderKind: 'scheduled',
        prescriberId: consultantDoctor.id,
        status: 'signed',
        signedAt: new Date(),
      },
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. DISCHARGE ENGINE
  // ───────────────────────────────────────────────────────────────────────────
  describe('1. Inpatient Discharge Engine & Exit Pathways', () => {
    it('advises routine elective discharge and transitions encounter status', async () => {
      const res = await recordDischargeAdvice(
        hospitalId,
        consultantDoctor.id,
        'primary_consultant',
        {
          encounterId: normalEncounter.id,
          dischargeType: 'normal',
          plannedDischargeAt: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
          dischargeInstructions: 'Maintain oral hydration, clean surgical dressings dry.',
          followUpDate: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10),
          followUpInstructions: 'Suture removal at OPD Room 12 at 10 AM.',
          transportMode: 'own_transport',
        },
      );

      expect(res.success).toBe(true);
      expect(res.dischargeType).toBe('normal');

      const enc = await prisma.encounter.findUnique({ where: { id: normalEncounter.id } });
      expect(enc?.status).toBe('discharge_advised');
    });

    it('records LAMA discharge advice with counseling note', async () => {
      const res = await recordDischargeAdvice(
        hospitalId,
        consultantDoctor.id,
        'primary_consultant',
        {
          encounterId: lamaEncounter.id,
          dischargeType: 'lama',
          lamaReason: 'Financial constraints and preference for alternative treatment',
          lamaRiskCounseling:
            'Treated doctor explained the risk of severe sepsis, organ failure and death due to premature cessation of IV antibiotics.',
          lamaAttendantName: 'Mr. Rakesh Verma (Spouse)',
          dischargeInstructions: 'Oral antibiotics given SOS; return immediately if fever spikes.',
        },
      );

      expect(res.success).toBe(true);
      expect(res.dischargeType).toBe('lama');
      expect(res.note).toBeDefined();
      expect(res.note.noteType).toBe('lama_advice');
      expect(res.note.status).toBe('signed');

      const enc = await prisma.encounter.findUnique({ where: { id: lamaEncounter.id } });
      expect(enc?.status).toBe('discharge_advised');
    });

    it('records Death Certificate and CPR resuscitation notes, transitioning encounter to expired', async () => {
      const deathTime = new Date();

      const res = await recordDischargeAdvice(
        hospitalId,
        consultantDoctor.id,
        'primary_consultant',
        {
          encounterId: deathEncounter.id,
          dischargeType: 'death',
          deathTime: deathTime.toISOString(),
          immediateCause: 'Refractory Septic Shock with Multi-Organ Failure',
          antecedentCause: 'Severe Hospital-Acquired Pneumonia',
          underlyingCause: 'Chronic Obstructive Pulmonary Disease (COPD Stage IV)',
          resuscitationAttempted: true,
          resuscitationSummary:
            'ACLS CPR performed for 35 minutes. 5 doses of IV Adrenaline given. Asystole persisted on rhythm strip. Declared dead at bedside.',
        },
      );

      expect(res.success).toBe(true);
      expect(res.dischargeType).toBe('death');
      expect(res.note).toBeDefined();
      expect(res.note.noteType).toBe('death');
      expect(res.note.status).toBe('signed');

      const enc = await prisma.encounter.findUnique({ where: { id: deathEncounter.id } });
      expect(enc?.status).toBe('expired');
      expect(enc?.expiredAt).toBeDefined();

      // Verify resuscitation child note was created
      const cprNote = await prisma.clinicalNote.findFirst({
        where: { encounterId: deathEncounter.id, noteType: 'resuscitation' },
      });
      expect(cprNote).toBeDefined();
      expect(cprNote?.parentNoteId).toBe(res.note.id);
    });

    it('evaluates discharge readiness checklist gates', async () => {
      const readiness = await getDischargeReadiness(hospitalId, normalEncounter.id);

      expect(readiness.encounterId).toBe(normalEncounter.id);
      expect(readiness.gates.dischargeAdvised).toBe(true);
      expect(readiness.gates.dischargeMedicationsPrescribed).toBe(true);
      expect(readiness.gates.diagnosticResultsCleared).toBe(true);

      // Summary note not yet signed -> overallReady must be false
      expect(readiness.gates.dischargeSummarySigned).toBe(false);
      expect(readiness.overallReady).toBe(false);
    });

    it('auto-populates draft discharge summary aggregating diagnoses and discharge prescriptions', async () => {
      const draft = await getDischargeSummaryDraft(hospitalId, normalEncounter.id);

      expect(draft.patient.fullName).toBe('Phase 8 Elective Discharge Patient');
      expect(draft.diagnoses.length).toBeGreaterThanOrEqual(1);
      expect(draft.diagnoses[0].code).toBe('K80.0');
      expect(draft.dischargeMedications.length).toBeGreaterThanOrEqual(1);
      expect(draft.dischargeMedications[0].name).toBe('Tablet Cefuroxime Axetil 500mg');
    });

    it('creates and signs final Discharge Summary note and clears discharge readiness gate', async () => {
      const summaryNote = await recordDischargeSummary(
        hospitalId,
        consultantDoctor.id,
        'primary_consultant',
        {
          encounterId: normalEncounter.id,
          hospitalCourse:
            '44-year-old male admitted with acute calculous cholecystitis. Managed conservatively with IV hydration, analgesics and antibiotics. Symptoms resolved completely. Tolerating oral diet well without abdominal pain or nausea.',
          conditionAtDischarge: 'Stable, afebrile, vitals normal, soft abdomen without tenderness.',
          dischargeVitals: { bp: '120/80 mmHg', pulse: 74, temp: 98.4, spo2: 99 },
          dietaryAdvice: 'Low fat, high fiber diet. Avoid oily and spicy foods.',
          activityAdvice: 'Normal daily activities permitted; avoid heavy weight lifting (>10 kg) for 2 weeks.',
          followUpDate: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10),
          urgentWarningSigns: [
            'Severe abdominal pain',
            'High fever or chills',
            'Persistent vomiting',
            'Jaundice (yellowish discoloration of eyes/skin)',
          ],
        },
      );

      expect(summaryNote).toBeDefined();
      expect(summaryNote.noteType).toBe('discharge_summary');
      expect(summaryNote.status).toBe('signed');

      // Now readiness should be completely cleared
      const readiness = await getDischargeReadiness(hospitalId, normalEncounter.id);
      expect(readiness.gates.dischargeSummarySigned).toBe(true);
      expect(readiness.overallReady).toBe(true);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. CO-SIGN QUEUE
  // ───────────────────────────────────────────────────────────────────────────
  describe('2. Senior Consultant Co-Sign Queue & Review', () => {
    let juniorNote: any;

    it('creates a note requiring consultant co-signature in cosign_pending status', async () => {
      juniorNote = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          patientId: normalPatient.id,
          encounterId: normalEncounter.id,
          noteType: 'round',
          content: {
            subjective: 'Patient feeling much better, pain score 1/10.',
            objective: 'Pulse 76, BP 122/82, Chest clear, Abdomen soft non-tender.',
            assessment: 'Post-op recovery proceeding on schedule.',
            plan: 'Discharge advised for tomorrow.',
          },
          freeText: 'Patient feeling much better. Routine post-op recovery.',
          authorId: residentDoctor.id,
          authorRole: 'treating_doctor',
          status: 'cosign_pending',
          cosignRequired: true,
          cosignerId: consultantDoctor.id,
          cosignDueAt: new Date(Date.now() + 24 * 3600 * 1000),
        },
      });

      expect(juniorNote.status).toBe('cosign_pending');
      expect(juniorNote.cosignerId).toBe(consultantDoctor.id);
    });

    it('lists pending notes in consultant co-sign inbox', async () => {
      const inbox = await listCosignPendingNotes(hospitalId, consultantDoctor.id);
      expect(inbox.length).toBeGreaterThanOrEqual(1);
      const found = inbox.find((n) => n.id === juniorNote.id);
      expect(found).toBeDefined();
      expect(found?.author.name).toBe('Dr. Tarun Verma MBBS');
    });

    it('returns note for correction with mandatory feedback comment', async () => {
      const returned = await actionCosignNote(
        hospitalId,
        juniorNote.id,
        consultantDoctor.id,
        {
          action: 'return',
          comment: 'Please specify the exact wound inspection findings and drain output in mL before discharge.',
        },
      );

      expect(returned.status).toBe('returned');
      expect(returned.cosignComment).toContain('wound inspection findings');

      // Verify notification sent to resident
      const notif = await prisma.notification.findFirst({
        where: {
          userId: residentDoctor.id,
          type: 'note_returned',
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(notif).toBeDefined();
      expect(notif?.body).toContain('wound inspection findings');
    });

    it('co-signs and approves corrected note', async () => {
      // Junior doctor updates and resubmits note
      await prisma.clinicalNote.update({
        where: { id: juniorNote.id },
        data: {
          status: 'cosign_pending',
          freeText: 'Wound clean, dry, healthy margins. Drain output 15 mL serous. Fit for discharge.',
        },
      });

      const approved = await actionCosignNote(
        hospitalId,
        juniorNote.id,
        consultantDoctor.id,
        {
          action: 'cosign',
          comment: 'Reviewed and approved. Ready for discharge.',
        },
      );

      expect(approved.status).toBe('cosigned');
      expect(approved.cosignedAt).toBeDefined();
      expect(approved.cosignComment).toBe('Reviewed and approved. Ready for discharge.');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. CONSOLIDATED DOCTOR DASHBOARD
  // ───────────────────────────────────────────────────────────────────────────
  describe('3. Consolidated Doctor Dashboard Workload Aggregator', () => {
    it('aggregates OPD queue, inpatients, diagnostics, alerts, surgeries, and co-sign workload', async () => {
      const dashboard = await getDoctorDashboard(hospitalId, consultantDoctor.id);

      expect(dashboard).toBeDefined();
      expect(dashboard.doctor.id).toBe(consultantDoctor.id);

      // OPD workload
      expect(dashboard.opd).toHaveProperty('totalTokens');
      expect(dashboard.opd).toHaveProperty('waiting');
      expect(dashboard.opd).toHaveProperty('withDoctor');
      expect(dashboard.opd).toHaveProperty('completed');

      // Inpatient Census
      expect(dashboard.inpatients.totalAdmitted).toBeGreaterThanOrEqual(1);
      expect(dashboard.inpatients.patients.some((p: any) => p.encounterId === normalEncounter.id)).toBe(true);

      // Diagnostic Results & Critical Alerts
      expect(dashboard.diagnostics).toHaveProperty('unreviewedResultsCount');
      expect(dashboard.diagnostics).toHaveProperty('unacknowledgedCriticalCount');

      // Active Alerts
      expect(dashboard.alerts).toHaveProperty('activeAlertsCount');

      // Surgeries
      expect(dashboard.surgeries).toHaveProperty('count');

      // Co-sign inbox counter
      expect(dashboard.cosign).toHaveProperty('pendingNotesCount');

      // Revenue Attribution
      expect(dashboard.revenue).toHaveProperty('chargesCountToday');
      expect(dashboard.revenue).toHaveProperty('revenueAmountToday');
    });
  });
});
