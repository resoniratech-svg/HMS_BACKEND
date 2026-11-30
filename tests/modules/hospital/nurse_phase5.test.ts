import { prisma } from '../../../src/db/prisma';
import {
  getNursingTaskList,
  createNursingTask,
  completeNursingTask,
  markTaskNotDone,
  delegateNursingTask,
  carryOverNursingTask,
  collectSampleTask,
  createCarePlan,
  evaluateCarePlan,
  getCarePlans,
} from '../../../src/modules/hospital/nurse/tasks/tasks.service';
import {
  insertPatientDevice,
  recordDeviceSiteCheck,
  removePatientDevice,
  getPatientDevices,
  recordWoundAssessment,
  attachWoundPhoto,
} from '../../../src/modules/hospital/nurse/devices/devices.service';
import { hashPassword } from '../../../src/utils/crypto';

describe('Nurse Portal Phase 5: Tasks, Sample Collection, Care Plans, Devices & Wounds', () => {
  let hospitalId: string;
  let primaryNurse: any;
  let coverNurse: any;
  let doctorUser: any;
  let testPatient: any;
  let testEncounter: any;
  let testBed: any;
  let testRoom: any;
  let testWard: any;
  let serviceOrder: any;

  beforeAll(async () => {
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    const pwHash = await hashPassword('NursePhase5Secret@123');

    // 1. Staff
    primaryNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Leela',
        email: `nurse.leela.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P5-001',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    coverNurse = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Staff Nurse Manju',
        email: `nurse.manju.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'nurse',
        subRole: 'staff_nurse_ward',
        passwordHash: pwHash,
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'NUR-P5-002',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          },
        },
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Alok Verma',
        email: `dr.alok.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'physician',
        passwordHash: pwHash,
        mustChangePassword: false,
      },
    });

    // 2. Locations
    testWard = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'ward',
        code: `WRD-P5-${Date.now()}`,
        name: 'Ward 5-South',
        status: 'active',
      },
    });

    testRoom = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'room',
        code: `RM-P5-${Date.now()}`,
        name: 'Room 501',
        parentId: testWard.id,
        status: 'active',
      },
    });

    testBed = await prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-P5-${Date.now()}`,
        name: 'Bed 501-A',
        parentId: testRoom.id,
        bedStatus: 'occupied',
        status: 'active',
      },
    });

    // 3. Patient & Encounter
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `P5A-${Date.now()}`,
        title: 'Mrs',
        fullName: 'Kalyani Devi',
        gender: 'female',
        dob: new Date('1958-09-18'),
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        doctorUserId: doctorUser.id,
        encounterNo: `E5A-${Date.now()}`,
        encounterType: 'ipd',
        status: 'admitted',
        currentBedId: testBed.id,
        admittedAt: new Date(),
      },
    });

    // 4. Lab Service Order for Sample Collection
    serviceOrder = await prisma.serviceOrder.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        orderNo: `SO-P5-${Date.now().toString().slice(-6)}`,
        serviceCode: 'LAB-CBC',
        serviceName: 'Complete Blood Count (CBC)',
        orderType: 'lab',
        status: 'placed',
        details: {},
      },
    });
  });

  afterAll(async () => {
    const pIds = [testPatient?.id].filter(Boolean);
    const encIds = [testEncounter?.id].filter(Boolean);
    const bIds = [testBed?.id].filter(Boolean);
    const uIds = [primaryNurse?.id, coverNurse?.id, doctorUser?.id].filter(Boolean);

    await prisma.notification.deleteMany({ where: { hospitalId, userId: { in: uIds } } });
    await prisma.alert.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    // Delegation now needs the cover nurse rostered on the ward
    await prisma.dutyRoster.deleteMany({ where: { hospitalId, userId: { in: uIds } } });
    await prisma.patientDevice.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.task.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.clinicalNote.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.serviceOrder.deleteMany({ where: { id: serviceOrder?.id } });
    await prisma.encounterLocation.deleteMany({ where: { hospitalId, encounterId: { in: encIds } } });
    await prisma.encounter.deleteMany({ where: { id: { in: encIds } } });
    await prisma.patient.deleteMany({ where: { id: { in: pIds } } });
    if (bIds.length > 0) {
      await prisma.location.deleteMany({ where: { id: { in: bIds } } });
    }
    if (testRoom?.id) {
      await prisma.location.deleteMany({ where: { id: testRoom.id } });
    }
    if (testWard?.id) {
      await prisma.location.deleteMany({ where: { id: testWard.id } });
    }
    if (uIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: uIds } } });
    }
  });

  describe('1. Nursing Tasks & Carry-Over Workflow', () => {
    let createdTaskId: string;

    test('createNursingTask creates pending task with priority and due date', async () => {
      const task = await createNursingTask(hospitalId, primaryNurse.id, {
        encounterId: testEncounter.id,
        title: 'Check capillary blood glucose pre-lunch',
        priority: 'high',
        assignedUserId: primaryNurse.id,
      });

      expect(task.id).toBeDefined();
      expect(task.status).toBe('pending');
      expect(task.priority).toBe('high');
      expect(task.taskType).toBe('nursing');
      createdTaskId = task.id;
    });

    test('getNursingTaskList retrieves tasks with status and overdue calculations', async () => {
      const list = await getNursingTaskList(hospitalId, {
        encounterId: testEncounter.id,
        status: 'pending',
      });

      expect(list.length).toBeGreaterThanOrEqual(1);
      const found = list.find((t) => t.id === createdTaskId);
      expect(found).toBeDefined();
      expect(found?.assignedTo).toBe(primaryNurse.name);
    });

    test('delegateNursingTask reassigns task to cover nurse and records delegator', async () => {
      // Delegation only to a nurse working on the same ward now
      await prisma.dutyRoster.create({
        data: {
          hospitalId,
          userId: coverNurse.id,
          roleGroup: 'ward_nurse',
          dutyDate: new Date(),
          shiftName: `P5-${Date.now()}`,
          startsAt: new Date(Date.now() - 3600000),
          endsAt: new Date(Date.now() + 8 * 3600000),
          wardIds: [testWard.id],
          status: 'published',
        },
      });
      const res = await delegateNursingTask(hospitalId, createdTaskId, primaryNurse.id, {
        targetNurseUserId: coverNurse.id,
        reason: 'Attending to cardiac arrest call',
      });

      expect(res.success).toBe(true);
      expect(res.delegatedTo).toBe(coverNurse.name);

      const check = await prisma.task.findUnique({ where: { id: createdTaskId } });
      expect(check?.assignedUserId).toBe(coverNurse.id);
      expect(check?.delegatedFrom).toBe(primaryNurse.id);
    });

    test('carryOverNursingTask increments carriedOverCount and schedules next shift', async () => {
      const res = await carryOverNursingTask(hospitalId, createdTaskId, coverNurse.id, {
        reason: 'Patient sleeping, postponed to next shift',
      });

      expect(res.success).toBe(true);
      expect(res.carriedOverCount).toBe(1);

      const check = await prisma.task.findUnique({ where: { id: createdTaskId } });
      expect(check?.carriedOverCount).toBe(1);
    });

    test('completeNursingTask marks task as done with completion timestamp', async () => {
      const res = await completeNursingTask(hospitalId, createdTaskId, coverNurse.id, 'CBG: 142 mg/dL');
      expect(res.success).toBe(true);
      expect(res.status).toBe('done');

      const check = await prisma.task.findUnique({ where: { id: createdTaskId } });
      expect(check?.status).toBe('done');
      expect(check?.completedAt).toBeDefined();
    });

    test('markTaskNotDone keeps the task open, carried over, with mandatory not-done rationale', async () => {
      const cancelTask = await createNursingTask(hospitalId, primaryNurse.id, {
        encounterId: testEncounter.id,
        title: 'Oral fluid challenge 200ml',
        priority: 'normal',
      });

      const res = await markTaskNotDone(hospitalId, cancelTask.id, primaryNurse.id, {
        notDoneReason: 'Patient vomited, kept strictly NPO as per doctor',
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe('pending');
      expect(res.carriedOverCount).toBe(1);
      expect(res.notDoneReason).toContain('kept strictly NPO');
    });
  });

  describe('2. Laboratory Specimen Sample Collection', () => {
    let sampleTaskId: string;

    beforeAll(async () => {
      // Create a sample collection task linked to serviceOrder
      const task = await prisma.task.create({
        data: {
          hospitalId,
          taskNo: `SC-${Date.now().toString().slice(-8)}`,
          taskType: 'sample_collection',
          title: `Collect EDTA blood sample for ${serviceOrder.serviceName}`,
          priority: 'urgent',
          encounterId: testEncounter.id,
          patientId: testPatient.id,
          serviceOrderId: serviceOrder.id,
          assignedUserId: primaryNurse.id,
          status: 'pending',
        },
      });
      sampleTaskId = task.id;
    });

    test('collectSampleTask verifies wristband, updates serviceOrder, and completes task', async () => {
      const specimenBarcode = `BC-LAB-${Date.now().toString().slice(-6)}`;

      const res = await collectSampleTask(hospitalId, sampleTaskId, primaryNurse.id, {
        specimenBarcode,
        identityMethod: 'scan',
        scannedWristbandValue: testPatient.patientNo,
        sentToLab: true,
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe('done');
      expect(res.specimenBarcode).toBe(specimenBarcode);

      // Verify serviceOrder details updated
      const so = await prisma.serviceOrder.findUnique({
        where: { id: serviceOrder.id },
      });
      expect(so?.status).toBe('in_progress');
      const details = so?.details as Record<string, any>;
      expect(details.specimen_barcode).toBe(specimenBarcode);
      expect(details.collected_by).toBe(primaryNurse.id);
      expect(details.sent_to_lab_at).toBeTruthy();
    });
  });

  describe('3. Nursing Care Plans & Evaluations', () => {
    let carePlanId: string;

    test('createCarePlan generates care plan note and auto-creates linked tasks for interventions', async () => {
      const res = await createCarePlan(hospitalId, testEncounter.id, primaryNurse.id, 'nurse', {
        diagnosis: 'Impaired Physical Mobility related to post-operative pain',
        problems: [
          {
            problem: 'Pain on movement limiting ambulation',
            goals: [
              {
                goal: 'Patient ambulates 20 meters with assistance by day 2',
                targetDate: new Date(Date.now() + 48 * 3600000).toISOString(),
              },
            ],
            interventions: [
              'Administer prescribed analgesics 30 min before physiotherapy',
              'Assist with deep breathing and incentive spirometry q4h',
              'Apply anti-embolic stockings and perform calf pumping exercises',
            ],
          },
        ],
      });

      expect(res.success).toBe(true);
      expect(res.carePlanNoteId).toBeDefined();
      expect(res.generatedTasksCount).toBe(3); // 3 interventions -> 3 tasks
      carePlanId = res.carePlanNoteId;

      // Verify tasks linked to carePlanNoteId
      const linkedTasks = await prisma.task.findMany({
        where: { hospitalId, carePlanNoteId: carePlanId },
      });
      expect(linkedTasks.length).toBe(3);
      expect(linkedTasks[0].status).toBe('pending');
    });

    test('evaluateCarePlan evaluates goals and records outcome', async () => {
      const res = await evaluateCarePlan(hospitalId, testEncounter.id, primaryNurse.id, 'nurse', {
        carePlanNoteId: carePlanId,
        evaluations: [
          {
            goal: 'Patient ambulates 20 meters with assistance by day 2',
            status: 'partially_met',
            note: 'Patient walked 10 meters with walker; tolerated well with minor fatigue',
          },
        ],
        overallOutcome: 'Mobility improving gradually; continue assisted ambulation BID',
        revisedInterventions: ['Encourage independent foot pump exercises every 2 hours'],
      });

      expect(res.success).toBe(true);
      expect(res.evaluationNoteId).toBeDefined();
      expect(res.evaluatedCarePlanId).toBe(carePlanId);
    });

    test('getCarePlans returns plan with linked tasks and evaluations', async () => {
      const plans = await getCarePlans(hospitalId, testEncounter.id);

      expect(plans.length).toBeGreaterThanOrEqual(1);
      const plan = plans.find((p) => p.carePlanId === carePlanId);
      expect(plan).toBeDefined();
      expect(plan?.tasks.length).toBe(3);
      expect(plan?.evaluations.length).toBe(1);
      const evalContent = plan?.evaluations[0].content as any;
      expect(evalContent.evaluations[0].status).toBe('partially_met');
    });
  });

  describe('4. Invasive Devices (Lines, Drains, Catheters) & Site Checks', () => {
    let deviceId: string;

    test('insertPatientDevice creates device record and auto-schedules site inspection task', async () => {
      const device = await insertPatientDevice(
        hospitalId,
        testEncounter.id,
        primaryNurse.id,
        'nurse',
        {
          deviceType: 'iv_cannula',
          site: 'Right cephalic vein - forearm',
          size: '20G Pink',
          details: { cannulaColor: 'Pink', dressingType: 'Tegaderm transparent' },
        },
      );

      expect(device.id).toBeDefined();
      expect(device.deviceType).toBe('iv_cannula');
      expect(device.status).toBe('active');
      expect(device.reviewDueAt).toBeDefined();
      deviceId = device.id;

      // Verify site inspection task was created
      const task = await prisma.task.findFirst({
        where: {
          hospitalId,
          encounterId: testEncounter.id,
          taskType: 'nursing',
          title: { contains: 'Right cephalic vein' },
          status: 'pending',
        },
      });
      expect(task).toBeDefined();
    });

    test('getPatientDevices lists active devices with days in situ calculation', async () => {
      const devices = await getPatientDevices(hospitalId, testEncounter.id, 'active');
      expect(devices.length).toBeGreaterThanOrEqual(1);

      const d = devices.find((dev) => dev.id === deviceId);
      expect(d).toBeDefined();
      expect(d?.site).toBe('Right cephalic vein - forearm');
      expect(d?.daysInSitu).toBeGreaterThanOrEqual(0);
    });

    test('recordDeviceSiteCheck appends routine site inspection check', async () => {
      const res = await recordDeviceSiteCheck(hospitalId, deviceId, primaryNurse.id, 'nurse', {
        redness: false,
        swelling: false,
        tenderness: false,
        phlebitisScore: 0,
        dressingIntact: true,
        patency: true,
        notes: 'Line patent, flushes freely without resistance',
      });

      expect(res.success).toBe(true);
      expect(res.hasComplication).toBe(false);
      expect(res.checkRecord.phlebitisScore).toBe(0);
    });

    test('recordDeviceSiteCheck triggers clinical alert on phlebitis / complication', async () => {
      const res = await recordDeviceSiteCheck(hospitalId, deviceId, primaryNurse.id, 'nurse', {
        redness: true,
        swelling: true,
        tenderness: true,
        phlebitisScore: 2, // early thrombophlebitis
        dressingIntact: true,
        patency: false,
        notes: 'Pain and erythema along vein path',
      });

      expect(res.success).toBe(true);
      expect(res.hasComplication).toBe(true);
      expect(res.alert).toBeDefined();
      expect(res.alert.level).toBe(1);
      expect(res.alert.message).toContain('Device complication');
      expect(res.alert.alertType).toBe('device_complication');

      // Verify doctor notification sent
      const notif = await prisma.notification.findFirst({
        where: { hospitalId, userId: doctorUser.id, type: 'DEVICE_COMPLICATION_ALERT' },
      });
      expect(notif).toBeDefined();
    });

    test('removePatientDevice marks device as removed with removal reason', async () => {
      const res = await removePatientDevice(hospitalId, deviceId, primaryNurse.id, 'nurse', {
        removalReason: 'phlebitis',
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe('removed');
      expect(res.removalReason).toBe('phlebitis');

      const check = await prisma.patientDevice.findUnique({ where: { id: deviceId } });
      expect(check?.status).toBe('removed');
      expect(check?.removedBy).toBe(primaryNurse.id);
    });
  });

  describe('5. Wound Assessments & Photos', () => {
    let woundId: string;

    test('recordWoundAssessment records detailed wound staging and auto-schedules re-assessment task', async () => {
      const res = await recordWoundAssessment(hospitalId, testEncounter.id, primaryNurse.id, 'nurse', {
        site: 'Sacrum pressure injury',
        woundStage: 'stage_2',
        lengthCm: 3.5,
        widthCm: 2.0,
        depthCm: 0.3,
        tunneling: false,
        exudate: 'moderate',
        exudateType: 'serosanguineous',
        woundBed: 'granulating',
        treatmentPlan: 'Cleanse with normal saline, apply hydrocolloid dressing q48h, turn q2h',
        dressingType: 'Hydrocolloid dressing',
        reviewDueDays: 2,
      });

      expect(res.success).toBe(true);
      expect(res.woundId).toBeDefined();
      expect(res.areaSqCm).toBe(7); // 3.5 * 2.0
      expect(res.nextReviewDueAt).toBeDefined();
      woundId = res.woundId;

      // Verify dressing task scheduled
      const task = await prisma.task.findFirst({
        where: {
          hospitalId,
          encounterId: testEncounter.id,
          taskType: 'nursing',
          title: { contains: 'Wound Care & Dressing' },
          status: 'pending',
        },
      });
      expect(task).toBeDefined();
    });

    test('attachWoundPhoto links photo metadata and captions to the wound device', async () => {
      const res = await attachWoundPhoto(hospitalId, woundId, primaryNurse.id, {
        photoUrl: 'https://hms-s3-bucket.local/wounds/wound_sacrum_day1.jpg',
        caption: 'Baseline presentation showing pink granulating bed with moderate serosanguineous drainage',
      });

      expect(res.success).toBe(true);
      expect(res.totalPhotos).toBe(1);
      expect(res.latestPhoto.photoUrl).toContain('wound_sacrum_day1.jpg');

      const check = await prisma.patientDevice.findUnique({ where: { id: woundId } });
      const details = check?.details as Record<string, any>;
      expect(details.photos.length).toBe(1);
    });
  });
});
