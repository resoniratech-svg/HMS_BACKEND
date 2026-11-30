// Nurse OT flow over HTTP: ward pre-op checklist, WHO sign-in → time-out → sign-out, server-side counts,
// implants and times, OT consumables (stock + tariff price), recovery records and the recovery handover.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { Prisma } from '@prisma/client';
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';

describe('Nurse OT over HTTP', () => {
  let ctx: NurseFixture;
  let otStore: { id: string };

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    await ctx.makeUser('surgeon2', 'doctor', 'primary_consultant');
    await ctx.roster('dutyDoc', 'duty_doctor', []);
    otStore = await prisma.location.create({
      data: { hospitalId: ctx.hospitalId, locationType: 'store', code: `OTS-${uniq()}`, name: `OT Store ${uniq()}`, status: 'active' },
    });
  });
  afterAll(async () => ctx.cleanup());

  /** Admitted patient on a new bed assigned to nurseA */
  async function admitted() {
    const bed = await ctx.makeBed();
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.assign('nurseA', [bed.id]);
    return { patient, encounter, bed };
  }

  async function makeSurgery(enc: { id: string; patientId: string }, o: Record<string, any> = {}) {
    return prisma.surgery.create({
      data: {
        hospitalId: ctx.hospitalId,
        patientId: enc.patientId,
        encounterId: enc.id,
        surgeryNo: `SRG-${uniq()}`,
        procedureCode: 'LAP-CHOLE',
        procedureName: 'Laparoscopic cholecystectomy',
        team: [{ userId: ctx.users.doctor.id, role: 'primary_surgeon' }, { userId: ctx.users.surgeon2.id, role: 'anaesthetist' }],
        plannedStart: new Date(),
        status: 'scheduled',
        ...o,
      },
    });
  }

  async function setup(o: Record<string, any> = {}) {
    const a = await admitted();
    const surgery = await makeSurgery(a.encounter, o);
    return { ...a, surgery };
  }

  const preop = (o: Record<string, any> = {}) => ({
    identityConfirmed: true,
    consentScanned: true,
    surgicalSiteMarked: true,
    npoStatusHours: 8,
    allergiesReviewed: true,
    vitalSignsStable: true,
    investigationsAvailable: true,
    prosthesisRemoved: true,
    jewelleryRemoved: true,
    voidedOrCatheterized: true,
    skinPrepDone: true,
    belongingsWithAttendant: true,
    ...o,
  });
  const signIn = (o: Record<string, any> = {}) => ({
    signIn: {
      confirmedIdentityAndSite: true,
      siteMarked: true,
      anesthesiaCheckComplete: true,
      pulseOximeterFunctioning: true,
      allergyKnown: true,
      difficultAirwayRisk: false,
      bloodLossRiskOver500ml: false,
      ...o,
    },
  });
  const timeOut = (o: Record<string, any> = {}) => ({
    timeOut: { teamIntroduced: true, confirmPatientNameProcedureSite: true, antibioticProphylaxisGivenWithin60min: true, sterilityConfirmed: true, ...o },
  });
  const signOut = (o: Record<string, any> = {}) => ({ signOut: { procedureRecorded: 'Lap chole done', specimenLabeled: true, ...o } });
  const item = (initial: number, added: number, current: number) => ({ initial, added, current });
  const counts = (phase: string, o: Record<string, any> = {}) => ({
    countPhase: phase,
    spongesMops: item(10, 0, 10),
    sharpsNeedles: item(5, 0, 5),
    instruments: item(30, 0, 30),
    ...o,
  });
  const path = (s: { id: string }, p: string) => `/surgeries/${s.id}${p}`;

  async function finalCount(s: { id: string }, o: Record<string, any> = {}) {
    const token = await ctx.confirmToken('nurseA', 'witness', 'witness');
    return ctx.api.post(path(s, '/ot/counts'), 'nurseA', { ...counts('final_closing'), witnessNurseConfirmationToken: token, ...o });
  }

  async function throughTimeOut(s: { id: string }) {
    expect((await ctx.api.post(path(s, '/ot/sign-in'), 'nurseA', signIn())).status).toBe(201);
    expect((await ctx.api.post(path(s, '/ot/time-out'), 'nurseA', timeOut())).status).toBe(201);
  }

  describe('pre-op checklist (C6)', () => {
    test('complete checklist sets readiness.checklist_done and moves the surgery to in_preop', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/preop-checklist'), 'nurseA', preop());
      expect(res.status).toBe(201);
      const s = await prisma.surgery.findUniqueOrThrow({ where: { id: surgery.id } });
      expect((s.readiness as any).checklist_done).toBe(true);
      expect((s.readiness as any).checked_by).toBe(ctx.users.nurseA.id);
      expect(s.status).toBe('in_preop');
    });

    test.each([
      ['identityConfirmed'],
      ['consentScanned'],
      ['surgicalSiteMarked'],
      ['investigationsAvailable'],
      ['jewelleryRemoved'],
      ['belongingsWithAttendant'],
    ])('%s false → 409 CHECKLIST_INCOMPLETE naming it, readiness untouched', async (field) => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/preop-checklist'), 'nurseA', preop({ [field]: false }));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('CHECKLIST_INCOMPLETE');
      expect(res.body.missing).toEqual([field]);
      const s = await prisma.surgery.findUniqueOrThrow({ where: { id: surgery.id } });
      expect((s.readiness as any).checklist_done).toBeUndefined();
      expect(s.status).toBe('scheduled');
    });

    test('an item left out is a validation error, never assumed done', async () => {
      const { surgery } = await setup();
      const body = preop();
      delete (body as any).skinPrepDone;
      const res = await ctx.api.post(path(surgery, '/preop-checklist'), 'nurseA', body);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    test('blood required by the surgery: blood arranged and its consent are required', async () => {
      const { surgery } = await setup({ bloodRequired: { units: 2, component: 'PRBC' } });
      const res = await ctx.api.post(path(surgery, '/preop-checklist'), 'nurseA', preop());
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual(['bloodArranged', 'bloodConsentSigned']);
      const ok = await ctx.api.post(path(surgery, '/preop-checklist'), 'nurseA', preop({ bloodArranged: true, bloodConsentSigned: true }));
      expect(ok.status).toBe(201);
    });

    test('cancelled surgery → 409 SURGERY_CLOSED', async () => {
      const { surgery } = await setup({ status: 'cancelled' });
      const res = await ctx.api.post(path(surgery, '/preop-checklist'), 'nurseA', preop());
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SURGERY_CLOSED');
    });

    test('nurse without access to the patient → 403', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/preop-checklist'), 'nurseB', preop());
      expect(res.status).toBe(403);
    });

    test('checklist note is saved with the answers', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/preop-checklist'), 'nurseA', preop({ notes: 'NPO since 22:00' }));
      const note = await prisma.clinicalNote.findUniqueOrThrow({ where: { id: res.body.data.preopNoteId } });
      expect(note.noteType).toBe('preop_checklist');
      expect((note.content as any).notes).toBe('NPO since 22:00');
      expect((note.content as any).npoStatusHours).toBe(8);
    });
  });

  describe('WHO checklist order (C7)', () => {
    test('sign-in moves the surgery to in_ot', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/sign-in'), 'nurseA', signIn());
      expect(res.status).toBe(201);
      expect(res.body.data.phase).toBe('sign_in');
      expect((await prisma.surgery.findUniqueOrThrow({ where: { id: surgery.id } })).status).toBe('in_ot');
    });

    test('time-out before sign-in → 409 naming sign_in', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/time-out'), 'nurseA', timeOut());
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('CHECKLIST_INCOMPLETE');
      expect(res.body.missing).toEqual(['sign_in']);
    });

    test('sign-out before time-out → 409 naming time_out', async () => {
      const { surgery } = await setup();
      await ctx.api.post(path(surgery, '/ot/sign-in'), 'nurseA', signIn());
      const res = await ctx.api.post(path(surgery, '/ot/sign-out'), 'nurseA', signOut());
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual(['time_out']);
    });

    test('a phase cannot be recorded twice', async () => {
      const { surgery } = await setup();
      await ctx.api.post(path(surgery, '/ot/sign-in'), 'nurseA', signIn());
      const res = await ctx.api.post(path(surgery, '/ot/sign-in'), 'nurseA', signIn());
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PHASE_ALREADY_RECORDED');
    });

    test.each([
      ['pulseOximeterFunctioning'],
      ['anesthesiaCheckComplete'],
      ['siteMarked'],
    ])('sign-in with %s false → 409 CHECKLIST_INCOMPLETE', async (field) => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/sign-in'), 'nurseA', signIn({ [field]: false }));
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual([field]);
    });

    test('time-out without sterility confirmed → 409', async () => {
      const { surgery } = await setup();
      await ctx.api.post(path(surgery, '/ot/sign-in'), 'nurseA', signIn());
      const res = await ctx.api.post(path(surgery, '/ot/time-out'), 'nurseA', timeOut({ sterilityConfirmed: false }));
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual(['sterilityConfirmed']);
    });

    test('sign-in route without its section → 400', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/sign-in'), 'nurseA', {});
      expect(res.status).toBe(400);
    });

    test('combined who-checklist endpoint needs the section of the phase', async () => {
      const { surgery } = await setup();
      const bad = await ctx.api.post(path(surgery, '/who-checklist'), 'nurseA', { phase: 'sign_in', ...timeOut() });
      expect(bad.status).toBe(400);
      const ok = await ctx.api.post(path(surgery, '/who-checklist'), 'nurseA', { phase: 'sign_in', ...signIn() });
      expect(ok.status).toBe(201);
    });

    test('sign-out without any final count → 409 COUNTS_MISMATCH and the surgeon is alerted', async () => {
      const { surgery } = await setup();
      await throughTimeOut(surgery);
      const res = await ctx.api.post(path(surgery, '/ot/sign-out'), 'nurseA', signOut());
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('COUNTS_MISMATCH');
      expect(res.body.mismatched).toEqual(['final_count_missing']);
      const alert = await prisma.alert.findFirst({ where: { sourceId: surgery.id, alertType: 'ot_count_mismatch' } });
      expect(alert?.toUserId).toBe(ctx.users.doctor.id);
    });

    test('sign-out after a reconciled final count succeeds and records countsCorrect from the server', async () => {
      const { surgery } = await setup();
      await throughTimeOut(surgery);
      expect((await finalCount(surgery)).status).toBe(201);
      const res = await ctx.api.post(path(surgery, '/ot/sign-out'), 'nurseA', signOut({ countsCorrect: false }));
      expect(res.status).toBe(201);
      const note = await prisma.clinicalNote.findUniqueOrThrow({ where: { id: res.body.data.checklistNoteId } });
      expect((note.content as any).signOut.countsCorrect).toBe(true);
    });

    test('sign-out refused when only a pre-closure count exists', async () => {
      const { surgery } = await setup();
      await throughTimeOut(surgery);
      await ctx.api.post(path(surgery, '/ot/counts'), 'nurseA', counts('pre_closure'));
      const res = await ctx.api.post(path(surgery, '/ot/sign-out'), 'nurseA', signOut());
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('COUNTS_MISMATCH');
    });

    test('sign-out refused when the latest final count mismatched', async () => {
      const { surgery } = await setup();
      await throughTimeOut(surgery);
      await finalCount(surgery, { spongesMops: item(10, 2, 11), discrepancyAction: 'Search and X-ray ordered' });
      const res = await ctx.api.post(path(surgery, '/ot/sign-out'), 'nurseA', signOut());
      expect(res.status).toBe(409);
      expect(res.body.mismatched).toEqual(['spongesMops']);
    });

    test('a later reconciled recount allows sign-out', async () => {
      const { surgery } = await setup();
      await throughTimeOut(surgery);
      await finalCount(surgery, { spongesMops: item(10, 2, 11), discrepancyAction: 'Search' });
      await new Promise((r) => setTimeout(r, 5));
      await finalCount(surgery, { spongesMops: item(10, 2, 12) });
      const res = await ctx.api.post(path(surgery, '/ot/sign-out'), 'nurseA', signOut());
      expect(res.status).toBe(201);
    });
  });

  describe('counts computed on the server (C7)', () => {
    test('client discrepancy flag is ignored: matching numbers are no discrepancy', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/counts'), 'nurseA', counts('pre_closure', { instruments: { ...item(30, 0, 30), discrepancy: true } }));
      expect(res.status).toBe(201);
      expect(res.body.data.hasDiscrepancy).toBe(false);
    });

    test('client says no discrepancy but numbers mismatch → discrepancy recorded', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(
        path(surgery, '/ot/counts'),
        'nurseA',
        counts('pre_closure', { sharpsNeedles: { ...item(5, 1, 5), discrepancy: false }, discrepancyAction: 'Search field' }),
      );
      expect(res.status).toBe(201);
      expect(res.body.data.hasDiscrepancy).toBe(true);
      expect(res.body.data.mismatched).toEqual(['sharpsNeedles']);
    });

    test('added items count towards the expected total', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/counts'), 'nurseA', counts('pre_closure', { spongesMops: item(10, 5, 15) }));
      expect(res.body.data.hasDiscrepancy).toBe(false);
    });

    test('a mismatch without the action taken → 400', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/counts'), 'nurseA', counts('pre_closure', { spongesMops: item(10, 0, 9) }));
      expect(res.status).toBe(400);
    });

    test('mismatch alerts each surgeon in the team (level 3)', async () => {
      const { surgery } = await setup();
      await ctx.api.post(path(surgery, '/ot/counts'), 'nurseA', counts('pre_closure', { instruments: item(30, 0, 29), discrepancyAction: 'Search' }));
      const alerts = await prisma.alert.findMany({ where: { sourceId: surgery.id, alertType: 'ot_count_discrepancy' } });
      expect(alerts.map((a) => a.toUserId)).toEqual([ctx.users.doctor.id]);
      expect(alerts[0].level).toBe(3);
      const notif = await prisma.notification.findFirst({ where: { userId: ctx.users.doctor.id, type: 'ALERT_OT_COUNT_DISCREPANCY' } });
      expect(notif).not.toBeNull();
    });

    test('initial count is not checked for reconciliation', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/counts'), 'nurseA', counts('initial_preop', { spongesMops: item(10, 0, 0) }));
      expect(res.status).toBe(201);
      expect(res.body.data.hasDiscrepancy).toBe(false);
    });

    test('final count without a witness → 409 SECOND_CHECK_REQUIRED', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/counts'), 'nurseA', counts('final_closing'));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SECOND_CHECK_REQUIRED');
    });

    test('final count with a witness token records the witness', async () => {
      const { surgery } = await setup();
      const res = await finalCount(surgery);
      expect(res.status).toBe(201);
      expect(res.body.data.witnessNurseId).toBe(ctx.users.witness.id);
    });

    test('the stored count note carries the computed per-item discrepancy', async () => {
      const { surgery } = await setup();
      const res = await ctx.api.post(path(surgery, '/ot/counts'), 'nurseA', counts('pre_closure', { spongesMops: item(10, 0, 8), discrepancyAction: 'Search' }));
      const note = await prisma.clinicalNote.findUniqueOrThrow({ where: { id: res.body.data.countsNoteId } });
      expect((note.content as any).spongesMops.discrepancy).toBe(true);
      expect((note.content as any).instruments.discrepancy).toBe(false);
    });
  });

  describe('times and implants', () => {
    test('times are stored in surgeries.actual and out-of-room moves to recovery', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const t0 = Date.now() - 3 * 3600000;
      const iso = (m: number) => new Date(t0 + m * 60000).toISOString();
      const res = await ctx.api.post(path(surgery, '/ot/times'), 'nurseA', {
        inRoomAt: iso(0),
        anesthesiaStartAt: iso(10),
        incisionAt: iso(25),
        closureAt: iso(90),
        outRoomAt: iso(100),
      });
      expect(res.status).toBe(200);
      const s = await prisma.surgery.findUniqueOrThrow({ where: { id: surgery.id } });
      expect((s.actual as any).incision_at).toBe(iso(25));
      expect(s.status).toBe('in_recovery');
    });

    test('times going backwards → 400', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const res = await ctx.api.post(path(surgery, '/ot/times'), 'nurseA', {
        inRoomAt: new Date().toISOString(),
        incisionAt: new Date(Date.now() - 3600000).toISOString(),
      });
      expect(res.status).toBe(400);
    });

    test('a later time call is checked against times already stored', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      await ctx.api.post(path(surgery, '/ot/times'), 'nurseA', { incisionAt: new Date().toISOString() });
      const res = await ctx.api.post(path(surgery, '/ot/times'), 'nurseA', { inRoomAt: new Date(Date.now() + 60000).toISOString() });
      expect(res.status).toBe(400);
    });

    test('implants are appended with name, size and lot / serial', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      await ctx.api.post(path(surgery, '/ot/implants'), 'nurseA', { implants: [{ itemName: 'Titanium clip', size: 'M', lotNo: 'L1' }] });
      const res = await ctx.api.post(path(surgery, '/ot/implants'), 'nurseA', { implants: [{ itemName: 'Mesh', size: '15x15', serialNo: 'S99' }] });
      expect(res.status).toBe(200);
      const implants = (await prisma.surgery.findUniqueOrThrow({ where: { id: surgery.id } })).implants as any[];
      expect(implants.map((i) => i.itemName)).toEqual(['Titanium clip', 'Mesh']);
      expect(implants[1]).toMatchObject({ size: '15x15', serialNo: 'S99', patient_id: surgery.patientId, recorded_by: ctx.users.nurseA.id });
    });

    test('implant without lot or serial → 400', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const res = await ctx.api.post(path(surgery, '/ot/implants'), 'nurseA', { implants: [{ itemName: 'Plate' }] });
      expect(res.status).toBe(400);
    });

    test('empty implant list → 400', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const res = await ctx.api.post(path(surgery, '/ot/implants'), 'nurseA', { implants: [] });
      expect(res.status).toBe(400);
    });

    test('times on a completed surgery → 409', async () => {
      const { surgery } = await setup({ status: 'completed' });
      const res = await ctx.api.post(path(surgery, '/ot/times'), 'nurseA', { closureAt: new Date().toISOString() });
      expect(res.status).toBe(409);
    });
  });

  describe('OT consumables (C9)', () => {
    async function stockItem(o: { qty?: number; rate?: number; attributes?: Record<string, any>; price?: number | null } = {}) {
      const it = await prisma.item.create({
        data: {
          hospitalId: ctx.hospitalId,
          itemType: 'store',
          code: `CONS-${uniq()}`,
          name: `Suture ${uniq()}`,
          category: 'consumable',
          unit: 'nos',
          attributes: o.attributes ?? {},
        },
      });
      if (o.qty) {
        await prisma.stockMovement.create({
          data: {
            hospitalId: ctx.hospitalId,
            itemId: it.id,
            locationId: otStore.id,
            batchNo: 'B1',
            qty: new Prisma.Decimal(o.qty),
            rate: o.rate !== undefined ? new Prisma.Decimal(o.rate) : null,
            movementType: 'grn',
          },
        });
      }
      if (o.price !== null && o.price !== undefined) {
        await prisma.priceItem.create({
          data: {
            hospitalId: ctx.hospitalId,
            priceType: 'procedure',
            itemCode: it.code,
            name: it.name,
            amount: new Prisma.Decimal(o.price),
            effectiveFrom: new Date('2020-01-01'),
            status: 'active',
          },
        });
      }
      return it;
    }

    test('tariff price is charged, never the client rate; the charge links to the issue document of the movement', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const it = await stockItem({ qty: 10, rate: 20, price: 150 });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', {
        storeLocationId: otStore.id,
        lines: [{ itemId: it.id, qty: 2, rate: 1 }],
      });
      expect(res.status).toBe(201);
      expect(res.body.data.totalAmount).toBe(300);
      const charge = await prisma.charge.findUniqueOrThrow({ where: { id: res.body.data.lines[0].chargeId } });
      expect(charge.sourceType).toBe('consumable');
      expect(Number(charge.rate)).toBe(150);
      expect(charge.sourceId).toBe(res.body.data.documentId);
      const mv = await prisma.stockMovement.findUniqueOrThrow({ where: { id: BigInt(res.body.data.lines[0].movementId) } });
      expect(Number(mv.qty)).toBe(-2);
      expect(mv.locationId).toBe(otStore.id);
      expect(mv.documentId).toBe(charge.sourceId);
      const doc = await prisma.stockDocument.findUniqueOrThrow({ where: { id: charge.sourceId! } });
      expect(doc.docType).toBe('issue');
      expect((doc.lines as any[])[0].movementId).toBe(res.body.data.lines[0].movementId);
    });

    test('no tariff row: item sale rate is used', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const it = await stockItem({ qty: 5, attributes: { sale_rate: 42 } });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', { storeLocationId: otStore.id, lines: [{ itemId: it.id, qty: 1 }] });
      expect(res.body.data.lines[0].rate).toBe(42);
    });

    test('neither tariff nor sale rate: latest receipt rate is used', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const it = await stockItem({ qty: 5, rate: 33 });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', { storeLocationId: otStore.id, lines: [{ itemId: it.id, qty: 1 }] });
      expect(res.body.data.lines[0].rate).toBe(33);
    });

    test('no price anywhere → 409 PRICE_NOT_SET and no stock moves', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const it = await stockItem({ qty: 5 });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', { storeLocationId: otStore.id, lines: [{ itemId: it.id, qty: 1 }] });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PRICE_NOT_SET');
      expect(await prisma.stockMovement.count({ where: { itemId: it.id, qty: { lt: 0 } } })).toBe(0);
    });

    test('more than the store holds → 409 INSUFFICIENT_STOCK with the balance, nothing charged', async () => {
      const { surgery, encounter } = await setup({ status: 'in_ot' });
      const it = await stockItem({ qty: 3, price: 10 });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', { storeLocationId: otStore.id, lines: [{ itemId: it.id, qty: 4 }] });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INSUFFICIENT_STOCK');
      expect(res.body.available).toBe(3);
      expect(await prisma.charge.count({ where: { encounterId: encounter.id } })).toBe(0);
    });

    test('second line short of stock: the first line is not deducted either', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const a = await stockItem({ qty: 5, price: 10 });
      const b = await stockItem({ qty: 1, price: 10 });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', {
        storeLocationId: otStore.id,
        lines: [{ itemId: a.id, qty: 2 }, { itemId: b.id, qty: 2 }],
      });
      expect(res.status).toBe(409);
      expect(await prisma.stockMovement.count({ where: { itemId: a.id, qty: { lt: 0 } } })).toBe(0);
    });

    test('stock in another store does not count', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const it = await stockItem({ price: 10 });
      const other = await prisma.location.create({
        data: { hospitalId: ctx.hospitalId, locationType: 'store', code: `ST-${uniq()}`, name: `Main ${uniq()}`, status: 'active' },
      });
      await prisma.stockMovement.create({ data: { hospitalId: ctx.hospitalId, itemId: it.id, locationId: other.id, qty: new Prisma.Decimal(50), movementType: 'grn' } });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', { storeLocationId: otStore.id, lines: [{ itemId: it.id, qty: 1 }] });
      expect(res.status).toBe(409);
    });

    test('unknown store location → 404', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const it = await stockItem({ qty: 5, price: 10 });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', {
        storeLocationId: '00000000-0000-4000-8000-000000000000',
        lines: [{ itemId: it.id, qty: 1 }],
      });
      expect(res.status).toBe(404);
    });

    test('the tariff GST is applied to the net amount', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const it = await stockItem({ qty: 5 });
      await prisma.priceItem.create({
        data: { hospitalId: ctx.hospitalId, priceType: 'procedure', itemCode: it.code, name: it.name, amount: new Prisma.Decimal(100), gstPercent: new Prisma.Decimal(12), effectiveFrom: new Date('2020-01-01'), status: 'active' },
      });
      const res = await ctx.api.post(path(surgery, '/ot/consumables'), 'nurseA', { storeLocationId: otStore.id, lines: [{ itemId: it.id, qty: 1 }] });
      expect(res.body.data.totalAmount).toBe(112);
    });
  });

  describe('recovery', () => {
    const recovery = (o: Record<string, any> = {}) => ({
      activityScore: 2,
      respirationScore: 2,
      circulationScore: 2,
      consciousnessScore: 2,
      o2SaturationScore: 2,
      surgicalSiteDressing: 'dry_and_intact',
      painScore: 2,
      pulse: 80,
      bpSys: 120,
      bpDia: 80,
      spo2: 98,
      ...o,
    });

    test('record stores vitals, recovery score and next due in 15 minutes', async () => {
      const { surgery, encounter } = await setup({ status: 'in_recovery' });
      const res = await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery());
      expect(res.status).toBe(201);
      expect(res.body.data.aldreteScore).toBe(10);
      const due = new Date(res.body.data.nextDueAt).getTime() - Date.now();
      expect(due).toBeGreaterThan(14 * 60000);
      expect(due).toBeLessThanOrEqual(15 * 60000);
      const types = (await prisma.observation.findMany({ where: { encounterId: encounter.id } })).map((o) => o.obsType).sort();
      expect(types).toEqual(['bp_dia', 'bp_sys', 'pain', 'pulse', 'recovery_score', 'spo2']);
    });

    test('abnormal recovery vitals alert the duty doctor', async () => {
      const { surgery, encounter } = await setup({ status: 'in_recovery' });
      const res = await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery({ bpSys: 80, spo2: 88 }));
      expect(res.body.data.abnormal).toEqual(expect.arrayContaining(['bp_sys 80', 'spo2 88']));
      const alert = await prisma.alert.findFirst({ where: { encounterId: encounter.id, alertType: 'vital_abnormal' } });
      expect(alert?.toUserId).toBe(ctx.users.dutyDoc.id);
    });

    test('active bleeding alerts the duty doctor and the surgeon', async () => {
      const { surgery, encounter } = await setup({ status: 'in_recovery' });
      await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery({ surgicalSiteDressing: 'active_bleeding' }));
      const alerts = await prisma.alert.findMany({ where: { encounterId: encounter.id, alertType: 'recovery_bleeding' } });
      expect(alerts.map((a) => a.toUserId).sort()).toEqual([ctx.users.doctor.id, ctx.users.dutyDoc.id].sort());
    });

    test('authorising ward transfer with a score below 9 → 422', async () => {
      const { surgery } = await setup({ status: 'in_recovery' });
      const res = await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery({ activityScore: 0, respirationScore: 1, authorizeWardDischarge: true }));
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('ALDRETE_SCORE_BELOW_DISCHARGE_THRESHOLD');
    });

    test('drain output is charted as output', async () => {
      const { surgery, encounter } = await setup({ status: 'in_recovery' });
      await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery({ drainOutputMl: 40 }));
      const out = await prisma.observation.findFirst({ where: { encounterId: encounter.id, obsType: 'output', subType: 'drain' } });
      expect(Number(out?.valueNum)).toBe(40);
    });

    test('handover completes the surgery and notifies the receiving nurse', async () => {
      const { surgery } = await setup({ status: 'in_recovery' });
      await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery());
      const res = await ctx.api.post(path(surgery, '/recovery/handover'), 'nurseA', {
        destination: 'ward',
        receivingNurseUserId: ctx.users.nurseB.id,
        summary: 'Stable, drain in situ',
      });
      expect(res.status).toBe(201);
      expect((await prisma.surgery.findUniqueOrThrow({ where: { id: surgery.id } })).status).toBe('completed');
      const n = await prisma.notification.findFirst({ where: { userId: ctx.users.nurseB.id, type: 'RECOVERY_HANDOVER' } });
      expect(n).not.toBeNull();
    });

    test('handover without a recovery record → 409 CHECKLIST_INCOMPLETE', async () => {
      const { surgery } = await setup({ status: 'in_recovery' });
      const res = await ctx.api.post(path(surgery, '/recovery/handover'), 'nurseA', { destination: 'icu', summary: 'Ventilated' });
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual(['recent_recovery_record']);
    });

    test('handover with a stale recovery record (over 30 minutes) → 409', async () => {
      const { surgery } = await setup({ status: 'in_recovery' });
      const r = await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery());
      await prisma.clinicalNote.update({ where: { id: r.body.data.recoveryNoteId }, data: { writtenAt: new Date(Date.now() - 45 * 60000) } });
      const res = await ctx.api.post(path(surgery, '/recovery/handover'), 'nurseA', { summary: 'Stable' });
      expect(res.status).toBe(409);
    });

    test('handover with the latest score below 9 → 422', async () => {
      const { surgery } = await setup({ status: 'in_recovery' });
      await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery({ consciousnessScore: 0 }));
      const res = await ctx.api.post(path(surgery, '/recovery/handover'), 'nurseA', { summary: 'Drowsy' });
      expect(res.status).toBe(422);
    });

    test('handover when the surgery is not in recovery → 409', async () => {
      const { surgery } = await setup({ status: 'in_ot' });
      const res = await ctx.api.post(path(surgery, '/recovery/handover'), 'nurseA', { summary: 'Stable' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INVALID_STATUS');
    });

    test('receiving nurse must be an active nurse', async () => {
      const { surgery } = await setup({ status: 'in_recovery' });
      await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery());
      const res = await ctx.api.post(path(surgery, '/recovery/handover'), 'nurseA', { summary: 'Stable', receivingNurseUserId: ctx.users.doctor.id });
      expect(res.status).toBe(400);
    });

    test('handover without a named nurse alerts the assigned nurse of the bed', async () => {
      const { surgery, encounter } = await setup({ status: 'in_recovery' });
      await ctx.api.post(path(surgery, '/recovery'), 'nurseA', recovery());
      await ctx.api.post(path(surgery, '/recovery/handover'), 'nurseA', { summary: 'Back to ward' });
      const alert = await prisma.alert.findFirst({ where: { encounterId: encounter.id, alertType: 'recovery_handover' } });
      expect(alert?.toUserId).toBe(ctx.users.nurseA.id);
    });
  });

  describe('OT list', () => {
    test("today's list excludes cancelled and other days", async () => {
      const a = await admitted();
      const today = await makeSurgery(a.encounter);
      const cancelled = await makeSurgery(a.encounter, { status: 'cancelled' });
      const tomorrow = await makeSurgery(a.encounter, { plannedStart: new Date(Date.now() + 2 * 86400000) });
      const res = await ctx.api.get('/ot/today', 'nurseA');
      expect(res.status).toBe(200);
      const ids = res.body.data.map((s: any) => s.id);
      expect(ids).toContain(today.id);
      expect(ids).not.toContain(cancelled.id);
      expect(ids).not.toContain(tomorrow.id);
    });
  });
});
