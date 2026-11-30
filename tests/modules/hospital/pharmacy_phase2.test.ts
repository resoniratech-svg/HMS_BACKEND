import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as stockService from '../../../src/modules/hospital/pharmacy/stock/stock.service';
import * as purchaseService from '../../../src/modules/hospital/pharmacy/purchase/purchase.service';

describe('Phase 2 - Stock & Purchase/GRN', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let testHospitalId: string;
  let mainStoreId: string;
  let subStoreId: string;
  let supplierPartyId: string;
  let drugPcm: any;
  let drugAmox: any;
  let drugDiaz: any;
  let actorUserId: string;

  beforeAll(async () => {
    // 1. Create hospital fixture
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store'],
    });
    testHospitalId = fixture.hospital.id;
    actorUserId = fixture.adminUser.id;

    // 2. Create stores
    const mainStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-MAIN-${uniq()}`,
        name: 'Main Pharmacy Store',
        attributes: { store_type: 'main_pharmacy' },
        status: 'active',
      },
    });
    mainStoreId = mainStore.id;

    const subStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-COUNTER-${uniq()}`,
        name: 'OPD Pharmacy Counter Store',
        attributes: { store_type: 'counter', counter_kind: 'pharmacy' },
        status: 'active',
      },
    });
    subStoreId = subStore.id;

    // 3. Create supplier party
    const supplier = await prisma.party.create({
      data: {
        hospitalId: testHospitalId,
        partyType: 'supplier',
        name: `Acme Pharma Distributors ${uniq()}`,
        code: `SUP-${uniq()}`,
        status: 'active',
        contact: { phone: '9876543210' },
      },
    });
    supplierPartyId = supplier.id;

    // 4. Create drugs
    drugPcm = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-PCM-${uniq()}`,
        name: 'Paracetamol 650mg (Dolo 650)',
        category: 'Pharmaceuticals',
        unit: 'tablet',
        reorderLevel: 50,
        attributes: {
          brand: 'Dolo 650',
          generic: 'Paracetamol',
          composition: 'Paracetamol 650mg',
          manufacturer: 'Micro Labs',
          strength: '650mg',
          dosage_form: 'tablet',
          schedule: 'OTC',
          otc_allowed: true,
          barcode: '8901234567890',
        },
        status: 'active',
      },
    });

    drugAmox = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-AMX-${uniq()}`,
        name: 'Amoxicillin 500mg (Novamox)',
        category: 'Pharmaceuticals',
        unit: 'capsule',
        reorderLevel: 30,
        attributes: {
          brand: 'Novamox 500',
          generic: 'Amoxicillin',
          composition: 'Amoxicillin 500mg',
          manufacturer: 'Cipla',
          strength: '500mg',
          dosage_form: 'capsule',
          schedule: 'H',
          otc_allowed: false,
        },
        status: 'active',
      },
    });

    drugDiaz = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-DIAZ-${uniq()}`,
        name: 'Diazepam 5mg (Valium)',
        category: 'Pharmaceuticals',
        unit: 'tablet',
        reorderLevel: 20,
        attributes: {
          brand: 'Valium 5',
          generic: 'Diazepam',
          composition: 'Diazepam 5mg',
          manufacturer: 'Abbott',
          strength: '5mg',
          dosage_form: 'tablet',
          schedule: 'H1',
          controlled: true,
          otc_allowed: false,
        },
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.stockDocument.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.item.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.party.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.location.deleteMany({ where: { hospitalId: testHospitalId } });
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  describe('Purchase Requests (PART T4.3)', () => {
    let prDocId: string;

    it('creates a purchase request with items', async () => {
      const pr = await purchaseService.createPurchaseRequest(
        testHospitalId,
        {
          lines: [
            { itemId: drugPcm.id, qty: 200, reason: 'Seasonal stock' },
            { itemId: drugAmox.id, qty: 100 },
          ],
          notes: 'Monthly replenishing',
        },
        actorUserId
      );

      expect(pr).toBeDefined();
      expect(pr.docType).toBe('purchase_request');
      expect(pr.status).toBe('submitted');
      expect(Array.isArray(pr.lines)).toBe(true);
      expect((pr.lines as any[]).length).toBe(2);
      prDocId = pr.id;
    });

    it('lists purchase requests with filters', async () => {
      const list = await purchaseService.listPurchaseRequests(testHospitalId, 'submitted');

      expect(list.length).toBeGreaterThanOrEqual(1);
      const found = list.find((p) => p.id === prDocId);
      expect(found).toBeDefined();
    });
  });

  describe('Goods Receipt Note (GRN) (PART T4.4)', () => {
    let grnDocId: string;

    it('rejects GRN with past expiry date (409 CONFLICT)', async () => {
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 10);

      await expect(
        purchaseService.postGrn(
          testHospitalId,
          {
            partyId: supplierPartyId,
            toLocationId: mainStoreId,
            supplierInvoice: {
              invoiceNo: `INV-${uniq()}`,
              invoiceDate: '2026-11-01',
            },
            lines: [
              {
                itemId: drugPcm.id,
                batchNo: `BATCH-EXP-${uniq()}`,
                mfgDate: '2025-01-01',
                expiryDate: pastDate.toISOString().slice(0, 10),
                qty: 50,
                purchaseRate: 2.0,
                mrp: 3.5,
                hsn: '3004',
                gstPercent: 12,
              },
            ],
          },
          actorUserId
        )
      ).rejects.toThrow(/already expired/i);
    });

    it('posts GRN successfully with shelf life & mrp checks and stock_movement creation', async () => {
      const futureExpiry = new Date();
      futureExpiry.setMonth(futureExpiry.getMonth() + 18);

      const invoiceNum = `INV-VALID-${uniq()}`;

      const res = await purchaseService.postGrn(
        testHospitalId,
        {
          partyId: supplierPartyId,
          toLocationId: mainStoreId,
          supplierInvoice: {
            invoiceNo: invoiceNum,
            invoiceDate: '2026-11-06',
          },
          lines: [
            {
              itemId: drugPcm.id,
              batchNo: 'B-PCM-001',
              mfgDate: '2026-01-01',
              expiryDate: futureExpiry.toISOString().slice(0, 10),
              qty: 100,
              freeQty: 10,
              purchaseRate: 2.0,
              mrp: 3.5,
              sellingRate: 3.5,
              hsn: '3004',
              gstPercent: 12,
              rack: 'RACK-A1',
            },
            {
              itemId: drugAmox.id,
              batchNo: 'B-AMX-001',
              mfgDate: '2026-02-01',
              expiryDate: futureExpiry.toISOString().slice(0, 10),
              qty: 50,
              purchaseRate: 8.0,
              mrp: 12.0,
              hsn: '3004',
              gstPercent: 12,
            },
            {
              itemId: drugDiaz.id,
              batchNo: 'B-DIAZ-001',
              mfgDate: '2026-03-01',
              expiryDate: futureExpiry.toISOString().slice(0, 10),
              qty: 40,
              purchaseRate: 5.0,
              mrp: 9.0,
              schedule: 'H1',
              hsn: '3004',
              gstPercent: 12,
            },
          ],
          notes: 'Standard delivery',
        },
        actorUserId
      );

      expect(res).toBeDefined();
      expect(res.grn.docType).toBe('grn');
      expect(res.grn.status).toBe('posted');
      expect((res.grn.lines as any[]).length).toBe(3);
      grnDocId = res.grn.id;

      // Verify stock movements created
      const movements = await prisma.stockMovement.findMany({
        where: { hospitalId: testHospitalId, referenceId: res.grn.id },
      });
      expect(movements).toHaveLength(3);
      const pcmMovement = movements.find((m) => m.itemId === drugPcm.id);
      expect(pcmMovement).toBeDefined();
      expect(Number(pcmMovement!.qty)).toBe(110); // 100 + 10 free
      expect(pcmMovement!.movementType).toBe('grn_in');
      expect(Number(pcmMovement!.mrp)).toBe(3.5);
      expect(Number(pcmMovement!.purchaseRate)).toBe(2.0);
      expect(pcmMovement!.batchNo).toBe('B-PCM-001');

      // Verify duplicate invoice rejection for same supplier
      await expect(
        purchaseService.postGrn(
          testHospitalId,
          {
            partyId: supplierPartyId,
            toLocationId: mainStoreId,
            supplierInvoice: {
              invoiceNo: invoiceNum,
              invoiceDate: '2026-11-06',
            },
            lines: [
              {
                itemId: drugPcm.id,
                batchNo: 'B-PCM-002',
                mfgDate: '2026-01-01',
                expiryDate: futureExpiry.toISOString().slice(0, 10),
                qty: 10,
                purchaseRate: 2.0,
                mrp: 3.5,
              },
            ],
          },
          actorUserId
        )
      ).rejects.toThrow(/Duplicate supplier invoice/i);
    });

    it('generates a valid printable PDF for GRN', async () => {
      const pdfBuffer = await purchaseService.printGrn(testHospitalId, grnDocId);
      expect(pdfBuffer).toBeDefined();
      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.toString('utf8', 0, 4)).toBe('%PDF');
    });
  });

  describe('Pharmacy Stock Listing & Filters (PART T4.1)', () => {
    it('lists stock in store with batch details', async () => {
      const res = await stockService.listPharmacyStock(testHospitalId, {
        storeId: mainStoreId,
      });

      expect(res.items.length).toBeGreaterThanOrEqual(3);
      const pcmStock = res.items.find((s: any) => s.itemId === drugPcm.id);
      expect(pcmStock).toBeDefined();
      expect(pcmStock!.availableQty).toBe(110);
      expect(pcmStock!.batchNo).toBe('B-PCM-001');
    });

    it('filters stock by schedule', async () => {
      const resH1 = await stockService.listPharmacyStock(testHospitalId, {
        storeId: mainStoreId,
        filter: 'schedule',
        schedule: 'H1',
      });

      expect(resH1.items).toHaveLength(1);
      expect(resH1.items[0].itemId).toBe(drugDiaz.id);
      expect(resH1.items[0].schedule).toBe('H1');
    });

    it('filters stock by manufacturer', async () => {
      const resCipla = await stockService.listPharmacyStock(testHospitalId, {
        storeId: mainStoreId,
        manufacturer: 'Cipla',
      });

      expect(resCipla.items).toHaveLength(1);
      expect(resCipla.items[0].itemId).toBe(drugAmox.id);
    });

    it('fetches FEFO batches for an item', async () => {
      const batches = await stockService.getItemBatches(testHospitalId, drugPcm.id, mainStoreId);
      expect(batches).toHaveLength(1);
      expect(batches[0].batchNo).toBe('B-PCM-001');
      expect(batches[0].availableQty).toBe(110);
      expect(batches[0].mrp).toBe(3.5);
    });
  });

  describe('Stock Transfers between Stores (PART T4.2)', () => {
    let transferDocId: string;

    it('dispatches stock transfer from main store to counter store', async () => {
      const transfer = await stockService.transferStock(
        testHospitalId,
        {
          fromLocationId: mainStoreId,
          toLocationId: subStoreId,
          lines: [
            {
              itemId: drugPcm.id,
              batchNo: 'B-PCM-001',
              qty: 30,
            },
          ],
          reason: 'Daily counter replenishment',
        },
        actorUserId
      );

      expect(transfer).toBeDefined();
      expect(transfer.docType).toBe('transfer');
      expect(transfer.status).toBe('submitted');
      transferDocId = transfer.id;

      // Verify transfer_out movement created for mainStore
      const outMvt = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          referenceId: transfer.id,
          movementType: 'transfer_out',
        },
      });
      expect(outMvt).toBeDefined();
      expect(outMvt!.locationId).toBe(mainStoreId);
      expect(Number(outMvt!.qty)).toBe(-30);

      // Verify main store available balance decreased
      const batches = await stockService.getItemBatches(testHospitalId, drugPcm.id, mainStoreId);
      expect(batches[0].availableQty).toBe(80); // 110 - 30
    });

    it('confirms and receives stock transfer at destination store', async () => {
      const received = await stockService.receiveStockTransfer(
        testHospitalId,
        transferDocId,
        actorUserId
      );

      expect(received).toBeDefined();
      expect(received.status).toBe('received');

      // Verify transfer_in movement created for subStore
      const inMvt = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          referenceId: transferDocId,
          movementType: 'transfer_in',
        },
      });
      expect(inMvt).toBeDefined();
      expect(inMvt!.locationId).toBe(subStoreId);
      expect(Number(inMvt!.qty)).toBe(30);

      // Verify destination store now has stock
      const subBatches = await stockService.getItemBatches(testHospitalId, drugPcm.id, subStoreId);
      expect(subBatches).toHaveLength(1);
      expect(subBatches[0].batchNo).toBe('B-PCM-001');
      expect(subBatches[0].availableQty).toBe(30);
    });

    it('rejects transfer if source store has insufficient stock', async () => {
      await expect(
        stockService.transferStock(
          testHospitalId,
          {
            fromLocationId: mainStoreId,
            toLocationId: subStoreId,
            lines: [
              {
                itemId: drugPcm.id,
                batchNo: 'B-PCM-001',
                qty: 9999, // Way more than available (80)
              },
            ],
          },
          actorUserId
        )
      ).rejects.toThrow(/Insufficient stock/i);
    });
  });
});
