import bcrypt from 'bcrypt';
import { prisma } from '../../../src/db/prisma';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import {
  recordPartographEntry,
  recordDelivery,
  getPartographTimeline,
} from '../../../src/modules/hospital/nurse/labour/labour.service';
import {
  recordDialysisSession,
  getDialysisHistory,
} from '../../../src/modules/hospital/nurse/daycare/daycare.service';
import {
  recordDischargeEducation,
  markNursingReadyForDischarge,
  recordLastOffices,
  recordBelongingsHandover,
  recordBodyHandover,
} from '../../../src/modules/hospital/nurse/discharge/discharge.service';
import {
  createIncident,
  reviewIncident,
  getIncidents,
} from '../../../src/modules/hospital/nurse/incidents/incidents.service';

describe('Nurse Portal Phase 8: Labour, Dialysis, Discharge, Death & Incidents', () => {
  let hospitalId: string;
  let primaryNurse: any;
  let secondNurse: any;
  let superintendent: any;
  let doctorUser: any;
  let labourMotherPatient: any;
  let dialysisPatient: any;
  let dischargePatient: any;
  let terminalPatient: any;
  let labourEncounter: any;
  let dialysisEncounter: any;
  let dischargeEncounter: any;
  let terminalEncounter: any;
  let testBed: any;

  beforeAll(async () => {
    // 1. Hospital Tenant Setup
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Staff Users with Statutory Registration
    const hashedPassword = await bcrypt.hash('Password123!', 10);
    const futureExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    primaryNurse = await prisma.user.create({
      data: {
        hospitalId,
        email: `nurse.p8.lead.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Nurse Deepa S',
        role: 'nurse',
        passwordHash: hashedPassword,
        profile: {
          clinical: {
            registration_no: 'RN-P8-5501',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    secondNurse = await prisma.user.create({
      data: {
        hospitalId,
        email: `nurse.p8.witness.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Nurse Kavita R',
        role: 'nurse',
        passwordHash: hashedPassword,
        profile: {
          clinical: {
            registration_no: 'RN-P8-5502',
            registration_expiry: futureExpiry,
          },
        },
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doc.p8.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        name: 'Dr. Meenakshi Sundaram',
        role: 'doctor',
        passwordHash: hashedPassword,
      },
    });

    testBed = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Maternity Bed 01',
        code: `BED-MAT-${Date.now().toString().slice(-6)}`,
        locationType: 'bed',
        bedStatus: 'available',
        status: 'active',
      },
    });

    // 3. Patients
    labourMotherPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P-MAT-${Date.now().toString().slice(-6)}`,
        title: 'Mrs',
        fullName: 'Anjali Sharma',
        gender: 'female',
        dob: new Date('1996-05-14'),
        mobile: '9876543230',
      },
    });

    dialysisPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P-DIA-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Gopal Krishnan',
        gender: 'male',
        dob: new Date('1960-08-22'),
        mobile: '9876543231',
      },
    });

    dischargePatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P-DIS-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Devendra Joshi',
        gender: 'male',
        dob: new Date('1985-02-18'),
        mobile: '9876543232',
      },
    });

    terminalPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P-EXP-${Date.now().toString().slice(-6)}`,
        title: 'Mr',
        fullName: 'Kishan Chand',
        gender: 'male',
        dob: new Date('1948-12-05'),
        mobile: '9876543233',
      },
    });

    // 4. Encounters
    labourEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: labourMotherPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-MAT-${Date.now().toString().slice(-6)}`,
        currentBedId: testBed.id,
        status: 'admitted',
      },
    });

    dialysisEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: dialysisPatient.id,
        encounterType: 'daycare',
        encounterNo: `ENC-DIA-${Date.now().toString().slice(-6)}`,
        status: 'open',
      },
    });

    dischargeEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: dischargePatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-DIS-${Date.now().toString().slice(-6)}`,
        status: 'admitted',
      },
    });

    terminalEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: terminalPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-EXP-${Date.now().toString().slice(-6)}`,
        status: 'admitted',
      },
    });
  });

  afterAll(async () => {
    // Cleanup created data
    // Only this suite's rows: the shared test hospital also holds other suites' data
    const babyEncs = labourEncounter?.id
      ? await prisma.encounter.findMany({ where: { parentEncounterId: labourEncounter.id }, select: { id: true, patientId: true } })
      : [];
    const babyEncIds = babyEncs.map((e) => e.id);
    const encIds = [labourEncounter?.id, dialysisEncounter?.id, dischargeEncounter?.id, terminalEncounter?.id, ...babyEncIds].filter(Boolean);
    await prisma.incident.deleteMany({ where: { hospitalId, reportedBy: { in: [primaryNurse?.id, secondNurse?.id, doctorUser?.id].filter(Boolean) } } });
    await prisma.alert.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.observation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.clinicalNote.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.patientDevice.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });

    // Delete child baby encounters first
    await prisma.encounter.deleteMany({ where: { parentEncounterId: labourEncounter?.id } });
    await prisma.encounter.deleteMany({
      where: {
        id: { in: [labourEncounter?.id, dialysisEncounter?.id, dischargeEncounter?.id, terminalEncounter?.id].filter(Boolean) },
      },
    });
    await prisma.patient.deleteMany({ where: { id: { in: babyEncs.map((e) => e.patientId) } } });
    await prisma.patient.deleteMany({
      where: {
        id: {
          in: [
            labourMotherPatient?.id,
            dialysisPatient?.id,
            dischargePatient?.id,
            terminalPatient?.id,
          ].filter(Boolean),
        },
      },
    });
    const userIds = [primaryNurse?.id, secondNurse?.id, doctorUser?.id, superintendent?.id].filter(Boolean);
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
    if (testBed?.id) await prisma.location.deleteMany({ where: { id: testBed.id } });
  });

  describe('1. Labour Room, Partograph & Childbirth Delivery', () => {
    test('recordPartographEntry records progression and alerts on fetal distress', async () => {
      // 1. Normal early stage entry
      const normalResult = await recordPartographEntry(
        hospitalId,
        labourEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          cervixCm: 4,
          fetalHeartRate: 138,
          contractionsFreqPer10Min: 3,
          contractionDurationSec: 40,
          liquor: 'intact',
          maternalBpSys: 118,
          maternalBpDia: 76,
          maternalPulse: 80,
        },
      );

      expect(normalResult.success).toBe(true);
      expect(normalResult.isFetalDistress).toBe(false);

      // 2. Critical entry with meconium-stained liquor & fetal bradycardia (<110 bpm)
      const distressResult = await recordPartographEntry(
        hospitalId,
        labourEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          cervixCm: 7,
          fetalHeartRate: 98, // Bradycardia (<110 bpm)
          contractionsFreqPer10Min: 4,
          contractionDurationSec: 45,
          liquor: 'meconium_stained', // Meconium liquor
          notes: 'Fetal heart drop during contractions. Variable decelerations noted.',
        },
      );

      expect(distressResult.success).toBe(true);
      expect(distressResult.isFetalDistress).toBe(true);

      // Meconium liquor: level 3 alert to the duty doctor (obstetric consultant notified)
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          encounterId: labourEncounter.id,
          alertType: 'fetal_distress_alert',
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(3);
      expect(alert?.message).toContain('Meconium-stained liquor');
    });

    test('getPartographTimeline retrieves chronological partograph progression', async () => {
      const timeline = await getPartographTimeline(hospitalId, labourEncounter.id);
      expect(timeline.length).toBeGreaterThanOrEqual(4);

      const cervixEntries = timeline.filter((o) => o.obsType === 'cervix_cm');
      expect(cervixEntries.length).toBe(2);
      expect(cervixEntries[0].value).toBe(4);
      expect(cervixEntries[1].value).toBe(7);
    });

    test('recordDelivery records childbirth, APGAR scores and auto-creates baby patient & encounter', async () => {
      const result = await recordDelivery(
        hospitalId,
        labourEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          deliveryMode: 'normal_vaginal',
          perineum: 'episiotomy',
          bloodLossMl: 280,
          placentaComplete: true,
          oxytocicGiven: true,
          babyGender: 'male',
          birthWeightGrams: 3250,
          apgar1Min: 8,
          apgar5Min: 10,
          createBabyEncounter: true,
          notes: 'Healthy active male infant cried immediately after birth. Skin-to-skin contact initiated.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.deliveryNoteId).toBeDefined();
      expect(result.babyEncounter).toBeDefined();

      // Verify newborn baby encounter linked to mother encounter
      const babyEncounter = await prisma.encounter.findUniqueOrThrow({ where: { id: result.babyEncounter!.id } });
      expect(babyEncounter.parentEncounterId).toBe(labourEncounter.id);
      expect(babyEncounter.status).toBe('admitted');

      // Verify newborn baby patient registered (reception newborn registration) and linked to the mother
      const babyPatient = await prisma.patient.findUnique({
        where: { id: result.baby!.id },
      });
      expect(babyPatient?.motherPatientId).toBe(labourEncounter.patientId);
      expect(babyPatient).toBeDefined();
      expect(babyPatient?.fullName).toBe('Baby of Anjali Sharma');
      expect(babyPatient?.gender).toBe('male');

      // Verify APGAR observations recorded on the baby's encounter
      const apgarObs = await prisma.observation.findMany({
        where: { hospitalId, encounterId: babyEncounter.id, obsType: 'apgar' },
        orderBy: { recordedAt: 'asc' },
      });
      expect(apgarObs.length).toBe(2);
      expect(Number(apgarObs[0].valueNum)).toBe(8);
      expect(Number(apgarObs[1].valueNum)).toBe(10);
    });
  });

  describe('2. Hemodialysis & Day-Care Session', () => {
    test('recordDialysisSession tracks pre/post metrics, ultrafiltration and fluid balance', async () => {
      // Pre-dialysis weight 62.5 kg, dry weight 60 kg -> 2.5 kg fluid overload (2500ml target UF)
      const result = await recordDialysisSession(
        hospitalId,
        dialysisEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          accessType: 'av_fistula',
          accessSite: 'Left radiocephalic AV fistula',
          accessBruitThrillPresent: true,
          preDialysisWeightKg: 62.5,
          dryWeightKg: 60.0,
          targetUltrafiltrationMl: 2500,
          bloodFlowRateQb: 300,
          dialysateFlowRateQd: 500,
          heparinPrimingUnits: 1000,
          heparinInfusionRatePerHour: 500,
          preDialysisBpSys: 148,
          preDialysisBpDia: 92,
          postDialysisBpSys: 124,
          postDialysisBpDia: 80,
          postDialysisWeightKg: 60.1,
          actualFluidRemovedMl: 2400,
          complications: 'none',
          status: 'completed',
          notes: 'Hemodialysis completed uneventfully. Fistula hemostasis achieved in 12 mins.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.status).toBe('completed');
      expect(result.fluidRemovedMl).toBe(2400);

      // Verify dialysis_fluid_removed and output observations recorded
      const fluidRemovedObs = await prisma.observation.findFirst({
        where: { hospitalId, encounterId: dialysisEncounter.id, obsType: 'dialysis_fluid_removed' },
      });
      expect(fluidRemovedObs).toBeDefined();
      expect(Number(fluidRemovedObs?.valueNum)).toBe(2400);

      const outputObs = await prisma.observation.findFirst({
        where: { hospitalId, encounterId: dialysisEncounter.id, obsType: 'output', subType: 'other' },
      });
      expect(outputObs).toBeDefined();
      expect(Number(outputObs?.valueNum)).toBe(2400);
    });

    test('getDialysisHistory retrieves past dialysis session notes', async () => {
      const history = await getDialysisHistory(hospitalId, dialysisEncounter.id);
      expect(history.length).toBeGreaterThanOrEqual(1);
      expect(history[0].noteType).toBe('dialysis_session');
    });
  });

  describe('3. Patient Discharge & Nursing Readiness Clearance', () => {
    test('recordDischargeEducation saves comprehensive discharge education checklist', async () => {
      const result = await recordDischargeEducation(
        hospitalId,
        dischargeEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          medicationsExplained: true,
          woundCareExplained: true,
          dietaryAdviceGiven: true,
          activityRestrictionsExplained: true,
          emergencyContactGiven: true,
          summaryHandedToPatient: true,
          notes: 'Patient and family counseled on oral antihypertensive doses and low sodium diet.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.educationNoteId).toBeDefined();

      const note = await prisma.clinicalNote.findUnique({ where: { id: result.educationNoteId } });
      expect(note?.noteType).toBe('discharge_education');
    });

    test('markNursingReadyForDischarge updates encounters.discharge.tracker.nursing_ready and cleans lines', async () => {
      // Insert an active IV cannula to verify removal on discharge
      const cannula = await prisma.patientDevice.create({
        data: {
          hospitalId,
          patientId: dischargePatient.id,
          encounterId: dischargeEncounter.id,
          deviceType: 'iv_cannula',
          site: 'Left forearm',
          status: 'active',
        },
      });

      const result = await markNursingReadyForDischarge(
        hospitalId,
        dischargeEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          devices: [{ deviceId: cannula.id, action: 'removed' }],
          noReturns: true,
          dischargeVitalsStable: true,
          belongingsReturned: true,
        },
      );

      expect(result.success).toBe(true);

      // Verify encounters.discharge.tracker.nursing_ready was updated
      const dischargeData = result.encounter.discharge as any;
      expect(dischargeData.nursing_status).toBe('ready');
      expect(dischargeData.tracker.nursing_ready).toBeDefined();
      expect(dischargeData.tracker.nursing_ready.by).toBe(primaryNurse.id);
      expect(dischargeData.tracker.nursing_ready.devices).toEqual([{ device_id: cannula.id, action: 'removed', reason: null }]);

      // Verify active IV cannula was marked removed
      const device = await prisma.patientDevice.findFirst({
        where: { hospitalId, encounterId: dischargeEncounter.id },
      });
      expect(device?.status).toBe('removed');

      // Verify alert sent to billing
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          encounterId: dischargeEncounter.id,
          alertType: 'patient_nursing_discharge_ready',
        },
      });
      expect(alert).toBeDefined();
    });
  });

  describe('4. Death Protocol, Last Offices, Belongings & Body Handover', () => {
    test('recordLastOffices is refused until the doctor has recorded the death', async () => {
      await expect(
        recordLastOffices(hospitalId, terminalEncounter.id, primaryNurse.id, 'nurse', {
          deathConfirmedAt: new Date().toISOString(),
          certifyingDoctorId: doctorUser.id,
          linesRemoved: true,
          bodyCleansedAndOrificesPacked: true,
          identificationTagsApplied: true,
          shroudApplied: true,
        }),
      ).rejects.toMatchObject({ status: 409, code: 'DEATH_NOT_RECORDED' });
    });

    test('recordLastOffices after the doctor death record removes lines and keeps the encounter expired', async () => {
      const now = new Date();
      const deathTime = new Date(now.getTime() - 30 * 60 * 1000).toISOString();

      // Doctor's death transaction (doctor discharge service) closes the encounter as expired
      await prisma.encounter.update({
        where: { id: terminalEncounter.id },
        data: { status: 'expired', expiredAt: new Date(deathTime) },
      });

      // Create an active catheter to verify removal during last offices
      await prisma.patientDevice.create({
        data: {
          hospitalId,
          patientId: terminalPatient.id,
          encounterId: terminalEncounter.id,
          deviceType: 'urinary_catheter',
          site: 'Urinary bladder',
          status: 'active',
        },
      });

      const result = await recordLastOffices(
        hospitalId,
        terminalEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          deathConfirmedAt: deathTime,
          certifyingDoctorId: doctorUser.id,
          linesRemoved: true,
          bodyCleansedAndOrificesPacked: true,
          identificationTagsApplied: true,
          shroudApplied: true,
          notes: 'Last offices completed with dignity in presence of family.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.lastOfficesNoteId).toBeDefined();

      // Last offices records nursing care only; the doctor's expired status is unchanged
      const enc = await prisma.encounter.findUnique({ where: { id: terminalEncounter.id } });
      expect(enc?.status).toBe('expired');
      expect(enc?.expiredAt).not.toBeNull();

      // Verify catheter was removed
      const dev = await prisma.patientDevice.findFirst({
        where: { hospitalId, encounterId: terminalEncounter.id },
      });
      expect(dev?.status).toBe('removed');
      expect(dev?.removalReason).toContain('Patient expired');
    });

    test('recordBelongingsHandover logs item inventory with dual-nurse witness token', async () => {
      const witnessToken = generateSecondPersonToken(
        hospitalId,
        secondNurse.id,
        'nurse',
        'belongings_witness',
      );

      const result = await recordBelongingsHandover(
        hospitalId,
        terminalEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          recipientName: 'Suresh Chand (Son)',
          relationship: 'Son',
          idProofType: 'Aadhaar Card',
          idProofNumber: 'XXXX-XXXX-8812',
          items: [
            { category: 'Jewellery', description: 'Gold wedding band', count: 1 },
            { category: 'Valuables', description: 'Titan wristwatch', count: 1 },
            { category: 'Cash', description: 'INR 1,450 cash in leather wallet', count: 1 },
            { category: 'Electronics', description: 'Samsung mobile phone', count: 1 },
          ],
          witnessNurseConfirmationToken: witnessToken,
          notes: 'All personal belongings counted, verified and acknowledged by next of kin.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.belongingsNoteId).toBeDefined();
      expect(result.witnessNurseId).toBe(secondNurse.id);
    });

    test('recordBodyHandover documents transfer to mortuary / next-of-kin', async () => {
      const result = await recordBodyHandover(
        hospitalId,
        terminalEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          destination: 'mortuary',
          releasedTo: 'Raju (Mortuary Attendant)',
          relationshipOrRole: 'Hospital Mortuary Staff',
          mortuaryColdRoomSlot: 'Chamber 04',
          deathCertificateHanded: true,
          notes: 'Body shifted to mortuary cold chamber with 2 ID tags attached.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.destination).toBe('mortuary');
    });
  });

  describe('5. Incidents Reporting & Quality Review', () => {
    let incidentId: string;

    test('createIncident logs clinical incident and fires Level 2 alert on severe harm', async () => {
      const result = await createIncident(
        hospitalId,
        primaryNurse.id,
        'nurse',
        {
          incidentType: 'fall',
          harmLevel: 'severe',
          patientId: dischargePatient.id,
          encounterId: dischargeEncounter.id,
          description: 'Patient slipped while attempting unassisted transfer from bed to commode, resulting in hip pain.',
          immediateAction: 'Patient assisted back to bed, vitals checked, urgent X-ray pelvis ordered, MO informed.',
          informed: [
            { role: 'doctor', userId: doctorUser.id, at: new Date().toISOString() },
            { role: 'nursing_superintendent', at: new Date().toISOString() },
          ],
        },
      );

      expect(result.success).toBe(true);
      expect(result.incident.incidentNo).toBeDefined();
      expect(result.incident.status).toBe('reported');
      incidentId = result.incident.id;

      // Severe harm: level 3 alert to the nursing superintendent
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceId: incidentId,
          alertType: 'incident_reported',
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.level).toBe(3);
      expect(alert?.toRoleCode).toBe('nursing_superintendent');
      expect(alert?.message).toContain('harm: severe');
    });

    test('reviewIncident: only nursing leadership reviews, and closes the incident', async () => {
      // A doctor is not an incident reviewer
      await expect(
        reviewIncident(hospitalId, incidentId, doctorUser.id, 'doctor', { status: 'closed', findings: 'Reviewed', actionsTaken: 'None taken' }),
      ).rejects.toMatchObject({ status: 403 });

      superintendent = await prisma.user.create({
        data: {
          hospitalId,
          email: `supt.p8.${Date.now()}@hms.local`,
          mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
          name: 'Sr. Superintendent',
          role: 'nurse',
          subRole: 'nursing_superintendent',
          passwordHash: 'x',
        },
      });
      const result = await reviewIncident(
        hospitalId,
        incidentId,
        superintendent.id,
        'nurse',
        {
          status: 'closed',
          findings: 'Bed side rails were lowered by attendant without nurse knowledge. Morse fall risk was high (65).',
          actionsTaken: 'Pelvis X-ray ruled out fracture. Analgesia provided.',
          preventiveMeasures: 'Yellow fall-risk wristband applied, bed alarm activated, patient attendant re-educated.',
        },
      );

      expect(result.success).toBe(true);
      expect(result.incident.status).toBe('closed');
      expect((result.incident.review as any).findings).toContain('Bed side rails');
    });

    test('getIncidents lists reported incidents with filtering', async () => {
      const incidents = await getIncidents(hospitalId, { incidentType: 'fall' });
      expect(incidents.length).toBeGreaterThanOrEqual(1);
      expect(incidents[0].incidentType).toBe('fall');
    });
  });
});
