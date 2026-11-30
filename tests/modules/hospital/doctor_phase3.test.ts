import { prisma } from '../../../src/db/prisma';
import {
  createDraftNote,
  updateDraftNote,
  signNote,
  amendNote,
  cosignNote,
  getNote,
  listEncounterNotes,
  listPendingCosigns,
  saveNoteTemplate,
  listNoteTemplates,
  deleteNoteTemplate,
} from '../../../src/modules/hospital/doctor/notes/notes.service';
import { generateClinicalNotePdf } from '../../../src/modules/hospital/doctor/notes/notes.pdf';

describe('Doctor Portal Phase 3: Clinical Notes & Co-sign Workflow', () => {
  let hospitalId: string;
  let seniorDoctor: any;
  let residentDoctor: any;
  let testPatient: any;
  let testEncounter: any;

  beforeAll(async () => {
    // 1. Fetch active hospital
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Create senior doctor (consultant)
    seniorDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Senior Phase 3 Consultant',
        email: `dr.ph3.senior.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-SR-PH3-999',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'General Surgery',
          },
        },
      },
    });

    // 3. Create resident doctor (junior requiring cosign)
    residentDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Junior Phase 3 Resident',
        email: `dr.ph3.resident.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'treating_doctor',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-JR-PH3-111',
            registration_expiry: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Surgery Resident',
          },
        },
      },
    });

    // 4. Create patient and encounter
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-PH3-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Phase 3 Clinical Notes Patient',
        gender: 'male',
        dob: new Date('1978-04-12'),
        bloodGroup: 'O+',
        status: 'active',
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'opd',
        encounterNo: `OPD-PH3-${Date.now().toString().slice(-6)}`,
        doctorUserId: seniorDoctor.id,
        status: 'open',
      },
    });
  });

  afterAll(async () => {
    // Cleanup
    await prisma.alert.deleteMany({ where: { hospitalId, sourceType: 'clinical_note' } });
    await prisma.notification.deleteMany({ where: { hospitalId, userId: residentDoctor.id } });
    await prisma.clinicalNote.deleteMany({ where: { hospitalId, encounterId: testEncounter.id } });
    await prisma.favourite.deleteMany({ where: { hospitalId, kind: 'note_template' } });
    await prisma.encounter.deleteMany({ where: { id: testEncounter.id } });
    await prisma.patient.deleteMany({ where: { id: testPatient.id } });
    await prisma.user.deleteMany({ where: { id: { in: [seniorDoctor.id, residentDoctor.id] } } });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. DRAFT NOTES & AUTO-SAVE TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Draft Notes & Auto-Save', () => {
    let draftNoteId: string;

    it('1.1 should create draft note with structured content', async () => {
      const note = await createDraftNote(hospitalId, seniorDoctor.id, 'primary_consultant', {
        encounterId: testEncounter.id,
        noteType: 'opd_consultation',
        content: {
          chief_complaints: 'Severe epigastric pain radiating to back for 2 days',
          history_of_present_illness: 'Patient reports post-prandial vomiting and low grade fever',
          examination: {
            per_abdomen: 'Tenderness in epigastrium, soft, no guarding',
            cvs: 'S1, S2 heard, no murmurs',
          },
        },
        freeText: 'Suspected acute pancreatitis. Advised serum amylase/lipase.',
      });

      expect(note.id).toBeDefined();
      expect(note.status).toBe('draft');
      expect(note.noteType).toBe('opd_consultation');
      expect(note.authorId).toBe(seniorDoctor.id);
      expect(note.signedAt).toBeNull();
      draftNoteId = note.id;
    });

    it('1.2 should update draft note (auto-save workflow)', async () => {
      const updated = await updateDraftNote(hospitalId, draftNoteId, seniorDoctor.id, {
        content: {
          chief_complaints: 'Severe epigastric pain radiating to back for 2 days with recurrent nausea',
          examination: {
            per_abdomen: 'Mild guarding in epigastrium',
          },
        },
        freeText: 'Updated notes after preliminary blood work review.',
      });

      expect(updated.status).toBe('draft');
      expect(updated.freeText).toContain('Updated notes');
    });

    it('1.3 should list encounter notes with draft included', async () => {
      const notes = await listEncounterNotes(hospitalId, testEncounter.id, {});
      expect(notes.length).toBeGreaterThanOrEqual(1);
      expect(notes.some((n) => n.id === draftNoteId)).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. SIGNING & IMMUTABILITY TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Signing & Immutability', () => {
    let signedNoteId: string;

    it('2.1 should sign clinical note and record timestamp', async () => {
      // Create fresh note to sign
      const note = await createDraftNote(hospitalId, seniorDoctor.id, 'primary_consultant', {
        encounterId: testEncounter.id,
        noteType: 'round',
        content: {
          vitals: 'Stable. BP 120/80, Pulse 76',
          assessment: 'Post-op Day 1, recovering well',
          plan: 'Start liquids, continue IV antibiotics',
        },
      });

      const signed = await signNote(hospitalId, note.id, seniorDoctor.id, {});
      expect(signed.status).toBe('signed');
      expect(signed.signedAt).toBeInstanceOf(Date);
      signedNoteId = signed.id;
    });

    it('2.2 should prevent update on signed note in service layer (NOTE_ALREADY_SIGNED)', async () => {
      await expect(
        updateDraftNote(hospitalId, signedNoteId, seniorDoctor.id, {
          freeText: 'Attempting to sneak edits into signed note',
        }),
      ).rejects.toThrow('NOTE_ALREADY_SIGNED');
    });

    it('2.3 should block content update on signed note via PostgreSQL trigger trg_clinical_notes_immutable', async () => {
      // Direct Prisma database update bypassing service layer must fail at database trigger
      await expect(
        prisma.clinicalNote.update({
          where: { id: signedNoteId },
          data: { content: { tampered: true } },
        }),
      ).rejects.toThrow();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. AMENDMENT WORKFLOW TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Amendment Workflow', () => {
    let originalSignedNote: any;
    let amendedNote: any;

    beforeAll(async () => {
      const note = await createDraftNote(hospitalId, seniorDoctor.id, 'primary_consultant', {
        encounterId: testEncounter.id,
        noteType: 'procedure',
        content: {
          procedure_name: 'Central Venous Catheter Insertion',
          site: 'Right Internal Jugular Vein',
          guidance: 'Ultrasound guided',
          complications: 'None',
        },
      });
      originalSignedNote = await signNote(hospitalId, note.id, seniorDoctor.id, {});
    });

    it('3.1 should reject amendment on a note that is still in draft', async () => {
      const draft = await createDraftNote(hospitalId, seniorDoctor.id, 'primary_consultant', {
        encounterId: testEncounter.id,
        noteType: 'admission',
        content: { reason: 'Draft admission' },
      });

      await expect(
        amendNote(hospitalId, draft.id, seniorDoctor.id, 'doctor', {
          amendReason: 'Attempting amend on draft',
          content: { reason: 'Amended' },
        }),
      ).rejects.toThrow('CANNOT_AMEND_DRAFT');
    });

    it('3.2 should create a new amended note pointing to previousVersionId', async () => {
      amendedNote = await amendNote(hospitalId, originalSignedNote.id, seniorDoctor.id, 'primary_consultant', {
        amendReason: 'Correction of catheter depth after post-procedure chest X-ray review',
        content: {
          procedure_name: 'Central Venous Catheter Insertion',
          site: 'Right Internal Jugular Vein',
          depth_cm: '13.5 cm at skin level',
          xray_confirmation: 'Tip verified at cavoatrial junction',
        },
        freeText: 'X-ray confirmed ideal placement, no pneumothorax.',
      });

      expect(amendedNote.id).toBeDefined();
      expect(amendedNote.id).not.toBe(originalSignedNote.id);
      expect(amendedNote.status).toBe('amended');
      expect(amendedNote.previousVersionId).toBe(originalSignedNote.id);
      expect(amendedNote.amendReason).toContain('Correction of catheter depth');
      expect(amendedNote.signedAt).toBeInstanceOf(Date);
    });

    it('3.3 should preserve original note and link version history', async () => {
      const originalCheck = await getNote(hospitalId, originalSignedNote.id);
      expect(originalCheck.status).toBe('signed');
      expect(originalCheck.amendedVersions.length).toBeGreaterThanOrEqual(1);
      expect(originalCheck.amendedVersions[0].id).toBe(amendedNote.id);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. CO-SIGN WORKFLOW TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Co-sign Workflow', () => {
    let pendingNoteId: string;
    let returnedNoteId: string;

    it('4.1 should route junior note to cosign_pending with 24h deadline and trigger senior alert', async () => {
      // Junior resident creates note and signs with cosign required
      const juniorNote = await createDraftNote(hospitalId, residentDoctor.id, 'treating_doctor', {
        encounterId: testEncounter.id,
        noteType: 'emergency',
        content: {
          triage: 'Level 2 Emergency',
          complaints: 'Acute chest pain with diaphoresis',
          management: 'ECG done, Aspirin 300mg given, Troponin sent',
        },
        cosignRequired: true,
        cosignerId: seniorDoctor.id,
      });

      const signedWithCosign = await signNote(hospitalId, juniorNote.id, residentDoctor.id, {
        cosignRequired: true,
        cosignerId: seniorDoctor.id,
      });

      expect(signedWithCosign.status).toBe('cosign_pending');
      expect(signedWithCosign.cosignerId).toBe(seniorDoctor.id);
      expect(signedWithCosign.cosignDueAt).toBeInstanceOf(Date);
      pendingNoteId = signedWithCosign.id;

      // Verify clinical alert triggered for senior doctor
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'clinical_note',
          sourceId: juniorNote.id,
          toUserId: seniorDoctor.id,
          status: 'open',
        },
      });
      expect(alert).toBeTruthy();
      expect(alert?.alertType).toBe('cosign_pending');
    });

    it('4.2 should list note in senior doctor pending co-signatures queue', async () => {
      const pendingList = await listPendingCosigns(hospitalId, seniorDoctor.id);
      expect(pendingList.length).toBeGreaterThanOrEqual(1);
      expect(pendingList.some((n) => n.id === pendingNoteId)).toBe(true);
    });

    it('4.3 should allow senior consultant to co-sign with comment and close alert', async () => {
      const cosigned = await cosignNote(hospitalId, pendingNoteId, seniorDoctor.id, {
        action: 'cosign',
        comment: 'Reviewed in emergency. Concur with acute coronary syndrome workup. Admitted to ICCU.',
      });

      expect(cosigned.status).toBe('cosigned');
      expect(cosigned.cosignedAt).toBeInstanceOf(Date);
      expect(cosigned.cosignComment).toContain('Reviewed in emergency');

      // Verify alert was acknowledged/closed
      const alert = await prisma.alert.findFirst({
        where: { hospitalId, sourceType: 'clinical_note', sourceId: pendingNoteId },
      });
      expect(alert?.status).toBe('acknowledged');
    });

    it('4.4 should handle return action, sending note back to author for corrections', async () => {
      // Create another note for return flow
      const noteForReturn = await createDraftNote(hospitalId, residentDoctor.id, 'treating_doctor', {
        encounterId: testEncounter.id,
        noteType: 'admission',
        content: { summary: 'Incomplete admission note' },
        cosignRequired: true,
        cosignerId: seniorDoctor.id,
      });

      await signNote(hospitalId, noteForReturn.id, residentDoctor.id, {
        cosignRequired: true,
        cosignerId: seniorDoctor.id,
      });

      const returned = await cosignNote(hospitalId, noteForReturn.id, seniorDoctor.id, {
        action: 'return',
        comment: 'Please add past medical history and allergy verification before submitting.',
      });

      expect(returned.status).toBe('returned');
      expect(returned.cosignComment).toContain('Please add past medical history');
      returnedNoteId = returned.id;

      // Verify resident can now edit the returned note again
      const revised = await updateDraftNote(hospitalId, returnedNoteId, residentDoctor.id, {
        content: {
          summary: 'Revised admission note',
          past_history: 'Hypertension x 5 years, on Telmisartan',
        },
      });
      expect(revised.status).toBe('returned');
      expect((revised.content as any).past_history).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. NOTE TEMPLATES TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('Note Templates (Favourites)', () => {
    let templateId: string;

    it('5.1 should save reusable note template', async () => {
      const tpl = await saveNoteTemplate(hospitalId, seniorDoctor.id, {
        name: 'Standard Laparoscopic Cholecystectomy Operative Note',
        noteType: 'operation',
        content: {
          pre_op_diagnosis: 'Symptomatic cholelithiasis',
          post_op_diagnosis: 'Chronic cholecystitis with gallstones',
          procedure: 'Laparoscopic Cholecystectomy',
          findings: 'Thickened gall bladder, multiple stones, calot triangle clear',
          specimen: 'Gall bladder sent for histopathology',
        },
        shared: true,
      });

      expect(tpl.id).toBeDefined();
      expect(tpl.name).toContain('Laparoscopic Cholecystectomy');
      expect(tpl.kind).toBe('note_template');
      expect(tpl.shared).toBe(true);
      templateId = tpl.id;
    });

    it('5.2 should list templates filterable by noteType', async () => {
      const list = await listNoteTemplates(hospitalId, seniorDoctor.id, 'operation');
      expect(list.length).toBeGreaterThanOrEqual(1);
      expect(list.some((t) => t.id === templateId)).toBe(true);
    });

    it('5.3 should delete note template', async () => {
      const res = await deleteNoteTemplate(hospitalId, templateId, seniorDoctor.id);
      expect(res.success).toBe(true);

      const check = await prisma.favourite.findUnique({ where: { id: templateId } });
      expect(check).toBeNull();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. PRINT / PDF EXPORT TESTS
  // ─────────────────────────────────────────────────────────────────────────────
  describe('PDF Generation & Doctor Signature Block', () => {
    let printableNoteId: string;

    beforeAll(async () => {
      const note = await createDraftNote(hospitalId, seniorDoctor.id, 'primary_consultant', {
        encounterId: testEncounter.id,
        noteType: 'discharge_summary',
        content: {
          diagnosis: 'Acute Calculus Cholecystitis - Resolved',
          course_in_hospital: 'Patient was admitted with acute RUQ pain, ultrasound confirmed cholelithiasis. Underwent successful lap chole. Uneventful recovery.',
          discharge_vitals: { bp: '120/80', pulse: '72', temp: '98.4 F' },
          discharge_medications: [
            'Tab Paracetamol 650mg TDS x 3 days',
            'Tab Cefuroxime 500mg BD x 5 days',
            'Tab Pantoprazole 40mg OD before breakfast x 7 days',
          ],
          follow_up: 'Review in Surgical OPD after 7 days for suture removal',
        },
        freeText: 'Diet: Soft diet for 3 days, avoid heavy exertion for 2 weeks.',
      });

      const signed = await signNote(hospitalId, note.id, seniorDoctor.id, {});
      printableNoteId = signed.id;
    });

    it('6.1 should generate valid PDF Buffer for signed clinical note', async () => {
      const pdfBuffer = await generateClinicalNotePdf(hospitalId, printableNoteId);

      expect(pdfBuffer).toBeInstanceOf(Buffer);
      expect(pdfBuffer.length).toBeGreaterThan(1000);

      // PDF specification magic bytes check (%PDF-)
      const magicBytes = pdfBuffer.slice(0, 5).toString('ascii');
      expect(magicBytes).toBe('%PDF-');
    });
  });
});
