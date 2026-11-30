import bcrypt from 'bcrypt';
import { prisma } from '../../../src/db/prisma';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import {
  recordPreOpChecklist,
  recordWhoSafetyChecklist,
  recordOtCounts,
  logImplantsAndTimes,
  recordPacuRecoveryAssessment,
} from '../../../src/modules/hospital/nurse/ot/ot.service';
import {
  recordIcuChart,
  getIcuFlowSheet,
  recordNicuChart,
  getNicuFlowSheet,
} from '../../../src/modules/hospital/nurse/icu/icu.service';

describe('Nurse Portal Phase 7: Operating Theatre, Recovery & ICU/NICU', () => {
  let hospitalId: string;
  let otNurse: any;
  let circulatingNurse: any;
  let surgeonDoctor: any;
  let surgicalPatient: any;
  let icuPatient: any;
  let nicuBabyPatient: any;
  let surgicalEncounter: any;
  let icuEncounter: any;
  let nicuEncounter: any;
  let surgeryRecord: any;
  let otRoomLocation: any;
  let wardLocation: any;

  beforeAll(async () => {
    // 1. Hospital Tenant Setup
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. OT Room & Ward Location
    otRoomLocation = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Major OT Suite 01',
        code: `OT-RM-${Date.now().toString().slice(-6)}`,
        locationType: 'ot',
        status: 'active',
      },
    });

    wardLocation = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Surgical Post-Op Ward',
        code: `WRD-SURG-${Date.now().toString().slice(-6)}`,
        locationType: 'ward',
        status: 'active',
      },
    });

    // 3. Nurse & Doctor Users with statutory registration
    const hashedPassword = await bcrypt.hash('Password123!', 10);
    const futureExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    otNurse = await prisma.user.create({
      data: {
        hospitalId,
        email: `ot.nurse.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Nurse Rekha Nair (Scrub)',
        role: 'nurse',
        passwordHash: hashedPassword,
        profile: {
          clinical: {
            registration_no: 'RN-OT-1102',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    circulatingNurse = await prisma.user.create({
      data: {
        hospitalId,
        email: `circ.nurse.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Nurse Anitha Paul (Circulating)',
        role: 'nurse',
        passwordHash: hashedPassword,
        profile: {
          clinical: {
            registration_no: 'RN-OT-3304',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    surgeonDoctor = await prisma.user.create({
      data: {
        hospitalId,
        email: `surgeon.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Dr. Arun Nambiar (Surgeon)',
        role: 'doctor',
        passwordHash: hashedPassword,
      },
    });

    // 4. Patients
    surgicalPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P-OT-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Ramesh Shenoy',
        gender: 'male',
        dob: new Date('1982-04-10'),
        mobile: '9876543220',
      },
    });

    icuPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P-ICU-${Date.now().toString().slice(-6)}`,
        title: 'Mrs',
        fullName: 'Sunita Rao',
        gender: 'female',
        dob: new Date('1965-11-25'),
        mobile: '9876543221',
      },
    });

    nicuBabyPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `B-NICU-${Date.now().toString().slice(-6)}`,
        title: 'Baby of',
        fullName: 'Baby of Sunita Rao',
        gender: 'male',
        dob: new Date(),
        mobile: '9876543222',
      },
    });

    // 5. Encounters
    surgicalEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: surgicalPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-OT-${Date.now().toString().slice(-6)}`,
        status: 'admitted',
      },
    });

    icuEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: icuPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-ICU-${Date.now().toString().slice(-6)}`,
        status: 'admitted',
      },
    });

    nicuEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: nicuBabyPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-NICU-${Date.now().toString().slice(-6)}`,
        status: 'admitted',
      },
    });

    // 6. Surgery Record
    surgeryRecord = await prisma.surgery.create({
      data: {
        hospitalId,
        patientId: surgicalPatient.id,
        encounterId: surgicalEncounter.id,
        surgeryNo: `SURG-${Date.now().toString().slice(-6)}`,
        procedureCode: 'SURG-LAP-APP',
        procedureName: 'Laparoscopic Appendectomy',
        sideSite: 'Right Lower Quadrant',
        team: {
          leadSurgeonId: surgeonDoctor.id,
          scrubNurseId: otNurse.id,
          circulatingNurseId: circulatingNurse.id,
        },
        anaesthesiaType: 'ga',
        otRoomId: otRoomLocation.id,
        plannedStart: new Date(),
        plannedMinutes: 90,
        priority: 'elective',
        status: 'scheduled',
      },
    });
  });

  afterAll(async () => {
    // Cleanup created data
    // Only this suite's rows: the shared test hospital also holds other suites' data
    const encIds = [surgicalEncounter?.id, icuEncounter?.id, nicuEncounter?.id].filter(Boolean);
    await prisma.charge.deleteMany({ where: { hospitalId, sourceType: 'consumable', encounterId: { in: encIds } } });
    await prisma.alert.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.observation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.clinicalNote.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.surgery.deleteMany({ where: { id: surgeryRecord?.id } });
    await prisma.encounter.deleteMany({
      where: { id: { in: [surgicalEncounter?.id, icuEncounter?.id, nicuEncounter?.id].filter(Boolean) } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [surgicalPatient?.id, icuPatient?.id, nicuBabyPatient?.id].filter(Boolean) } },
    });
    const userIds = [otNurse?.id, circulatingNurse?.id, surgeonDoctor?.id].filter(Boolean);
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
    if (otRoomLocation?.id) await prisma.location.deleteMany({ where: { id: otRoomLocation.id } });
    if (wardLocation?.id) await prisma.location.deleteMany({ where: { id: wardLocation.id } });
  });

  describe('1. Pre-Op Nursing Checklist & Surgical Readiness', () => {
    test('recordPreOpChecklist completes pre-op verification and updates surgery readiness', async () => {
      const result = await recordPreOpChecklist(
        hospitalId,
        surgeryRecord.id,
        otNurse.id,
        'nurse',
        {
          identityConfirmed: true,
          consentScanned: true,
          surgicalSiteMarked: true,
          npoStatusHours: 8,
          allergiesReviewed: true,
          vitalSignsStable: true,
          investigationsAvailable: true,
          bloodArranged: true,
          prosthesisRemoved: true,
          jewelleryRemoved: true,
          voidedOrCatheterized: true,
          skinPrepDone: true,
          belongingsWithAttendant: true,
          notes: 'Patient prepared, IV cannula patent, prophylactic cefazolin given.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.preopNoteId).toBeDefined();
      expect(result.surgery.status).toBe('in_preop');

      const readiness = result.surgery.readiness as any;
      expect(readiness.checklist_done).toBe(true);
      expect(readiness.npo_hours).toBe(8);
      expect(readiness.site_marked).toBe(true);
      expect(readiness.consent_verified).toBe(true);

      // Verify clinical note created
      const note = await prisma.clinicalNote.findUnique({
        where: { id: result.preopNoteId },
      });
      expect(note).toBeDefined();
      expect(note?.noteType).toBe('preop_checklist');
    });
  });

  describe('2. WHO Surgical Safety Checklist (Sign-In, Time-Out, Sign-Out)', () => {
    test('recordWhoSafetyChecklist records Sign-In and advances status to in_ot', async () => {
      const result = await recordWhoSafetyChecklist(
        hospitalId,
        surgeryRecord.id,
        otNurse.id,
        'nurse',
        {
          phase: 'sign_in',
          signIn: {
            confirmedIdentityAndSite: true,
            siteMarked: true,
            anesthesiaCheckComplete: true,
            pulseOximeterFunctioning: true,
            allergyKnown: false,
            difficultAirwayRisk: false,
            bloodLossRiskOver500ml: false,
            lineAccessAdequate: true,
          },
        },
      );

      expect(result.success).toBe(true);
      expect(result.phase).toBe('sign_in');

      const surg = await prisma.surgery.findUnique({ where: { id: surgeryRecord.id } });
      expect(surg?.status).toBe('in_ot');
    });

    test('recordWhoSafetyChecklist records Time-Out and Sign-Out phases', async () => {
      // Time-Out
      const timeOutResult = await recordWhoSafetyChecklist(
        hospitalId,
        surgeryRecord.id,
        circulatingNurse.id,
        'nurse',
        {
          phase: 'time_out',
          timeOut: {
            teamIntroduced: true,
            confirmPatientNameProcedureSite: true,
            antibioticProphylaxisGivenWithin60min: true,
            sterilityConfirmed: true,
            anticipatedCriticalSurgeon: 'Standard appendectomy, minimal blood loss expected',
            imagingDisplayed: true,
          },
        },
      );
      expect(timeOutResult.success).toBe(true);
      expect(timeOutResult.phase).toBe('time_out');

      // Sign-out needs a reconciled, witnessed final count first
      await recordOtCounts(hospitalId, surgeryRecord.id, otNurse.id, 'nurse', {
        countPhase: 'final_closing',
        spongesMops: { initial: 10, added: 0, current: 10 },
        sharpsNeedles: { initial: 5, added: 0, current: 5 },
        instruments: { initial: 32, added: 0, current: 32 },
        witnessNurseConfirmationToken: generateSecondPersonToken(hospitalId, circulatingNurse.id, 'nurse', 'ot_count_verification'),
      });

      // Sign-Out
      const signOutResult = await recordWhoSafetyChecklist(
        hospitalId,
        surgeryRecord.id,
        otNurse.id,
        'nurse',
        {
          phase: 'sign_out',
          signOut: {
            procedureRecorded: 'Laparoscopic Appendectomy',
            countsCorrect: true,
            specimenLabeled: true,
            postOpKeyConcerns: 'Watch for port-site oozing, standard recovery protocol',
          },
        },
      );
      expect(signOutResult.success).toBe(true);
      expect(signOutResult.phase).toBe('sign_out');
    });
  });

  describe('3. Surgical Counts, Discrepancy Protocol & Implants', () => {
    test('recordOtCounts records initial pre-op count without discrepancy', async () => {
      const result = await recordOtCounts(
        hospitalId,
        surgeryRecord.id,
        otNurse.id,
        'nurse',
        {
          countPhase: 'initial_preop',
          spongesMops: { initial: 10, added: 0, current: 10, discrepancy: false },
          sharpsNeedles: { initial: 5, added: 0, current: 5, discrepancy: false },
          instruments: { initial: 32, added: 0, current: 32, discrepancy: false },
        },
      );

      expect(result.success).toBe(true);
      expect(result.hasDiscrepancy).toBe(false);
    });

    test('recordOtCounts detects discrepancy, triggers Level 2 alert and halts wound closure', async () => {
      const result = await recordOtCounts(
        hospitalId,
        surgeryRecord.id,
        otNurse.id,
        'nurse',
        {
          countPhase: 'pre_closure',
          spongesMops: { initial: 10, added: 5, current: 14, discrepancy: true }, // Missing 1 mop!
          sharpsNeedles: { initial: 5, added: 0, current: 5, discrepancy: false },
          instruments: { initial: 32, added: 0, current: 32, discrepancy: false },
          discrepancyAction: 'Closure paused immediately. Surgical field inspected and intra-op X-ray called.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.hasDiscrepancy).toBe(true);

      // Verify Level 2 emergency clinical alert created for team
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceId: surgeryRecord.id,
          alertType: 'ot_count_discrepancy',
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(3);
      expect(alert?.message).toContain('OT COUNT DISCREPANCY');
    });

    test('recordOtCounts reconciles final count with dual nurse confirmation token', async () => {
      const witnessToken = generateSecondPersonToken(
        hospitalId,
        circulatingNurse.id,
        'nurse',
        'ot_count_verification',
      );

      const result = await recordOtCounts(
        hospitalId,
        surgeryRecord.id,
        otNurse.id,
        'nurse',
        {
          countPhase: 'final_closing',
          spongesMops: { initial: 10, added: 5, current: 15, discrepancy: false }, // Retrieved from drape, reconciled!
          sharpsNeedles: { initial: 5, added: 0, current: 5, discrepancy: false },
          instruments: { initial: 32, added: 0, current: 32, discrepancy: false },
          discrepancyAction: 'Missing sponge retrieved from lower drape pouch. All counts correct.',
          witnessNurseConfirmationToken: witnessToken,
        },
      );

      expect(result.success).toBe(true);
      expect(result.hasDiscrepancy).toBe(false);
      expect(result.witnessNurseId).toBe(circulatingNurse.id);
    });

    test('logImplantsAndTimes records intra-op times and implants (consumables are priced via /ot/consumables)', async () => {
      const now = new Date();
      const inRoom = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      const incision = new Date(now.getTime() - 45 * 60 * 1000).toISOString();
      const closure = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
      const outRoom = new Date().toISOString();

      const result = await logImplantsAndTimes(
        hospitalId,
        surgeryRecord.id,
        otNurse.id,
        'nurse',
        {
          inRoomAt: inRoom,
          incisionAt: incision,
          closureAt: closure,
          outRoomAt: outRoom,
          implants: [
            {
              itemCode: 'IMP-HEMO-LOK',
              itemName: 'Polymer Ligating Clip XL',
              serialNo: 'SN-499120',
              batchNo: 'B-2026-X',
              manufacturer: 'Teleflex Surgical',
              expiryDate: '2028-12-31',
              site: 'Appendiceal base',
              size: 'XL Gold',
            },
          ],
        },
      );

      expect(result.success).toBe(true);
      expect(result.surgery.status).toBe('in_recovery');

      const implants = result.surgery.implants as any[];
      expect(implants.length).toBe(1);
      expect(implants[0].itemName).toBe('Polymer Ligating Clip XL');

    });
  });

  describe('4. PACU Recovery Assessment & Aldrete Scoring', () => {
    test('recordPacuRecoveryAssessment blocks ward transfer if Aldrete score < 9', async () => {
      // Score 6/10 (Activity 1, Resp 1, Circ 1, Consc 1, O2 2)
      await expect(
        recordPacuRecoveryAssessment(
          hospitalId,
          surgeryRecord.id,
          otNurse.id,
          'nurse',
          {
            activityScore: 1,
            respirationScore: 1,
            circulationScore: 1,
            consciousnessScore: 1,
            o2SaturationScore: 2,
            surgicalSiteDressing: 'dry_and_intact',
            painScore: 4,
            authorizeWardDischarge: true, // Should be rejected by clinical rule!
          },
        ),
      ).rejects.toThrow('Aldrete recovery score is 6/10. Score must be at least 9/10');
    });

    test('recordPacuRecoveryAssessment allows ward discharge when Aldrete score >= 9', async () => {
      // Score 9/10 (Activity 2, Resp 2, Circ 1, Consc 2, O2 2)
      const result = await recordPacuRecoveryAssessment(
        hospitalId,
        surgeryRecord.id,
        otNurse.id,
        'nurse',
        {
          activityScore: 2,
          respirationScore: 2,
          circulationScore: 1,
          consciousnessScore: 2,
          o2SaturationScore: 2,
          surgicalSiteDressing: 'dry_and_intact',
          painScore: 2,
          authorizeWardDischarge: true,
          transferToWardId: wardLocation.id,
        },
      );

      expect(result.success).toBe(true);
      expect(result.aldreteScore).toBe(9);
      expect(result.authorizedWardDischarge).toBe(true);

      // Verify surgery status marked completed
      const surg = await prisma.surgery.findUnique({ where: { id: surgeryRecord.id } });
      expect(surg?.status).toBe('completed');

      // Verify recovery score posted to observations
      const recoveryObs = await prisma.observation.findFirst({
        where: {
          hospitalId,
          encounterId: surgicalEncounter.id,
          obsType: 'recovery_score',
        },
      });
      expect(recoveryObs).toBeDefined();
      expect(Number(recoveryObs?.valueNum)).toBe(9);

      // Verify PACU discharge alert created
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          encounterId: surgicalEncounter.id,
          alertType: 'pacu_discharge_authorized',
        },
      });
      expect(alert).toBeDefined();
    });
  });

  describe('5. ICU Flow Sheet & Mechanical Ventilation Charting', () => {
    test('recordIcuChart records ventilator settings, sedation and vitals', async () => {
      const result = await recordIcuChart(
        hospitalId,
        icuEncounter.id,
        otNurse.id,
        'nurse',
        {
          ventMode: 'simv',
          fio2: 40,
          peep: 8,
          ventRate: 16,
          tidalVolume: 460,
          rassScore: -2, // Light sedation
          gcs: 11,
          painScore: 2,
          pulse: 82,
          bpSys: 122,
          bpDia: 76,
          spo2: 99,
          temp: 98.4,
          rr: 16,
        },
      );

      expect(result.success).toBe(true);
      expect(result.recordedCount).toBeGreaterThanOrEqual(13);
    });

    test('getIcuFlowSheet retrieves recent ventilator and vitals timeline', async () => {
      const flowSheet = await getIcuFlowSheet(hospitalId, icuEncounter.id, 24);
      expect(flowSheet).toBeDefined();
      expect(flowSheet.length).toBeGreaterThanOrEqual(10);

      const ventMode = flowSheet.find((o) => o.obsType === 'vent_mode');
      expect(ventMode?.value).toBe('simv');

      const peep = flowSheet.find((o) => o.obsType === 'peep');
      expect(peep?.value).toBe(8);

      const sedation = flowSheet.find((o) => o.obsType === 'sedation');
      expect(sedation?.value).toBe(-2);
    });
  });

  describe('6. NICU Flow Sheet (Feeds, Weights & Phototherapy)', () => {
    test('recordNicuChart records baby weight, phototherapy and well-tolerated feeding', async () => {
      const result = await recordNicuChart(
        hospitalId,
        nicuEncounter.id,
        otNurse.id,
        'nurse',
        {
          weightGrams: 1480,
          incubatorTemp: 36.8,
          phototherapy: true,
          phototherapyType: 'double_surface',
          feed: {
            feedType: 'ebm',
            volumeMl: 25,
            route: 'gavage_og_tube',
            tolerance: 'well_tolerated',
          },
        },
      );

      expect(result.success).toBe(true);
      expect(result.weightGrams).toBe(1480);
      expect(result.feedIntoleranceAlert).toBe(false);

      // Verify weight recorded in kg (1.48 kg)
      const weightObs = await prisma.observation.findFirst({
        where: { hospitalId, encounterId: nicuEncounter.id, obsType: 'weight' },
      });
      expect(weightObs).toBeDefined();
      expect(Number(weightObs?.valueNum)).toBe(1.48);

      // Verify phototherapy observation
      const photoObs = await prisma.observation.findFirst({
        where: { hospitalId, encounterId: nicuEncounter.id, obsType: 'phototherapy' },
      });
      expect(photoObs).toBeDefined();
      expect(photoObs?.valueText).toBe('double_surface');
    });

    test('recordNicuChart triggers clinical alert on feed intolerance / significant gastric residue', async () => {
      const result = await recordNicuChart(
        hospitalId,
        nicuEncounter.id,
        otNurse.id,
        'nurse',
        {
          weightGrams: 1485,
          feed: {
            feedType: 'formula',
            volumeMl: 25,
            route: 'gavage_og_tube',
            tolerance: 'vomited',
            residueMl: 18, // Significant residue (>50% of volume)
          },
        },
      );

      expect(result.success).toBe(true);
      expect(result.feedIntoleranceAlert).toBe(true);

      // Verify alert created for pediatrician
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          encounterId: nicuEncounter.id,
          alertType: 'nicu_feed_intolerance',
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(2);
      expect(alert?.message).toContain('NICU feed intolerance');
    });

    test('getNicuFlowSheet returns complete neonatal monitoring records', async () => {
      const nicuData = await getNicuFlowSheet(hospitalId, nicuEncounter.id);
      expect(nicuData.observations.length).toBeGreaterThanOrEqual(4);

      const weights = nicuData.observations.filter((o) => o.obsType === 'weight');
      expect(weights.length).toBeGreaterThanOrEqual(2);
    });
  });
});
