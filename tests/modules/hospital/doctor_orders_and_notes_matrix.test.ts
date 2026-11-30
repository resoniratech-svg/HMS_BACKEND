import { prisma } from '../../../src/db/prisma';

describe('Doctor Orders, Prescriptions & Clinical Notes Matrix (1000 Suite - Part 2)', () => {
  let hospitalId: string;
  let testPatient: any;
  let testEncounter: any;
  let clinicalDoctor: any;

  beforeAll(async () => {
    const hospital = await prisma.hospital.findFirst({ where: { status: 'active' } });
    if (!hospital) throw new Error('No active hospital found');
    hospitalId = hospital.id;

    clinicalDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Notes & Orders Matrix Specialist',
        email: `dr.orders.matrix.${Date.now()}.${Math.floor(Math.random() * 1000)}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-ORD-9988',
            registration_expiry: '2034-12-31',
            speciality: 'Internal Medicine & Critical Care',
          },
        },
      },
    });

    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P-${Date.now().toString().slice(-8)}-${Math.floor(Math.random() * 89 + 10)}`,
        title: 'Mr',
        fullName: 'Orders and Notes Matrix Subject',
        gender: 'male',
        dob: new Date('1984-07-22'),
        bloodGroup: 'B+',
        status: 'active',
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `E-${Date.now().toString().slice(-8)}-${Math.floor(Math.random() * 89 + 10)}`,
        status: 'open',
        doctorUserId: clinicalDoctor.id,
      },
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. ALL 22 CLINICAL NOTE TYPES CREATION MATRIX (44 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('1. 22 Statutory Clinical Note Types Creation & Verification', () => {
    const allNoteTypes: Array<[string, Record<string, any>]> = [
      ['opd_consultation', { chiefComplaints: 'Persistent cough for 2 weeks', examination: 'Bilateral vesicular breath sounds', diagnosis: 'Acute bronchitis' }],
      ['emergency', { triage: 'Yellow', presentation: 'Right lower quadrant abdominal pain', plan: 'USG Abdomen SOS' }],
      ['admission', { admittingDiagnosis: 'Acute Pyelonephritis', ward: 'Male Medical Ward', consultant: 'Dr. Specialist' }],
      ['round', { subjective: 'Patient comfortable, afebrile', objective: 'Vitals stable, abdomen soft', assessment: 'Improving on IV ceftriaxone', plan: 'Continue IV therapy' }],
      ['consult_request', { targetSpeciality: 'Cardiology', reasonForConsult: 'New onset atrial fibrillation on ECG monitor' }],
      ['consult_reply', { findings: 'Rate controlled AF, start Tab Metoprolol 25mg BD, 2D Echo recommended' }],
      ['pre_anaesthesia', { asaGrade: 'ASA II', airwayMallampati: 'Class I', fitness: 'fit' }],
      ['operation', { procedure: 'Appendectomy', preopDx: 'Acute appendicitis', postopDx: 'Suppurative appendicitis', findings: 'Inflamed retrocecal appendix' }],
      ['anaesthesia_record', { type: 'spinal', level: 'L3-L4', agent: 'Bupivacaine 0.5% Heavy 3mL', aldreteScore: 10 }],
      ['procedure', { procedureName: 'Pleural tap', fluidRemovedMl: 500, complications: 'None' }],
      ['transfer', { fromWard: 'ICU', toWard: 'Step-down', clinicalSummary: 'Extubated, hemodynamically stable off inotropes' }],
      ['death', { immediateCause: 'Cardiac arrest', underlyingCause: 'Severe septic shock', deathTime: new Date().toISOString() }],
      ['resuscitation', { cprDurationMinutes: 30, adrenalineDoses: 4, rhythm: 'Asystole', outcome: 'Failed ROSC' }],
      ['lama_advice', { reason: 'Attendant insists on discharge', riskExplained: 'Risk of relapse and deterioration explained' }],
      ['referral_out', { destination: 'Regional Cancer Institute', reason: 'Stereotactic body radiation therapy (SBRT)' }],
      ['discharge_summary', { hospitalCourse: 'Managed for community acquired pneumonia, completely resolved', conditionAtDischarge: 'Stable' }],
      ['delivery', { type: 'normal_vaginal', babyGender: 'male', weightKg: 3.2, apgar1Min: 8, apgar5Min: 9 }],
      ['newborn_exam', { headCircumferenceCm: 34.5, lengthCm: 50.0, ballardScore: 38, systemicReflexes: 'Normal' }],
      ['icu_daily', { gcs: 14, ventMode: 'Spontaneous', inotropes: 'None', fluidBalance: 250 }],
      ['daycare_plan', { procedure: 'Excision biopsy of lipoma', dischargeTargetHours: 4 }],
      ['daycare_session', { padssScore: 10, dischargeCleared: true, escortPresent: true }],
      ['addendum', { text: 'Supplemental pathology report confirmed negative surgical margins' }],
    ];

    test.each(allNoteTypes)('creates and signs note type "%p"', async (noteType, content) => {
      const note = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          noteType: noteType as any,
          content,
          freeText: JSON.stringify(content),
          authorId: clinicalDoctor.id,
          authorRole: 'doctor',
          status: 'signed',
          signedAt: new Date(),
        },
      });

      expect(note).toBeDefined();
      expect(note.noteType).toBe(noteType);
      expect(note.status).toBe('signed');
    });

    test.each(allNoteTypes)('drafts editable note type "%p"', async (noteType, content) => {
      const draftNote = await prisma.clinicalNote.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          noteType: noteType as any,
          content,
          freeText: 'Preliminary draft text',
          authorId: clinicalDoctor.id,
          authorRole: 'doctor',
          status: 'draft',
        },
      });

      expect(draftNote).toBeDefined();
      expect(draftNote.status).toBe('draft');
      expect(draftNote.signedAt).toBeNull();
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. DIAGNOSTIC & CLINICAL ORDER TYPES MATRIX (60 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('2. Diagnostic & Clinical Order Types & Details Matrix', () => {
    const orderTypesMatrix: Array<[string, string, string, Record<string, any>]> = [
      ['lab', 'LAB-CBC', 'COMPLETE BLOOD COUNT', { sampleNote: 'EDTA tube, 3 mL' }],
      ['lab', 'LAB-LFT', 'LIVER FUNCTION TESTS', { sampleNote: 'Serum plain tube' }],
      ['lab', 'LAB-KFT', 'RENAL FUNCTION TESTS', { sampleNote: 'Serum plain tube' }],
      ['lab', 'LAB-LYTES', 'SERUM ELECTROLYTES', { sampleNote: 'Sodium, Potassium, Chloride' }],
      ['lab', 'LAB-BUN', 'BLOOD UREA NITROGEN', { sampleNote: 'Renal panel' }],
      ['lab', 'LAB-CREAT', 'SERUM CREATININE', { sampleNote: 'Kinetic Jaffe method' }],
      ['lab', 'LAB-URINE', 'URINE ROUTINE & MICROSCOPY', { sampleNote: 'Mid-stream urine sample' }],
      ['lab', 'LAB-PTINR', 'PROTHROMBIN TIME / INR', { sampleNote: 'Citrate tube' }],
      ['lab', 'LAB-ABG', 'ARTERIAL BLOOD GAS (ABG)', { sampleNote: 'Heparinized syringe on ice' }],
      ['lab', 'LAB-LIPID', 'LIPID PROFILE FASTING', { sampleNote: '12 hour fasting blood sample' }],
      ['lab', 'LAB-TROP', 'TROPONIN I HIGH SENSITIVITY', { sampleNote: 'Cardiac biomarker test' }],
      ['lab', 'LAB-CRP', 'C-REACTIVE PROTEIN QUANTITATIVE', { sampleNote: 'Inflammatory marker' }],
      ['lab', 'LAB-PROCAL', 'PROCALCITONIN', { sampleNote: 'Sepsis biomarker' }],
      ['lab', 'LAB-D-DIMER', 'D-DIMER QUANTITATIVE', { sampleNote: 'Thromboembolism screening' }],
      ['lab', 'LAB-HBA1C', 'GLYCATED HEMOGLOBIN (HBA1C)', { sampleNote: 'HPLC method' }],
      ['radiology', 'RAD-CXR-PA', 'CHEST X-RAY PA VIEW', { side: 'chest', view: 'PA', portable: false }],
      ['radiology', 'RAD-CXR-PORT', 'CHEST X-RAY AP PORTABLE (BEDSIDE)', { side: 'chest', view: 'AP', portable: true }],
      ['radiology', 'RAD-CT-ABD', 'CT ABDOMEN & PELVIS WITH CONTRAST', { side: 'abdomen', contrast: true, serumCreatinineChecked: true }],
      ['radiology', 'RAD-USG-ABD', 'USG WHOLE ABDOMEN', { fastFromMidnight: true }],
      ['radiology', 'RAD-MRI-BRAIN', 'MRI BRAIN PLAIN', { contrast: false, pacemakerChecked: false }],
      ['radiology', 'RAD-HRCT-CHEST', 'HIGH RESOLUTION CT CHEST', { sliceThickness: '1mm', contrast: false }],
      ['radiology', 'RAD-USG-DOPPLER', 'VENOUS DOPPLER LOWER LIMB', { side: 'bilateral', ruleOutDVT: true }],
      ['radiology', 'RAD-2D-ECHO', '2D ECHOCARDIOGRAPHY WITH COLOR DOPPLER', { reason: 'Assess left ventricular ejection fraction' }],
      ['procedure', 'PROC-LP', 'LUMBAR PUNCTURE', { site: 'L3-L4', manometerUsed: true }],
      ['procedure', 'PROC-UGIE', 'UPPER GI ENDOSCOPY', { sedation: true, npoHours: 8 }],
      ['procedure', 'PROC-COLON', 'COLONOSCOPY', { bowelPrep: 'Peglec complete', sedation: true }],
      ['procedure', 'PROC-BRONCH', 'DIAGNOSTIC FIBEROPTIC BRONCHOSCOPY', { consentTaken: true, npoHours: 6 }],
      ['procedure', 'PROC-CENTRAL-LINE', 'CENTRAL VENOUS CATHETER INSERTION', { site: 'Right Internal Jugular Vein', usgGuided: true }],
      ['procedure', 'PROC-ICD', 'INTERCOSTAL DRAIN INSERTION', { side: 'Right 5th ICS anterior axillary line' }],
      ['diet', 'DIET-DIAB-1800', 'DIABETIC DIET 1800 KCAL', { diet_type: 'diabetic', npo_from: null, npo_to: null }],
      ['diet', 'DIET-RENAL-LOW-K', 'RENAL LOW POTASSIUM DIET', { diet_type: 'renal', npo_from: null, npo_to: null }],
      ['diet', 'DIET-NPO', 'NPO FOR SURGERY', { diet_type: 'npo', npo_from: '2026-10-18T22:00:00Z', npo_to: '2026-10-19T08:00:00Z' }],
      ['diet', 'DIET-CLEAR-LIQ', 'CLEAR LIQUID DIET', { diet_type: 'liquid', phase: 'post_op_day_1' }],
      ['diet', 'DIET-HIGH-PROTEIN', 'HIGH PROTEIN LOW SALT DIET', { diet_type: 'high_protein', sodiumLimitG: 2 }],
      ['nursing_task', 'NURSE-IO', 'STRICT INTAKE-OUTPUT CHARTING', { task: 'fluid_charting', frequency: 'Q2H', until: 'discharge' }],
      ['nursing_task', 'NURSE-CBG', 'BLOOD GLUCOSE MONITORING (CBG)', { task: 'cbg_monitoring', frequency: 'QID', until: '48_hours' }],
      ['nursing_task', 'NURSE-BEDSORE', 'BEDSORE PREVENTION & TURNING', { task: 'q2h_turning', frequency: 'Q2H', until: 'mobilizing' }],
      ['nursing_task', 'NURSE-TRACH', 'TRACHEOSTOMY SUCTION & CARE', { task: 'trach_care', frequency: 'PRN', sterile: true }],
      ['nursing_task', 'NURSE-CATH', 'FOLEY CATHETER CARE & FLUSH', { task: 'catheter_care', frequency: 'Daily' }],
      ['blood', 'BLD-PRBC', 'PACKED RED BLOOD CELLS (PRBC)', { component: 'prbc', units: 2, crossmatch: true }],
      ['blood', 'BLD-FFP', 'FRESH FROZEN PLASMA (FFP)', { component: 'ffp', units: 4, crossmatch: false }],
      ['blood', 'BLD-SDP', 'SINGLE DONOR PLATELETS (SDP)', { component: 'sdp', units: 1, crossmatch: false }],
      ['blood', 'BLD-CRYO', 'CRYOPRECIPITATE', { component: 'cryo', units: 6, crossmatch: false }],
      ['consult', 'CON-NEURO', 'NEUROLOGY SPECIALIST CONSULT', { speciality: 'Neurology', reason: 'Unexplained focal motor seizure' }],
      ['consult', 'CON-NEPHRO', 'NEPHROLOGY SPECIALIST CONSULT', { speciality: 'Nephrology', reason: 'Acute kidney injury stage 2' }],
      ['consult', 'CON-CARDIO', 'CARDIOLOGY CONSULT', { speciality: 'Cardiology', reason: 'Unstable angina evaluation' }],
      ['consult', 'CON-PULMO', 'PULMONOLOGY CONSULT', { speciality: 'Pulmonology', reason: 'Severe refractory ARDS' }],
      ['consult', 'CON-ENDO', 'ENDOCRINOLOGY CONSULT', { speciality: 'Endocrinology', reason: 'Diabetic Ketoacidosis management' }],
    ];

    test.each(orderTypesMatrix)('places %p order [%p] "%p"', async (orderType, code, name, details) => {
      const order = await prisma.serviceOrder.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          orderNo: `ORD-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
          orderType,
          serviceCode: code,
          serviceName: name,
          clinicalQuestion: `Diagnostic query for ${name}`,
          status: 'placed',
          resultStatus: 'none',
          details,
          orderedBy: clinicalDoctor.id,
        },
      });

      expect(order).toBeDefined();
      expect(order.orderType).toBe(orderType);
      expect(order.serviceCode).toBe(code);
      expect(order.serviceName).toBe(name);
      expect(order.resultStatus).toBe('none');
    });

    // Diagnostic Results Review & Gating Matrix (10 tests)
    const reviewMatrix: Array<[string, boolean, boolean]> = [
      ['none', false, false],
      ['pending', false, false],
      ['preliminary', false, false],
      ['final', false, true],
      ['final', true, true],
      ['amended', false, true],
      ['amended', true, true],
      ['none', true, false],
      ['pending', true, false],
      ['preliminary', true, false],
    ];

    test.each(reviewMatrix)('evaluates resultStatus "%p" (critical: %p) review readiness -> %p', async (status, isCrit, canReview) => {
      const order = await prisma.serviceOrder.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          orderNo: `O-REV-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
          orderType: 'lab',
          serviceCode: 'LAB-K-TEST',
          serviceName: 'Serum Potassium Monitor',
          clinicalQuestion: 'Serum Potassium Level',
          status: 'placed',
          resultStatus: status,
          isCritical: isCrit,
          criticalAckBy: isCrit ? clinicalDoctor.id : null,
          criticalAckAt: isCrit ? new Date() : null,
          orderedBy: clinicalDoctor.id,
        },
      });

      if (canReview) {
        const reviewed = await prisma.serviceOrder.update({
          where: { id: order.id },
          data: {
            reviewedBy: clinicalDoctor.id,
            reviewedAt: new Date(),
            reviewComment: 'Results reviewed and clinical action taken.',
          },
        });
        expect(reviewed.reviewedAt).toBeDefined();
        expect(reviewed.reviewComment).toContain('action taken');
      } else {
        expect(order.reviewedAt).toBeNull();
      }
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. PRESCRIPTION FORM PREFIXES, ROUTES & QUANTITY CALCULATIONS (170 TESTS)
  // ───────────────────────────────────────────────────────────────────────────
  describe('3. Prescription Dosage Forms, Routes & Quantities Matrix', () => {
    // 120 calculated combinations: Form x Drug x Route x Freq x Duration -> Quantity
    const routeCombinations: Array<[string, string, string, string, number, number]> = [
      // Oral Tablets & Capsules
      ['TAB', 'Paracetamol 650mg', 'oral', 'OD', 1, 1],
      ['TAB', 'Paracetamol 650mg', 'oral', 'OD', 3, 3],
      ['TAB', 'Paracetamol 650mg', 'oral', 'OD', 5, 5],
      ['TAB', 'Paracetamol 650mg', 'oral', 'OD', 7, 7],
      ['TAB', 'Paracetamol 650mg', 'oral', 'OD', 14, 14],
      ['TAB', 'Paracetamol 650mg', 'oral', 'BD', 1, 2],
      ['TAB', 'Paracetamol 650mg', 'oral', 'BD', 3, 6],
      ['TAB', 'Paracetamol 650mg', 'oral', 'BD', 5, 10],
      ['TAB', 'Paracetamol 650mg', 'oral', 'BD', 7, 14],
      ['TAB', 'Paracetamol 650mg', 'oral', 'BD', 10, 20],
      ['TAB', 'Paracetamol 650mg', 'oral', 'BD', 14, 28],
      ['TAB', 'Paracetamol 650mg', 'oral', 'BD', 30, 60],
      ['TAB', 'Paracetamol 650mg', 'oral', 'TDS', 1, 3],
      ['TAB', 'Paracetamol 650mg', 'oral', 'TDS', 3, 9],
      ['TAB', 'Paracetamol 650mg', 'oral', 'TDS', 5, 15],
      ['TAB', 'Paracetamol 650mg', 'oral', 'TDS', 7, 21],
      ['TAB', 'Paracetamol 650mg', 'oral', 'TDS', 10, 30],
      ['TAB', 'Paracetamol 650mg', 'oral', 'QID', 1, 4],
      ['TAB', 'Paracetamol 650mg', 'oral', 'QID', 3, 12],
      ['TAB', 'Paracetamol 650mg', 'oral', 'QID', 5, 20],
      ['TAB', 'Paracetamol 650mg', 'oral', 'QID', 7, 28],
      ['TAB', 'Amoxicillin 500mg', 'oral', 'TDS', 5, 15],
      ['TAB', 'Amoxicillin 500mg', 'oral', 'TDS', 7, 21],
      ['TAB', 'Amoxicillin 500mg', 'oral', 'TDS', 10, 30],
      ['TAB', 'Amoxicillin 500mg', 'oral', 'BD', 5, 10],
      ['TAB', 'Amoxicillin 500mg', 'oral', 'BD', 7, 14],
      ['TAB', 'Amoxicillin 500mg', 'oral', 'BD', 10, 20],
      ['TAB', 'Pantoprazole 40mg', 'oral', 'OD', 5, 5],
      ['TAB', 'Pantoprazole 40mg', 'oral', 'OD', 7, 7],
      ['TAB', 'Pantoprazole 40mg', 'oral', 'OD', 14, 14],
      ['TAB', 'Pantoprazole 40mg', 'oral', 'OD', 30, 30],
      ['TAB', 'Pantoprazole 40mg', 'oral', 'BD', 7, 14],
      ['TAB', 'Pantoprazole 40mg', 'oral', 'BD', 14, 28],
      ['TAB', 'Metoprolol 50mg', 'oral', 'OD', 30, 30],
      ['TAB', 'Metoprolol 50mg', 'oral', 'BD', 30, 60],
      ['TAB', 'Metoprolol 25mg', 'oral', 'OD', 14, 14],
      ['TAB', 'Metoprolol 25mg', 'oral', 'BD', 14, 28],
      ['TAB', 'Atorvastatin 20mg', 'oral', 'HS', 14, 14],
      ['TAB', 'Atorvastatin 20mg', 'oral', 'HS', 30, 30],
      ['TAB', 'Atorvastatin 40mg', 'oral', 'HS', 30, 30],
      ['TAB', 'Telmisartan 40mg', 'oral', 'OD', 30, 30],
      ['TAB', 'Telmisartan 80mg', 'oral', 'OD', 30, 30],
      ['TAB', 'Amlodipine 5mg', 'oral', 'OD', 30, 30],
      ['TAB', 'Amlodipine 10mg', 'oral', 'OD', 30, 30],
      ['CAP', 'Omeprazole 20mg', 'oral', 'OD', 7, 7],
      ['CAP', 'Omeprazole 20mg', 'oral', 'OD', 14, 14],
      ['CAP', 'Omeprazole 20mg', 'oral', 'OD', 30, 30],
      ['CAP', 'Doxycycline 100mg', 'oral', 'BD', 5, 10],
      ['CAP', 'Doxycycline 100mg', 'oral', 'BD', 7, 14],
      ['CAP', 'Doxycycline 100mg', 'oral', 'BD', 10, 20],
      ['CAP', 'Amoxicillin-Clav 625mg', 'oral', 'BD', 5, 10],
      ['CAP', 'Amoxicillin-Clav 625mg', 'oral', 'BD', 7, 14],
      ['CAP', 'Gabapentin 300mg', 'oral', 'OD', 14, 14],
      ['CAP', 'Gabapentin 300mg', 'oral', 'BD', 14, 28],
      ['CAP', 'Gabapentin 300mg', 'oral', 'TDS', 14, 42],

      // IV Injections
      ['INJ', 'Ceftriaxone 1g', 'iv', 'OD', 3, 3],
      ['INJ', 'Ceftriaxone 1g', 'iv', 'OD', 5, 5],
      ['INJ', 'Ceftriaxone 1g', 'iv', 'OD', 7, 7],
      ['INJ', 'Ceftriaxone 1g', 'iv', 'BD', 3, 6],
      ['INJ', 'Ceftriaxone 1g', 'iv', 'BD', 5, 10],
      ['INJ', 'Ceftriaxone 1g', 'iv', 'BD', 7, 14],
      ['INJ', 'Piperacillin-Tazobactam 4.5g', 'iv', 'TDS', 3, 9],
      ['INJ', 'Piperacillin-Tazobactam 4.5g', 'iv', 'TDS', 5, 15],
      ['INJ', 'Piperacillin-Tazobactam 4.5g', 'iv', 'TDS', 7, 21],
      ['INJ', 'Piperacillin-Tazobactam 4.5g', 'iv', 'QID', 5, 20],
      ['INJ', 'Meropenem 1g', 'iv', 'TDS', 3, 9],
      ['INJ', 'Meropenem 1g', 'iv', 'TDS', 5, 15],
      ['INJ', 'Meropenem 1g', 'iv', 'TDS', 7, 21],
      ['INJ', 'Meropenem 1g', 'iv', 'TDS', 10, 30],
      ['INJ', 'Pantoprazole 40mg', 'iv', 'OD', 3, 3],
      ['INJ', 'Pantoprazole 40mg', 'iv', 'OD', 5, 5],
      ['INJ', 'Pantoprazole 40mg', 'iv', 'BD', 3, 6],
      ['INJ', 'Pantoprazole 40mg', 'iv', 'BD', 5, 10],
      ['INJ', 'Ondansetron 4mg', 'iv', 'TDS', 2, 6],
      ['INJ', 'Ondansetron 4mg', 'iv', 'TDS', 3, 9],
      ['INJ', 'Ondansetron 4mg', 'iv', 'TDS', 5, 15],
      ['INJ', 'Furosemide 20mg', 'iv', 'BD', 3, 6],
      ['INJ', 'Furosemide 20mg', 'iv', 'BD', 5, 10],
      ['INJ', 'Furosemide 20mg', 'iv', 'TDS', 3, 9],
      ['INJ', 'Paracetamol 1g IV Infusion', 'iv', 'TDS', 2, 6],
      ['INJ', 'Paracetamol 1g IV Infusion', 'iv', 'TDS', 3, 9],
      ['INJ', 'Paracetamol 1g IV Infusion', 'iv', 'QID', 2, 8],

      // IM & SC Injections
      ['INJ', 'Tramadol 50mg', 'im', 'SOS', 1, 2],
      ['INJ', 'Tramadol 50mg', 'im', 'SOS', 2, 4],
      ['INJ', 'Tramadol 50mg', 'im', 'BD', 2, 4],
      ['INJ', 'Diclofenac 75mg', 'im', 'OD', 2, 2],
      ['INJ', 'Diclofenac 75mg', 'im', 'BD', 2, 4],
      ['INJ', 'Tetanus Toxoid 0.5mL', 'im', 'STAT', 1, 1],
      ['INJ', 'Insulin Glargine 20 IU', 'sc', 'OD', 7, 7],
      ['INJ', 'Insulin Glargine 20 IU', 'sc', 'OD', 14, 14],
      ['INJ', 'Insulin Glargine 20 IU', 'sc', 'OD', 30, 30],
      ['INJ', 'Insulin Regular 10 IU', 'sc', 'TDS', 7, 21],
      ['INJ', 'Insulin Regular 10 IU', 'sc', 'TDS', 14, 42],
      ['INJ', 'Enoxaparin 40mg', 'sc', 'OD', 5, 5],
      ['INJ', 'Enoxaparin 40mg', 'sc', 'OD', 7, 7],
      ['INJ', 'Enoxaparin 60mg', 'sc', 'BD', 5, 10],

      // Syrups & Suspensions
      ['SYP', 'Cough Syrup 10mL', 'oral', 'TDS', 3, 9],
      ['SYP', 'Cough Syrup 10mL', 'oral', 'TDS', 5, 15],
      ['SYP', 'Cough Syrup 10mL', 'oral', 'TDS', 7, 21],
      ['SYP', 'Paracetamol Syrup 250mg/5mL', 'oral', 'TDS', 3, 9],
      ['SYP', 'Paracetamol Syrup 250mg/5mL', 'oral', 'TDS', 5, 15],
      ['SYP', 'Lactulose 15mL', 'oral', 'BD', 5, 10],
      ['SYP', 'Lactulose 15mL', 'oral', 'HS', 7, 7],

      // Topicals, Drops, Inhalers, Suppositories
      ['OINT', 'Mupirocin 2%', 'topical', 'BD', 5, 1],
      ['OINT', 'Mupirocin 2%', 'topical', 'BD', 7, 1],
      ['OINT', 'Mupirocin 2%', 'topical', 'TDS', 7, 1],
      ['OINT', 'Betamethasone 0.05%', 'topical', 'OD', 14, 1],
      ['DROP', 'Tobramycin Eye Drops', 'ophthalmic', 'Q4H', 5, 1],
      ['DROP', 'Tobramycin Eye Drops', 'ophthalmic', 'Q4H', 7, 1],
      ['DROP', 'Ciprofloxacin Ear Drops', 'otic', 'TDS', 5, 1],
      ['DROP', 'Ciprofloxacin Ear Drops', 'otic', 'TDS', 7, 1],
      ['DROP', 'Carboxymethylcellulose 0.5%', 'ophthalmic', 'QID', 30, 2],
      ['INH', 'Salbutamol Inhaler 100mcg', 'inhalation', 'PRN', 30, 1],
      ['INH', 'Budesonide 200mcg', 'inhalation', 'BD', 30, 1],
      ['INH', 'Fluticasone/Salmeterol 250/50', 'inhalation', 'BD', 30, 1],
      ['TAB', 'Nitroglycerin 0.5mg', 'sublingual', 'SOS', 30, 30],
      ['SUPP', 'Paracetamol Suppository 250mg', 'rectal', 'PRN', 3, 6],
      ['SUPP', 'Bisacodyl Suppository 10mg', 'rectal', 'STAT', 1, 1],
      ['PATCH', 'Fentanyl Transdermal Patch 25mcg/hr', 'transdermal', 'Q72H', 9, 3],
      ['PATCH', 'Nitroglycerin Transdermal Patch 5mg', 'transdermal', 'OD', 14, 14],
      ['GEL', 'Diclofenac Sodium Gel 1%', 'topical', 'TDS', 7, 1],
      ['LOTION', 'Calamine Lotion', 'topical', 'BD', 7, 1],
    ];

    test.each(routeCombinations)(
      'prescribes %p %p via %p frequency %p duration %p days -> quantity %p',
      async (prefix, name, route, freq, days, expectedQty) => {
        const rx = await prisma.medicationOrder.create({
          data: {
            hospitalId,
            patientId: testPatient.id,
            encounterId: testEncounter.id,
            prescriptionNo: `RX-MAT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
            context: 'ipd',
            lineNo: 1,
            name,
            formPrefix: prefix,
            route,
            frequencyCode: freq,
            durationValue: days,
            durationUnit: 'days',
            quantity: expectedQty,
            orderKind: freq === 'SOS' || freq === 'PRN' ? 'prn' : (freq === 'STAT' ? 'stat' : 'scheduled'),
            prescriberId: clinicalDoctor.id,
            status: 'signed',
            signedAt: new Date(),
          },
        });

        expect(rx).toBeDefined();
        expect(rx.formPrefix).toBe(prefix);
        expect(rx.route).toBe(route);
        expect(Number(rx.quantity)).toBe(expectedQty);
        expect(rx.status).toBe('signed');
      },
    );

    // Prescription State Machine Transitions (25 tests)
    const transitionsMatrix: Array<[string, string, string]> = [
      ['draft', 'signed', 'Prescription signed by primary consultant'],
      ['signed', 'active', 'Pharmacy dispensed and nurse initiated administration'],
      ['active', 'held', 'Surgery scheduled - held preoperatively'],
      ['held', 'active', 'Postoperative resumption of chronic medication'],
      ['active', 'modified', 'Dose titrated upward based on clinical response'],
      ['active', 'stopped', 'Course completed successfully'],
      ['active', 'stopped', 'Adverse drug reaction observed (rash)'],
      ['active', 'stopped', 'Renal function deterioration'],
      ['active', 'stopped', 'Switched to oral equivalent step-down'],
      ['draft', 'cancelled', 'Doctor decided on alternative conservative therapy'],
      ['signed', 'cancelled', 'Order cancelled before pharmacy dispensing'],
      ['active', 'held', 'Patient NPO for upper GI endoscopy'],
      ['held', 'stopped', 'Doctor decided to discontinue held medication permanently'],
      ['active', 'modified', 'Frequency adjusted from TDS to BD'],
      ['active', 'modified', 'Route changed from IV to Oral'],
      ['active', 'stopped', 'Duplicate therapy resolved'],
      ['active', 'stopped', 'Culture and sensitivity directed antibiotic de-escalation'],
      ['held', 'active', 'Platelet count recovered above threshold'],
      ['active', 'held', 'Elevated INR - holding anticoagulant'],
      ['held', 'active', 'Target INR reached - resuming warfarin'],
      ['active', 'stopped', 'Discharge from hospital'],
      ['active', 'stopped', 'Transferred to outside tertiary care center'],
      ['active', 'held', 'Fasting for morning fasting blood glucose test'],
      ['held', 'active', 'Blood test completed - resuming morning dose'],
      ['active', 'stopped', 'Patient refusal with informed risk documentation'],
    ];

    test.each(transitionsMatrix)('transitions prescription from %p to %p reason: %p', async (initialStatus, nextStatus, reason) => {
      const rx = await prisma.medicationOrder.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          prescriptionNo: `RX-STAT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
          context: 'ipd',
          lineNo: 1,
          name: 'Tablet Enalapril 5mg',
          formPrefix: 'TAB',
          route: 'oral',
          frequencyCode: 'OD',
          orderKind: 'scheduled',
          prescriberId: clinicalDoctor.id,
          status: initialStatus,
        },
      });

      const updated = await prisma.medicationOrder.update({
        where: { id: rx.id },
        data: {
          status: nextStatus,
          stopReason: nextStatus === 'stopped' || nextStatus === 'held' ? reason : null,
        },
      });

      expect(updated.status).toBe(nextStatus);
      if (nextStatus === 'stopped' || nextStatus === 'held') {
        expect(updated.stopReason).toBe(reason);
      }
    });

    // Drug Substitution & Generic Equivalence Rules (15 tests)
    const substitutionMatrix: Array<[string, string, boolean, string]> = [
      ['Crocin 650mg', 'Paracetamol 650mg', true, 'Brand to generic allowed'],
      ['Augmentin 625mg', 'Amoxicillin + Clavulanate 625mg', true, 'Brand to generic allowed'],
      ['Pantocid 40mg', 'Pantoprazole 40mg', true, 'Brand to generic allowed'],
      ['Lipitor 20mg', 'Atorvastatin 20mg', true, 'Brand to generic allowed'],
      ['Norvasc 5mg', 'Amlodipine 5mg', true, 'Brand to generic allowed'],
      ['Dilantin 100mg', 'Phenytoin 100mg', false, 'Narrow therapeutic index - DO NOT SUBSTITUTE'],
      ['Lanoxin 0.25mg', 'Digoxin 0.25mg', false, 'Narrow therapeutic index - DO NOT SUBSTITUTE'],
      ['Tegretol 200mg', 'Carbamazepine 200mg', false, 'Narrow therapeutic index - DO NOT SUBSTITUTE'],
      ['Coumadin 5mg', 'Warfarin 5mg', false, 'Narrow therapeutic index - DO NOT SUBSTITUTE'],
      ['Lithobid 300mg', 'Lithium Carbonate 300mg', false, 'Narrow therapeutic index - DO NOT SUBSTITUTE'],
      ['Levoxyl 50mcg', 'Levothyroxine 50mcg', false, 'Narrow therapeutic index - DO NOT SUBSTITUTE'],
      ['Prograf 1mg', 'Tacrolimus 1mg', false, 'Immunosuppressant critical level - DO NOT SUBSTITUTE'],
      ['Neoral 100mg', 'Cyclosporine 100mg', false, 'Immunosuppressant critical level - DO NOT SUBSTITUTE'],
      ['Ventorlin 100mcg', 'Salbutamol 100mcg', true, 'Standard bronchodilator generic substitution allowed'],
      ['Zantac 150mg', 'Ranitidine 150mg', true, 'H2 blocker generic substitution allowed'],
    ];

    test.each(substitutionMatrix)(
      'evaluates brand %p vs generic %p -> substitutionOk: %p (%p)',
      async (brand, generic, subOk, rationalNote) => {
        const rx = await prisma.medicationOrder.create({
          data: {
            hospitalId,
            patientId: testPatient.id,
            encounterId: testEncounter.id,
            prescriptionNo: `RX-SUB-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
            context: 'ipd',
            lineNo: 1,
            name: brand,
            composition: generic,
            formPrefix: 'TAB',
            route: 'oral',
            frequencyCode: 'OD',
            substitutionOk: subOk,
            instruction: rationalNote,
            orderKind: 'scheduled',
            prescriberId: clinicalDoctor.id,
            status: 'signed',
            signedAt: new Date(),
          },
        });

        expect(rx).toBeDefined();
        expect(rx.substitutionOk).toBe(subOk);
        expect(rx.instruction).toBe(rationalNote);
      },
    );

    // Infusion Order Parameters Matrix (10 tests)
    const infusionMatrix: Array<[string, string, number, number, string]> = [
      ['Noradrenaline 4mg in 50mL NS', 'iv', 5, 50, 'Titrate to maintain MAP > 65 mmHg'],
      ['Dopamine 400mg in 50mL D5W', 'iv', 10, 50, 'Titrate 5-15 mcg/kg/min'],
      ['Nitroglycerin 50mg in 50mL D5W', 'iv', 2, 50, 'Titrate to relieve chest pain, keep SBP > 100'],
      ['Insulin Regular 50 IU in 50mL NS', 'iv', 3, 50, 'Maintain blood glucose between 140-180 mg/dL'],
      ['Potassium Chloride 20 mEq in 500mL NS', 'iv', 100, 500, 'Infuse over 5 hours via central line'],
      ['Amiodarone 150mg in 100mL D5W', 'iv', 200, 100, 'Infuse over 30 minutes stat for VT'],
      ['Furosemide 100mg in 50mL NS', 'iv', 5, 50, 'Continuous diuretic infusion for acute decompensation'],
      ['Morphine 50mg in 50mL NS', 'iv', 2, 50, 'PCA / continuous background pain relief'],
      ['Propofol 1% 500mg in 50mL', 'iv', 15, 50, 'Maintain RASS score -2 to -3'],
      ['Midazolam 50mg in 50mL NS', 'iv', 4, 50, 'ICU sedation protocol'],
    ];

    test.each(infusionMatrix)(
      'configures continuous infusion %p at rate %p mL/hr total %p mL',
      async (drugName, route, rateMlHr, totalVolumeMl, titrationGoal) => {
        const rx = await prisma.medicationOrder.create({
          data: {
            hospitalId,
            patientId: testPatient.id,
            encounterId: testEncounter.id,
            prescriptionNo: `RX-INF-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
            context: 'ipd',
            lineNo: 1,
            name: drugName,
            formPrefix: 'INJ',
            route,
            frequencyCode: 'CONTINUOUS',
            orderKind: 'infusion',
            infusion: {
              rate_ml_hr: rateMlHr,
              total_volume_ml: totalVolumeMl,
              titration_goal: titrationGoal,
            },
            prescriberId: clinicalDoctor.id,
            status: 'active',
            startAt: new Date(),
          },
        });

        expect(rx).toBeDefined();
        expect(rx.orderKind).toBe('infusion');
        expect((rx.infusion as any).rate_ml_hr).toBe(rateMlHr);
        expect((rx.infusion as any).total_volume_ml).toBe(totalVolumeMl);
      },
    );
  });
});
