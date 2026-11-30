import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import { getNextSequenceNumber } from '../../../src/modules/hospital/common/numbering';
import * as returnsService from '../../../src/modules/hospital/pharmacy/returns/returns.service';
import * as controlledService from '../../../src/modules/hospital/pharmacy/controlled/controlled.service';
import * as registersService from '../../../src/modules/hospital/pharmacy/registers/registers.service';
import * as recallService from '../../../src/modules/hospital/pharmacy/recalls/recalls.service';
import * as billingService from '../../../src/modules/hospital/pharmacy/billing/billing.service';
import * as ledgerService from '../../../src/modules/hospital/pharmacy/ledger/ledger.service';
import * as stockService from '../../../src/modules/hospital/pharmacy/stock/stock.service';

describe('Phase 6 - Returns, Controlled Drugs, Recalls & Statutory Registers (PART T4 Modules 7, 8, 9, 10)', () => {
  let fixture: any;
  let testHospitalId: string;
  let pharmacyStoreId: string;
  let quarantineStoreId: string;
  let counterLocationId: string;
  let wardLocationId: string;
  let pharmacistUser: any;
  let witnessUser: any;
  let inchargeUser: any;
  let doctorUser: any;
  let testPatientId: string;
  let testEncounterId: string;
  let drugH1: any;
  let drugControlledX: any;
  let drugGeneral: any;
  let testBillId: string;
  let testRefundNo: string;

  beforeAll(async () => {
    // 1. Hospital fixture
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    testHospitalId = fixture.hospital.id;

    // 2. Pharmacy settings
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: testHospitalId, section: 'pharmacy' } },
      update: {
        value: {
          return_policy_days: 15,
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
        },
      },
      create: {
        hospitalId: testHospitalId,
        section: 'pharmacy',
        value: {
          return_policy_days: 15,
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
        },
      },
    });

    // 3. Locations: Central Store, Quarantine Store, Pharmacy Counter, and Ward
    const centralStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-PH6-CEN-${uniq()}`,
        name: 'Phase 6 Central Store',
        attributes: { store_type: 'central' },
        status: 'active',
      },
    });
    pharmacyStoreId = centralStore.id;

    const quarStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-PH6-QUAR-${uniq()}`,
        name: 'Phase 6 Quarantine Store',
        attributes: { store_type: 'quarantine', sellable: false },
        status: 'active',
      },
    });
    quarantineStoreId = quarStore.id;

    const counter = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'counter',
        code: `CNT-PH6-${uniq()}`,
        name: 'Phase 6 Counter Desk',
        attributes: { counter_kind: 'pharmacy', store_id: centralStore.id },
        status: 'active',
      },
    });
    counterLocationId = counter.id;

    const ward = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'ward',
        code: `WRD-PH6-${uniq()}`,
        name: 'Phase 6 Medical Ward',
        status: 'active',
      },
    });
    wardLocationId = ward.id;

    // 4. Users
    pharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Pooja RPh',
        email: `pooja-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'pharmacist',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-REG-7766',
            registration_expiry: '2028-12-31',
          },
        },
      },
    });

    witnessUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Anil Senior RPh (Witness)',
        email: `anil-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'pharmacist',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-WIT-5544',
            registration_expiry: '2028-12-31',
          },
        },
      },
    });

    inchargeUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Dr. Meera Incharge',
        email: `meera-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'pharmacy_incharge',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-INC-1122',
            registration_expiry: '2028-12-31',
          },
        },
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Dr. Vivek Sharma',
        email: `dr.vivek-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'doctor',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'MCI-REG-3322',
            registration_expiry: '2028-12-31',
          },
        },
      },
    });

    // Open shift cash ledger for pharmacist
    await ledgerService.openShift(
      testHospitalId,
      {
        counterId: counterLocationId,
        shiftName: 'Morning Shift',
        openingBalance: 1000,
      },
      pharmacistUser.id
    );

    // 5. Patient & Admitted Encounter
    const patient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `PAT-PH6-${uniq()}`,
        title: 'Mrs',
        fullName: 'Kavita Sharma',
        gender: 'female',
        dob: new Date('1982-04-12'),
        mobile: '9822222222',
        status: 'active',
      },
    });
    testPatientId = patient.id;

    const enc = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        encounterNo: `ENC-PH6-${uniq()}`,
        patientId: patient.id,
        encounterType: 'ipd',
        doctorUserId: doctorUser.id,
        status: 'admitted',
        admittedAt: new Date(),
      },
    });
    testEncounterId = enc.id;

    // 6. Drugs
    drugGeneral = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-GEN-${uniq()}`,
        name: 'Pantoprazole 40mg Tablet',
        category: 'Gastro',
        unit: 'tablet',
        reorderLevel: 20,
        gstPercent: 12,
        attributes: {
          brand: 'Pantocid 40',
          generic: 'Pantoprazole',
          strength: '40mg',
          dosage_form: 'tablet',
          schedule: 'H',
          otc_allowed: false,
        },
        status: 'active',
      },
    });

    drugH1 = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-H1-${uniq()}`,
        name: 'Meropenem 1g Injection (Schedule H1)',
        category: 'Antibiotics',
        unit: 'vial',
        reorderLevel: 10,
        gstPercent: 12,
        attributes: {
          brand: 'Meronem 1g',
          generic: 'Meropenem',
          strength: '1g',
          dosage_form: 'injection',
          schedule: 'H1',
          otc_allowed: false,
        },
        status: 'active',
      },
    });

    drugControlledX = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-X-${uniq()}`,
        name: 'Morphine Sulfate 10mg Ampoule (Schedule X)',
        category: 'Narcotics',
        unit: 'ampoule',
        reorderLevel: 5,
        gstPercent: 12,
        attributes: {
          brand: 'Morphit 10',
          generic: 'Morphine Sulfate',
          strength: '10mg/ml',
          dosage_form: 'injection',
          schedule: 'X',
          controlled: true,
          otc_allowed: false,
        },
        status: 'active',
      },
    });

    // Initial stock
    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugGeneral.id,
        locationId: pharmacyStoreId,
        batchNo: 'B-PAN-01',
        qty: 100,
        rate: 8,
        mrp: 12,
        movementType: 'grn_in',
        createdBy: pharmacistUser.id,
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugH1.id,
        locationId: pharmacyStoreId,
        batchNo: 'B-MERO-99',
        qty: 50,
        rate: 450,
        mrp: 650,
        movementType: 'grn_in',
        createdBy: pharmacistUser.id,
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugControlledX.id,
        locationId: pharmacyStoreId,
        batchNo: 'B-MORPH-88',
        qty: 30,
        rate: 80,
        mrp: 120,
        movementType: 'grn_in',
        createdBy: pharmacistUser.id,
      },
    });

    // 7. Seed an initial OPD Sale of Pantoprazole (10 tabs @ 12 = 120)
    const sale = await billingService.executeSale(
      testHospitalId,
      {
        kind: 'opd_rx',
        storeId: pharmacyStoreId,
        counterId: counterLocationId,
        patientId: testPatientId,
        encounterId: testEncounterId,
        lines: [
          {
            itemId: drugGeneral.id,
            batchNo: 'B-PAN-01',
            qty: 10,
            mrp: 12,
          },
        ],
        payments: [{ mode: 'cash', amount: 120 }],
      },
      { sub: pharmacistUser.id, role: 'pharmacist' }
    );
    testBillId = sale.bill.id;

    // Seed a completed dispensation for Schedule H1 drug
    const h1DispNo = `DISP-H1-${uniq()}`;
    await prisma.dispensation.create({
      data: {
        hospitalId: testHospitalId,
        dispenseNo: h1DispNo,
        kind: 'opd_rx',
        storeId: pharmacyStoreId,
        patientId: testPatientId,
        encounterId: testEncounterId,
        prescriptionNo: 'RX-H1-001',
        lines: [
          {
            itemId: drugH1.id,
            itemName: drugH1.name,
            batchNo: 'B-MERO-99',
            qty: 2,
            mrp: 650,
            schedule: 'H1',
            brand: 'Meronem 1g',
          },
        ],
        chargesPosted: true,
        status: 'completed',
        dispensedBy: pharmacistUser.id,
      },
    });
  });

  afterAll(async () => {
    await prisma.bill.updateMany({ where: { hospitalId: testHospitalId }, data: { dispensationId: null } });
    await prisma.dispensation.updateMany({ where: { hospitalId: testHospitalId }, data: { billId: null } });
    await prisma.charge.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.payment.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.bill.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.drugRecall.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.dispensation.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.stockDocument.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.cashLedger.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.alert.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.encounter.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.patient.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.item.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.party.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.location.deleteMany({ where: { hospitalId: testHospitalId } });
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  describe('OPD Returns & Refunds (PART T4 Module 7)', () => {
    it('processes undamaged return into original store and issues cash refund from drawer', async () => {
      // Return 4 tablets of Pantoprazole (4 * 12 = 48)
      const res = await returnsService.processOpdReturn(
        testHospitalId,
        {
          billId: testBillId,
          storeId: pharmacyStoreId,
          counterId: counterLocationId,
          reason: 'Excess quantity prescribed',
          lines: [
            {
              itemId: drugGeneral.id,
              batchNo: 'B-PAN-01',
              qty: 4,
              condition: 'good',
              refundRate: 12,
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.refundTotal).toBe(48);
      expect(res.refundNo).toBeDefined();
      testRefundNo = res.refundNo;

      // Verify stock movement return_in (positive qty into active store)
      const sm = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          locationId: pharmacyStoreId,
          movementType: 'return_in',
          referenceType: 'bill_return',
        },
      });
      expect(sm).toBeDefined();
      expect(Number(sm!.qty)).toBe(4);

      // Verify refund payment record
      const pay = await prisma.payment.findFirst({
        where: { hospitalId: testHospitalId, paymentNo: res.refundNo },
      });
      expect(pay).toBeDefined();
      expect(pay!.paymentType).toBe('refund');
      expect(Number(pay!.amount)).toBe(48);
      expect(Number(pay!.cashAmount)).toBe(48);
    });

    it('moves damaged / compromised returns into quarantine store', async () => {
      // Return 2 tablets damaged/opened
      const res = await returnsService.processOpdReturn(
        testHospitalId,
        {
          billId: testBillId,
          storeId: pharmacyStoreId,
          counterId: counterLocationId,
          reason: 'Broken strip brought back by customer',
          lines: [
            {
              itemId: drugGeneral.id,
              batchNo: 'B-PAN-01',
              qty: 2,
              condition: 'damaged',
              refundRate: 12,
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.refundTotal).toBe(24);

      // Verify stock moved to quarantine
      const sm = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          movementType: 'quarantine_in',
          referenceType: 'bill_return',
        },
      });
      expect(sm).toBeDefined();
      expect(sm!.locationId).toBe(quarantineStoreId);
      expect(Number(sm!.qty)).toBe(2);
    });

    it('generates statutory Credit Note PDF', async () => {
      const pdf = await returnsService.generateCreditNotePdf(testHospitalId, testRefundNo, {
        billNo: 'BILL-001',
        refundTotal: 48,
        reason: 'Patient return',
        lines: [
          {
            itemName: 'Pantoprazole 40mg Tablet',
            batchNo: 'B-PAN-01',
            qty: 4,
            rate: 12,
            lineTotal: 48,
          },
        ],
      });
      expect(pdf).toBeInstanceOf(Buffer);
      expect(pdf.length).toBeGreaterThan(100);
    });

    it('looks up original bill and verifies eligible return quantities & return policy window', async () => {
      const lookup = await returnsService.lookupBillForReturn(testHospitalId, {
        billId: testBillId,
      });

      expect(lookup.billId).toBe(testBillId);
      expect(lookup.returnPolicyDays).toBe(15);
      expect(lookup.isPolicyExpired).toBe(false);
      expect(lookup.lines.length).toBe(1);

      const pantoLine = lookup.lines[0];
      expect(pantoLine.billedQty).toBe(10);
      expect(pantoLine.returnedQty).toBe(6); // 4 good + 2 damaged returned earlier
      expect(pantoLine.returnableQty).toBe(4);
      expect(pantoLine.isReturnable).toBe(true);

      // Rejects non-existent bill
      await expect(
        returnsService.lookupBillForReturn(testHospitalId, { billNo: 'NON_EXISTENT_BILL' })
      ).rejects.toMatchObject({
        code: 'BILL_NOT_FOUND',
      });
    });
  });

  describe('IPD Ward Returns (Running Bill Reversals) (PART T4 Module 7)', () => {
    it('restocks ward medicines, posts negative charges to running bill, and updates discharge tracker milestone', async () => {
      const res = await returnsService.processIpdReturn(
        testHospitalId,
        {
          storeId: pharmacyStoreId,
          encounterId: testEncounterId,
          patientId: testPatientId,
          reason: 'Unadministered doses on discharge',
          lines: [
            {
              itemId: drugGeneral.id,
              batchNo: 'B-PAN-01',
              qty: 5,
              condition: 'good',
              rate: 12,
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.totalReturnCredit).toBe(60);
      expect(res.negativeChargesCount).toBe(1);
      expect(res.milestoneUpdated).toBe(true);

      // Verify negative charge posted in DB
      const negCharge = await prisma.charge.findFirst({
        where: {
          hospitalId: testHospitalId,
          sourceType: 'pharmacy_return',
          encounterId: testEncounterId,
        },
      });
      expect(negCharge).toBeDefined();
      expect(Number(negCharge!.qty)).toBe(-5);
      expect(Number(negCharge!.gross)).toBe(-60);
      expect(Number(negCharge!.net)).toBe(-60);
      expect(Number(negCharge!.patientShare)).toBe(-60);

      // Verify discharge tracker milestone updated
      const enc = await prisma.encounter.findUniqueOrThrow({
        where: { id: testEncounterId },
      });
      const dischargeData = (enc.discharge as any) || {};
      expect(dischargeData.milestones.pharmacy_returns_done).toBe(true);
    });

    it('lists pending ward returns and accepts ward return stock document with negative charges', async () => {
      const pendingDocNo = await getNextSequenceNumber(testHospitalId, 'stock_return');
      const wardDoc = await prisma.stockDocument.create({
        data: {
          hospitalId: testHospitalId,
          docType: 'return_to_store',
          docNo: pendingDocNo,
          fromLocationId: wardLocationId,
          toLocationId: pharmacyStoreId,
          totals: { encounterId: testEncounterId, patientId: testPatientId },
          lines: [
            {
              itemId: drugGeneral.id,
              batchNo: 'B-PAN-01',
              qty: 3,
              condition: 'good',
              rate: 12,
            },
          ],
          status: 'submitted',
          createdBy: pharmacistUser.id,
        },
      });

      // 1. List pending ward returns
      const pendingList = await returnsService.listPendingWardReturns(
        testHospitalId,
        pharmacyStoreId
      );
      expect(pendingList.some((d) => d.id === wardDoc.id)).toBe(true);

      // 2. Accept ward return document
      const accepted = await returnsService.acceptWardReturnDoc(
        testHospitalId,
        wardDoc.id,
        {},
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(accepted.doc.status).toBe('posted');
      expect(accepted.totalReturnCredit).toBe(36);
      expect(accepted.negativeChargesCount).toBe(1);
      expect(accepted.milestoneUpdated).toBe(true);

      // 3. Verify cannot accept again
      await expect(
        returnsService.acceptWardReturnDoc(
          testHospitalId,
          wardDoc.id,
          {},
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toMatchObject({
        code: 'ALREADY_ACCEPTED',
      });
    });
  });

  describe('Supplier Returns (Return to Vendor) (PART T4 Module 7)', () => {
    let supplierParty: any;

    beforeAll(async () => {
      supplierParty = await prisma.party.create({
        data: {
          hospitalId: testHospitalId,
          partyType: 'supplier',
          code: `SUP-PH6-${uniq()}`,
          name: 'Sun Pharma Distribution Ltd',
          status: 'active',
        },
      });
    });

    it('rejects return to supplier if quantity exceeds store balance', async () => {
      await expect(
        returnsService.processSupplierReturn(
          testHospitalId,
          {
            supplierId: supplierParty.id,
            storeId: pharmacyStoreId,
            reason: 'Excess stock return',
            lines: [
              {
                itemId: drugGeneral.id,
                batchNo: 'B-PAN-01',
                qty: 99999,
                rate: 8,
              },
            ],
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toMatchObject({
        code: 'INSUFFICIENT_STOCK',
      });
    });

    it('processes supplier return, creates return_to_vendor document and generates debit note', async () => {
      const res = await returnsService.processSupplierReturn(
        testHospitalId,
        {
          supplierId: supplierParty.id,
          storeId: pharmacyStoreId,
          reason: 'Near expiry stock returned to vendor',
          lines: [
            {
              itemId: drugGeneral.id,
              batchNo: 'B-PAN-01',
              qty: 5,
              rate: 8,
              condition: 'near_expiry',
            },
          ],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.docNo).toBeDefined();
      expect(res.debitNoteNo).toMatch(/^DN-/);
      expect(res.totalDebitAmount).toBe(40);
      expect(res.supplierName).toContain('Sun Pharma');

      // Verify stock movement
      const sm = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          movementType: 'supplier_return_out',
          itemId: drugGeneral.id,
        },
      });
      expect(sm).toBeDefined();
      expect(Number(sm!.qty)).toBe(-5);
    });
  });


  describe('Controlled Drugs Register (Schedule X / NDPS) (PART T4 Module 8)', () => {
    it('rejects controlled drug issue without a second-person witness token', async () => {
      await expect(
        controlledService.recordControlledTransaction(
          testHospitalId,
          {
            storeId: pharmacyStoreId,
            itemId: drugControlledX.id,
            batchNo: 'B-MORPH-88',
            transactionType: 'issue',
            quantity: 2,
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toMatchObject({
        code: 'WITNESS_REQUIRED',
      });
    });

    it('records controlled drug issue when valid witness token is provided', async () => {
      // Generate witness token for Anil (witnessUser)
      const witnessToken = generateSecondPersonToken(
        testHospitalId,
        witnessUser.id,
        'pharmacist',
        'witness'
      );

      const res = await controlledService.recordControlledTransaction(
        testHospitalId,
        {
          storeId: pharmacyStoreId,
          itemId: drugControlledX.id,
          batchNo: 'B-MORPH-88',
          transactionType: 'issue',
          quantity: 2,
          witnessToken,
          notes: 'Issued to ICU for post-op analgesia',
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.transaction).toBeDefined();
      expect(res.transaction.witnessedBy).toBe(witnessUser.id);
      expect(res.transaction.witnessTokenVerified).toBe(true);
      expect(res.balanceAfter).toBe(28); // 30 - 2 = 28
    });

    it('rejects discrepancy reconciliation if attempted by non-incharge', async () => {
      const today = new Date().toISOString().slice(0, 10);
      await expect(
        controlledService.reconcileDiscrepancy(
          testHospitalId,
          {
            storeId: pharmacyStoreId,
            itemId: drugControlledX.id,
            shiftDate: today,
            shiftName: 'General Shift',
            countedBalance: 27,
            actionNote: '1 ampoule missing',
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toMatchObject({
        code: 'FORBIDDEN_INCHARGE_REQUIRED',
      });
    });

    it('allows pharmacy_incharge to reconcile discrepancy and generates PDF register', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const reconciled = await controlledService.reconcileDiscrepancy(
        testHospitalId,
        {
          storeId: pharmacyStoreId,
          itemId: drugControlledX.id,
          shiftDate: today,
          shiftName: 'General Shift',
          countedBalance: 27,
          actionNote: '1 ampoule dropped and shattered in drawer',
        },
        { sub: inchargeUser.id, role: 'pharmacy_incharge' }
      );

      expect(Number(reconciled.countedBalance)).toBe(27);
      expect(Number(reconciled.discrepancy)).toBe(-1); // 27 - 28 = -1
      expect(reconciled.status).toBe('closed');

      // Generate register PDF
      const pdf = await controlledService.generateControlledRegisterPdf(
        testHospitalId,
        pharmacyStoreId
      );
      expect(pdf).toBeInstanceOf(Buffer);
      expect(pdf.length).toBeGreaterThan(100);
    });
  });

  describe('Statutory Drug Registers (Schedule H1 & X) (PART T4 Module 9)', () => {
    it('retrieves Schedule H1 Register records and generates statutory PDF', async () => {
      const records = await registersService.getScheduleH1Register(testHospitalId, {});
      expect(records.length).toBeGreaterThanOrEqual(1);

      const h1Entry = records.find((r) => r.drugName.includes('Meropenem'));
      expect(h1Entry).toBeDefined();
      expect(h1Entry!.batchNo).toBe('B-MERO-99');
      expect(h1Entry!.doctorName).toContain('Dr.');
      expect(h1Entry!.patientName).toContain('Kavita');

      const pdf = await registersService.generateScheduleH1Pdf(testHospitalId, {});
      expect(pdf).toBeInstanceOf(Buffer);
      expect(pdf.length).toBeGreaterThan(100);
    });

    it('generates Schedule X statutory PDF report', async () => {
      const pdf = await registersService.generateScheduleXPdf(testHospitalId, {});
      expect(pdf).toBeInstanceOf(Buffer);
      expect(pdf.length).toBeGreaterThan(100);
    });
  });

  describe('Drug Recalls & Quarantine Workflow (PART T4 Module 10)', () => {
    let recallId: string;

    it('initiates recall, locks batch to quarantine, traces affected patients, and alerts doctors', async () => {
      const res = await recallService.initiateDrugRecall(
        testHospitalId,
        {
          itemId: drugH1.id,
          batchNos: ['B-MERO-99'],
          source: 'manufacturer',
          reason: 'Subpotency detected in batch by quality control',
        },
        { sub: inchargeUser.id, role: 'pharmacy_incharge', name: 'Dr. Meera Incharge' }
      );

      expect(res.recall).toBeDefined();
      expect(res.recall.recallNo).toBeDefined();
      recallId = res.recall.id;

      // Verify stock was moved out of central store and into quarantine store
      const quarSm = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          itemId: drugH1.id,
          batchNo: 'B-MERO-99',
          movementType: 'quarantine_in',
          locationId: quarantineStoreId,
        },
      });
      expect(quarSm).toBeDefined();
      expect(Number(quarSm!.qty)).toBeGreaterThan(0);

      // Verify patient tracing found the seeded dispensation
      expect(res.affectedPatientsCount).toBeGreaterThanOrEqual(1);
      const tracedPatient = res.affectedPatients[0];
      expect(tracedPatient.patientName).toContain('Kavita');

      // Verify doctor alert was dispatched
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId: testHospitalId,
          toUserId: doctorUser.id,
          alertType: 'drug_recall',
        },
      });
      expect(alert).toBeDefined();
      expect(alert!.message).toContain('URGENT RECALL');
      expect(alert!.message).toContain('Meropenem');
    });

    it('generates recall audit dossier PDF', async () => {
      const pdf = await recallService.generateRecallDossierPdf(testHospitalId, recallId);
      expect(pdf).toBeInstanceOf(Buffer);
      expect(pdf.length).toBeGreaterThan(100);
    });

    it('retrieves full details of a specific drug recall including movements and patient trace', async () => {
      const details = await recallService.getDrugRecallDetails(testHospitalId, recallId);
      expect(details.id).toBe(recallId);
      expect(details.item.name).toContain('Meropenem');
      expect(details.movements.length).toBeGreaterThanOrEqual(1);
      expect((details.affected as any[]).length).toBeGreaterThanOrEqual(1);
    });

    it('closes the recall after quarantine disposition', async () => {
      const closed = await recallService.closeDrugRecall(
        testHospitalId,
        recallId,
        {
          actionTaken: 'returned_to_supplier',
          notes: 'Returned entire quarantined stock to distributor under debit note DN-9988',
        },
        { sub: inchargeUser.id, role: 'pharmacy_incharge' }
      );

      expect(closed.status).toBe('closed');
    });
  });

  describe('Pharmacy Stock Adjustments & Physical Audit Sheets (PART T4 Module 6)', () => {
    it('generates physical stock count sheet for auditing pharmacy store', async () => {
      const sheet = await stockService.generateStockAuditSheet(testHospitalId, pharmacyStoreId);
      expect(sheet.storeId).toBe(pharmacyStoreId);
      expect(sheet.totalBatches).toBeGreaterThanOrEqual(1);

      const batchEntry = sheet.lines.find((l) => l.batchNo === 'B-PAN-01');
      expect(batchEntry).toBeDefined();
      expect(batchEntry!.systemQty).toBeGreaterThan(0);
      expect(batchEntry!.physicalQty).toBeNull();
    });

    it('rejects high-value stock adjustment without pharmacy_incharge authorization', async () => {
      await expect(
        stockService.createPharmacyStockAdjustment(
          testHospitalId,
          {
            storeId: pharmacyStoreId,
            reason: 'audit_adjustment',
            notes: 'High value batch write off',
            lines: [
              {
                itemId: drugH1.id,
                batchNo: 'B-MERO-99',
                physicalQty: 0,
                systemQty: 10,
                adjustmentQty: -10,
                rate: 450, // 10 * 450 = 4,500 > 1,000 threshold
              },
            ],
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toMatchObject({
        code: 'FORBIDDEN_INCHARGE_REQUIRED',
      });
    });

    it('allows pharmacy_incharge to approve stock adjustment and creates adjustment movements', async () => {
      const res = await stockService.createPharmacyStockAdjustment(
        testHospitalId,
        {
          storeId: pharmacyStoreId,
          reason: 'breakage',
          notes: '1 tablet broken during counter handling',
          lines: [
            {
              itemId: drugGeneral.id,
              batchNo: 'B-PAN-01',
              physicalQty: 80,
              systemQty: 81,
              adjustmentQty: -1,
              rate: 12,
            },
          ],
        },
        { sub: inchargeUser.id, role: 'pharmacy_incharge' }
      );

      expect(res.docNo).toBeDefined();
      expect(res.reason).toBe('breakage');

      // Verify stock movement adjustment_out
      const sm = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          movementType: 'adjustment_out',
          itemId: drugGeneral.id,
          batchNo: 'B-PAN-01',
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(sm).toBeDefined();
      expect(Number(sm!.qty)).toBe(-1);
    });
  });
});
