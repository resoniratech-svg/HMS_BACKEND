jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Nurse patient-access rules over HTTP (PART T2, review A4, A5, A7, A11): bed assignment, charge nurse, superintendent,
// area roles per encounter, break-glass, restricted patients, summary-only views and roster role groups.
import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, CLINICAL_API, uniq } from '../../helpers/nurseHttpFixture';

const HOUR = 3600000;

describe('Nurse HTTP: patient access rules', () => {
  let ctx: NurseFixture;
  let otherWard: { ward: any; room: any };

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    otherWard = await ctx.makeWard('Other');
    await ctx.makeUser('admin', 'hospital_admin');
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  /** A nurse with nothing but what the test gives her */
  async function freshNurse(subRole = 'staff_nurse_ward', o: { departmentId?: string } = {}) {
    const key = `n${uniq()}`;
    await ctx.makeUser(key, 'nurse', subRole, o);
    return key;
  }

  async function admitted(o: { flags?: string[]; mlc?: boolean } = {}) {
    const bed = await ctx.makeBed();
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id, flags: o.flags, extra: o.mlc ? { mlc: true } : {} });
    return { bed, patient, encounter };
  }

  const devices = (encId: string, who: string) => ctx.api.get(`/encounters/${encId}/devices`, who);
  const assessments = (encId: string, who: string) => ctx.api.get(`/encounters/${encId}/assessments`, who);

  async function surgery(encounter: any, status: string, team: any[] = []) {
    return prisma.surgery.create({
      data: {
        hospitalId: ctx.hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        surgeryNo: `SG-${uniq()}`,
        procedureCode: 'APP',
        procedureName: 'Appendicectomy',
        team,
        plannedStart: new Date(),
        status,
      },
    });
  }

  describe('bed assignment and ward roles', () => {
    test('assigned nurse opens her patient', async () => {
      const res = await devices(ctx.encounter.id, 'nurseA');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    test('nurse without assignment gets NO_PATIENT_ACCESS', async () => {
      const res = await devices(ctx.encounter.id, 'nurseB');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NO_PATIENT_ACCESS');
    });

    test('charge nurse rostered on the ward opens any patient of the ward', async () => {
      const { encounter } = await admitted();
      const res = await devices(encounter.id, 'charge');
      expect(res.status).toBe(200);
    });

    test('charge nurse rostered on another ward is refused', async () => {
      const key = await freshNurse('charge_nurse');
      await ctx.roster(key, 'charge_nurse', [otherWard.ward.id]);
      expect((await devices(ctx.encounter.id, key)).status).toBe(403);
    });

    test('charge nurse whose roster ended is refused', async () => {
      const key = await freshNurse('charge_nurse');
      await ctx.roster(key, 'charge_nurse', [ctx.ward.id], { fromH: -10, toH: -1 });
      expect((await devices(ctx.encounter.id, key)).status).toBe(403);
    });

    test('superintendent on duty opens any ward', async () => {
      const key = await freshNurse('nursing_superintendent');
      await ctx.roster(key, 'superintendent');
      expect((await devices(ctx.encounter.id, key)).status).toBe(200);
    });

    test('assignment that has ended no longer gives access', async () => {
      const key = await freshNurse();
      const { bed, encounter } = await admitted();
      await ctx.assign(key, [bed.id], { fromH: -9, toH: -1 });
      expect((await devices(encounter.id, key)).status).toBe(403);
    });

    test('assignment that starts later does not give access yet', async () => {
      const key = await freshNurse();
      const { bed, encounter } = await admitted();
      await ctx.assign(key, [bed.id], { fromH: 1, toH: 9 });
      expect((await devices(encounter.id, key)).status).toBe(403);
    });

    test('cancelled assignment gives no access', async () => {
      const key = await freshNurse();
      const { bed, encounter } = await admitted();
      const a = await ctx.assign(key, [bed.id]);
      await prisma.nurseAssignment.update({ where: { id: a.id }, data: { status: 'cancelled' } });
      expect((await devices(encounter.id, key)).status).toBe(403);
    });

    test('break cover assignment gives access while it lasts', async () => {
      const key = await freshNurse();
      const { bed, encounter } = await admitted();
      await ctx.assign(key, [bed.id], { type: 'break_cover', fromH: -0.5, toH: 0.5 });
      expect((await devices(encounter.id, key)).status).toBe(200);
    });

    test('ward_nurse roster alone does not open patients (beds come from assignments)', async () => {
      const key = await freshNurse();
      await ctx.roster(key, 'ward_nurse', [ctx.ward.id]);
      expect((await devices(ctx.encounter.id, key)).status).toBe(403);
    });

    test('hospital admin is not a nurse access path on nurse routes', async () => {
      const res = await devices(ctx.encounter.id, 'admin');
      expect([403]).toContain(res.status);
    });
  });

  describe('area roles are per encounter (A5)', () => {
    test.each([
      ['ot_nurse', 'in_ot', 200],
      ['ot_nurse', 'in_recovery', 200],
      ['ot_nurse', 'in_preop', 200],
      ['ot_nurse', 'scheduled', 403],
      ['ot_nurse', 'requested', 403],
      ['ot_nurse', 'completed', 403],
      ['staff_nurse_ot', 'in_ot', 200],
      ['ward_nurse', 'in_ot', 403],
    ])('roster %s with surgery %s → %i', async (group, status, expected) => {
      const key = await freshNurse('staff_nurse_ot');
      await ctx.roster(key, group);
      const { encounter } = await ctx.makeEncounter();
      await surgery(encounter, status);
      expect((await devices(encounter.id, key)).status).toBe(expected);
    });

    test('surgery team member without OT roster opens the encounter in theatre', async () => {
      const key = await freshNurse('staff_nurse_ot');
      const { encounter } = await ctx.makeEncounter();
      await surgery(encounter, 'in_ot', [{ userId: ctx.users[key].id, role: 'scrub_nurse' }]);
      expect((await devices(encounter.id, key)).status).toBe(200);
    });

    test('OT access does not extend to the patient’s other encounter', async () => {
      const key = await freshNurse('staff_nurse_ot');
      await ctx.roster(key, 'ot_nurse');
      const { patient, encounter } = await ctx.makeEncounter();
      await surgery(encounter, 'in_ot');
      const other = await prisma.encounter.create({
        data: { hospitalId: ctx.hospitalId, patientId: patient.id, encounterNo: `E-${uniq()}`, encounterType: 'opd', status: 'open', arrivedAt: new Date() },
      });
      expect((await devices(other.id, key)).status).toBe(403);
      expect((await devices(encounter.id, key)).status).toBe(200);
    });

    test.each([
      ['emergency_nurse', 'emergency', 200],
      ['triage_nurse', 'emergency', 200],
      ['emergency_nurse', 'ipd', 403],
      ['opd_nurse', 'emergency', 403],
    ])('roster %s on %s encounter → %i', async (group, type, expected) => {
      const key = await freshNurse('staff_nurse_emergency');
      await ctx.roster(key, group);
      const { encounter } = await ctx.makeEncounter({ encounterType: type, status: 'open' });
      expect((await devices(encounter.id, key)).status).toBe(expected);
    });

    test('emergency nurse rostered for another area’s ward cannot open an emergency bed elsewhere', async () => {
      const key = await freshNurse('staff_nurse_emergency');
      await ctx.roster(key, 'emergency_nurse', [otherWard.ward.id]);
      const bed = await ctx.makeBed();
      const { encounter } = await ctx.makeEncounter({ encounterType: 'emergency', status: 'open', bedId: bed.id });
      expect((await devices(encounter.id, key)).status).toBe(403);
    });

    test('emergency nurse rostered for the emergency ward opens its beds', async () => {
      const key = await freshNurse('staff_nurse_emergency');
      await ctx.roster(key, 'emergency_nurse', [ctx.ward.id]);
      const bed = await ctx.makeBed();
      const { encounter } = await ctx.makeEncounter({ encounterType: 'emergency', status: 'open', bedId: bed.id });
      expect((await devices(encounter.id, key)).status).toBe(200);
    });

    describe('OPD vitals nurse', () => {
      let deptA: any;
      let deptB: any;
      beforeAll(async () => {
        deptA = await prisma.department.create({ data: { hospitalId: ctx.hospitalId, code: `GM${uniq()}`.slice(0, 20), name: `Gen Med ${uniq()}`, deptType: 'clinical' } });
        deptB = await prisma.department.create({ data: { hospitalId: ctx.hospitalId, code: `OR${uniq()}`.slice(0, 20), name: `Ortho ${uniq()}`, deptType: 'clinical' } });
      });

      const opd = (departmentId: string, arrivedAt: Date) =>
        ctx.makeEncounter({ encounterType: 'opd', status: 'open', departmentId, extra: { arrivedAt, admittedAt: null } });

      test('today’s visit in her department → 200', async () => {
        const key = await freshNurse('staff_nurse_opd', { departmentId: deptA.id });
        await ctx.roster(key, 'opd_nurse');
        const { encounter } = await opd(deptA.id, new Date());
        expect((await devices(encounter.id, key)).status).toBe(200);
      });

      test('visit in another department → 403', async () => {
        const key = await freshNurse('staff_nurse_opd', { departmentId: deptA.id });
        await ctx.roster(key, 'opd_nurse');
        const { encounter } = await opd(deptB.id, new Date());
        expect((await devices(encounter.id, key)).status).toBe(403);
      });

      test('yesterday’s visit still open → 403', async () => {
        const key = await freshNurse('staff_nurse_opd', { departmentId: deptA.id });
        await ctx.roster(key, 'opd_nurse');
        const { encounter } = await opd(deptA.id, new Date(Date.now() - 30 * HOUR));
        expect((await devices(encounter.id, key)).status).toBe(403);
      });

      test('OPD station nurse without a department covers every department today', async () => {
        const key = await freshNurse('staff_nurse_opd');
        await ctx.roster(key, 'opd_nurse');
        const { encounter } = await opd(deptB.id, new Date());
        expect((await devices(encounter.id, key)).status).toBe(200);
      });

      test('a ward nurse roster no longer opens OPD visits', async () => {
        const key = await freshNurse('staff_nurse_ward');
        await ctx.roster(key, 'staff_nurse_ward');
        const { encounter } = await opd(deptA.id, new Date());
        expect((await devices(encounter.id, key)).status).toBe(403);
      });
    });

    test.each([
      ['dialysis_nurse', 0, 200],
      ['dialysis_nurse', -30, 403],
      ['opd_nurse', 0, 403],
      ['staff_nurse_ward', 0, 403],
    ])('day-care session: roster %s, session %ih ago → %i', async (group, hoursAgo, expected) => {
      const key = await freshNurse('staff_nurse_dialysis');
      await ctx.roster(key, group);
      const at = new Date(Date.now() + hoursAgo * HOUR);
      const { encounter } = await ctx.makeEncounter({ encounterType: 'daycare', status: 'open', extra: { arrivedAt: at, admittedAt: at } });
      expect((await devices(encounter.id, key)).status).toBe(expected);
    });

    test('nurse assigned in the receiving ward opens a patient arriving on a reserved bed', async () => {
      const key = await freshNurse();
      const target = await ctx.makeBed('reserved');
      const ownBed = await ctx.makeBed();
      await ctx.assign(key, [ownBed.id]);
      const { encounter } = await ctx.makeEncounter({ encounterType: 'ipd', status: 'admitted' });
      await prisma.encounterLocation.create({
        data: { hospitalId: ctx.hospitalId, encounterId: encounter.id, bedId: target.id, status: 'reserved', reservedAt: new Date() },
      });
      expect((await devices(encounter.id, key)).status).toBe(200);
    });
  });

  describe('restricted patients (A7)', () => {
    test.each([['vip'], ['VIP'], ['mlc'], ['restricted']])('flag %s without a reason → RESTRICTED_PATIENT_REASON_REQUIRED', async (flag) => {
      const key = await freshNurse();
      const { bed, encounter } = await admitted({ flags: [flag] });
      await ctx.assign(key, [bed.id]);
      const res = await devices(encounter.id, key);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('RESTRICTED_PATIENT_REASON_REQUIRED');
    });

    test('x-access-reason header opens it and is audited with the reason', async () => {
      const key = await freshNurse();
      const { bed, patient, encounter } = await admitted({ flags: ['vip'] });
      await ctx.assign(key, [bed.id]);
      const res = await devices(encounter.id, key).set('x-access-reason', 'Routine bedside care');
      expect(res.status).toBe(200);
      const log = await prisma.auditLog.findFirst({
        where: { hospitalId: ctx.hospitalId, action: 'patient.restricted.accessed', entityId: patient.id },
      });
      expect((log?.newValues as any)?.reason).toBe('Routine bedside care');
    });

    test('encounter marked MLC is restricted even without a patient flag', async () => {
      const key = await freshNurse();
      const { bed, encounter } = await admitted({ mlc: true });
      await ctx.assign(key, [bed.id]);
      expect((await devices(encounter.id, key)).body.code).toBe('RESTRICTED_PATIENT_REASON_REQUIRED');
      const ok = await ctx.api.get(`/encounters/${encounter.id}/devices`, key, { accessReason: 'Wound care' });
      expect(ok.status).toBe(200);
    });

    test('a body "reason" field is not an access reason', async () => {
      const key = await freshNurse();
      const { bed, encounter } = await admitted({ flags: ['restricted'] });
      await ctx.assign(key, [bed.id]);
      const res = await ctx.api.post(`/encounters/${encounter.id}/devices`, key, { reason: 'because', deviceType: 'iv_cannula', site: 'Left hand' });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('RESTRICTED_PATIENT_REASON_REQUIRED');
    });

    test('body accessReason opens a restricted write', async () => {
      const key = await freshNurse();
      const { bed, encounter } = await admitted({ flags: ['restricted'] });
      await ctx.assign(key, [bed.id]);
      const res = await ctx.api.post(`/encounters/${encounter.id}/devices`, key, { accessReason: 'Cannula due', deviceType: 'iv_cannula', site: 'Left hand' });
      expect(res.status).toBe(201);
    });

    test('a nurse without access gets NO_PATIENT_ACCESS before any restricted prompt', async () => {
      const { encounter } = await admitted({ flags: ['vip'] });
      const res = await devices(encounter.id, 'nurseB').set('x-access-reason', 'curious');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NO_PATIENT_ACCESS');
    });

    test('opening an ordinary record is audited', async () => {
      await devices(ctx.encounter.id, 'nurseA');
      const log = await prisma.auditLog.findFirst({
        where: { hospitalId: ctx.hospitalId, action: 'nurse.patient.record_opened', entityId: ctx.patient.id, userId: ctx.users.nurseA.id },
      });
      expect(log).not.toBeNull();
    });
  });

  describe('summary-only views (A4)', () => {
    test('a nurse without access sees bed, initials and status only', async () => {
      const res = await assessments(ctx.encounter.id, 'nurseB');
      expect(res.status).toBe(200);
      expect(res.body.data.summaryOnly).toBe(true);
      expect(res.body.data.bed).toBe(ctx.beds[0].code);
      expect(res.body.data.status).toBe('admitted');
      expect(Object.keys(res.body.data).sort()).toEqual(['bed', 'encounterId', 'initials', 'status', 'summaryOnly']);
    });

    test('summary initials are the patient’s initials, never the name', async () => {
      const res = await assessments(ctx.encounter.id, 'nurseB');
      const expected = ctx.patient.fullName.split(/\s+/).map((p: string) => p[0].toUpperCase()).join('.');
      expect(res.body.data.initials).toBe(expected);
      expect(JSON.stringify(res.body)).not.toContain(ctx.patient.fullName);
      expect(JSON.stringify(res.body)).not.toContain(ctx.patient.patientNo);
    });

    test('a restricted patient’s summary needs no reason and shows no flags', async () => {
      const { encounter } = await admitted({ flags: ['vip', 'mlc'] });
      const res = await assessments(encounter.id, 'nurseB');
      expect(res.status).toBe(200);
      expect(res.body.data.summaryOnly).toBe(true);
      expect(JSON.stringify(res.body).toLowerCase()).not.toMatch(/vip|mlc/);
    });

    test('the assigned nurse gets the full assessments, not the summary', async () => {
      const res = await assessments(ctx.encounter.id, 'nurseA');
      expect(res.status).toBe(200);
      expect(res.body.data?.summaryOnly).toBeUndefined();
    });

    test.each([
      ['/icu/chart/:id'],
      ['/nicu/chart/:id'],
      ['/labour/partograph/:id'],
      ['/encounters/:id/partograph'],
      ['/dialysis/session/:id'],
      ['/emergency/:id/code-blue'],
    ])('%s answers a nurse without access with the summary only', async (path) => {
      const res = await ctx.api.get(path.replace(':id', ctx.encounter.id), 'nurseB');
      expect(res.status).toBe(200);
      expect(res.body.data.summaryOnly).toBe(true);
      expect(JSON.stringify(res.body)).not.toContain(ctx.patient.fullName);
    });
  });

  describe('break-glass (A11)', () => {
    test('short reason is refused', async () => {
      const res = await ctx.api.post(`/patients/${ctx.patient.id}/break-glass`, 'nurseB', { reason: 'pls' });
      expect(res.status).toBe(400);
    });

    test('grant gives 4 hours of full access and is audited', async () => {
      const key = await freshNurse();
      const { patient, encounter } = await admitted();
      expect((await devices(encounter.id, key)).status).toBe(403);
      const res = await ctx.api.post(`/patients/${patient.id}/break-glass`, key, { reason: 'Patient collapsed in corridor' });
      expect(res.status).toBe(201);
      const hours = (new Date(res.body.data.validTo).getTime() - new Date(res.body.data.validFrom).getTime()) / HOUR;
      expect(hours).toBeCloseTo(4, 3);
      expect((await devices(encounter.id, key)).status).toBe(200);
      const log = await prisma.auditLog.findFirst({ where: { hospitalId: ctx.hospitalId, action: 'nurse.break_glass.granted', entityId: patient.id } });
      expect((log?.newValues as any)?.reason).toBe('Patient collapsed in corridor');
    });

    test('expired grant no longer opens the patient', async () => {
      const key = await freshNurse();
      const { patient, encounter } = await admitted();
      await prisma.accessGrant.create({
        data: {
          hospitalId: ctx.hospitalId, grantType: 'break_glass', toUserId: ctx.users[key].id, patientId: patient.id,
          reason: 'old', validFrom: new Date(Date.now() - 6 * HOUR), validTo: new Date(Date.now() - 2 * HOUR), status: 'active',
        },
      });
      expect((await devices(encounter.id, key)).status).toBe(403);
    });

    test('superintendents by sub-role and the ward’s charge nurse are notified', async () => {
      const sup = await freshNurse('nursing_superintendent');
      const otherCharge = await freshNurse('charge_nurse');
      await ctx.roster(otherCharge, 'charge_nurse', [otherWard.ward.id]);
      const key = await freshNurse();
      const { patient } = await admitted();
      await ctx.api.post(`/patients/${patient.id}/break-glass`, key, { reason: 'Rapid response call' });
      const notified = await prisma.notification.findMany({
        where: { hospitalId: ctx.hospitalId, type: 'NURSE_BREAK_GLASS_ALERT', data: { path: ['patientId'], equals: patient.id } },
        select: { userId: true },
      });
      const ids = notified.map((n) => n.userId);
      expect(ids).toContain(ctx.users[sup].id);
      expect(ids).toContain(ctx.users.charge.id);
      expect(ids).toContain(ctx.users.admin.id);
      expect(ids).not.toContain(ctx.users[otherCharge].id);
      expect(ids).not.toContain(ctx.users[key].id);
    });

    test('unknown patient → 404', async () => {
      const res = await ctx.api.post(`/patients/00000000-0000-4000-8000-000000000000/break-glass`, 'nurseB', { reason: 'Emergency call' });
      expect(res.status).toBe(404);
    });
  });

  describe('duty roster role groups', () => {
    const body = (userId: string, roleGroup: string) => {
      const start = new Date(Date.now() + 24 * HOUR);
      return {
        userId,
        roleGroup,
        dutyDate: start.toISOString().slice(0, 10),
        shiftName: `S-${uniq()}`.slice(0, 30),
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 8 * HOUR).toISOString(),
        wardIds: [ctx.ward.id],
      };
    };
    const post = (b: Record<string, unknown>) =>
      request(app).post(`${CLINICAL_API}/duty-roster`).set(ctx.auth('admin')).send(b);

    test.each([
      ['charge_nurse'], ['superintendent'], ['ward_nurse'], ['ot_nurse'], ['emergency_nurse'], ['triage_nurse'],
      ['opd_nurse'], ['dialysis_nurse'], ['icu_nurse'], ['nicu_nurse'], ['labour_nurse'],
    ])('admin can roster a nurse as %s', async (group) => {
      const key = await freshNurse();
      const res = await post(body(ctx.users[key].id, group));
      expect(res.status).toBe(201);
      const row = await prisma.dutyRoster.findFirst({ where: { userId: ctx.users[key].id } });
      expect(row?.roleGroup).toBe(group);
    });

    test('a nurse role group cannot be given to a doctor', async () => {
      const res = await post(body(ctx.users.doctor.id, 'charge_nurse'));
      expect(res.status).toBe(400);
    });

    test('unknown role group is refused', async () => {
      const key = await freshNurse();
      const res = await post(body(ctx.users[key].id, 'staff_nurse_icu_xx'));
      expect(res.status).toBe(400);
    });
  });
});
