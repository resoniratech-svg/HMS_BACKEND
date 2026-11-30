import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
} from '../../helpers/hospitalTestHelper';

describe('Hospital Store & Purchase API (/api/v1/hospital/store)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let adminToken: string;
  let mainStoreLoc: any;
  let subStoreLoc: any;
  let pharmacyDept: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'store', 'purchase'],
    });

    const adminLogin = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = adminLogin.body.data.accessToken;

    // Create locations for store
    mainStoreLoc = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'store',
        code: `STR-MAIN-${uniq()}`,
        name: 'Central Medical & Surgical Store',
        attributes: { store_type: 'central' },
        status: 'active',
      },
    });

    subStoreLoc = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        locationType: 'store',
        code: `STR-OT-${uniq()}`,
        name: 'OT Floor Sub-Store',
        attributes: { store_type: 'ot_store' },
        status: 'active',
      },
    });

    pharmacyDept = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `PHARM-${uniq()}`,
        name: 'Hospital Central Pharmacy',
        deptType: 'support',
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  describe('Item Master & Supplier Master Management', () => {
    let testItemId: string;
    let testItemCode: string;
    let testSupplierId: string;
    let testSupplierCode: string;

    it('POST /store/items creates a new store item and enforces unique code', async () => {
      testItemCode = `ITM-${uniq()}`;
      const res = await request(app)
        .post(`${HOSPITAL_API}/store/items`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          itemType: 'store',
          code: testItemCode,
          name: 'Sterile Surgical Gloves 7.5',
          category: 'surgical',
          unit: 'pairs',
          pack: { unit: 'box', factor: 50 },
          hsn: '9018',
          gstPercent: 12,
          reorderLevel: 100,
          minStock: 50,
          maxStock: 500,
          batchTracked: true,
          expiryTracked: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe(testItemCode);
      expect(res.body.data.name).toBe('Sterile Surgical Gloves 7.5');
      testItemId = res.body.data.id;

      // Duplicate code check
      const dupRes = await request(app)
        .post(`${HOSPITAL_API}/store/items`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          itemType: 'store',
          code: testItemCode,
          name: 'Duplicate Item Test',
          category: 'surgical',
          unit: 'pairs',
        });

      expect(dupRes.status).toBe(409);
      expect(dupRes.body.code).toBe('DUPLICATE_ITEM_CODE');
    });

    it('GET /store/items lists items with category filter and search', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/store/items?category=surgical&search=Gloves`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.items)).toBe(true);
      expect(res.body.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.items[0].id).toBe(testItemId);
    });

    it('PATCH /store/items/:id updates item master fields', async () => {
      const res = await request(app)
        .patch(`${HOSPITAL_API}/store/items/${testItemId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Sterile Latex Surgical Gloves 7.5 (Powder-Free)',
          reorderLevel: 150,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toContain('Powder-Free');
    });

    it('GET /store/items/export downloads Excel sheet of store items', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/store/items/export`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
    });

    it('POST /store/suppliers creates a supplier in parties table', async () => {
      testSupplierCode = `SUP-${uniq()}`;
      const res = await request(app)
        .post(`${HOSPITAL_API}/store/suppliers`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: testSupplierCode,
          name: 'Apex Healthcare Distributors Pvt Ltd',
          gstin: '36AAAAA0000A1Z5',
          contact: {
            person: 'Mr. Ramesh Reddy',
            phone: '9848012345',
            email: 'orders@apexhealthcare.mock',
          },
          attributes: { payment_terms: '30_days_net', rating: 5 },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe(testSupplierCode);
      expect(res.body.data.partyType).toBe('supplier');
      testSupplierId = res.body.data.id;
    });

    it('GET /store/suppliers lists suppliers', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/store/suppliers?search=Apex`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.suppliers.length).toBeGreaterThanOrEqual(1);
      expect(res.body.suppliers[0].id).toBe(testSupplierId);
    });
  });

  describe('Store Procurement Lifecycle: Requisition -> PO -> GRN -> Inflow', () => {
    let itemId: string;
    let supplierId: string;
    let requisitionId: string;
    let poId: string;
    let grnId: string;

    beforeAll(async () => {
      const item = await prisma.item.create({
        data: {
          hospitalId: fixture.hospital.id,
          itemType: 'store',
          code: `SYR-${uniq()}`,
          name: 'Disposable Syringes 5ml with Needle',
          category: 'consumables',
          unit: 'pieces',
          gstPercent: 5,
          reorderLevel: 200,
          minStock: 100,
          status: 'active',
        },
      });
      itemId = item.id;

      const supplier = await prisma.party.create({
        data: {
          hospitalId: fixture.hospital.id,
          partyType: 'supplier',
          code: `MED-${uniq()}`,
          name: 'MedSource India Wholesale',
          contact: { email: 'supply@medsource.mock', phone: '9988776655' },
          status: 'active',
        },
      });
      supplierId = supplier.id;
    });

    it('POST /store/requisitions creates purchase requisition and transitions to submitted and approved', async () => {
      const createRes = await request(app)
        .post(`${HOSPITAL_API}/store/requisitions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          departmentId: pharmacyDept.id,
          toLocationId: mainStoreLoc.id,
          notes: 'Urgent monthly replenishment',
          lines: [{ itemId, qty: 500, remarks: 'High OPD consumption' }],
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.success).toBe(true);
      expect(createRes.body.data.docNo).toMatch(/^REQ-/);
      expect(createRes.body.data.status).toBe('draft');
      requisitionId = createRes.body.data.id;

      // Submit
      const submitRes = await request(app)
        .post(`${HOSPITAL_API}/store/requisitions/${requisitionId}/submit`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(submitRes.status).toBe(200);
      expect(submitRes.body.data.status).toBe('submitted');

      // Approve
      const approveRes = await request(app)
        .post(`${HOSPITAL_API}/store/requisitions/${requisitionId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.status).toBe('approved');
    });

    it('POST /store/purchase-orders creates PO with tax computation and prints PDF', async () => {
      const poRes = await request(app)
        .post(`${HOSPITAL_API}/store/purchase-orders`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          partyId: supplierId,
          relatedDocId: requisitionId,
          deliveryDate: '2026-10-25',
          terms: 'Standard hospital purchase order terms. Payment within 30 days of GRN.',
          lines: [
            {
              itemId,
              qty: 500,
              rate: 10, // 500 * 10 = 5000, 5% GST = 250, Total = 5250
              gstPercent: 5,
            },
          ],
        });

      expect(poRes.status).toBe(201);
      expect(poRes.body.success).toBe(true);
      expect(poRes.body.data.docNo).toMatch(/^PO-/);
      expect(poRes.body.data.totals.subtotal).toBe(5000);
      expect(poRes.body.data.totals.taxAmount).toBe(250);
      expect(poRes.body.data.totals.totalAmount).toBe(5250);
      poId = poRes.body.data.id;

      // Submit and Approve
      await request(app)
        .post(`${HOSPITAL_API}/store/purchase-orders/${poId}/submit`)
        .set('Authorization', `Bearer ${adminToken}`);
      const approved = await request(app)
        .post(`${HOSPITAL_API}/store/purchase-orders/${poId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(approved.body.data.status).toBe('approved');

      // Print PO PDF
      const pdfRes = await request(app)
        .get(`${HOSPITAL_API}/store/purchase-orders/${poId}/print`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toBe('application/pdf');
    });

    it('POST /store/grn posts Goods Received Note, creates stock movements, and updates PO to received', async () => {
      const grnRes = await request(app)
        .post(`${HOSPITAL_API}/store/grn`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          partyId: supplierId,
          toLocationId: mainStoreLoc.id,
          relatedDocId: poId,
          supplierInvoice: {
            invoiceNo: 'INV-2026-9988',
            invoiceDate: '2026-10-08',
            invoiceAmount: 5250,
          },
          lines: [
            {
              itemId,
              qty: 500,
              freeQty: 25, // 500 + 25 = 525 received into stock
              rate: 10,
              gstPercent: 5,
              batchNo: 'B-SYR-001',
              expiryDate: '2027-10-01',
            },
          ],
        });

      expect(grnRes.status).toBe(201);
      expect(grnRes.body.success).toBe(true);
      expect(grnRes.body.data.docNo).toMatch(/^GRN-/);
      expect(grnRes.body.data.status).toBe('posted');
      grnId = grnRes.body.data.id;

      // Verify PO status automatically transitioned to received
      const updatedPo = await prisma.stockDocument.findUnique({ where: { id: poId } });
      expect(updatedPo?.status).toBe('received');

      // Verify stock movements ledger has positive entries
      const movements = await prisma.stockMovement.findMany({
        where: { documentId: grnId },
      });
      expect(movements.length).toBe(1);
      expect(Number(movements[0].qty)).toBe(525);
      expect(movements[0].batchNo).toBe('B-SYR-001');

      // Print GRN PDF
      const printRes = await request(app)
        .get(`${HOSPITAL_API}/store/grn/${grnId}/print`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(printRes.status).toBe(200);
      expect(printRes.headers['content-type']).toBe('application/pdf');
    });
  });

  describe('Inventory Consumption, Transfers, Adjustments & Stock Balances', () => {
    let itemId: string;

    beforeAll(async () => {
      // Create dedicated test item and seed initial stock
      const item = await prisma.item.create({
        data: {
          hospitalId: fixture.hospital.id,
          itemType: 'store',
          code: `IVC-${uniq()}`,
          name: 'IV Cannula 20G Pink',
          category: 'consumables',
          unit: 'pieces',
          reorderLevel: 50,
          minStock: 20,
          status: 'active',
        },
      });
      itemId = item.id;

      // Initial GRN stock of 100 units at main store
      await prisma.stockMovement.create({
        data: {
          hospitalId: fixture.hospital.id,
          itemId,
          locationId: mainStoreLoc.id,
          batchNo: 'B-IV-100',
          expiryDate: new Date('2027-12-31'),
          qty: 100,
          rate: 25,
          movementType: 'grn',
        },
      });
    });

    it('POST /store/issues rejects request when requested qty exceeds available stock', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/store/issues`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fromLocationId: mainStoreLoc.id,
          departmentId: pharmacyDept.id,
          lines: [{ itemId, qty: 150 }], // Available: 100
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INSUFFICIENT_STOCK');
    });

    it('POST /store/issues succeeds with available stock and records negative movement', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/store/issues`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fromLocationId: mainStoreLoc.id,
          departmentId: pharmacyDept.id,
          lines: [{ itemId, qty: 30, batchNo: 'B-IV-100' }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.docNo).toMatch(/^ISS-/);

      // Verify stock movement
      const movements = await prisma.stockMovement.findMany({
        where: { documentId: res.body.data.id },
      });
      expect(movements.length).toBe(1);
      expect(Number(movements[0].qty)).toBe(-30);
    });

    it('POST /store/transfers moves stock between stores', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/store/transfers`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fromLocationId: mainStoreLoc.id,
          toLocationId: subStoreLoc.id,
          lines: [{ itemId, qty: 20, batchNo: 'B-IV-100' }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.docNo).toMatch(/^TRF-/);

      // Verify two movements: -20 from main, +20 to subStore
      const movements = await prisma.stockMovement.findMany({
        where: { documentId: res.body.data.id },
      });
      expect(movements.length).toBe(2);
      const outMov = movements.find((m) => m.locationId === mainStoreLoc.id);
      const inMov = movements.find((m) => m.locationId === subStoreLoc.id);
      expect(Number(outMov?.qty)).toBe(-20);
      expect(Number(inMov?.qty)).toBe(20);
    });

    it('POST /store/adjustments handles damaged or expired stock loss', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/store/adjustments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          locationId: mainStoreLoc.id,
          reason: 'Packaging damaged during warehouse rearrangement',
          lines: [{ itemId, batchNo: 'B-IV-100', adjustmentQty: -5, reason: 'Torn packaging' }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.docNo).toMatch(/^ADJ-/);

      const movements = await prisma.stockMovement.findMany({
        where: { documentId: res.body.data.id },
      });
      expect(Number(movements[0].qty)).toBe(-5);
      expect(movements[0].movementType).toBe('adjustment_out');
    });

    it('POST /store/audit reconciles physical stock count variance', async () => {
      // Main store currently has: 100 - 30 (issued) - 20 (transferred) - 5 (adjusted) = 45 units
      const res = await request(app)
        .post(`${HOSPITAL_API}/store/audit`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          locationId: mainStoreLoc.id,
          notes: 'Quarterly Physical Inventory Audit',
          lines: [
            {
              itemId,
              batchNo: 'B-IV-100',
              systemQty: 45,
              countedQty: 47, // 2 extra found
              reason: 'Unrecorded box found on top shelf',
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.docNo).toMatch(/^AUD-/);

      const movements = await prisma.stockMovement.findMany({
        where: { documentId: res.body.data.id },
      });
      expect(movements.length).toBe(1);
      expect(Number(movements[0].qty)).toBe(2);
    });

    it('GET /store/balances aggregates balances across items and locations', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/store/balances?itemId=${itemId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.balances.length).toBeGreaterThanOrEqual(1);

      // Verify Excel export of balances
      const exportRes = await request(app)
        .get(`${HOSPITAL_API}/store/balances/export`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(exportRes.status).toBe(200);
      expect(exportRes.headers['content-type']).toContain('spreadsheetml');
    });

    it('GET /store/reorder-alerts, /near-expiry, and /valuation provide analytics', async () => {
      // 1. Reorder alerts
      const alertsRes = await request(app)
        .get(`${HOSPITAL_API}/store/reorder-alerts`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(alertsRes.status).toBe(200);
      expect(alertsRes.body.success).toBe(true);
      expect(Array.isArray(alertsRes.body.data)).toBe(true);

      // 2. Near expiry (check next 365 days)
      const expiryRes = await request(app)
        .get(`${HOSPITAL_API}/store/near-expiry?days=700`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(expiryRes.status).toBe(200);
      expect(expiryRes.body.success).toBe(true);
      expect(Array.isArray(expiryRes.body.data)).toBe(true);

      // 3. Valuation
      const valRes = await request(app)
        .get(`${HOSPITAL_API}/store/valuation`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(valRes.status).toBe(200);
      expect(valRes.body.success).toBe(true);
      expect(valRes.body.data.grandTotalUnits).toBeGreaterThan(0);
      expect(valRes.body.data.grandTotalValue).toBeGreaterThan(0);
    });
  });
});
