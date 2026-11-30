import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  uniq,
} from '../../helpers/hospitalTestHelper';
import * as billingService from '../../../src/modules/hospital/pharmacy/billing/billing.service';
import * as ledgerService from '../../../src/modules/hospital/pharmacy/ledger/ledger.service';

describe('Phase 4 - Pharmacy Billing & Counter Sales', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let testHospitalId: string;
  let counterStoreId: string;
  let pharmacyCounterId: string;
  let pharmacistUser: any;
  let nonPharmacistStaff: any;
  let doctorUser: any;
  let testPatient: any;
  let testEncounter: any;
  let drugPcm: any;
  let drugAmox: any;
  let drugAlpra: any;
  let openLedgerId: string;
  let prescriptionNo: string;
  let orderAmoxId: string;

  beforeAll(async () => {
    // 1. Hospital fixture
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'ipd', 'pharmacy', 'store', 'clinical'],
    });
    testHospitalId = fixture.hospital.id;

    // 2. Pharmacy settings (permit OTC by non-pharmacist)
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: testHospitalId, section: 'pharmacy' } },
      update: {
        value: {
          otc_by_non_pharmacist: 'yes',
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
        },
      },
      create: {
        hospitalId: testHospitalId,
        section: 'pharmacy',
        value: {
          otc_by_non_pharmacist: 'yes',
          round_off: 'nearest_1',
          mrp_inclusive_gst: true,
        },
      },
    });

    // 3. Counter & Store
    const counterStore = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'store',
        code: `STR-BILL-${uniq()}`,
        name: 'OPD Pharmacy Store',
        attributes: { store_type: 'counter', counter_kind: 'pharmacy' },
        status: 'active',
      },
    });
    counterStoreId = counterStore.id;

    const pharmCounter = await prisma.location.create({
      data: {
        hospitalId: testHospitalId,
        locationType: 'counter',
        code: `CNT-BILL-${uniq()}`,
        name: 'Pharmacy Billing Desk 1',
        attributes: { counter_kind: 'pharmacy', store_id: counterStoreId },
        status: 'active',
      },
    });
    pharmacyCounterId = pharmCounter.id;

    // 4. Users
    pharmacistUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Vikram Joshi (RPh)',
        email: `vikram-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'pharmacist',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'PHARM-STATE-9988',
            registration_expiry: '2028-12-31',
          },
        },
      },
    });

    nonPharmacistStaff = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Amit Cashier',
        email: `amit-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'receptionist',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {},
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: testHospitalId,
        name: 'Dr. Suresh Varma',
        email: `dr.suresh-${uniq()}@hospital.test`,
        mobile: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'doctor',
        passwordHash: 'dummy-hash',
        status: 'active',
        profile: {
          clinical: {
            registration_no: 'MCI-998877',
            registration_expiry: '2028-12-31',
          },
        },
      },
    });

    // 5. Open shift ledger for pharmacist
    const ledger = await ledgerService.openShift(
      testHospitalId,
      {
        counterId: pharmacyCounterId,
        shiftName: 'Day Shift',
        openingBalance: 1000,
        openingDenoms: { '500': 2 },
      },
      pharmacistUser.id
    );
    openLedgerId = ledger.id;

    // 6. Drugs
    drugPcm = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-PCM-${uniq()}`,
        name: 'Paracetamol 500mg Tablet (Crocin)',
        category: 'Pharmaceuticals',
        unit: 'tablet',
        reorderLevel: 20,
        gstPercent: 12,
        attributes: {
          brand: 'Crocin 500',
          generic: 'Paracetamol',
          strength: '500mg',
          dosage_form: 'tablet',
          schedule: 'OTC',
          otc_allowed: true,
        },
        status: 'active',
      },
    });

    drugAmox = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-AMX-${uniq()}`,
        name: 'Amoxicillin 500mg Capsule (Mox)',
        category: 'Pharmaceuticals',
        unit: 'capsule',
        reorderLevel: 20,
        gstPercent: 12,
        attributes: {
          brand: 'Mox 500',
          generic: 'Amoxicillin',
          strength: '500mg',
          dosage_form: 'capsule',
          schedule: 'H',
          otc_allowed: false,
        },
        status: 'active',
      },
    });

    drugAlpra = await prisma.item.create({
      data: {
        hospitalId: testHospitalId,
        itemType: 'drug',
        code: `DRG-ALP-${uniq()}`,
        name: 'Alprazolam 0.5mg (Restyl)',
        category: 'Pharmaceuticals',
        unit: 'tablet',
        reorderLevel: 10,
        gstPercent: 12,
        attributes: {
          brand: 'Restyl 0.5',
          generic: 'Alprazolam',
          strength: '0.5mg',
          dosage_form: 'tablet',
          schedule: 'H1',
          controlled: true,
          otc_allowed: false,
        },
        status: 'active',
      },
    });

    // Stock drugs in counterStore
    const expDate = new Date();
    expDate.setFullYear(expDate.getFullYear() + 2);

    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugPcm.id,
        locationId: counterStoreId,
        batchNo: 'B-PCM-001',
        expiryDate: expDate,
        qty: 100,
        rate: 2.0,
        mrp: 3.5,
        purchaseRate: 2.0,
        movementType: 'grn_in',
        reason: 'Opening stock',
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugAmox.id,
        locationId: counterStoreId,
        batchNo: 'B-AMX-001',
        expiryDate: expDate,
        qty: 100,
        rate: 8.0,
        mrp: 12.0,
        purchaseRate: 8.0,
        movementType: 'grn_in',
        reason: 'Opening stock',
      },
    });

    await prisma.stockMovement.create({
      data: {
        hospitalId: testHospitalId,
        itemId: drugAlpra.id,
        locationId: counterStoreId,
        batchNo: 'B-ALP-001',
        expiryDate: expDate,
        qty: 50,
        rate: 3.0,
        mrp: 6.0,
        purchaseRate: 3.0,
        movementType: 'grn_in',
        reason: 'Opening stock',
      },
    });

    // 7. Patient & OPD Encounter & Medication Order
    testPatient = await prisma.patient.create({
      data: {
        hospitalId: testHospitalId,
        patientNo: `UHID-${uniq()}`,
        title: 'Mrs',
        fullName: 'Sunita Rao',
        gender: 'female',
        dob: new Date('1990-08-20'),
        mobile: '9888888888',
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId: testHospitalId,
        patientId: testPatient.id,
        encounterNo: `ENC-${uniq()}`,
        encounterType: 'opd',
        status: 'in_consultation',
        admittedAt: new Date(),
      },
    });

    prescriptionNo = `RX-${uniq()}`;
    const ord = await prisma.medicationOrder.create({
      data: {
        hospitalId: testHospitalId,
        patientId: testPatient.id,
        encounterId: testEncounter.id,
        prescriptionNo,
        context: 'opd',
        lineNo: 1,
        drugCode: drugAmox.code,
        name: drugAmox.name,
        formPrefix: 'cap',
        strength: '500mg',
        quantity: 10,
        dose: '1 cap',
        frequencyCode: 'BD',
        route: 'oral',
        orderKind: 'scheduled',
        substitutionOk: true,
        prescriberId: doctorUser.id,
        status: 'signed',
        signedAt: new Date(),
      },
    });
    orderAmoxId = ord.id;
  });

  afterAll(async () => {
    await prisma.bill.updateMany({ where: { hospitalId: testHospitalId }, data: { dispensationId: null } });
    await prisma.dispensation.updateMany({ where: { hospitalId: testHospitalId }, data: { billId: null } });
    await prisma.payment.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.dispensation.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.bill.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.cashLedger.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.medicationOrder.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.encounter.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.patient.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.stockMovement.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.item.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.user.deleteMany({ where: { hospitalId: testHospitalId } });
    await prisma.location.deleteMany({ where: { hospitalId: testHospitalId } });
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  describe('Sale Preview (PART T4 Module 4)', () => {
    it('calculates gross, line discount, reverse GST, and round-off', async () => {
      const preview = await billingService.previewSale(testHospitalId, {
        storeId: counterStoreId,
        lines: [
          {
            itemId: drugPcm.id,
            batchNo: 'B-PCM-001',
            qty: 10, // 10 * 3.5 = 35.0 gross
            discountPercent: 10, // 3.5 discount -> 31.5 net
          },
          {
            itemId: drugAmox.id,
            batchNo: 'B-AMX-001',
            qty: 5, // 5 * 12.0 = 60.0 gross
            discountPercent: 0, // 60.0 net
          },
        ],
      });

      expect(preview).toBeDefined();
      expect(preview.lines).toHaveLength(2);
      expect(preview.totals.subtotal).toBe(95.0);
      expect(preview.totals.discount).toBe(3.5);
      // Net = 95 - 3.5 = 91.5; roundOff = -0.5 or +0.5 -> 92
      expect(preview.totals.net).toBe(92);
      expect(preview.totals.taxable).toBeGreaterThan(0);
      expect(preview.totals.cgst).toBe(preview.totals.sgst); // Equal half split
    });
  });

  describe('Atomic Bill & Pay - OPD Prescription (PART T4 Module 4)', () => {
    let billId: string;

    it('rejects prescription dispensing by non-credentialed counter staff (403 CREDENTIAL_INVALID)', async () => {
      await expect(
        billingService.executeSale(
          testHospitalId,
          {
            kind: 'opd_rx',
            storeId: counterStoreId,
            counterId: pharmacyCounterId,
            patientId: testPatient.id,
            encounterId: testEncounter.id,
            prescriptionNo,
            lines: [
              {
                orderId: orderAmoxId,
                itemId: drugAmox.id,
                batchNo: 'B-AMX-001',
                qty: 10,
              },
            ],
            payments: [{ mode: 'cash', amount: 120 }],
          },
          { sub: nonPharmacistStaff.id, role: 'receptionist' }
        )
      ).rejects.toThrow(/Pharmacy Council registration number/i);
    });

    it('successfully dispenses prescription, creates bill, payment, stock_movement, and updates medication_order', async () => {
      // 10 caps * ₹12 = ₹120 net
      const res = await billingService.executeSale(
        testHospitalId,
        {
          kind: 'opd_rx',
          storeId: counterStoreId,
          counterId: pharmacyCounterId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          prescriptionNo,
          lines: [
            {
              orderId: orderAmoxId,
              itemId: drugAmox.id,
              batchNo: 'B-AMX-001',
              qty: 10,
            },
          ],
          payments: [{ mode: 'cash', amount: 120 }],
        },
        { sub: pharmacistUser.id, role: 'pharmacist', name: 'Vikram Joshi' }
      );

      expect(res).toBeDefined();
      expect(res.bill).toBeDefined();
      expect(res.bill.billType).toBe('pharmacy_rx');
      expect(res.bill.status).toBe('paid');
      expect(res.dispensation.kind).toBe('opd_rx');
      expect(res.dispensation.status).toBe('completed');
      expect(res.payments).toHaveLength(1);
      expect(Number(res.payments[0].amount)).toBe(120);
      billId = res.bill.id;

      // Verify stock movement created (sale_out, negative quantity)
      const movement = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          referenceId: billId,
          movementType: 'sale_out',
        },
      });
      expect(movement).toBeDefined();
      expect(movement!.itemId).toBe(drugAmox.id);
      expect(Number(movement!.qty)).toBe(-10);

      // Verify medication order status updated to 'dispensed'
      const order = await prisma.medicationOrder.findUnique({
        where: { id: orderAmoxId },
      });
      expect(order!.pharmacyStatus).toBe('dispensed');
    });

    it('generates statutory printable receipts in A4 and thermal formats', async () => {
      const a4Pdf = await billingService.generateBillPdf(testHospitalId, billId, 'a4');
      expect(Buffer.isBuffer(a4Pdf)).toBe(true);
      expect(a4Pdf.toString('utf8', 0, 4)).toBe('%PDF');

      const thermalPdf = await billingService.generateBillPdf(testHospitalId, billId, 'thermal');
      expect(Buffer.isBuffer(thermalPdf)).toBe(true);
      expect(thermalPdf.toString('utf8', 0, 4)).toBe('%PDF');
    });

    it('cancels the bill, returns stock to batch, and refunds cash drawer', async () => {
      const cancelled = await billingService.cancelBill(
        testHospitalId,
        billId,
        { reason: 'Customer changed mind before leaving counter' },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(cancelled.status).toBe('cancelled');

      // Verify dispensation marked cancelled
      const dispensation = await prisma.dispensation.findFirst({
        where: { billId },
      });
      expect(dispensation!.status).toBe('cancelled');

      // Verify compensatory adjustment_in stock movement created (+10 back to batch)
      const adjMvt = await prisma.stockMovement.findFirst({
        where: {
          hospitalId: testHospitalId,
          referenceId: billId,
          movementType: 'adjustment_in',
        },
      });
      expect(adjMvt).toBeDefined();
      expect(Number(adjMvt!.qty)).toBe(10);

      // Verify refund payment record in ledger
      const refundPayment = await prisma.payment.findFirst({
        where: {
          hospitalId: testHospitalId,
          billId,
          paymentType: 'refund',
        },
      });
      expect(refundPayment).toBeDefined();
      expect(Number(refundPayment!.amount)).toBe(120);

      // Verify medication order status reverted to 'pending'
      const order = await prisma.medicationOrder.findUnique({
        where: { id: orderAmoxId },
      });
      expect(order!.pharmacyStatus).toBe('pending');

      // Second cancellation attempt should fail (400 ALREADY_CANCELLED)
      await expect(
        billingService.cancelBill(
          testHospitalId,
          billId,
          { reason: 'Duplicate cancellation' },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toThrow(/already cancelled/i);
    });
  });

  describe('Walk-in Prescription Sale & Outside Prescriber (PART T4 Module 3)', () => {
    it('processes outside walk-in sale without registered patient', async () => {
      const res = await billingService.executeSale(
        testHospitalId,
        {
          kind: 'walkin',
          storeId: counterStoreId,
          counterId: pharmacyCounterId,
          customer: {
            name: 'Rajesh Khanna',
            mobile: '9844433221',
            age: 45,
          },
          outsidePrescriber: {
            name: 'Dr. P. K. Sen',
            registrationNo: 'MCI-OUT-1234',
            clinic: 'Sen Heart Care Clinic',
          },
          lines: [
            {
              itemId: drugAlpra.id,
              batchNo: 'B-ALP-001',
              qty: 10,
            },
          ],
          payments: [{ mode: 'cash', amount: 60 }], // 10 * 6.0 = 60
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.bill.billType).toBe('pharmacy_walkin');
      expect(res.bill.patientId).toBeNull();
      const customer = res.bill.customer as any;
      expect(customer.name).toBe('Rajesh Khanna');
      const prescriber = res.bill.outsidePrescriber as any;
      expect(prescriber.name).toBe('Dr. P. K. Sen');
    });
  });

  describe('OTC Sales & Split Payments (PART T4 Module 3, 4)', () => {
    it('allows non-pharmacist counter staff to sell OTC items when hospital setting permits', async () => {
      // 10 tablets of Paracetamol * 3.5 = 35
      const res = await billingService.executeSale(
        testHospitalId,
        {
          kind: 'otc',
          storeId: counterStoreId,
          counterId: pharmacyCounterId,
          customer: { name: 'Direct OTC Customer' },
          lines: [
            {
              itemId: drugPcm.id,
              batchNo: 'B-PCM-001',
              qty: 10,
            },
          ],
          payments: [
            { mode: 'cash', amount: 20 },
            { mode: 'upi', amount: 15, referenceNo: 'UPI-REF-9988' },
          ],
        },
        { sub: nonPharmacistStaff.id, role: 'receptionist' }
      );

      expect(res.bill.billType).toBe('otc');
      expect(res.payments).toHaveLength(2);
      const cashPay = res.payments.find((p) => Number(p.cashAmount) > 0);
      expect(Number(cashPay!.cashAmount)).toBe(20);
      const upiPay = res.payments.find((p) => Number(p.cashAmount) === 0);
      expect(Number(upiPay!.amount)).toBe(15);
    });

    it('rejects sale if payment amount does not match bill total', async () => {
      await expect(
        billingService.executeSale(
          testHospitalId,
          {
            kind: 'otc',
            storeId: counterStoreId,
            counterId: pharmacyCounterId,
            customer: { name: 'Underpaying Customer' },
            lines: [
              {
                itemId: drugPcm.id,
                batchNo: 'B-PCM-001',
                qty: 10, // ₹35
              },
            ],
            payments: [{ mode: 'cash', amount: 10 }], // Underpaid
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toThrow(/does not match bill net amount/i);
    });

    it('enforces schedule compliance: rejects selling Schedule H/H1 drug as OTC', async () => {
      await expect(
        billingService.executeSale(
          testHospitalId,
          {
            kind: 'otc',
            storeId: counterStoreId,
            counterId: pharmacyCounterId,
            customer: { name: 'Direct Customer' },
            lines: [
              {
                itemId: drugAmox.id, // Schedule H
                batchNo: 'B-AMX-001',
                qty: 5,
              },
            ],
            payments: [{ mode: 'cash', amount: 60 }],
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toThrow(/cannot be sold Over-The-Counter \(OTC\)/i);
    });

    it('enforces schedule compliance: rejects walk-in sale of scheduled drug without prescriber info', async () => {
      await expect(
        billingService.executeSale(
          testHospitalId,
          {
            kind: 'walkin',
            storeId: counterStoreId,
            counterId: pharmacyCounterId,
            customer: { name: 'Walk-in Patient' },
            lines: [
              {
                itemId: drugAlpra.id, // Schedule H1
                batchNo: 'B-ALP-001',
                qty: 5,
              },
            ],
            payments: [{ mode: 'cash', amount: 30 }],
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toThrow(/Doctor name and Medical Council registration number are legally required/i);
    });

    it('enforces discount approval threshold: requires reason or override for discounts > 15%', async () => {
      // 1. Without reason or override -> rejected
      await expect(
        billingService.executeSale(
          testHospitalId,
          {
            kind: 'otc',
            storeId: counterStoreId,
            counterId: pharmacyCounterId,
            customer: { name: 'Discount Customer' },
            lines: [
              {
                itemId: drugPcm.id,
                batchNo: 'B-PCM-001',
                qty: 10, // 35 gross
                discountPercent: 20, // > 15% threshold
              },
            ],
            payments: [{ mode: 'cash', amount: 28 }], // 35 - 7 = 28
          },
          { sub: pharmacistUser.id, role: 'pharmacist' }
        )
      ).rejects.toThrow(/Discounts exceeding 15% require supervisor approval/i);

      // 2. With discountReason -> allowed
      const res = await billingService.executeSale(
        testHospitalId,
        {
          kind: 'otc',
          storeId: counterStoreId,
          counterId: pharmacyCounterId,
          customer: { name: 'Discount Customer' },
          lines: [
            {
              itemId: drugPcm.id,
              batchNo: 'B-PCM-001',
              qty: 10,
              discountPercent: 20,
            },
          ],
          discountReason: 'Senior citizen compassionate care discount',
          payments: [{ mode: 'cash', amount: 28 }],
        },
        { sub: pharmacistUser.id, role: 'pharmacist' }
      );

      expect(res.bill).toBeDefined();
      expect(Number((res.bill.totals as any).discount)).toBe(7.0);
    });

    it('retrieves bill details (getBill) and lists bills with filters (listBills)', async () => {
      const listRes = await billingService.listBills(testHospitalId, {
        storeId: counterStoreId,
        status: 'paid',
      });

      expect(listRes.bills.length).toBeGreaterThanOrEqual(1);
      const firstBill = listRes.bills[0];

      const detail = await billingService.getBill(testHospitalId, firstBill.id);
      expect(detail).toBeDefined();
      expect(detail.id).toBe(firstBill.id);
      expect(detail.payments.length).toBeGreaterThanOrEqual(1);
    });
  });
});
