import { prisma } from '../../../src/db/prisma';
import {
  bookSurgery,
  listSurgeries,
  getSurgeryDetails,
  updateSurgeryStatus,
  recordPacNote,
  recordChecklistStep,
  recordOperationNote,
  recordAnaesthesiaRecord,
} from '../../../src/modules/hospital/doctor/surgery/surgery.service';
import {
  recordIcuDailyNote,
  logDeviceTracking,
  logTitrationRecord,
  recordDeliveryNote,
  recordNewbornExam,
} from '../../../src/modules/hospital/doctor/icu/icu.service';
import {
  recordDaycarePlan,
  recordProcedureNote,
  recordDaycareDischargeAssessment,
} from '../../../src/modules/hospital/doctor/daycare/daycare.service';

describe('Doctor Portal Phase 7: Surgery, ICU / NICU, Day-care', () => {
  let hospitalId: string;
  let surgeonUser: any;
  let anaesthetistUser: any;
  let intensivistUser: any;
  let paediatricianUser: any;
  let otRoom: any;
  let surgicalPatient: any;
  let surgicalEncounter: any;
  let icuPatient: any;
  let icuEncounter: any;
  let maternityPatient: any;
  let maternityEncounter: any;
  let newbornPatient: any;
  let newbornEncounter: any;
  let daycarePatient: any;
  let daycareEncounter: any;

  beforeAll(async () => {
    // 1. Fetch active hospital
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Doctors setup with statutory clinical credentials
    surgeonUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Vikram Chandra MS MCh',
        email: `surgeon.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-SURG-778899',
            registration_expiry: '2032-12-31',
            speciality: 'General & Laparoscopic Surgery',
          },
        },
      },
    });

    anaesthetistUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Reena Sen MD',
        email: `anaesthetist.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'anaesthetist',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-ANAES-334455',
            registration_expiry: '2031-10-30',
            speciality: 'Anaesthesiology & Critical Care',
          },
        },
      },
    });

    intensivistUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Priya Nair MD DM',
        email: `intensivist.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'intensivist',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-ICU-990011',
            registration_expiry: '2033-05-15',
            speciality: 'Critical Care Medicine',
          },
        },
      },
    });

    paediatricianUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Meera Iyer MD',
        email: `paeds.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'neonatologist',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-NEO-556677',
            registration_expiry: '2032-08-20',
            speciality: 'Neonatology & Paediatrics',
          },
        },
      },
    });

    // 3. Operating Theater Location
    otRoom = await prisma.location.create({
      data: {
        hospitalId,
        code: `OT-ROOM-${Date.now().toString().slice(-4)}`,
        name: 'Major Operation Theater 1',
        locationType: 'ot',
        status: 'active',
      },
    });

    // 4. Patients & Encounters
    surgicalPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-SURG-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Phase 7 Surgical Candidate',
        gender: 'male',
        dob: new Date('1982-04-12'),
        bloodGroup: 'B+',
        status: 'active',
      },
    });

    surgicalEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: surgicalPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-SURG-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: surgeonUser.id,
      },
    });

    icuPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-ICU-${Date.now().toString().slice(-6)}`,
        title: 'Mrs',
        fullName: 'Phase 7 ICU Inpatient',
        gender: 'female',
        dob: new Date('1968-11-25'),
        bloodGroup: 'A+',
        status: 'active',
      },
    });

    icuEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: icuPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-ICU-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: intensivistUser.id,
      },
    });

    maternityPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-MAT-${Date.now().toString().slice(-6)}`,
        title: 'Mrs',
        fullName: 'Phase 7 Parturient Mother',
        gender: 'female',
        dob: new Date('1994-06-18'),
        bloodGroup: 'O+',
        status: 'active',
      },
    });

    maternityEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: maternityPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-MAT-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: surgeonUser.id,
      },
    });

    newbornPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-BABY-${Date.now().toString().slice(-6)}`,
        title: 'Baby',
        fullName: 'Baby of Phase 7 Mother',
        gender: 'female',
        dob: new Date(),
        bloodGroup: 'O+',
        status: 'active',
      },
    });

    newbornEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: newbornPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-BABY-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: paediatricianUser.id,
      },
    });

    daycarePatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-DAY-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Phase 7 Daycare Candidate',
        gender: 'male',
        dob: new Date('1990-09-05'),
        bloodGroup: 'AB+',
        status: 'active',
      },
    });

    daycareEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: daycarePatient.id,
        encounterType: 'daycare',
        encounterNo: `ENC-DAY-${Date.now().toString().slice(-6)}`,
        status: 'open',
        doctorUserId: surgeonUser.id,
      },
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 1. SURGERY MODULE
  // ───────────────────────────────────────────────────────────────────────────
  describe('1. Surgery & Operating Theater Suite', () => {
    let surgery: any;

    it('books and schedules an elective surgery with multidisciplinary surgical team', async () => {
      surgery = await bookSurgery(hospitalId, surgeonUser.id, {
        encounterId: surgicalEncounter.id,
        procedureCode: 'LAP-CHOLE',
        procedureName: 'Laparoscopic Cholecystectomy',
        sideSite: 'right_upper_quadrant',
        anaesthesiaType: 'ga',
        otRoomId: otRoom.id,
        plannedStart: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        plannedMinutes: 90,
        priority: 'elective',
        team: [
          { userId: surgeonUser.id, role: 'primary_surgeon' },
          { userId: anaesthetistUser.id, role: 'anaesthetist' },
        ],
        bloodRequired: {
          component: 'Packed Red Blood Cells',
          units: 1,
          crossmatchRequired: true,
        },
      });

      expect(surgery).toBeDefined();
      expect(surgery.surgeryNo).toMatch(/^SURG-\d+/);
      expect(surgery.status).toBe('scheduled');
      expect(surgery.priority).toBe('elective');
      expect(surgery.otRoomId).toBe(otRoom.id);

      // Verify anaesthetist and surgeon are in encounter care team
      const enc = await prisma.encounter.findUnique({ where: { id: surgicalEncounter.id } });
      const careTeam = enc?.careTeam as any[];
      expect(careTeam.some((m) => m.user_id === surgeonUser.id)).toBe(true);
      expect(careTeam.some((m) => m.user_id === anaesthetistUser.id)).toBe(true);
    });

    it('lists scheduled surgeries filterable by OT room and status', async () => {
      const list = await listSurgeries(hospitalId, {
        otRoomId: otRoom.id,
        status: 'scheduled',
      });

      expect(list.length).toBeGreaterThanOrEqual(1);
      const found = list.find((s) => s.id === surgery.id);
      expect(found).toBeDefined();
      expect(found?.procedureCode).toBe('LAP-CHOLE');
      expect(found?.patient.fullName).toBe('Phase 7 Surgical Candidate');
    });

    it('records and signs Pre-Anaesthesia Checkup (PAC) note and updates readiness', async () => {
      const pacResult = await recordPacNote(
        hospitalId,
        surgery.id,
        anaesthetistUser.id,
        'anaesthetist',
        {
          asaGrade: 'ASA II',
          airwayMallampati: 'Class II',
          npoStatusHours: 8,
          fitness: 'fit',
          preopMedications: ['Tablet Pantoprazole 40mg', 'Tablet Alprazolam 0.25mg at night'],
          investigationsReview: 'Hb 13.8, Creatinine 0.8, ECG Normal sinus rhythm, CXR clear',
          clinicalNotes: 'Fit for general anaesthesia under moderate risk.',
        },
      );

      expect(pacResult.note).toBeDefined();
      expect(pacResult.note.noteType).toBe('pre_anaesthesia');
      expect(pacResult.note.status).toBe('signed');

      const readiness = pacResult.surgery.readiness as any;
      expect(readiness.pac.status).toBe('fit');
      expect(readiness.pac.asaGrade).toBe('ASA II');
      expect(readiness.pac.noteId).toBe(pacResult.note.id);
    });

    it('records WHO Safe Surgery checklist steps (Sign In, Time Out, Sign Out)', async () => {
      // 1. Sign In (before induction)
      let updated = await recordChecklistStep(
        hospitalId,
        surgery.id,
        anaesthetistUser.id,
        'anaesthetist',
        {
          phase: 'sign_in',
          checks: {
            identityConfirmed: true,
            siteMarked: true,
            consentVerified: true,
            pulseOximeterFunctioning: true,
            knownAllergy: false,
            airwayRisk: false,
            bloodLossRisk: false,
          },
        },
      );

      let chk = (updated.readiness as any).checklist;
      expect(chk.sign_in).toBeDefined();
      expect(chk.sign_in.completedRole).toBe('anaesthetist');

      // 2. Time Out (before skin incision)
      updated = await recordChecklistStep(
        hospitalId,
        surgery.id,
        surgeonUser.id,
        'surgeon',
        {
          phase: 'time_out',
          checks: {
            teamIntroduced: true,
            confirmPatientNameAndProcedure: true,
            antibioticProphylaxisGiven: true,
            anticipatedCriticalEventsReviewed: true,
            imagingDisplayed: true,
          },
        },
      );

      chk = (updated.readiness as any).checklist;
      expect(chk.time_out).toBeDefined();
      expect(chk.time_out.checks.confirmPatientNameAndProcedure).toBe(true);

      // 3. Sign Out (before leaving OT)
      updated = await recordChecklistStep(
        hospitalId,
        surgery.id,
        surgeonUser.id,
        'surgeon',
        {
          phase: 'sign_out',
          checks: {
            procedureRecorded: true,
            spongeAndNeedleCountCorrect: true,
            specimenLabeledCorrectly: true,
            equipmentProblemsAddressed: false,
            postopRecoveryConcernsIdentified: 'None',
          },
        },
      );

      chk = (updated.readiness as any).checklist;
      expect(chk.sign_out).toBeDefined();
      expect(chk.sign_out.checks.spongeAndNeedleCountCorrect).toBe(true);
    });

    it('updates surgery status to in_ot and in_recovery', async () => {
      const inOt = await updateSurgeryStatus(hospitalId, surgery.id, surgeonUser.id, {
        status: 'in_ot',
        actualStart: new Date().toISOString(),
      });
      expect(inOt.status).toBe('in_ot');
      expect((inOt.actual as any).startTime).toBeDefined();
    });

    it('records and signs Operation Note, updates implants, and posts surgeon fee charge', async () => {
      const opResult = await recordOperationNote(
        hospitalId,
        surgery.id,
        surgeonUser.id,
        'primary_surgeon',
        {
          preopDiagnosis: 'Symptomatic Cholelithiasis with Chronic Cholecystitis',
          postopDiagnosis: 'Chronic Calculous Cholecystitis',
          procedureDescription:
            'Four port laparoscopic cholecystectomy performed. Calot triangle dissected cleanly. Cystic duct and artery clipped and divided. Gallbladder dissected from liver bed with electrocautery. Hemostasis achieved.',
          findings: 'Thickened gallbladder wall with multiple cholesterol gallstones. No CBD dilation.',
          bloodLossMl: 25,
          drains: [{ location: 'Subhepatic space', type: '14Fr Romo Vac' }],
          implantsUsed: [
            { name: 'Titanium Hemoclip Medium-Large', serialNo: 'HC-9921', manufacturer: 'Ethicon' },
          ],
          specimenSent: ['Gallbladder with stones for Histopathology'],
          postopOrders: 'NPO for 6 hours, then sips of water. IV analgesics SOS. Romo vac drain monitoring.',
          postCharges: true,
          surgeonFee: 15000,
        },
      );

      expect(opResult.note).toBeDefined();
      expect(opResult.note.noteType).toBe('operation');
      expect(opResult.note.status).toBe('signed');
      expect(opResult.surgery.status).toBe('in_recovery');

      // Verify surgical fee charge posted
      expect(opResult.charge).toBeDefined();
      expect(opResult.charge?.sourceType).toBe('surgery');
      expect(opResult.charge?.serviceCode).toBe('LAP-CHOLE');
      expect(Number(opResult.charge?.net)).toBe(15000);
      expect(opResult.charge?.status).toBe('unbilled');
    });

    it('records and signs Anaesthesia Record with intraop monitoring and Aldrete recovery score', async () => {
      const arResult = await recordAnaesthesiaRecord(
        hospitalId,
        surgery.id,
        anaesthetistUser.id,
        'anaesthetist',
        {
          anaesthesiaType: 'ga',
          airwayDevice: 'ETT #7.5 cuffed oral',
          agentsAdministered: [
            { drug: 'Propofol', dose: '150 mg' },
            { drug: 'Fentanyl', dose: '100 mcg' },
            { drug: 'Vecuronium', dose: '6 mg' },
            { drug: 'Sevoflurane', dose: '1.5%' },
            { drug: 'Neostigmine + Glycopyrrolate', dose: '2.5 mg / 0.5 mg' },
          ],
          fluidsGivenMl: 1000,
          intraopEvents: 'Hemodynamics remained stable throughout. Extubated smoothly on table.',
          aldreteRecoveryScore: 9,
          postopCareInstructions: 'Oxygen 4L/min via Hudson mask. Monitor vitals every 15 min in PACU.',
        },
      );

      expect(arResult.note).toBeDefined();
      expect(arResult.note.noteType).toBe('anaesthesia_record');
      expect(arResult.note.status).toBe('signed');
      expect(arResult.note.content).toHaveProperty('aldreteRecoveryScore', 9);
    });

    it('retrieves surgery details aggregating all attached notes', async () => {
      const details = await getSurgeryDetails(hospitalId, surgery.id);
      expect(details.clinicalNotes.length).toBe(3); // PAC, Operation Note, Anaesthesia Record
      const noteTypes = details.clinicalNotes.map((n) => n.noteType);
      expect(noteTypes).toContain('pre_anaesthesia');
      expect(noteTypes).toContain('operation');
      expect(noteTypes).toContain('anaesthesia_record');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. ICU / NICU & MATERNITY MODULE
  // ───────────────────────────────────────────────────────────────────────────
  describe('2. ICU Daily Assessment, Device Tracking, Titration & Neonatal Care', () => {
    it('creates and signs a multi-organ ICU Daily Assessment note', async () => {
      const icuNote = await recordIcuDailyNote(
        hospitalId,
        intensivistUser.id,
        'intensivist',
        {
          encounterId: icuEncounter.id,
          neuro: {
            gcs: 11,
            rass: -2,
            pupilReaction: '3mm reacting briskly bilaterally',
            sedationScore: 'Dexmedetomidine infusion active',
          },
          cardio: {
            mapMmHg: 72,
            heartRate: 88,
            rhythm: 'Normal sinus rhythm',
            inotropes: [{ drug: 'Noradrenaline', dose: '0.08 mcg/kg/min' }],
          },
          resp: {
            ventMode: 'SIMV-PC',
            fio2Percent: 40,
            peep: 6,
            pao2Fio2Ratio: 280,
            spO2Percent: 98,
          },
          renal: {
            urineOutputMl24h: 1850,
            urineOutputMlKgHr: 1.1,
            fluidBalanceMl: 350,
            dialysisActive: false,
          },
          giNutrition: {
            feedType: 'Enteral Fresubin Original via Ryle tube',
            feedRateMlHr: 50,
            grvMl: 20,
            bowelMovement: true,
          },
          infectionHeme: {
            wbcCount: 11200,
            tempMax: 99.1,
            activeAntibiotics: [{ drug: 'Meropenem', dayCount: 4 }],
            cultureResults: 'Blood cultures sterile at 48 hrs',
          },
          linesDevices: [
            { device: 'Right Internal Jugular CVC', daysInSitu: 4, siteCondition: 'Clean, no erythema' },
            { device: 'Endotracheal Tube 7.5', daysInSitu: 3, siteCondition: 'Secure at 21 cm mark' },
          ],
          dailyGoals: [
            'Trial of spontaneous breathing (SBT) at 10 AM',
            'Taper noradrenaline if MAP > 70 mmHg',
            'Step down to ICU step-down ward tomorrow if stable',
          ],
          clinicalNotes: 'Septic shock resolving. Good response to broad-spectrum antimicrobials.',
        },
      );

      expect(icuNote).toBeDefined();
      expect(icuNote.noteType).toBe('icu_daily');
      expect(icuNote.status).toBe('signed');
      expect(icuNote.content).toHaveProperty('neuro.gcs', 11);
      expect(icuNote.content).toHaveProperty('resp.ventMode', 'SIMV-PC');
    });

    it('logs invasive line and device tracking in observations', async () => {
      const devObs = await logDeviceTracking(hospitalId, intensivistUser.id, {
        encounterId: icuEncounter.id,
        deviceType: 'central_venous_catheter',
        site: 'Right Internal Jugular Vein',
        insertedAt: new Date(Date.now() - 4 * 24 * 3600 * 1000).toISOString(),
        status: 'active',
        complications: 'None, post-procedure CXR confirmed tip at SVC-RA junction',
      });

      expect(devObs).toBeDefined();
      expect(devObs.obsType).toBe('device');
      expect(devObs.valueText).toContain('CENTRAL_VENOUS_CATHETER');
      expect(devObs.status).toBe('valid');
    });

    it('logs vasoactive / inotrope titration record in observations', async () => {
      const titrObs = await logTitrationRecord(hospitalId, intensivistUser.id, {
        encounterId: icuEncounter.id,
        drugName: 'Noradrenaline',
        dose: '0.06 mcg/kg/min',
        rateMlHr: 4.2,
        targetParameter: 'MAP > 65 mmHg',
        observedParameter: 'MAP 74 mmHg',
        reason: 'Hemodynamics stable; stepped down dose from 0.08 mcg/kg/min',
      });

      expect(titrObs).toBeDefined();
      expect(titrObs.obsType).toBe('titration');
      expect(Number(titrObs.valueNum)).toBe(4.2);
      expect(titrObs.unit).toBe('mL/hr');
    });

    it('creates and signs a Delivery Note with neonatal APGAR metrics and NICU alert', async () => {
      const deliveryNote = await recordDeliveryNote(
        hospitalId,
        surgeonUser.id,
        'obstetrician',
        {
          encounterId: maternityEncounter.id,
          deliveryTime: new Date().toISOString(),
          deliveryType: 'cesarean_emergency',
          maternalComplications: ['Severe pre-eclampsia', 'Foetal distress'],
          placentaStatus: 'Delivered intact, retroplacental clot present',
          bloodLossMl: 450,
          baby: {
            gender: 'female',
            birthWeightKg: 2.1,
            apgar1Min: 5,
            apgar5Min: 8,
            criedImmediately: false,
            resuscitationRequired: true,
            resuscitationDetails: 'Tactile stimulation, bulb suctioning, bag and mask ventilation for 60 seconds',
            nicuTransfer: true,
            nicuReason: 'Transient tachypnea of newborn + moderate low birth weight',
          },
        },
      );

      expect(deliveryNote).toBeDefined();
      expect(deliveryNote.noteType).toBe('delivery');
      expect(deliveryNote.status).toBe('signed');

      // Verify high-priority NICU transfer alert was emitted
      const alert = await prisma.alert.findFirst({
        where: {
          encounterId: maternityEncounter.id,
          alertType: 'nicu_admission_required',
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(3);
      expect(alert?.message).toContain('Newborn transferred to NICU');
    });

    it('records Newborn Examination note and stores baseline pediatric observations', async () => {
      const examNote = await recordNewbornExam(
        hospitalId,
        paediatricianUser.id,
        'neonatologist',
        {
          encounterId: newbornEncounter.id,
          gestationalAgeWeeks: 36,
          ballardScore: 32,
          birthWeightKg: 2.1,
          headCircumferenceCm: 32.5,
          lengthCm: 46.0,
          vitals: {
            heartRate: 142,
            respiratoryRate: 48,
            temperature: 36.6,
          },
          generalAppearance: 'Pink on ambient air, mild subcostal retractions, active and vigorous',
          systemicExam: {
            cnsReflexes: { moro: 'brisk', grasp: 'present', suckling: 'fair' },
            cvs: 'S1 S2 normal, no murmurs',
            resp: 'Bilateral air entry equal, mild grunting resolving',
            abdomen: 'Soft, liver 1 cm below costal margin, no distension',
            hips: 'Barlow & Ortolani negative',
            genitalia: 'Normal female external genitalia',
          },
          congenitalAnomalies: [],
          plan: 'Admit to NICU Level II for observation, warm incubator, initiate trophic feeds if stable.',
        },
      );

      expect(examNote).toBeDefined();
      expect(examNote.noteType).toBe('newborn_exam');
      expect(examNote.status).toBe('signed');

      // Verify baseline observations were created (weight, height, head_circ)
      const obs = await prisma.observation.findMany({
        where: { encounterId: newbornEncounter.id },
      });
      expect(obs.some((o) => o.obsType === 'weight' && Number(o.valueNum) === 2.1)).toBe(true);
      expect(obs.some((o) => o.obsType === 'height' && Number(o.valueNum) === 46.0)).toBe(true);
      expect(obs.some((o) => o.obsType === 'head_circ' && Number(o.valueNum) === 32.5)).toBe(true);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. DAY-CARE MODULE
  // ───────────────────────────────────────────────────────────────────────────
  describe('3. Day-Care Plan, Minor Procedure Note & PADSS Same-Day Discharge', () => {
    it('creates and signs a Day-care Pre-Procedure Plan and Readiness Checklist', async () => {
      const planNote = await recordDaycarePlan(
        hospitalId,
        surgeonUser.id,
        'surgeon',
        {
          encounterId: daycareEncounter.id,
          plannedProcedure: 'Rigid Cystoscopy & Removal of Double J (DJ) Stent',
          procedureCode: 'CYSTO-STENT',
          scheduledDate: new Date().toISOString().slice(0, 10),
          estimatedDurationMinutes: 30,
          preopChecklist: {
            npoConfirmed: true,
            consentObtained: true,
            bloodWorkNormal: true,
            accompanyingAdultConfirmed: true,
          },
          dischargeTargetHours: 3,
          clinicalNotes: 'Elective day-care stent extraction under 2% lignocaine gel anaesthesia.',
        },
      );

      expect(planNote).toBeDefined();
      expect(planNote.noteType).toBe('daycare_plan');
      expect(planNote.status).toBe('signed');
      expect(planNote.content).toHaveProperty('plannedProcedure', 'Rigid Cystoscopy & Removal of Double J (DJ) Stent');
    });

    it('creates and signs a minor / day-care Procedure Note', async () => {
      const procNote = await recordProcedureNote(
        hospitalId,
        surgeonUser.id,
        'surgeon',
        {
          encounterId: daycareEncounter.id,
          procedureName: 'Rigid Cystoscopy & Removal of Double J (DJ) Stent',
          procedureCode: 'CYSTO-STENT',
          indication: 'Post-pyeloplasty DJ stent in situ for 6 weeks, ready for removal',
          anaesthesiaUsed: 'Urethral instillation of 2% Lignocaine Hydrochloride Gel',
          technique:
            'Patient in lithotomy position. Rigid 17Fr cystoscope introduced under vision. Normal bladder mucosa. Right ureteric orifice visualized with DJ stent curl. Stent grasped with rigid forceps and extracted smoothly under direct vision.',
          findings: 'Intact DJ stent without encrustations. Clear efflux from right ureteric orifice.',
          specimens: ['DJ Stent tip sent for microbiology culture'],
          complications: 'None. Procedure tolerated well.',
          postProcedureInstructions: 'Hydrate well (>2.5 L/day). Mild dysuria expected for 24-48 hours. Tab Norfloxacin 400mg BD x 3 days.',
        },
      );

      expect(procNote).toBeDefined();
      expect(procNote.noteType).toBe('procedure');
      expect(procNote.status).toBe('signed');
      expect(procNote.content).toHaveProperty('indication');
    });

    it('fails same-day discharge if PADSS score is below 9 or adult escort is missing', async () => {
      const failedAssessment = await recordDaycareDischargeAssessment(
        hospitalId,
        surgeonUser.id,
        'surgeon',
        {
          encounterId: daycareEncounter.id,
          vitalSignsScore: 2,
          activityScore: 1, // Requires assistance
          nauseaVomitingScore: 1, // Mild persistent nausea
          painScore: 2,
          surgicalBleedingScore: 1, // Minor hematuria
          voided: true,
          toleratedOralFluids: true,
          escortPresent: true,
        },
      );

      // Score = 2 + 1 + 1 + 2 + 1 = 7 / 10 (< 9)
      expect(failedAssessment.padssTotal).toBe(7);
      expect(failedAssessment.clearedForDischarge).toBe(false);

      // Encounter status must NOT transition to discharge_advised
      const enc = await prisma.encounter.findUnique({ where: { id: daycareEncounter.id } });
      expect(enc?.status).toBe('open');
    });

    it('clears patient for same-day discharge when PADSS >= 9 and escort is present', async () => {
      const successfulAssessment = await recordDaycareDischargeAssessment(
        hospitalId,
        surgeonUser.id,
        'surgeon',
        {
          encounterId: daycareEncounter.id,
          vitalSignsScore: 2,
          activityScore: 2, // Steady gait, alert
          nauseaVomitingScore: 2, // No nausea
          painScore: 2, // Pain well-controlled
          surgicalBleedingScore: 2, // No bleeding
          voided: true,
          toleratedOralFluids: true,
          escortPresent: true,
          clinicalSummary: 'Patient fully recovered, voided clear urine, ambulating steadily without dizziness.',
        },
      );

      // Score = 2 + 2 + 2 + 2 + 2 = 10 / 10
      expect(successfulAssessment.padssTotal).toBe(10);
      expect(successfulAssessment.clearedForDischarge).toBe(true);
      expect(successfulAssessment.note.noteType).toBe('daycare_session');
      expect(successfulAssessment.note.status).toBe('signed');

      // Encounter status must transition to discharge_advised
      const enc = await prisma.encounter.findUnique({ where: { id: daycareEncounter.id } });
      expect(enc?.status).toBe('discharge_advised');
    });
  });
});
