jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import crypto from 'crypto';
import { API, app, prisma, request, loginAs, createPlan, createHospital, cleanup } from '../helpers';
import { sendTemplatedEmail } from '../helpers/mailerMock';
import { encryptSecret } from '../../src/utils/crypto';

describe('Subscription billing (spec 7)', () => {
  let token: string;
  let planId: string;
  const userIds: string[] = [];
  const hospitalIds: string[] = [];
  const planIds: string[] = [];
  let savedCompany: unknown;
  let savedGateway: unknown;

  beforeAll(async () => {
    const admin = await loginAs('super_admin');
    token = admin.token;
    userIds.push(admin.user.id);
    const plan = await createPlan({ priceMonthly: 1000, priceYearly: 10000 });
    planId = plan.id;
    planIds.push(plan.id);

    savedCompany = (await prisma.platformSetting.findUnique({ where: { key: 'company' } }))?.value ?? null;
    savedGateway = (await prisma.platformSetting.findUnique({ where: { key: 'payment_gateway' } }))?.value ?? null;
    await prisma.platformSetting.upsert({
      where: { key: 'company' },
      create: { key: 'company', value: { state: 'Telangana' } },
      update: { value: { ...(savedCompany as object ?? {}), state: 'Telangana' } },
    });
  });

  afterAll(async () => {
    const restore = async (key: string, value: unknown) => {
      if (value === null) await prisma.platformSetting.deleteMany({ where: { key } });
      else await prisma.platformSetting.update({ where: { key }, data: { value: value as object } });
    };
    await restore('company', savedCompany);
    await restore('payment_gateway', savedGateway);
    await cleanup({ hospitalIds, userIds, planIds });
    await prisma.$disconnect();
  });

  const create = (body: Record<string, unknown>) =>
    request(app).post(`${API}/invoices`).set('Authorization', `Bearer ${token}`).send(body);

  it('splits GST into CGST + SGST when the hospital is in the company state', async () => {
    const h = await createHospital(planId, { state: 'Telangana' });
    hospitalIds.push(h.id);
    const res = await create({ hospitalId: h.id, discount: 100, discountReason: 'Loyalty', gstPercent: 18 });
    expect(res.status).toBe(201);
    const inv = res.body.data;
    // amount defaults to the monthly plan price
    expect(Number(inv.amount)).toBe(1000);
    expect(Number(inv.taxableAmount)).toBe(900);
    expect(Number(inv.cgst)).toBe(81);
    expect(Number(inv.sgst)).toBe(81);
    expect(Number(inv.igst)).toBe(0);
    expect(Number(inv.total)).toBe(1062);
    expect(inv.invoiceNo).toMatch(/^INV\/\d{4}-\d{2}\/\d{4}$/);
    expect(inv.status).toBe('draft');
  });

  it('charges IGST for a hospital in another state', async () => {
    const h = await createHospital(planId, { state: 'Karnataka' });
    hospitalIds.push(h.id);
    const res = await create({ hospitalId: h.id, amount: 1000, gstPercent: 18 });
    expect(res.status).toBe(201);
    expect(Number(res.body.data.igst)).toBe(180);
    expect(Number(res.body.data.cgst)).toBe(0);
    expect(Number(res.body.data.total)).toBe(1180);
  });

  it('rejects a discount without a reason or larger than the amount', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    expect((await create({ hospitalId: h.id, amount: 1000, discount: 50 })).status).toBe(400);
    expect((await create({ hospitalId: h.id, amount: 100, discount: 500, discountReason: 'x' })).status).toBe(400);
  });

  it('"Save and issue" issues the invoice and emails it', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    (sendTemplatedEmail as jest.Mock).mockClear();
    const res = await create({ hospitalId: h.id, isDraft: false });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('issued');
    expect((sendTemplatedEmail as jest.Mock).mock.calls.some((c) => c[0] === 'INVOICE_ISSUED')).toBe(true);
  });

  it('recording payment marks the invoice paid, reactivates the hospital and extends the subscription', async () => {
    const h = await createHospital(planId, { status: 'suspended' });
    hospitalIds.push(h.id);
    const inv = (await create({ hospitalId: h.id, isDraft: false, periodFrom: '2026-10-01', periodTo: '2026-10-31' })).body.data;
    const pay = (body: Record<string, unknown>) =>
      request(app).post(`${API}/invoices/${inv.id}/payment`).set('Authorization', `Bearer ${token}`).send(body);

    // Amount must equal the total; reference required except cash
    expect((await pay({ paymentDate: '2026-10-01', amount: 1, mode: 'upi', referenceNo: 'UTR1' })).status).toBe(400);
    expect((await pay({ paymentDate: '2026-10-01', amount: Number(inv.total), mode: 'upi' })).status).toBe(400);

    (sendTemplatedEmail as jest.Mock).mockClear();
    const ok = await pay({ paymentDate: '2026-10-01', amount: Number(inv.total), mode: 'upi', referenceNo: 'UTR123' });
    expect(ok.status).toBe(200);

    const after = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(after.status).toBe('paid');
    const hosp = await prisma.hospital.findUniqueOrThrow({ where: { id: h.id } });
    expect(hosp.status).toBe('active');
    expect(hosp.subscriptionEndsAt?.toISOString().slice(0, 10)).toBe('2026-10-31');
    expect((sendTemplatedEmail as jest.Mock).mock.calls.some((c) => c[0] === 'PAYMENT_RECEIPT')).toBe(true);

    // Paid invoices cannot be edited or cancelled
    const edit = await request(app).patch(`${API}/invoices/${inv.id}`).set('Authorization', `Bearer ${token}`).send({ notes: 'x' });
    expect(edit.status).toBe(422);
    const cancel = await request(app).post(`${API}/invoices/${inv.id}/cancel`).set('Authorization', `Bearer ${token}`).send({ reason: 'x' });
    expect(cancel.status).toBe(422);
  });

  describe('payment gateway webhook', () => {
    const secret = 'whsec_test_123';

    beforeAll(async () => {
      await prisma.platformSetting.upsert({
        where: { key: 'payment_gateway' },
        create: { key: 'payment_gateway', value: { enabled: true, webhook_secret: encryptSecret(secret) } },
        update: { value: { enabled: true, webhook_secret: encryptSecret(secret) } },
      });
    });

    it('rejects a bad signature without changing anything', async () => {
      const res = await request(app).post(`${API}/payments/webhook`)
        .set('Content-Type', 'application/json').set('X-Razorpay-Signature', 'deadbeef')
        .send(JSON.stringify({ event: 'payment.captured', payload: {} }));
      expect(res.status).toBe(401);
    });

    it('marks the invoice paid when the signature is valid', async () => {
      const h = await createHospital(planId, { status: 'grace' });
      hospitalIds.push(h.id);
      const inv = (await create({ hospitalId: h.id, isDraft: false })).body.data;
      await prisma.invoice.update({ where: { id: inv.id }, data: { gatewayOrderId: `order_${inv.id.slice(0, 8)}` } });

      // Exact bytes are signed, including spacing
      const raw = JSON.stringify({
        event: 'order.paid',
        payload: { order: { entity: { id: `order_${inv.id.slice(0, 8)}` } }, payment: { entity: { id: 'pay_1' } } },
      }, null, 2);
      const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
      const res = await request(app).post(`${API}/payments/webhook`)
        .set('Content-Type', 'application/json').set('X-Razorpay-Signature', sig).send(raw);
      expect(res.status).toBe(200);

      const after = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } });
      expect(after.status).toBe('paid');
      expect(after.paymentMode).toBe('gateway');
      expect((await prisma.hospital.findUniqueOrThrow({ where: { id: h.id } })).status).toBe('active');
    });
  });
});

