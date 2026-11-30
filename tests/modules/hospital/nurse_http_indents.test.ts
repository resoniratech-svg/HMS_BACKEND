// Ward indents, medicine returns and ward consumables over HTTP: counter numbers, charge-nurse approval,
// receive only after dispensing (stock into the ward store), bill credit on returns, tariff-priced consumables.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { Prisma } from '@prisma/client';
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';

describe('Nurse indents, returns and consumables over HTTP', () => {
  let ctx: NurseFixture;
  let wardStore: { id: string };
  let pharmacy: { id: string };
  let drug: { id: string; code: string };

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('pharm', 'pharmacist');
    await ctx.makeUser('supt', 'nurse', 'nursing_superintendent');
    wardStore = await prisma.location.create({
      data: { hospitalId: ctx.hospitalId, locationType: 'store', code: `WS-${uniq()}`, name: `Ward store ${uniq()}`, parentId: ctx.ward.id, status: 'active' },
    });
    pharmacy = await prisma.location.create({
      data: { hospitalId: ctx.hospitalId, locationType: 'store', code: `PH-${uniq()}`, name: `Pharmacy ${uniq()}`, status: 'active' },
    });
    drug = await makeItem();
  });
  afterAll(async () => ctx.cleanup());

  async function makeItem(attributes: Record<string, any> = {}) {
    return prisma.item.create({
      data: { hospitalId: ctx.hospitalId, itemType: 'drug', code: `IT-${uniq()}`, name: `Item ${uniq()}`, category: 'tablet', unit: 'nos', attributes },
    });
  }

  async function setApproval(on: boolean) {
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'clinical' } },
      update: { value: { ward_indent_charge_approval: on } },
      create: { hospitalId: ctx.hospitalId, section: 'clinical', value: { ward_indent_charge_approval: on } },
    });
  }

  async function addStock(itemId: string, locationId: string, qty: number, rate?: number, batchNo = 'B1') {
    return prisma.stockMovement.create({
      data: { hospitalId: ctx.hospitalId, itemId, locationId, batchNo, qty: new Prisma.Decimal(qty), rate: rate !== undefined ? new Prisma.Decimal(rate) : null, movementType: 'grn' },
    });
  }

  const balance = async (itemId: string, locationId: string) =>
    Number((await prisma.stockMovement.aggregate({ where: { itemId, locationId }, _sum: { qty: true } }))._sum.qty ?? 0);

  const indentBody = (o: Record<string, any> = {}) => ({
    fromLocationId: wardStore.id,
    toLocationId: pharmacy.id,
    priority: 'routine',
    lines: [{ itemId: drug.id, quantity: 10 }],
    ...o,
  });

  /** Pharmacy issues against the indent (posted issue document related to it) */
  async function dispense(indentId: string, lines: Array<{ itemId: string; qty: number; batchNo?: string; rate?: number }>, status = 'approved') {
    await prisma.stockDocument.update({ where: { id: indentId }, data: { status } });
    return prisma.stockDocument.create({
      data: {
        hospitalId: ctx.hospitalId,
        docType: 'issue',
        docNo: `ISS-${uniq()}`,
        fromLocationId: pharmacy.id,
        toLocationId: wardStore.id,
        relatedDocId: indentId,
        lines: lines.map((l) => ({ batchNo: 'B1', ...l })),
        status: 'posted',
      },
    });
  }

  describe('raising indents', () => {
    beforeEach(() => setApproval(false));

    test('indent number comes from the requisition counter and it goes to pharmacy as submitted', async () => {
      const res = await ctx.api.post('/indents', 'nurseA', indentBody());
      expect(res.status).toBe(201);
      expect(res.body.indent.docNo).toMatch(/^REQ-/);
      expect(res.body.indent.status).toBe('submitted');
      const doc = await prisma.stockDocument.findUniqueOrThrow({ where: { id: res.body.indent.id } });
      expect((doc.lines as any[])[0]).toMatchObject({ itemId: drug.id, qty: 10, itemCode: drug.code });
    });

    test('two indents get consecutive numbers', async () => {
      const a = await ctx.api.post('/indents', 'nurseA', indentBody());
      const b = await ctx.api.post('/indents', 'nurseA', indentBody());
      const n = (s: string) => Number(s.split('/').pop());
      expect(n(b.body.indent.docNo)).toBe(n(a.body.indent.docNo) + 1);
    });

    test('unknown item → 404', async () => {
      const res = await ctx.api.post('/indents', 'nurseA', indentBody({ lines: [{ itemId: '00000000-0000-4000-8000-000000000001', quantity: 1 }] }));
      expect(res.status).toBe(404);
    });

    test('same store on both sides → 400', async () => {
      const res = await ctx.api.post('/indents', 'nurseA', indentBody({ toLocationId: wardStore.id }));
      expect(res.status).toBe(400);
    });

    test('a patient line must reference that patient’s order', async () => {
      const other = await ctx.makeEncounter();
      const order = await ctx.makeOrder(other.encounter);
      const res = await ctx.api.post('/indents', 'nurseA', indentBody({ lines: [{ itemId: drug.id, quantity: 2, medicationOrderId: order.id, encounterId: ctx.encounter.id }] }));
      expect(res.status).toBe(400);
    });

    test('a patient line takes the encounter from the order and is a patient indent', async () => {
      const order = await ctx.makeOrder(ctx.encounter);
      const res = await ctx.api.post('/indents', 'nurseA', indentBody({ lines: [{ itemId: drug.id, quantity: 2, medicationOrderId: order.id }] }));
      expect(res.body.indent.purpose).toBe('patient');
      const doc = await prisma.stockDocument.findUniqueOrThrow({ where: { id: res.body.indent.id } });
      expect((doc.lines as any[])[0].encounterId).toBe(ctx.encounter.id);
    });

    test('STAT indent notifies the pharmacist', async () => {
      const res = await ctx.api.post('/indents', 'nurseA', indentBody({ priority: 'stat' }));
      const n = await prisma.notification.findFirst({ where: { userId: ctx.users.pharm.id, type: 'WARD_INDENT_URGENT' } });
      expect(n?.title).toContain(res.body.indent.docNo);
    });

    test('nurse without a valid credential cannot raise an indent', async () => {
      await ctx.makeUser('expiredNurse', 'nurse', 'staff_nurse_ward', { credentialDays: -1 });
      const res = await ctx.api.post('/indents', 'expiredNurse', indentBody());
      expect(res.status).toBe(403);
    });
  });

  describe('charge nurse approval (setting on)', () => {
    beforeAll(() => setApproval(true));
    afterAll(() => setApproval(false));

    test('ward stock indent waits as draft for the charge nurse', async () => {
      const res = await ctx.api.post('/indents', 'nurseA', indentBody());
      expect(res.body.indent.status).toBe('draft');
      expect(res.body.indent.purpose).toBe('ward_stock');
    });

    test('patient indents are not held for approval', async () => {
      const order = await ctx.makeOrder(ctx.encounter);
      const res = await ctx.api.post('/indents', 'nurseA', indentBody({ lines: [{ itemId: drug.id, quantity: 1, medicationOrderId: order.id }] }));
      expect(res.body.indent.status).toBe('submitted');
    });

    test('the charge nurse raising it herself skips the wait', async () => {
      const res = await ctx.api.post('/indents', 'charge', indentBody());
      expect(res.body.indent.status).toBe('submitted');
    });

    test('charge nurse on duty for the ward approves → submitted', async () => {
      const created = await ctx.api.post('/indents', 'nurseA', indentBody());
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/approve`, 'charge');
      expect(res.status).toBe(200);
      expect(res.body.indent.status).toBe('submitted');
      const doc = await prisma.stockDocument.findUniqueOrThrow({ where: { id: created.body.indent.id } });
      expect((doc.totals as any).charge_approved_by).toBe(ctx.users.charge.id);
    });

    test('a staff nurse cannot approve → 403', async () => {
      const created = await ctx.api.post('/indents', 'nurseA', indentBody());
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/approve`, 'nurseB');
      expect(res.status).toBe(403);
    });

    test('a charge nurse rostered on another ward cannot approve', async () => {
      const other = await ctx.makeWard('Other');
      await ctx.makeUser('charge2', 'nurse', 'charge_nurse');
      await ctx.roster('charge2', 'charge_nurse', [other.ward.id]);
      const created = await ctx.api.post('/indents', 'nurseA', indentBody());
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/approve`, 'charge2');
      expect(res.status).toBe(403);
    });

    test('the nursing superintendent can approve', async () => {
      const created = await ctx.api.post('/indents', 'nurseA', indentBody());
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/approve`, 'supt');
      expect(res.status).toBe(200);
    });

    test('approving an indent already submitted → 409', async () => {
      const created = await ctx.api.post('/indents', 'nurseA', indentBody());
      await ctx.api.post(`/indents/${created.body.indent.id}/approve`, 'charge');
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/approve`, 'charge');
      expect(res.status).toBe(409);
    });

    test('listing shows indents awaiting approval', async () => {
      const created = await ctx.api.post('/indents', 'nurseA', indentBody());
      const res = await ctx.api.get('/indents', 'charge', { status: 'draft' });
      const row = res.body.data.find((d: any) => d.id === created.body.indent.id);
      expect(row.awaitingChargeApproval).toBe(true);
    });
  });

  describe('receiving (C14)', () => {
    beforeAll(() => setApproval(false));

    test('receive before pharmacy dispensed → 409 NOT_DISPENSED', async () => {
      const created = await ctx.api.post('/indents', 'nurseA', indentBody());
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/receive`, 'nurseA');
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('NOT_DISPENSED');
    });

    test('approved with no issue posted → still 409', async () => {
      const created = await ctx.api.post('/indents', 'nurseA', indentBody());
      await prisma.stockDocument.update({ where: { id: created.body.indent.id }, data: { status: 'approved' } });
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/receive`, 'nurseA');
      expect(res.status).toBe(409);
    });

    test('receive after dispensing adds the issued quantity to the ward store', async () => {
      const item = await makeItem();
      const created = await ctx.api.post('/indents', 'nurseA', indentBody({ lines: [{ itemId: item.id, quantity: 10 }] }));
      await dispense(created.body.indent.id, [{ itemId: item.id, qty: 8, rate: 5 }]);
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/receive`, 'nurseA');
      expect(res.status).toBe(200);
      expect(res.body.received).toEqual([{ itemId: item.id, batchNo: 'B1', qty: 8 }]);
      expect(await balance(item.id, wardStore.id)).toBe(8);
      expect((await prisma.stockDocument.findUniqueOrThrow({ where: { id: created.body.indent.id } })).status).toBe('received');
    });

    test('receiving twice → 409 ALREADY_RECEIVED and stock is not doubled', async () => {
      const item = await makeItem();
      const created = await ctx.api.post('/indents', 'nurseA', indentBody({ lines: [{ itemId: item.id, quantity: 4 }] }));
      await dispense(created.body.indent.id, [{ itemId: item.id, qty: 4 }]);
      await ctx.api.post(`/indents/${created.body.indent.id}/receive`, 'nurseA');
      const res = await ctx.api.post(`/indents/${created.body.indent.id}/receive`, 'nurseA');
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ALREADY_RECEIVED');
      expect(await balance(item.id, wardStore.id)).toBe(4);
    });

    test('two issues against one indent are both received', async () => {
      const item = await makeItem();
      const created = await ctx.api.post('/indents', 'nurseA', indentBody({ lines: [{ itemId: item.id, quantity: 10 }] }));
      await dispense(created.body.indent.id, [{ itemId: item.id, qty: 6 }], 'partially_received');
      await dispense(created.body.indent.id, [{ itemId: item.id, qty: 4, batchNo: 'B2' }], 'partially_received');
      await ctx.api.post(`/indents/${created.body.indent.id}/receive`, 'nurseA');
      expect(await balance(item.id, wardStore.id)).toBe(10);
    });

    test('unknown or malformed indent id → 404', async () => {
      expect((await ctx.api.post('/indents/00000000-0000-4000-8000-000000000002/receive', 'nurseA')).status).toBe(404);
    });

    test('mine=true lists only my indents', async () => {
      await ctx.api.post('/indents', 'nurseB', indentBody());
      const res = await ctx.api.get('/indents', 'nurseB', { mine: 'true' });
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      const docs = await prisma.stockDocument.findMany({ where: { id: { in: res.body.data.map((d: any) => d.id) } } });
      expect(docs.every((d) => d.createdBy === ctx.users.nurseB.id)).toBe(true);
    });

    test('invalid ward filter → 400', async () => {
      const res = await ctx.api.get('/indents', 'nurseA', { ward: 'not-a-uuid' });
      expect(res.status).toBe(400);
    });
  });

  describe('returns (C14)', () => {
    async function pharmacyCharge(order: { id: string }, qty: number, rate: number, status = 'unbilled') {
      return prisma.charge.create({
        data: {
          hospitalId: ctx.hospitalId,
          encounterId: ctx.encounter.id,
          patientId: ctx.encounter.patientId,
          sourceType: 'pharmacy',
          sourceId: order.id,
          serviceCode: 'AMOX',
          serviceName: 'Amoxicillin',
          serviceDate: new Date(),
          qty,
          rate,
          gross: qty * rate,
          net: qty * rate,
          patientShare: qty * rate,
          status,
        },
      });
    }
    const returnBody = (orderId: string | undefined, quantity: number) => ({
      encounterId: ctx.encounter.id,
      fromLocationId: wardStore.id,
      toLocationId: pharmacy.id,
      lines: [{ itemId: drug.id, quantity, reason: 'Stopped by doctor', ...(orderId ? { medicationOrderId: orderId } : {}) }],
    });

    test('return number from the stock_return counter', async () => {
      const res = await ctx.api.post('/returns', 'nurseA', returnBody(undefined, 1));
      expect(res.status).toBe(201);
      expect(res.body.returnDocument.docNo).toMatch(/^RET-/);
      expect(res.body.returnDocument.status).toBe('submitted');
    });

    test('full return cancels the unbilled pharmacy charge', async () => {
      const order = await ctx.makeOrder(ctx.encounter);
      const charge = await pharmacyCharge(order, 5, 10);
      const res = await ctx.api.post('/returns', 'nurseA', returnBody(order.id, 5));
      expect(res.body.returnDocument.lines[0].credit).toMatchObject({ status: 'credited', amount: 50 });
      expect((await prisma.charge.findUniqueOrThrow({ where: { id: charge.id } })).status).toBe('cancelled');
    });

    test('partial return re-posts the kept quantity', async () => {
      const order = await ctx.makeOrder(ctx.encounter);
      await pharmacyCharge(order, 5, 10);
      await ctx.api.post('/returns', 'nurseA', returnBody(order.id, 2));
      const live = await prisma.charge.findMany({ where: { sourceId: order.id, status: 'unbilled' } });
      expect(live).toHaveLength(1);
      expect(Number(live[0].qty)).toBe(3);
      expect(Number(live[0].net)).toBe(30);
    });

    test('billed charge is flagged for a refund, not changed', async () => {
      const order = await ctx.makeOrder(ctx.encounter);
      const charge = await pharmacyCharge(order, 5, 10, 'billed');
      const res = await ctx.api.post('/returns', 'nurseA', returnBody(order.id, 5));
      expect(res.body.returnDocument.lines[0].credit.status).toBe('refund_pending_billed');
      expect((await prisma.charge.findUniqueOrThrow({ where: { id: charge.id } })).status).toBe('billed');
    });

    test('return with an order of another patient → 400', async () => {
      const other = await ctx.makeEncounter();
      const order = await ctx.makeOrder(other.encounter);
      const res = await ctx.api.post('/returns', 'nurseA', returnBody(order.id, 1));
      expect(res.status).toBe(400);
    });

    test('return for a patient the nurse cannot access → 403', async () => {
      const res = await ctx.api.post('/returns', 'nurseB', returnBody(undefined, 1));
      expect(res.status).toBe(403);
    });

    test('a line without a reason → 400', async () => {
      const body = returnBody(undefined, 1);
      delete (body.lines[0] as any).reason;
      expect((await ctx.api.post('/returns', 'nurseA', body)).status).toBe(400);
    });
  });

  describe('ward consumables (C9)', () => {
    const useBody = (itemId: string, quantity: number, o: Record<string, any> = {}) => ({
      encounterId: ctx.encounter.id,
      wardLocationId: wardStore.id,
      itemId,
      quantity,
      ...o,
    });

    test('charged at the tariff price; the client rate is ignored', async () => {
      const item = await makeItem();
      await addStock(item.id, wardStore.id, 10, 3);
      await prisma.priceItem.create({
        data: { hospitalId: ctx.hospitalId, priceType: 'procedure', itemCode: item.code, name: item.name, amount: new Prisma.Decimal(25), effectiveFrom: new Date('2020-01-01'), status: 'active' },
      });
      const res = await ctx.api.post('/consumables/use', 'nurseA', useBody(item.id, 2, { rate: 0.01 }));
      expect(res.status).toBe(201);
      expect(res.body.totalAmount).toBe(50);
      const charge = await prisma.charge.findUniqueOrThrow({ where: { id: res.body.chargeId } });
      expect(charge.sourceType).toBe('consumable');
      expect(Number(charge.rate)).toBe(25);
      expect(await balance(item.id, wardStore.id)).toBe(8);
    });

    test('expired tariff row is ignored; item sale rate applies', async () => {
      const item = await makeItem({ sale_rate: 9 });
      await addStock(item.id, wardStore.id, 5);
      await prisma.priceItem.create({
        data: {
          hospitalId: ctx.hospitalId, priceType: 'procedure', itemCode: item.code, name: item.name, amount: new Prisma.Decimal(99),
          effectiveFrom: new Date('2020-01-01'), effectiveTo: new Date('2021-01-01'), status: 'active',
        },
      });
      const res = await ctx.api.post('/consumables/use', 'nurseA', useBody(item.id, 1));
      expect(res.body.lines[0].rate).toBe(9);
    });

    test('earliest-expiry batch is used first and the rest from the next batch', async () => {
      const item = await makeItem({ sale_rate: 1 });
      await prisma.stockMovement.create({ data: { hospitalId: ctx.hospitalId, itemId: item.id, locationId: wardStore.id, batchNo: 'LATE', expiryDate: new Date('2030-01-01'), qty: new Prisma.Decimal(5), movementType: 'grn' } });
      await prisma.stockMovement.create({ data: { hospitalId: ctx.hospitalId, itemId: item.id, locationId: wardStore.id, batchNo: 'SOON', expiryDate: new Date('2027-01-01'), qty: new Prisma.Decimal(2), movementType: 'grn' } });
      const res = await ctx.api.post('/consumables/use', 'nurseA', useBody(item.id, 3));
      expect(res.body.lines.map((l: any) => l.qty)).toEqual([2, 1]);
      const mv = await prisma.stockMovement.findMany({ where: { itemId: item.id, qty: { lt: 0 } }, orderBy: { id: 'asc' } });
      expect(mv.map((m) => m.batchNo)).toEqual(['SOON', 'LATE']);
    });

    test('a named batch only uses that batch', async () => {
      const item = await makeItem({ sale_rate: 1 });
      await addStock(item.id, wardStore.id, 5, undefined, 'A');
      await addStock(item.id, wardStore.id, 1, undefined, 'B');
      const res = await ctx.api.post('/consumables/use', 'nurseA', useBody(item.id, 2, { batchNo: 'B' }));
      expect(res.status).toBe(409);
      expect(res.body.available).toBe(1);
    });

    test('insufficient ward stock → 409 INSUFFICIENT_STOCK', async () => {
      const item = await makeItem({ sale_rate: 1 });
      await addStock(item.id, wardStore.id, 1);
      const res = await ctx.api.post('/consumables/use', 'nurseA', useBody(item.id, 2));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INSUFFICIENT_STOCK');
    });

    test('stock used earlier reduces what is available', async () => {
      const item = await makeItem({ sale_rate: 1 });
      await addStock(item.id, wardStore.id, 3);
      expect((await ctx.api.post('/consumables/use', 'nurseA', useBody(item.id, 2))).status).toBe(201);
      expect((await ctx.api.post('/consumables/use', 'nurseA', useBody(item.id, 2))).status).toBe(409);
    });

    test('concurrent uses cannot overdraw the store', async () => {
      const item = await makeItem({ sale_rate: 1 });
      await addStock(item.id, wardStore.id, 3);
      const results = await Promise.all([1, 2, 3].map(() => ctx.api.post('/consumables/use', 'nurseA', useBody(item.id, 2))));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(await balance(item.id, wardStore.id)).toBe(1);
    });

    test('patient the nurse cannot access → 403', async () => {
      const item = await makeItem({ sale_rate: 1 });
      await addStock(item.id, wardStore.id, 3);
      expect((await ctx.api.post('/consumables/use', 'nurseB', useBody(item.id, 1))).status).toBe(403);
    });
  });
});
