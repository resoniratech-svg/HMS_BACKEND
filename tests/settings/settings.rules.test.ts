jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import jwt from 'jsonwebtoken';
import { API, app, prisma, request, loginAs, createUser, login, cleanup } from '../helpers';
import { encryptSecret, decryptSecret } from '../../src/utils/crypto';

describe('Settings and integrations (spec 11)', () => {
  let token: string;
  const userIds: string[] = [];
  let saved: Array<{ key: string; value: unknown }>;
  const realFetch = global.fetch;

  beforeAll(async () => {
    saved = (await prisma.platformSetting.findMany()).map((s) => ({ key: s.key, value: s.value }));
    const a = await loginAs('super_admin');
    token = a.token;
    userIds.push(a.user.id);
  });
  afterAll(async () => {
    global.fetch = realFetch;
    for (const s of saved) await prisma.platformSetting.update({ where: { key: s.key }, data: { value: s.value as object } });
    await cleanup({ userIds });
    await prisma.$disconnect();
  });

  const put = (key: string, body: Record<string, unknown>) =>
    request(app).put(`${API}/settings/${key}`).set('Authorization', `Bearer ${token}`).send(body);

  it('validates each card: bad values and unknown fields are refused', async () => {
    expect((await put('billing', { gst_percent: 'abc' })).status).toBe(400);
    expect((await put('billing', { invoice_prefix: 'inv' })).status).toBe(400);
    expect((await put('smtp', { port: 25 })).status).toBe(400);
    expect((await put('payment_gateway', { mode: 'sandbox' })).status).toBe(400);
    expect((await put('company', { gstin: 'NOTAGSTIN' })).status).toBe(400);
    expect((await put('platform', { surprise: true })).status).toBe(400);
    const ok = await put('billing', { gst_percent: 12, reminder_days_before_due: [5, 2] });
    expect(ok.status).toBe(200);
    expect(ok.body.data.value).toMatchObject({ gst_percent: 12, reminder_days_before_due: [5, 2] });
  });

  it('keeps a secret sent back masked and encrypts a new one; never returns plain text', async () => {
    await put('payment_gateway', { key_secret: 'first_secret' });
    const masked = await put('payment_gateway', { key_secret: '••••••••', key_id: 'rzp_test_abc' });
    expect(masked.body.data.value.key_secret).toBe('••••••••');
    const row = await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'payment_gateway' } });
    expect(decryptSecret(String((row.value as Record<string, unknown>).key_secret))).toBe('first_secret');
    const all = await request(app).get(`${API}/settings`).set('Authorization', `Bearer ${token}`);
    expect(JSON.stringify(all.body)).not.toContain('first_secret');
  });

  it('changing SMTP connection details requires a new test', async () => {
    await prisma.platformSetting.update({
      where: { key: 'smtp' },
      data: { value: { host: 'smtp.x.com', port: 587, user: 'u', password: encryptSecret('p'), from_email: 'a@x.com', enabled: true, last_tested: '2026-01-01' } },
    });
    await put('smtp', { from_name: 'Renamed' });
    expect(((await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'smtp' } })).value as Record<string, unknown>).last_tested).toBeTruthy();
    await put('smtp', { host: 'smtp.other.com' });
    expect(((await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'smtp' } })).value as Record<string, unknown>).last_tested).toBeUndefined();
  });

  it('Razorpay test calls the API and reports a rejected key', async () => {
    await put('payment_gateway', { key_id: 'rzp_test_abc', key_secret: 'sec', mode: 'test' });
    const fetchMock = jest.fn().mockResolvedValue(new Response('{"error":{}}', { status: 401 }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const bad = await request(app).post(`${API}/settings/payment_gateway/test`).set('Authorization', `Bearer ${token}`);
    expect(bad.body.data).toMatchObject({ success: false });
    expect(String(fetchMock.mock.calls[0][0])).toContain('api.razorpay.com');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Basic ${Buffer.from('rzp_test_abc:sec').toString('base64')}`);

    global.fetch = jest.fn().mockResolvedValue(new Response('{"items":[]}', { status: 200 })) as unknown as typeof fetch;
    const good = await request(app).post(`${API}/settings/payment_gateway/test`).set('Authorization', `Bearer ${token}`);
    expect(good.body.data).toMatchObject({ success: true });

    await put('payment_gateway', { mode: 'live' });
    const mismatch = await request(app).post(`${API}/settings/payment_gateway/test`).set('Authorization', `Bearer ${token}`);
    expect(mismatch.body.data.error).toContain('test key');
  });

  it('uploads a company logo and rejects a PDF pretending to be an image', async () => {
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const ok = await request(app).post(`${API}/settings/company/logo`).set('Authorization', `Bearer ${token}`)
      .attach('logo', png, { filename: 'logo.png', contentType: 'image/png' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.logoUrl).toMatch(/^\/uploads\/logos\/.+\.png$/);
    const bad = await request(app).post(`${API}/settings/company/logo`).set('Authorization', `Bearer ${token}`)
      .attach('logo', png, { filename: 'logo.pdf', contentType: 'image/png' });
    expect(bad.status).toBe(400);
  });

  it('security card: password rules and token lifetime are applied', async () => {
    await put('security', { password_min_length: 12, access_token_ttl_minutes: 30 });
    const u = await createUser('support_engineer');
    userIds.push(u.id);
    const { token: t, body } = await login(u.email);
    const decoded = jwt.decode(t) as { iat: number; exp: number };
    expect(decoded.exp - decoded.iat).toBe(30 * 60);
    expect(body.success).toBe(true);
    const short = await request(app).post(`${API}/auth/change-password`).set('Authorization', `Bearer ${t}`)
      .send({ currentPassword: 'ValidPass@1', newPassword: 'Short#123a', confirmPassword: 'Short#123a' });
    expect(short.status).toBe(400);
    expect(short.body.message).toContain('12');
  });
});
