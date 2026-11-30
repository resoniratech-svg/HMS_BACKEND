jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { API, app, prisma, request, loginAs, cleanup, uniq } from '../helpers';
import { sendMail } from '../helpers/mailerMock';
import { renderTemplate } from '../../src/utils/templateRenderer';

describe('Templates (spec 9)', () => {
  let token: string;
  let user: { id: string; email: string };
  const codes: string[] = [];

  beforeAll(async () => {
    const a = await loginAs('super_admin');
    token = a.token;
    user = a.user;
  });
  afterAll(async () => {
    await prisma.template.deleteMany({ where: { code: { in: codes } } });
    await prisma.template.deleteMany({ where: { code: { startsWith: 'T_' }, isSystem: false, createdBy: user.id } });
    await cleanup({ userIds: [user.id] });
    await prisma.$disconnect();
  });

  const create = (body: Record<string, unknown>) => {
    if (typeof body.code === 'string') codes.push(body.code.toUpperCase());
    return request(app).post(`${API}/templates`).set('Authorization', `Bearer ${token}`).send(body);
  };

  it('validates variables against the body and derives them when left out', async () => {
    const code = `T_${uniq().toUpperCase()}`;
    const bad = await create({ type: 'email', code, name: 'X', subject: 'Hi {{name}}', body: '<p>{{name}} {{city}}</p>', variables: ['name'] });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toContain('city');

    const ok = await create({ type: 'email', code, name: 'X', subject: 'Hi {{name}}', body: '<p>{{name}} {{city}}</p>' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.variables.sort()).toEqual(['city', 'name']);
  });

  it('enforces per-type rules: SMS needs a DLT ID, role must be JSON, subject only on email', async () => {
    expect((await create({ type: 'sms', code: `T_${uniq().toUpperCase()}`, name: 'S', body: 'Hi {{name}}' })).status).toBe(400);
    expect((await create({ type: 'sms', code: `T_${uniq().toUpperCase()}`, name: 'S', body: 'Hi {{name}}', dltTemplateId: '1107161234567890' })).status).toBe(201);
    expect((await create({ type: 'role', code: `T_${uniq().toUpperCase()}`, name: 'R', body: 'not json' })).status).toBe(400);
    expect((await create({ type: 'role', code: `T_${uniq().toUpperCase()}`, name: 'R', body: '{"billing":"full"}' })).status).toBe(400);
    const roleBody = { roleCode: 'custom_role', parentRoleCode: null, requiredModules: ['billing'], permissions: { billing: ['view', 'print'] }, shiftBased: false, handoverRequired: false };
    expect((await create({ type: 'role', code: `T_${uniq().toUpperCase()}`, name: 'R', body: JSON.stringify(roleBody) })).status).toBe(201);
    // Section 2: only view, create, edit, approve, deactivate, export, print
    expect((await create({ type: 'role', code: `T_${uniq().toUpperCase()}`, name: 'R', body: JSON.stringify({ ...roleBody, permissions: { billing: ['full'] } }) })).status).toBe(400);
    expect((await create({ type: 'print', code: `T_${uniq().toUpperCase()}`, name: 'P', subject: 'x', body: '<p>x</p>' })).status).toBe(400);
  });

  it('escapes values in HTML so ticket text cannot inject markup', () => {
    expect(renderTemplate('<p>{{message}}</p>', { message: '<img src=x onerror=alert(1)>' }, { escape: true }))
      .toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>');
    expect(renderTemplate('Hi {{name}}', { name: 'A & B' })).toBe('Hi A & B');
  });

  it('preview fills sample values for custom templates; test send goes to the logged-in user', async () => {
    const code = `T_${uniq().toUpperCase()}`;
    const t = (await create({ type: 'email', code, name: 'X', subject: 'Order {{order_no}}', body: '<p>{{order_no}}</p>' })).body.data;
    const preview = await request(app).post(`${API}/templates/${t.id}/preview`).set('Authorization', `Bearer ${token}`).send({});
    expect(preview.body.data.body).toBe('<p>[order_no]</p>');

    (sendMail as jest.Mock).mockClear();
    const test = await request(app).post(`${API}/templates/${t.id}/test`).set('Authorization', `Bearer ${token}`).send({ email: 'someone@else.com' });
    expect(test.status).toBe(200);
    expect((sendMail as jest.Mock).mock.calls[0][0].to).toBe(user.email);

    (sendMail as jest.Mock).mockResolvedValueOnce(false);
    const failed = await request(app).post(`${API}/templates/${t.id}/test`).set('Authorization', `Bearer ${token}`);
    expect(failed.status).toBe(502);
  });

  it('system templates: editable, not deactivatable, limited to their own variables', async () => {
    const sys = await prisma.template.findFirstOrThrow({ where: { code: 'TRIAL_ENDING', hospitalId: null } });
    const off = await request(app).patch(`${API}/templates/${sys.id}/status`).set('Authorization', `Bearer ${token}`).send({ status: 'inactive' });
    expect(off.status).toBe(422);
    const extra = await request(app).patch(`${API}/templates/${sys.id}`).set('Authorization', `Bearer ${token}`).send({ body: '<p>{{hospital_name}} {{unknown}}</p>' });
    expect(extra.status).toBe(400);
    const edit = await request(app).patch(`${API}/templates/${sys.id}`).set('Authorization', `Bearer ${token}`).send({ body: sys.body });
    expect(edit.status).toBe(200);
  });

  it('duplicates with a unique code each time', async () => {
    const code = `T_${uniq().toUpperCase()}`;
    const t = (await create({ type: 'email', code, name: 'N'.repeat(120), subject: 's', body: 'b' })).body.data;
    const d1 = await request(app).post(`${API}/templates/${t.id}/duplicate`).set('Authorization', `Bearer ${token}`);
    const d2 = await request(app).post(`${API}/templates/${t.id}/duplicate`).set('Authorization', `Bearer ${token}`);
    expect(d1.status).toBe(201);
    expect(d2.status).toBe(201);
    codes.push(d1.body.data.code, d2.body.data.code);
    expect(d1.body.data.code).not.toBe(d2.body.data.code);
    expect(d1.body.data.name.length).toBeLessThanOrEqual(120);
  });
});
