jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Ward board, dashboard, polling updates and staffing over HTTP (review A6, C12): masking for patients the viewer
// has no access to, the charge-nurse view, and scoping to the nurse's own patients.
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';

const HOUR = 3600000;

describe('Nurse HTTP: ward board, dashboard, updates, staffing', () => {
  let ctx: NurseFixture;
  let vip: { patient: any; encounter: any; bed: any };
  let other: { patient: any; encounter: any; bed: any };

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    // A VIP patient nurseB looks after, and an unassigned patient on the same ward
    const vipBed = await ctx.makeBed();
    vip = { ...(await ctx.makeEncounter({ bedId: vipBed.id, flags: ['vip', 'isolation'] })), bed: vipBed };
    await ctx.assign('nurseB', [vipBed.id]);
    const otherBed = await ctx.makeBed();
    other = { ...(await ctx.makeEncounter({ bedId: otherBed.id, flags: ['mlc', 'fall_risk'] })), bed: otherBed };
    await ctx.makeUser('admin', 'hospital_admin');
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  const board = (who: string) => ctx.api.get('/ward-board', who, { ward: ctx.ward.id });
  const card = (res: any, bedId: string) => res.body.data.beds.find((b: any) => b.bedId === bedId);

  describe('ward board masking (A6)', () => {
    test('the assigned nurse sees her patient in full', async () => {
      const res = await board('nurseA');
      expect(res.status).toBe(200);
      const c = card(res, ctx.beds[0].id);
      expect(c.patient.fullName).toBe(ctx.patient.fullName);
      expect(c.patient.masked).toBe(false);
      expect(c.clinicalMetrics).not.toBeNull();
    });

    test('other patients are bed, initials and status only', async () => {
      const res = await board('nurseA');
      const c = card(res, other.bed.id);
      expect(c.patient.masked).toBe(true);
      expect(c.patient.fullName).toBeUndefined();
      expect(c.patient.patientNo).toBeUndefined();
      expect(c.encounter.status).toBe('admitted');
      expect(c.clinicalMetrics).toBeNull();
      expect(c.patient.initials).toBe(other.patient.fullName.split(' ').map((p: string) => p[0].toUpperCase()).join('.'));
    });

    test('MLC and VIP flags never appear on a masked card', async () => {
      const res = await board('nurseA');
      const masked = [card(res, other.bed.id), card(res, vip.bed.id)];
      for (const c of masked) {
        expect(c.patient.isMlc).toBeUndefined();
        expect(c.patient.isVip).toBeUndefined();
        expect(c.patient.flags).toBeUndefined();
      }
      expect(JSON.stringify(masked)).not.toContain(vip.patient.fullName);
    });

    test('safety icons (isolation, fall risk) stay visible on masked cards', async () => {
      const res = await board('nurseA');
      expect(card(res, vip.bed.id).patient.isIsolation).toBe(true);
      expect(card(res, other.bed.id).patient.isFallRisk).toBe(true);
    });

    test('the VIP patient’s own nurse sees the VIP flag', async () => {
      const res = await board('nurseB');
      const c = card(res, vip.bed.id);
      expect(c.patient.isVip).toBe(true);
      expect(c.patient.fullName).toBe(vip.patient.fullName);
    });

    test('a nurse with no assignment sees every patient masked', async () => {
      await ctx.makeUser('idle', 'nurse', 'staff_nurse_ward');
      const res = await board('idle');
      const occupied = res.body.data.beds.filter((b: any) => b.patient);
      expect(occupied.length).toBeGreaterThanOrEqual(3);
      expect(occupied.every((b: any) => b.patient.masked === true)).toBe(true);
      expect(res.body.data.chargeView).toBeNull();
    });

    test('the charge nurse of the ward sees every patient in full', async () => {
      const res = await board('charge');
      const occupied = res.body.data.beds.filter((b: any) => b.patient);
      expect(occupied.every((b: any) => b.patient.masked === false)).toBe(true);
      expect(card(res, other.bed.id).patient.isMlc).toBe(true);
    });

    test('MLC encounter without a patient flag shows MLC to those with access', async () => {
      const bed = await ctx.makeBed();
      await ctx.makeEncounter({ bedId: bed.id, extra: { mlc: true } });
      const res = await board('charge');
      expect(card(res, bed.id).patient.isMlc).toBe(true);
    });

    test('expected discharge is shown when discharge is advised', async () => {
      const bed = await ctx.makeBed();
      await ctx.makeEncounter({ bedId: bed.id, status: 'discharge_advised' });
      const res = await board('nurseA');
      expect(card(res, bed.id).encounter.expectedDischarge).toBe('advised');
    });
  });

  describe('charge-nurse view (A6)', () => {
    test('ratio, unassigned beds, handover status and staff present', async () => {
      const res = await board('charge');
      const view = res.body.data.chargeView.find((v: any) => v.wardId === ctx.ward.id);
      expect(view).toBeDefined();
      expect(view.ratio.nurses).toBe(2);
      expect(view.ratio.occupiedBeds).toBeGreaterThanOrEqual(3);
      expect(view.ratio.standard).toBe('1:6');
      expect(view.unassignedBeds.map((b: any) => b.bedId)).toContain(other.bed.id);
      expect(view.unassignedBeds.map((b: any) => b.bedId)).not.toContain(ctx.beds[0].id);
      const ids = view.staffPresent.map((p: any) => p.userId);
      expect(ids).toEqual(expect.arrayContaining([ctx.users.charge.id, ctx.users.nurseA.id, ctx.users.nurseB.id]));
      const a = view.handoverStatus.find((h: any) => h.nurseId === ctx.users.nurseA.id);
      expect(a.status).toBe('not_submitted');
    });

    test('a submitted handover shows as pending for that nurse', async () => {
      await prisma.handover.create({
        data: {
          hospitalId: ctx.hospitalId, scope: 'nurse_shift', fromUserId: ctx.users.nurseB.id, wardIds: [ctx.ward.id],
          shiftName: 'Morning', content: { patients: [] }, status: 'pending', ackDueAt: new Date(Date.now() + HOUR),
        },
      });
      const res = await board('charge');
      const view = res.body.data.chargeView.find((v: any) => v.wardId === ctx.ward.id);
      expect(view.handoverStatus.find((h: any) => h.nurseId === ctx.users.nurseB.id).status).toBe('pending');
    });

    test('Admin ward ratio overrides the default and drives compliance', async () => {
      const w = await ctx.makeWard('Tight');
      await prisma.location.update({ where: { id: w.ward.id }, data: { attributes: { nurse_ratio: '1:1' } } });
      const b1 = await ctx.makeBed('available', w.room.id);
      const b2 = await ctx.makeBed('available', w.room.id);
      await ctx.makeEncounter({ bedId: b1.id });
      await ctx.makeEncounter({ bedId: b2.id });
      await ctx.assign('nurseB', [b1.id, b2.id], { wardId: w.ward.id });
      await ctx.roster('charge', 'charge_nurse', [w.ward.id]);
      const res = await ctx.api.get('/ward-board', 'charge', { ward: w.ward.id });
      const view = res.body.data.chargeView[0];
      expect(view.ratio.standard).toBe('1:1');
      expect(view.ratio.actual).toBe('1:2');
      expect(view.ratio.compliant).toBe(false);
    });

    test('bed-type master default_nurse_ratio is used when the ward has none', async () => {
      const code = `ICU${uniq()}`.slice(0, 20);
      await prisma.masterItem.create({
        data: { hospitalId: ctx.hospitalId, masterType: 'bed_type', code, name: 'ICU bed', data: { default_nurse_ratio: '1:2' } } as any,
      });
      const w = await ctx.makeWard('ICU');
      const b = await ctx.makeBed('available', w.room.id, { bed_type_code: code });
      await ctx.makeEncounter({ bedId: b.id });
      await ctx.roster('charge', 'charge_nurse', [w.ward.id]);
      const res = await ctx.api.get('/ward-board', 'charge', { ward: w.ward.id });
      expect(res.body.data.chargeView[0].ratio.standard).toBe('1:2');
    });

    test('a bedside nurse gets no charge view', async () => {
      const res = await board('nurseA');
      expect(res.body.data.chargeView).toBeNull();
    });

    test('the superintendent gets the charge view for every ward', async () => {
      await ctx.makeUser('sup', 'nurse', 'nursing_superintendent');
      await ctx.roster('sup', 'superintendent');
      const res = await board('sup');
      expect(res.body.data.chargeView.length).toBeGreaterThanOrEqual(1);
      expect(card(res, other.bed.id).patient.masked).toBe(false);
    });
  });

  describe('dashboard scope (A6)', () => {
    test('the bedside nurse’s dashboard lists only her beds', async () => {
      const res = await ctx.api.get('/dashboard', 'nurseA');
      expect(res.status).toBe(200);
      const ids = res.body.data.myBeds.map((b: any) => b.encounterId);
      expect(ids).toEqual([ctx.encounter.id]);
    });

    test('due doses come only from her patients', async () => {
      const mine = await ctx.makeOrder(ctx.encounter);
      await ctx.makeDue(ctx.encounter, mine.id, new Date(Date.now() + 20 * 60000));
      const theirs = await ctx.makeOrder(vip.encounter);
      await ctx.makeDue(vip.encounter, theirs.id, new Date(Date.now() + 20 * 60000));
      const res = await ctx.api.get('/dashboard', 'nurseA');
      const names = res.body.data.dueMedicationsNextHour.map((d: any) => d.patientName);
      expect(names).toContain(ctx.patient.fullName);
      expect(names).not.toContain(vip.patient.fullName);
    });

    test('alerts on other patients are not on her dashboard; alerts addressed to her are', async () => {
      await prisma.alert.create({
        data: { hospitalId: ctx.hospitalId, encounterId: vip.encounter.id, patientId: vip.patient.id, alertType: 'vital_abnormal', level: 2, message: 'other pt', status: 'open' },
      });
      const toHer = await prisma.alert.create({
        data: { hospitalId: ctx.hospitalId, alertType: 'roster_gap', level: 1, message: 'for nurseA', status: 'open', toUserId: ctx.users.nurseA.id },
      });
      const res = await ctx.api.get('/dashboard', 'nurseA');
      const msgs = res.body.data.unacknowledgedAlerts.map((a: any) => a.message);
      expect(msgs).not.toContain('other pt');
      expect(res.body.data.unacknowledgedAlerts.map((a: any) => a.id)).toContain(toHer.id);
    });

    test('carried-over tasks come first', async () => {
      const t1 = await prisma.task.create({
        data: { hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`.slice(0, 20), taskType: 'nursing', title: 'later', encounterId: ctx.encounter.id, patientId: ctx.patient.id, dueAt: new Date(Date.now() + HOUR) },
      });
      const t2 = await prisma.task.create({
        data: { hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`.slice(0, 20), taskType: 'nursing', title: 'carried', encounterId: ctx.encounter.id, patientId: ctx.patient.id, dueAt: new Date(Date.now() + 2 * HOUR), carriedOverCount: 1 },
      });
      const res = await ctx.api.get('/dashboard', 'nurseA');
      const ids = res.body.data.pendingTasks.map((t: any) => t.id);
      expect(ids.indexOf(t2.id)).toBeLessThan(ids.indexOf(t1.id));
    });

    test('a nurse with no patients gets an empty, valid dashboard', async () => {
      const res = await ctx.api.get('/dashboard', 'idle');
      expect(res.status).toBe(200);
      expect(res.body.data.myBeds).toEqual([]);
      expect(res.body.data.pendingTasksCount).toBe(0);
    });

    test('the charge nurse’s dashboard covers her ward', async () => {
      const res = await ctx.api.get('/dashboard', 'charge', { ward: ctx.ward.id });
      const ids = res.body.data.myBeds.map((b: any) => b.encounterId);
      expect(ids).toEqual(expect.arrayContaining([ctx.encounter.id, vip.encounter.id, other.encounter.id]));
      expect(res.body.data.occupancy.totalBeds).toBeGreaterThanOrEqual(5);
    });

    test('handovers waiting for her are listed', async () => {
      const h = await prisma.handover.create({
        data: {
          hospitalId: ctx.hospitalId, scope: 'nurse_shift', fromUserId: ctx.users.nurseB.id, toUserId: ctx.users.nurseA.id,
          wardIds: [ctx.ward.id], shiftName: 'Night', content: { patients: [] }, status: 'pending', ackDueAt: new Date(Date.now() + HOUR),
        },
      });
      const res = await ctx.api.get('/dashboard', 'nurseA');
      expect(res.body.data.handoversToAcknowledge.map((x: any) => x.id)).toContain(h.id);
    });
  });

  describe('polling updates scope (A6)', () => {
    test('only her patients’ alerts since `since`', async () => {
      const since = new Date(Date.now() - 1000).toISOString();
      await prisma.alert.create({
        data: { hospitalId: ctx.hospitalId, encounterId: ctx.encounter.id, patientId: ctx.patient.id, alertType: 'vital_abnormal', level: 2, message: 'mine-upd', status: 'open' },
      });
      await prisma.alert.create({
        data: { hospitalId: ctx.hospitalId, encounterId: other.encounter.id, patientId: other.patient.id, alertType: 'vital_abnormal', level: 2, message: 'other-upd', status: 'open' },
      });
      const res = await ctx.api.get('/updates', 'nurseA', { since });
      const msgs = res.body.data.alerts.map((a: any) => a.message);
      expect(msgs).toContain('mine-upd');
      expect(msgs).not.toContain('other-upd');
    });

    test('nothing older than `since` is returned', async () => {
      const res = await ctx.api.get('/updates', 'nurseA', { since: new Date(Date.now() + 60000).toISOString() });
      expect(res.body.data.alerts).toEqual([]);
      expect(res.body.data.tasks).toEqual([]);
    });

    test('new orders on her patient appear, other patients’ do not', async () => {
      const since = new Date(Date.now() - 1000).toISOString();
      const mine = await ctx.makeOrder(ctx.encounter, { name: 'Paracetamol 1g' });
      const theirs = await ctx.makeOrder(other.encounter, { name: 'Ceftriaxone 1g' });
      const res = await ctx.api.get('/updates', 'nurseA', { since });
      const ids = res.body.data.newOrders.map((o: any) => o.id);
      expect(ids).toContain(mine.id);
      expect(ids).not.toContain(theirs.id);
    });

    test('results that arrived for her patient are listed', async () => {
      const since = new Date(Date.now() - 1000).toISOString();
      const so = await prisma.serviceOrder.create({
        data: {
          hospitalId: ctx.hospitalId, encounterId: ctx.encounter.id, patientId: ctx.patient.id, orderNo: `SO-${uniq()}`.slice(0, 25),
          orderType: 'lab', serviceCode: 'CBC', serviceName: 'CBC', resultStatus: 'final', resultReadyAt: new Date(),
        },
      });
      const res = await ctx.api.get('/updates', 'nurseA', { since });
      expect(res.body.data.results.map((r: any) => r.id)).toContain(so.id);
    });

    test('tasks assigned to her show up even without a patient', async () => {
      const since = new Date(Date.now() - 1000).toISOString();
      const t = await prisma.task.create({
        data: { hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`.slice(0, 20), taskType: 'nursing', title: 'Check crash cart', assignedUserId: ctx.users.nurseA.id },
      });
      const res = await ctx.api.get('/updates', 'nurseA', { since });
      expect(res.body.data.tasks.map((x: any) => x.id)).toContain(t.id);
    });

    test('invalid `since` falls back to the last minute instead of failing', async () => {
      const res = await ctx.api.get('/updates', 'nurseA', { since: 'not-a-date' });
      expect(res.status).toBe(200);
      expect(res.body.data.serverTime).toBeDefined();
    });
  });

  describe('staffing (C12)', () => {
    const today = () => new Date().toISOString().slice(0, 10);

    test('ward staffing returns roster, assignments and the Admin ratio', async () => {
      const res = await ctx.api.get('/staffing', 'charge', { ward: ctx.ward.id, date: today() });
      expect(res.status).toBe(200);
      expect(res.body.data.ratio.standard).toBe('1:6');
      expect(res.body.data.staffOnDuty.map((r: any) => r.userId)).toContain(ctx.users.charge.id);
    });

    test('marking a nurse absent cancels her shift assignments and raises a roster-gap alert to the charge nurse', async () => {
      await ctx.makeUser('absent', 'nurse', 'staff_nurse_ward');
      const bed = await ctx.makeBed();
      const a = await ctx.assign('absent', [bed.id]);
      const res = await ctx.api.post('/staffing/absent', 'charge', {
        nurseUserId: ctx.users.absent.id, wardId: ctx.ward.id, shiftDate: a.shiftDate.toISOString().slice(0, 10), shiftName: 'Morning', reason: 'Sick leave',
      });
      expect(res.status).toBe(200);
      expect((await prisma.nurseAssignment.findUnique({ where: { id: a.id } }))?.status).toBe('cancelled');
      const alert = await prisma.alert.findFirst({ where: { hospitalId: ctx.hospitalId, alertType: 'roster_gap', sourceId: ctx.ward.id } });
      expect(alert?.level).toBe(2);
      expect(alert?.toUserId).toBe(ctx.users.charge.id);
    });

    test('a bedside nurse cannot mark a colleague absent', async () => {
      const res = await ctx.api.post('/staffing/absent', 'nurseA', {
        nurseUserId: ctx.users.nurseB.id, wardId: ctx.ward.id, shiftDate: today(), shiftName: 'Morning', reason: 'Sick leave',
      });
      expect(res.status).toBe(403);
    });

    test('only the charge nurse may assign beds', async () => {
      const bed = await ctx.makeBed();
      const body = {
        wardId: ctx.ward.id, nurseUserId: ctx.users.nurseB.id, bedIds: [bed.id], shiftDate: today(), shiftName: 'Morning',
        validFrom: new Date().toISOString(), validTo: new Date(Date.now() + 8 * HOUR).toISOString(),
      };
      expect((await ctx.api.post('/assignments', 'nurseA', body)).status).toBe(403);
      expect((await ctx.api.post('/assignments', 'charge', body)).status).toBe(201);
    });
  });
});
