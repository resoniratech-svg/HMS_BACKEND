jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import ExcelJS from 'exceljs';
import { API, app, prisma, request, loginAs, cleanup, uniq } from '../helpers';

describe('Global masters import (spec 8.2)', () => {
  let token: string;
  let userId: string;
  const codes: string[] = [];

  beforeAll(async () => {
    const admin = await loginAs('super_admin');
    token = admin.token;
    userId = admin.user.id;
  });

  afterAll(async () => {
    await prisma.masterItem.deleteMany({ where: { masterType: 'speciality', code: { in: codes } } });
    await cleanup({ userIds: [userId] });
    await prisma.$disconnect();
  });

  it('only imports rows the server validated, and rejects duplicate codes in the file', async () => {
    const a = `SP${uniq()}`;
    const b = `SP${uniq()}`;
    codes.push(a, b);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('speciality');
    ws.addRow(['Code', 'Name', 'Description']);
    ws.addRow([a, 'Cardiology', 'Heart']);
    ws.addRow([b, 'Neurology', 'Brain']);
    ws.addRow([a, 'Duplicate', '']);
    const file = Buffer.from(await wb.xlsx.writeBuffer());

    const v = await request(app).post(`${API}/masters/speciality/import`).set('Authorization', `Bearer ${token}`)
      .attach('file', file, { filename: 'sp.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(v.status).toBe(200);
    expect(v.body.data).toMatchObject({ validRows: 2, failedRows: 1 });

    // Rows sent by the client are ignored
    const forged = await request(app).post(`${API}/masters/speciality/import/confirm`).set('Authorization', `Bearer ${token}`)
      .send({ rows: [{ code: 'FORGED', name: 'Forged' }] });
    expect(forged.status).toBe(400);

    const ok = await request(app).post(`${API}/masters/speciality/import/confirm`).set('Authorization', `Bearer ${token}`)
      .send({ cacheKey: v.body.data.cacheKey });
    expect(ok.status).toBe(200);
    expect(await prisma.masterItem.count({ where: { masterType: 'speciality', code: { in: [a, b] } } })).toBe(2);

    // A key can be used once
    const again = await request(app).post(`${API}/masters/speciality/import/confirm`).set('Authorization', `Bearer ${token}`)
      .send({ cacheKey: v.body.data.cacheKey });
    expect(again.status).toBe(400);
  });
});

describe('Global masters rules (spec 8)', () => {
  let token: string;
  let userId: string;
  const ids: string[] = [];

  beforeAll(async () => {
    const a = await loginAs('super_admin');
    token = a.token;
    userId = a.user.id;
  });
  afterAll(async () => {
    await prisma.masterItem.deleteMany({ where: { id: { in: ids } } });
    await prisma.masterItem.deleteMany({ where: { code: { startsWith: 'DRG' }, createdBy: userId } });
    await cleanup({ userIds: [userId] });
  });

  it('imports drugs using the template headers, including brand names and GST %', async () => {
    const tpl = await request(app).get(`${API}/masters/drug/template`).set('Authorization', `Bearer ${token}`).buffer(true)
      .parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    const headers = Object.keys((await (await import('../../src/utils/excel')).parseExcelBuffer(Buffer.concat([tpl.body as Buffer]))).at(0) ?? {});
    expect(headers).toEqual([]); // template has headers only

    const code = `DRG${uniq()}`;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('drug');
    ws.addRow(['Code', 'Name (Generic)', 'Brand Names', 'Strength', 'Dosage Form', 'Route', 'Schedule', 'HSN Code', 'GST %']);
    ws.addRow([code, 'Paracetamol', 'Crocin, Dolo', '500 mg', 'tab', 'Oral', 'otc', '3004', 12]); // dosage form = master code (section 6)
    const file = Buffer.from(await wb.xlsx.writeBuffer());

    const v = await request(app).post(`${API}/masters/drug/import`).set('Authorization', `Bearer ${token}`)
      .attach('file', file, { filename: 'drugs.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(v.body.data).toMatchObject({ validRows: 1, failedRows: 0 });
    await request(app).post(`${API}/masters/drug/import/confirm`).set('Authorization', `Bearer ${token}`).send({ cacheKey: v.body.data.cacheKey });

    const item = await prisma.masterItem.findFirstOrThrow({ where: { masterType: 'drug', code } });
    ids.push(item.id);
    expect(item.name).toBe('Paracetamol');
    expect(item.data).toMatchObject({ brand_names: ['Crocin', 'Dolo'], schedule: 'OTC', gst_percent: 12, hsn_code: '3004', dosage_form: 'TAB' });

    // Type-specific filter (spec 8.2)
    const otc = await request(app).get(`${API}/masters/drug?schedule=OTC&search=${code}`).set('Authorization', `Bearer ${token}`);
    expect(otc.body.data.total).toBe(1);
    const h = await request(app).get(`${API}/masters/drug?schedule=H&search=${code}`).set('Authorization', `Bearer ${token}`);
    expect(h.body.data.total).toBe(0);
  });

  it('keeps only known fields, and editing to an existing code is a 409', async () => {
    const a = await request(app).post(`${API}/masters/radiology`).set('Authorization', `Bearer ${token}`)
      .send({ code: `RAD${uniq()}`, name: 'Chest X-ray', data: { modality: 'X-ray', junk: 'x' } });
    const b = await request(app).post(`${API}/masters/radiology`).set('Authorization', `Bearer ${token}`)
      .send({ code: `RAD${uniq()}`, name: 'CT Head', data: { modality: 'CT' } });
    expect(a.status).toBe(201);
    ids.push(a.body.data.id, b.body.data.id);
    expect(a.body.data.data).toEqual({ modality: 'X-ray' });

    const clash = await request(app).patch(`${API}/masters/radiology/${b.body.data.id}`).set('Authorization', `Bearer ${token}`).send({ code: a.body.data.code });
    expect(clash.status).toBe(409);
    const bad = await request(app).patch(`${API}/masters/radiology/${b.body.data.id}`).set('Authorization', `Bearer ${token}`).send({ data: { modality: 'PET' } });
    expect(bad.status).toBe(400);
  });
});
