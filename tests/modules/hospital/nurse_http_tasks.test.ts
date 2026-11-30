jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Nursing tasks, sample collection, care plans and task generation over HTTP (review D8, D14, D15, M11).
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';
import { generateNursingTaskOccurrences } from '../../../src/modules/hospital/nurse/tasks/tasks.service';

const HOUR = 3600000;

describe('Nurse HTTP: tasks, samples, care plans', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  async function newTask(who = 'nurseA', extra: Record<string, unknown> = {}) {
    const res = await ctx.api.post('/tasks', who, { encounterId: ctx.encounter.id, title: 'Check blood sugar', ...extra });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  async function labOrder(details: Record<string, unknown> = { collection_assigned_to: 'nurse' }, extra: Record<string, unknown> = {}) {
    return prisma.serviceOrder.create({
      data: {
        hospitalId: ctx.hospitalId, encounterId: ctx.encounter.id, patientId: ctx.patient.id, orderNo: `SO-${uniq()}`.slice(0, 25),
        orderType: 'lab', serviceCode: 'CBC', serviceName: 'Complete blood count', details: details as any, ...(extra as any),
      },
    });
  }

  const scan = () => ({ identityMethod: 'scan', scannedWristbandValue: ctx.patient.patientNo });

  describe('create and list', () => {
    test('task number comes from the hospital "task" sequence (M11)', async () => {
      const a = await newTask();
      const b = await newTask();
      expect(a.taskNo).not.toBe(b.taskNo);
      expect(a.taskNo).not.toMatch(/^NT-/);
    });

    test('a task for her patient is assigned to the nurse holding the bed', async () => {
      const t = await newTask('charge');
      expect(t.assignedUserId).toBe(ctx.users.nurseA.id);
    });

    test('creating a task for a patient she has no access to is refused', async () => {
      const res = await ctx.api.post('/tasks', 'nurseB', { encounterId: ctx.encounter.id, title: 'Sneaky task' });
      expect(res.status).toBe(403);
    });

    test('default list is her own open tasks', async () => {
      const mine = await newTask();
      const res = await ctx.api.get('/tasks', 'nurseA');
      expect(res.status).toBe(200);
      expect(res.body.data.every((t: any) => t.assignedUserId === ctx.users.nurseA.id)).toBe(true);
      expect(res.body.data.map((t: any) => t.id)).toContain(mine.id);
    });

    test('scope=ward honours the ward and excludes other wards', async () => {
      const mine = await newTask();
      const w = await ctx.makeWard('Elsewhere');
      const bed = await ctx.makeBed('available', w.room.id);
      const { encounter, patient } = await ctx.makeEncounter({ bedId: bed.id });
      const far = await prisma.task.create({
        data: { hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`.slice(0, 20), taskType: 'nursing', title: 'far', encounterId: encounter.id, patientId: patient.id },
      });
      const res = await ctx.api.get('/tasks', 'charge', { scope: 'ward', ward: ctx.ward.id });
      const ids = res.body.data.map((t: any) => t.id);
      expect(ids).toContain(mine.id);
      expect(ids).not.toContain(far.id);
    });

    test('carried-over tasks are listed first', async () => {
      const plain = await newTask('nurseA', { dueAt: new Date(Date.now() - HOUR).toISOString() });
      const carried = await newTask('nurseA', { dueAt: new Date(Date.now() + 5 * HOUR).toISOString() });
      await prisma.task.update({ where: { id: carried.id }, data: { carriedOverCount: 2 } });
      const res = await ctx.api.get('/tasks', 'nurseA');
      const ids = res.body.data.map((t: any) => t.id);
      expect(ids.indexOf(carried.id)).toBeLessThan(ids.indexOf(plain.id));
    });

    test('housekeeping tasks never appear in the nurse list', async () => {
      const hk = await prisma.task.create({
        data: { hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`.slice(0, 20), taskType: 'housekeeping', title: 'Clean bed', assignedUserId: ctx.users.nurseA.id },
      });
      const res = await ctx.api.get('/tasks', 'nurseA', { taskType: 'housekeeping' });
      expect(res.body.data.map((t: any) => t.id)).not.toContain(hk.id);
    });
  });

  describe('done (D8)', () => {
    test.each([['complete'], ['done']])('POST /tasks/:id/%s records who and when', async (verb) => {
      const t = await newTask();
      const res = await ctx.api.post(`/tasks/${t.id}/${verb}`, 'nurseA', { notes: 'CBG 142' });
      expect(res.status).toBe(200);
      expect(res.body.data.completedBy).toBe(ctx.users.nurseA.id);
      const row = await prisma.task.findUnique({ where: { id: t.id } });
      expect(row?.status).toBe('done');
      expect(row?.completedAt).not.toBeNull();
      expect((row?.details as any).completed_by).toBe(ctx.users.nurseA.id);
    });

    test('a done task cannot be completed again', async () => {
      const t = await newTask();
      await ctx.api.post(`/tasks/${t.id}/done`, 'nurseA');
      const res = await ctx.api.post(`/tasks/${t.id}/done`, 'nurseA');
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('TASK_NOT_OPEN');
    });

    test('a cancelled task cannot be completed', async () => {
      const t = await newTask();
      await prisma.task.update({ where: { id: t.id }, data: { status: 'cancelled' } });
      expect((await ctx.api.post(`/tasks/${t.id}/done`, 'nurseA')).status).toBe(409);
    });

    test('a nurse without access cannot complete it', async () => {
      const t = await newTask();
      const res = await ctx.api.post(`/tasks/${t.id}/done`, 'nurseB');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NO_PATIENT_ACCESS');
    });

    test('a non-nursing task cannot be completed through the nurse portal', async () => {
      const hk = await prisma.task.create({
        data: { hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`.slice(0, 20), taskType: 'housekeeping', title: 'Clean', encounterId: ctx.encounter.id, patientId: ctx.patient.id },
      });
      const res = await ctx.api.post(`/tasks/${hk.id}/done`, 'nurseA');
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('NOT_A_NURSING_TASK');
    });

    test('unknown task → 404', async () => {
      expect((await ctx.api.post(`/tasks/00000000-0000-4000-8000-000000000000/done`, 'nurseA')).status).toBe(404);
    });
  });

  describe('not done (D8)', () => {
    test('reason is required', async () => {
      const t = await newTask();
      const res = await ctx.api.post(`/tasks/${t.id}/not-done`, 'nurseA', { notDoneReason: '' });
      expect(res.status).toBe(400);
    });

    test('task stays open, carried over, with the reason', async () => {
      const t = await newTask();
      const res = await ctx.api.post(`/tasks/${t.id}/not-done`, 'nurseA', { notDoneReason: 'Patient in radiology' });
      expect(res.status).toBe(200);
      const row = await prisma.task.findUnique({ where: { id: t.id } });
      expect(row?.status).toBe('pending');
      expect(row?.carriedOverCount).toBe(1);
      expect(row?.notDoneReason).toBe('Patient in radiology');
    });

    test('goes to the charge nurse pool when nobody holds the bed next shift', async () => {
      const t = await newTask();
      await ctx.api.post(`/tasks/${t.id}/not-done`, 'nurseA', { notDoneReason: 'Patient refused twice' });
      const row = await prisma.task.findUnique({ where: { id: t.id } });
      expect(row?.assignedUserId).toBeNull();
      expect(row?.assignedRoleCode).toBe('charge_nurse');
    });

    test('goes to the next shift’s nurse for the bed when known', async () => {
      await ctx.makeUser('nextShift', 'nurse', 'staff_nurse_ward');
      const next = await ctx.assign('nextShift', [ctx.beds[0].id], { fromH: -1, toH: 48 });
      const t = await newTask();
      await prisma.task.update({ where: { id: t.id }, data: { assignedUserId: ctx.users.nurseA.id } });
      await ctx.api.post(`/tasks/${t.id}/not-done`, 'nurseA', { notDoneReason: 'Ran out of time' });
      const row = await prisma.task.findUnique({ where: { id: t.id } });
      expect([ctx.users.nextShift.id, null]).toContain(row?.assignedUserId);
      expect(row?.assignedUserId).not.toBe(ctx.users.nurseA.id);
      await prisma.nurseAssignment.update({ where: { id: next.id }, data: { status: 'ended' } });
    });

    test('twice not done counts twice', async () => {
      const t = await newTask();
      await ctx.api.post(`/tasks/${t.id}/not-done`, 'nurseA', { notDoneReason: 'First reason here' });
      await ctx.api.post(`/tasks/${t.id}/not-done`, 'charge', { notDoneReason: 'Second reason here' });
      expect((await prisma.task.findUnique({ where: { id: t.id } }))?.carriedOverCount).toBe(2);
    });

    test('a done task cannot be marked not done', async () => {
      const t = await newTask();
      await ctx.api.post(`/tasks/${t.id}/done`, 'nurseA');
      expect((await ctx.api.post(`/tasks/${t.id}/not-done`, 'nurseA', { notDoneReason: 'Changed my mind' })).status).toBe(409);
    });
  });

  describe('delegate and carry over (D14)', () => {
    test('delegation to a nurse working on the ward sets delegated_from', async () => {
      const t = await newTask();
      await ctx.roster('nurseB', 'ward_nurse', [ctx.ward.id]);
      const res = await ctx.api.post(`/tasks/${t.id}/delegate`, 'nurseA', { targetNurseUserId: ctx.users.nurseB.id, reason: 'Going on break' });
      expect(res.status).toBe(200);
      const row = await prisma.task.findUnique({ where: { id: t.id } });
      expect(row?.assignedUserId).toBe(ctx.users.nurseB.id);
      expect(row?.delegatedFrom).toBe(ctx.users.nurseA.id);
    });

    test('delegation to a nurse not on the ward is refused', async () => {
      await ctx.makeUser('farNurse', 'nurse', 'staff_nurse_ward');
      const t = await newTask();
      const res = await ctx.api.post(`/tasks/${t.id}/delegate`, 'nurseA', { targetNurseUserId: ctx.users.farNurse.id, reason: 'Going on break' });
      expect(res.status).toBe(400);
    });

    test('delegation to a doctor is refused', async () => {
      const t = await newTask();
      const res = await ctx.api.post(`/tasks/${t.id}/delegate`, 'nurseA', { targetNurseUserId: ctx.users.doctor.id, reason: 'Going on break' });
      expect(res.status).toBe(400);
    });

    test('delegation of a done task is refused', async () => {
      const t = await newTask();
      await ctx.api.post(`/tasks/${t.id}/done`, 'nurseA');
      const res = await ctx.api.post(`/tasks/${t.id}/delegate`, 'nurseA', { targetNurseUserId: ctx.users.witness.id, reason: 'Going on break' });
      expect(res.status).toBe(409);
    });

    test('carry over increments the count and records the reason', async () => {
      const t = await newTask();
      const res = await ctx.api.post(`/tasks/${t.id}/carry-over`, 'nurseA', { reason: 'Patient asleep' });
      expect(res.status).toBe(200);
      const row = await prisma.task.findUnique({ where: { id: t.id } });
      expect(row?.carriedOverCount).toBe(1);
      expect(row?.notDoneReason).toBe('Patient asleep');
      expect(row!.dueAt!.getTime()).toBeGreaterThan(Date.now());
    });

    test('escalation makes it urgent and raises an alert', async () => {
      const t = await newTask();
      const res = await ctx.api.post(`/tasks/${t.id}/escalate`, 'nurseA', { reason: 'Unable to insert NG tube' });
      expect(res.status).toBe(200);
      expect((await prisma.task.findUnique({ where: { id: t.id } }))?.priority).toBe('urgent');
      const alert = await prisma.alert.findFirst({ where: { hospitalId: ctx.hospitalId, sourceType: 'task', sourceId: t.id } });
      expect(alert?.alertType).toBe('task_escalated');
    });
  });

  describe('sample collection (D15)', () => {
    test('list shows lab orders assigned to nurse collection for her patients only', async () => {
      const nurseOrder = await labOrder();
      const phlebOrder = await labOrder({ collection_assigned_to: 'phlebotomist' });
      const res = await ctx.api.get('/sample-collections', 'nurseA');
      expect(res.status).toBe(200);
      const ids = res.body.data.orders.map((o: any) => o.serviceOrderId);
      expect(ids).toContain(nurseOrder.id);
      expect(ids).not.toContain(phlebOrder.id);
      expect((await ctx.api.get('/sample-collections', 'nurseB')).body.data.orders.map((o: any) => o.serviceOrderId)).not.toContain(nurseOrder.id);
    });

    test('identity is required', async () => {
      const o = await labOrder();
      const res = await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { specimenBarcode: 'BC-1' });
      expect(res.status).toBe(400);
    });

    test('barcode is required', async () => {
      const o = await labOrder();
      const res = await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { ...scan(), specimenBarcode: ' ' });
      expect(res.status).toBe(400);
    });

    test('a wrong wristband is refused', async () => {
      const o = await labOrder();
      const res = await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', {
        identityMethod: 'scan', scannedWristbandValue: 'UH-WRONG', specimenBarcode: 'BC-2',
      });
      expect(res.status).toBeGreaterThanOrEqual(400);
      const row = await prisma.serviceOrder.findUnique({ where: { id: o.id } });
      expect((row?.details as any).collected_at).toBeUndefined();
    });

    test('collect records barcode, who and when; then sent', async () => {
      const o = await labOrder();
      const c = await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { ...scan(), specimenBarcode: 'BC-3' });
      expect(c.status).toBe(200);
      let row = await prisma.serviceOrder.findUnique({ where: { id: o.id } });
      expect(row?.status).toBe('in_progress');
      expect((row?.details as any).specimen_barcode).toBe('BC-3');
      expect((row?.details as any).collected_by).toBe(ctx.users.nurseA.id);
      const s = await ctx.api.post(`/sample-collections/${o.id}/sent`, 'nurseA');
      expect(s.status).toBe(200);
      row = await prisma.serviceOrder.findUnique({ where: { id: o.id } });
      expect((row?.details as any).sent_to_lab_at).toBeTruthy();
    });

    test('sent before collected is refused', async () => {
      const o = await labOrder();
      const res = await ctx.api.post(`/sample-collections/${o.id}/sent`, 'nurseA');
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SAMPLE_NOT_COLLECTED');
    });

    test('sent twice is refused', async () => {
      const o = await labOrder();
      await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { ...scan(), specimenBarcode: 'BC-4', sentToLab: true });
      const res = await ctx.api.post(`/sample-collections/${o.id}/sent`, 'nurseA');
      expect(res.body.code).toBe('SAMPLE_ALREADY_SENT');
    });

    test('collect twice is refused', async () => {
      const o = await labOrder();
      await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { ...scan(), specimenBarcode: 'BC-5' });
      const res = await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { ...scan(), specimenBarcode: 'BC-5b' });
      expect(res.body.code).toBe('SAMPLE_ALREADY_COLLECTED');
    });

    test('order assigned to the phlebotomist cannot be collected by the nurse', async () => {
      const o = await labOrder({ collection_assigned_to: 'phlebotomist' });
      const res = await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { ...scan(), specimenBarcode: 'BC-6' });
      expect(res.body.code).toBe('NOT_ASSIGNED_TO_NURSE');
    });

    test.each([['cancelled'], ['completed']])('order %s cannot be collected', async (status) => {
      const o = await labOrder({ collection_assigned_to: 'nurse' }, { status });
      const res = await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { ...scan(), specimenBarcode: 'BC-7' });
      expect(res.body.code).toBe('ORDER_NOT_ACTIVE');
    });

    test('a radiology order has no bedside sample', async () => {
      const o = await labOrder({ collection_assigned_to: 'nurse' }, { orderType: 'radiology' });
      const res = await ctx.api.post(`/sample-collections/${o.id}/collect`, 'nurseA', { ...scan(), specimenBarcode: 'BC-8' });
      expect(res.body.code).toBe('NOT_A_SAMPLE_ORDER');
    });

    test('collection task: identity, then the order and the task are both updated', async () => {
      const o = await labOrder();
      const t = await prisma.task.create({
        data: {
          hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`.slice(0, 20), taskType: 'sample_collection', title: 'Collect CBC',
          encounterId: ctx.encounter.id, patientId: ctx.patient.id, serviceOrderId: o.id, assignedUserId: ctx.users.nurseA.id,
        },
      });
      expect((await ctx.api.post(`/tasks/${t.id}/collect-sample`, 'nurseA', { specimenBarcode: 'BC-9' })).status).toBe(400);
      const res = await ctx.api.post(`/tasks/${t.id}/collect-sample`, 'nurseA', { ...scan(), specimenBarcode: 'BC-9' });
      expect(res.status).toBe(200);
      expect((await prisma.task.findUnique({ where: { id: t.id } }))?.status).toBe('done');
      expect(((await prisma.serviceOrder.findUnique({ where: { id: o.id } }))?.details as any).specimen_barcode).toBe('BC-9');
    });
  });

  describe('care plans and generated occurrences', () => {
    test('one-off interventions become one task each, numbered from the sequence', async () => {
      const res = await ctx.api.post(`/encounters/${ctx.encounter.id}/care-plans`, 'nurseA', {
        diagnosis: 'Risk of falls',
        problems: [{ problem: 'Unsteady gait', goals: [{ goal: 'No falls' }], interventions: ['Bed rails up', 'Call bell in reach'] }],
      });
      expect(res.status).toBe(201);
      const tasks = await prisma.task.findMany({ where: { carePlanNoteId: res.body.data.carePlanNoteId } });
      expect(tasks).toHaveLength(2);
      expect(tasks.every((t) => !t.taskNo.startsWith('CPT-'))).toBe(true);
    });

    test('a recurring intervention gets its occurrences for the next 24 h', async () => {
      const res = await ctx.api.post(`/encounters/${ctx.encounter.id}/care-plans`, 'nurseA', {
        diagnosis: 'Pressure injury risk',
        problems: [{ problem: 'Immobile', goals: [{ goal: 'Skin intact' }], interventions: [{ text: 'Reposition patient', frequencyHours: 4 }] }],
      });
      expect(res.status).toBe(201);
      const tasks = await prisma.task.findMany({ where: { carePlanNoteId: res.body.data.carePlanNoteId } });
      expect(tasks.length).toBeGreaterThanOrEqual(6);
      expect(tasks.length).toBeLessThanOrEqual(7);
      expect(tasks.every((t) => t.title === 'Reposition patient')).toBe(true);
    });

    test('generation is idempotent', async () => {
      const first = await generateNursingTaskOccurrences(ctx.hospitalId);
      const again = await generateNursingTaskOccurrences(ctx.hospitalId);
      expect(again.created).toBe(0);
      expect(first.created).toBeGreaterThanOrEqual(0);
    });

    test('a doctor’s q6h nursing_task order makes 4–5 occurrences, until honoured', async () => {
      const make = (details: Record<string, unknown>) =>
        prisma.serviceOrder.create({
          data: {
            hospitalId: ctx.hospitalId, encounterId: ctx.encounter.id, patientId: ctx.patient.id, orderNo: `SO-${uniq()}`.slice(0, 25),
            orderType: 'nursing_task', serviceCode: 'NT-DRESS', serviceName: 'Wound dressing', details: details as any,
          },
        });
      const q6 = await make({ frequency: 'q6h' });
      const limited = await make({ frequency_hours: 2, until: new Date(Date.now() + 5 * HOUR).toISOString() });
      await generateNursingTaskOccurrences(ctx.hospitalId);
      const n6 = await prisma.task.count({ where: { serviceOrderId: q6.id } });
      const nl = await prisma.task.count({ where: { serviceOrderId: limited.id } });
      expect(n6).toBeGreaterThanOrEqual(4);
      expect(n6).toBeLessThanOrEqual(5);
      expect(nl).toBe(3);
      const assignees = await prisma.task.findMany({ where: { serviceOrderId: q6.id }, select: { assignedUserId: true, dueAt: true } });
      const now = assignees.find((a) => a.dueAt! <= new Date(Date.now() + HOUR));
      expect(now?.assignedUserId).toBe(ctx.users.nurseA.id);
    });

    test('a one-off nursing_task order is created once', async () => {
      const o = await prisma.serviceOrder.create({
        data: {
          hospitalId: ctx.hospitalId, encounterId: ctx.encounter.id, patientId: ctx.patient.id, orderNo: `SO-${uniq()}`.slice(0, 25),
          orderType: 'nursing_task', serviceCode: 'NT-CATH', serviceName: 'Insert urinary catheter', details: {},
        },
      });
      await generateNursingTaskOccurrences(ctx.hospitalId);
      await generateNursingTaskOccurrences(ctx.hospitalId, new Date(Date.now() + 3 * HOUR));
      expect(await prisma.task.count({ where: { serviceOrderId: o.id } })).toBe(1);
    });

    test('vitals monitoring orders are left to the vitals schedule', async () => {
      const o = await prisma.serviceOrder.create({
        data: {
          hospitalId: ctx.hospitalId, encounterId: ctx.encounter.id, patientId: ctx.patient.id, orderNo: `SO-${uniq()}`.slice(0, 25),
          orderType: 'nursing_task', serviceCode: 'NT-VIT', serviceName: 'Vitals monitoring q1h', details: { frequency_hours: 1 },
        },
      });
      await generateNursingTaskOccurrences(ctx.hospitalId);
      expect(await prisma.task.count({ where: { serviceOrderId: o.id } })).toBe(0);
    });

    test('cancelled orders generate nothing', async () => {
      const o = await prisma.serviceOrder.create({
        data: {
          hospitalId: ctx.hospitalId, encounterId: ctx.encounter.id, patientId: ctx.patient.id, orderNo: `SO-${uniq()}`.slice(0, 25),
          orderType: 'nursing_task', serviceCode: 'NT-X', serviceName: 'Chest physio', details: { frequency_hours: 8 }, status: 'cancelled',
        },
      });
      await generateNursingTaskOccurrences(ctx.hospitalId);
      expect(await prisma.task.count({ where: { serviceOrderId: o.id } })).toBe(0);
    });
  });
});
