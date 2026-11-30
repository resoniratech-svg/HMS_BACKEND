jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import ExcelJS from 'exceljs';
import { API, app, prisma, request, loginAs, createPlan, createHospital, cleanup } from '../helpers';
import { sendTemplatedEmail } from '../helpers/mailerMock';
import { parseExcelBuffer } from '../../src/utils/excel';

async function xlsx(rows: Array<Array<string | number>>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('Support (spec 10)', () => {
  let token: string;
  let hospitalId: string;
  let planId: string;
  let adminToken: string;
  const userIds: string[] = [];

  beforeAll(async () => {
    const eng = await loginAs('support_engineer');
    token = eng.token;
    userIds.push(eng.user.id);
    planId = (await createPlan()).id;
    hospitalId = (await createHospital(planId)).id;
    const admin = await loginAs('hospital_admin', { hospitalId });
    adminToken = admin.token;
    userIds.push(admin.user.id);
  });

  afterAll(async () => {
    await cleanup({ hospitalIds: [hospitalId], userIds, planIds: [planId] });
    await prisma.$disconnect();
  });

  it('ticket lifecycle with SLA, replies, status emails and support access', async () => {
    const created = await request(app).post(`${API}/tickets`).set('Authorization', `Bearer ${token}`)
      .field('hospitalId', hospitalId).field('subject', 'Cannot log in').field('description', 'Admin locked out')
      .field('category', 'login').field('priority', 'high');
    expect(created.status).toBe(201);
    const t = created.body.data;
    expect(t.ticketNo).toMatch(/^TKT\d{6}$/);
    const slaHours = (new Date(t.slaDueAt).getTime() - new Date(t.createdAt).getTime()) / 3600000;
    expect(Math.round(slaHours)).toBe(8);

    (sendTemplatedEmail as jest.Mock).mockClear();
    await request(app).post(`${API}/tickets/${t.id}/messages`).set('Authorization', `Bearer ${token}`).send({ kind: 'internal', text: 'note' });
    expect((sendTemplatedEmail as jest.Mock).mock.calls).toHaveLength(0);
    await request(app).post(`${API}/tickets/${t.id}/messages`).set('Authorization', `Bearer ${token}`).send({ kind: 'reply', text: 'Looking' });
    await request(app).patch(`${API}/tickets/${t.id}`).set('Authorization', `Bearer ${token}`).send({ status: 'in_progress' });
    expect((sendTemplatedEmail as jest.Mock).mock.calls.filter((c) => c[0] === 'TICKET_UPDATE')).toHaveLength(2);

    // Support access: request → hospital approves → window open → revoke
    const reqAccess = await request(app).post(`${API}/tickets/${t.id}/access-request`).set('Authorization', `Bearer ${token}`).send({ reason: 'Check config', hours: 2 });
    expect(reqAccess.status).toBe(200);
    const again = await request(app).post(`${API}/tickets/${t.id}/access-request`).set('Authorization', `Bearer ${token}`).send({ reason: 'x', hours: 1 });
    expect(again.status).toBe(409);

    const decide = await request(app).post(`/api/v1/hospital/support-access/${t.id}/decision`).set('Authorization', `Bearer ${adminToken}`).send({ decision: 'approve' });
    expect(decide.status).toBe(200);
    const approved = await prisma.supportTicket.findUniqueOrThrow({ where: { id: t.id } });
    expect(approved.accessStatus).toBe('approved');
    expect(Math.round((approved.accessExpiresAt!.getTime() - approved.accessDecidedAt!.getTime()) / 3600000)).toBe(2);

    // Only hospital admins of that hospital can decide
    const wrong = await request(app).post(`/api/v1/hospital/support-access/${t.id}/decision`).set('Authorization', `Bearer ${token}`).send({ decision: 'approve' });
    expect(wrong.status).toBe(403);

    const revoke = await request(app).post(`${API}/tickets/${t.id}/access-revoke`).set('Authorization', `Bearer ${token}`);
    expect(revoke.status).toBe(200);
    expect((await prisma.supportTicket.findUniqueOrThrow({ where: { id: t.id } })).accessStatus).toBe('revoked');
  });

  it('data import: validate, report errors, confirm, complete', async () => {
    const file = await xlsx([
      ['Name', 'Gender', 'DOB', 'Phone', 'Email', 'Address'],
      ['Ravi Kumar', 'Male', '1990-01-01', '9876543210', 'ravi@example.com', 'Hyd'],
      ['Sita Devi', 'Female', '1985-05-05', '9876543211', '', ''],
      ['No Phone', 'Male', '', '', '', ''],                     // missing phone
      ['Ravi Kumar', 'Male', '1990-01-01', '9876543210', '', ''], // duplicate of row 2
      ['Bad Mail', 'Other', '', '9876543212', 'not-an-email', ''],
    ]);
    const up = await request(app).post(`${API}/imports`).set('Authorization', `Bearer ${token}`)
      .field('hospitalId', hospitalId).field('importType', 'patients')
      .attach('file', file, { filename: 'patients.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(up.status).toBe(201);
    expect(up.body.data).toMatchObject({ totalRows: 5, validRows: 2, failedRows: 3 });
    const id = up.body.data.importId as string;

    const errors = await request(app).get(`${API}/imports/${id}/errors`).set('Authorization', `Bearer ${token}`).buffer(true)
      .parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); });
    const errorRows = await parseExcelBuffer(errors.body as Buffer);
    expect(errorRows).toHaveLength(3);
    expect(errorRows.map((r) => r.row)).toEqual([4, 5, 6]);

    const confirm = await request(app).post(`${API}/imports/${id}/confirm`).set('Authorization', `Bearer ${token}`);
    expect(confirm.status).toBe(200);
    const twice = await request(app).post(`${API}/imports/${id}/confirm`).set('Authorization', `Bearer ${token}`);
    expect(twice.status).toBe(409);

    for (let i = 0; i < 50; i++) {
      const imp = await prisma.dataImport.findUniqueOrThrow({ where: { id } });
      if (imp.status === 'completed') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const done = await prisma.dataImport.findUniqueOrThrow({ where: { id } });
    expect(done.status).toBe('completed');
    expect(done.importedRows).toBe(2);
  });

  it('cancels an import that has not started', async () => {
    const file = await xlsx([['Price Type', 'Item Code', 'Tariff', 'Amount'], ['opd_service', 'S1', 'cash', 500]]);
    const up = await request(app).post(`${API}/imports`).set('Authorization', `Bearer ${token}`)
      .field('hospitalId', hospitalId).field('importType', 'price_list')
      .attach('file', file, { filename: 'prices.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(up.status).toBe(201);
    expect(up.body.data.validRows).toBe(1);
    const res = await request(app).post(`${API}/imports/${up.body.data.importId}/cancel`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const confirm = await request(app).post(`${API}/imports/${up.body.data.importId}/confirm`).set('Authorization', `Bearer ${token}`);
    expect(confirm.status).toBe(409);
  });
});