describe('Billing rules (spec 7) — renewals and emailing', () => {
  // Renewals run over the whole database; drafts made for other hospitals are removed afterwards
  const generatedInvoiceIds: string[] = [];
  let token: string;
  let planId: string;
  const hospitalIds: string[] = [];
  const userIds: string[] = [];

  beforeAll(async () => {
    const admin = await loginAs('super_admin');
    token = admin.token;
    userIds.push(admin.user.id);
    planId = (await createPlan()).id;
  });
  afterAll(async () => {
    await prisma.invoice.deleteMany({ where: { id: { in: generatedInvoiceIds }, status: 'draft' } });
    await cleanup({ hospitalIds, userIds, planIds: [planId] });
  });

  it('generates renewals for active, grace and ending trials once, following on from the current period', async () => {
    const { todayIst, addDays } = await import('../../src/utils/dates');
    const today = todayIst();
    const active = await createHospital(planId, { status: 'active' });
    const grace = await createHospital(planId, { status: 'grace' });
    const trial = await createHospital(planId, { status: 'trial', trialEndsAt: addDays(today, 5) });
    hospitalIds.push(active.id, grace.id, trial.id);
    await prisma.hospital.updateMany({ where: { id: { in: [active.id, grace.id] } }, data: { subscriptionEndsAt: addDays(today, 10) } });

    const gen = async () => {
      const res = await request(app).post(`${API}/invoices/generate-renewals`).set('Authorization', `Bearer ${token}`).send({ daysAhead: 30 });
      generatedInvoiceIds.push(...((res.body.data?.invoiceIds ?? []) as string[]));
      return res;
    };
    expect((await gen()).status).toBe(200);
    const ours = await prisma.invoice.findMany({ where: { hospitalId: { in: [active.id, grace.id, trial.id] } } });
    expect(ours).toHaveLength(3);
    const activeInv = ours.find((i) => i.hospitalId === active.id)!;
    expect(activeInv.periodFrom.toISOString().slice(0, 10)).toBe(addDays(today, 11).toISOString().slice(0, 10));
    expect(activeInv.status).toBe('draft');

    await gen();
    expect(await prisma.invoice.count({ where: { hospitalId: { in: [active.id, grace.id, trial.id] } } })).toBe(3);
  });

  it('only issued, overdue or paid invoices can be emailed; the PDF downloads', async () => {
    const h = await createHospital(planId);
    hospitalIds.push(h.id);
    const draft = (await request(app).post(`${API}/invoices`).set('Authorization', `Bearer ${token}`).send({ hospitalId: h.id })).body.data;
    const res = await request(app).post(`${API}/invoices/${draft.id}/email`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(409);
    const pdf = await request(app).get(`${API}/invoices/${draft.id}/pdf`).set('Authorization', `Bearer ${token}`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('pdf');
  });
});
