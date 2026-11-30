import { prisma } from '../../../src/db/prisma';
import {
  placeSingleOrder,
  placeBulkOrders,
  listEncounterOrders,
  getOrderById,
  acknowledgeCriticalResult,
  reviewResult,
  replyToConsult,
  listPendingConsults,
  saveOrderSet,
  listOrderSets,
  deleteOrderSet,
  applyOrderSet,
} from '../../../src/modules/hospital/doctor/orders/orders.service';
import { checkResultsGating } from '../../../src/modules/hospital/clinical/results-gating/resultsGating.service';

describe('Doctor Portal Phase 4: Diagnostic & Clinical Orders Engine', () => {
  let hospitalId: string;
  let primaryDoctor: any;
  let consultantDoctor: any;
  let testPatient: any;
  let testEncounter: any;

  beforeAll(async () => {
    // 1. Fetch active hospital
    const hospital = await prisma.hospital.findFirst({
      where: { status: 'active' },
    });
    if (!hospital) {
      throw new Error('No active hospital found for testing');
    }
    hospitalId = hospital.id;

    // 2. Primary Doctor
    primaryDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Primary Phase 4 Physician',
        email: `dr.ph4.primary.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'primary_consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-PH4-DOC1',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Internal Medicine',
          },
        },
      },
    });

    // 3. Consultant Specialist Doctor
    consultantDoctor = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Consultant Phase 4 Cardiologist',
        email: `dr.ph4.consultant.${Date.now()}@hms.local`,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        role: 'doctor',
        subRole: 'consultant',
        passwordHash: 'hashed_pw',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'MCI-PH4-DOC2',
            registration_expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
            speciality: 'Cardiology',
          },
        },
      },
    });

    // 4. Test Patient & Encounter
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-PH4-${Date.now().toString().slice(-6)}`,
        title: 'Mrs',
        fullName: 'Phase 4 Diagnostics Patient',
        gender: 'female',
        dob: new Date('1985-06-15'),
        bloodGroup: 'B+',
        status: 'active',
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `IPD-PH4-${Date.now().toString().slice(-6)}`,
        doctorUserId: primaryDoctor.id,
        status: 'open',
      },
    });
  });

  describe('1. Order Placement across Order Types', () => {
    it('places a single lab order with clinical question', async () => {
      const order = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        patientId: testPatient.id,
        orderType: 'lab',
        serviceCode: 'CBC-001',
        serviceName: 'Complete Blood Count',
        priority: 'urgent',
        clinicalQuestion: 'Rule out sepsis / leukocytosis',
        details: { sample_note: 'EDTA tube collected at bedside' },
      });

      expect(order.id).toBeDefined();
      expect(order.orderNo).toBeDefined();
      expect(order.orderType).toBe('lab');
      expect(order.serviceName).toBe('Complete Blood Count');
      expect(order.priority).toBe('urgent');
      expect(order.clinicalQuestion).toBe('Rule out sepsis / leukocytosis');
      expect(order.resultStatus).toBe('none');
      expect(order.isCritical).toBe(false);
      expect((order.details as any).sample_note).toBe('EDTA tube collected at bedside');
    });

    it('places a radiology order with side and contrast details', async () => {
      const order = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'radiology',
        serviceCode: 'XR-CHEST-PA',
        serviceName: 'Chest X-Ray PA View',
        priority: 'routine',
        clinicalQuestion: 'Evaluate cough and crackles',
        details: { side: 'bilateral', contrast: false },
      });

      expect(order.orderType).toBe('radiology');
      expect(order.serviceCode).toBe('XR-CHEST-PA');
      expect((order.details as any).contrast).toBe(false);
    });

    it('places a diet order with NPO instructions', async () => {
      const npoFrom = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const order = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'diet',
        serviceCode: 'DIET-NPO',
        serviceName: 'NPO Past Midnight',
        priority: 'routine',
        details: { diet_type: 'npo', npo_from: npoFrom, npo_to: null },
      });

      expect(order.orderType).toBe('diet');
      expect((order.details as any).diet_type).toBe('npo');
    });

    it('places a nursing task order with frequency and instructions', async () => {
      const order = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'nursing_task',
        serviceCode: 'NURSE-VITALS-Q2H',
        serviceName: 'Strict Q2H Vitals Monitoring & GCS',
        priority: 'urgent',
        details: { task: 'vitals_and_gcs', frequency: 'q2h', until: 'morning_rounds' },
      });

      expect(order.orderType).toBe('nursing_task');
      expect((order.details as any).frequency).toBe('q2h');
    });

    it('places a blood component requisition order', async () => {
      const order = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'blood',
        serviceCode: 'BLOOD-PRBC',
        serviceName: 'Packed Red Blood Cells',
        priority: 'stat',
        details: { component: 'prbc', units: 2, crossmatch: true },
      });

      expect(order.orderType).toBe('blood');
      expect(order.priority).toBe('stat');
      expect((order.details as any).units).toBe(2);
    });

    it('places a procedure order with charge posting', async () => {
      const order = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'procedure',
        serviceCode: 'PROC-CENTRAL-LINE',
        serviceName: 'Central Venous Catheter Insertion',
        priority: 'urgent',
        rate: 3500,
        details: { site: 'right_internal_jugular' },
      });

      expect(order.orderType).toBe('procedure');
      expect(order.chargeId).toBeDefined();

      // Verify charge in DB
      const charge = await prisma.charge.findUnique({
        where: { id: order.chargeId! },
      });
      expect(charge).toBeDefined();
      expect(charge?.sourceType).toBe('procedure');
      expect(Number(charge?.net)).toBe(3500);
      expect(charge?.status).toBe('unbilled');
    });
  });

  describe('2. Bulk Order Placement', () => {
    it('places multiple orders in a single request', async () => {
      const orders = await placeBulkOrders(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orders: [
          {
            orderType: 'lab',
            serviceCode: 'LFT-001',
            serviceName: 'Liver Function Test',
            priority: 'routine',
          },
          {
            orderType: 'lab',
            serviceCode: 'RFT-001',
            serviceName: 'Renal Function Test',
            priority: 'routine',
          },
          {
            orderType: 'radiology',
            serviceCode: 'USG-ABD',
            serviceName: 'Ultrasound Whole Abdomen',
            priority: 'routine',
          },
        ],
      });

      expect(orders).toHaveLength(3);
      expect(orders[0].serviceCode).toBe('LFT-001');
      expect(orders[1].serviceCode).toBe('RFT-001');
      expect(orders[2].serviceCode).toBe('USG-ABD');
    });
  });

  describe('3. Encounter Orders Listing & Filters', () => {
    it('lists orders with filters by orderType and critical status', async () => {
      const labOrders = await listEncounterOrders(hospitalId, testEncounter.id, {
        orderType: 'lab',
      });
      expect(labOrders.length).toBeGreaterThanOrEqual(3);
      expect(labOrders.every((o) => o.orderType === 'lab')).toBe(true);

      const allOrders = await listEncounterOrders(hospitalId, testEncounter.id, {});
      expect(allOrders.length).toBeGreaterThanOrEqual(8);
    });

    it('fetches single order details by id', async () => {
      const orders = await listEncounterOrders(hospitalId, testEncounter.id, { orderType: 'lab' });
      const fetched = await getOrderById(hospitalId, orders[0].id);

      expect(fetched.id).toBe(orders[0].id);
      expect(fetched.doctor).toBeDefined();
      expect(fetched.patient.fullName).toBe('Phase 4 Diagnostics Patient');
    });
  });

  describe('4. Critical Result Handling & Acknowledgement', () => {
    let criticalOrder: any;

    beforeAll(async () => {
      // Create a lab order with critical result simulated
      criticalOrder = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'lab',
        serviceCode: 'SERUM-POTASSIUM',
        serviceName: 'Serum Potassium (Critical)',
        priority: 'stat',
      });

      // Lab marks it critical and enters result
      await prisma.serviceOrder.update({
        where: { id: criticalOrder.id },
        data: {
          isCritical: true,
          resultStatus: 'final',
          resultReadyAt: new Date(),
          clinical: { potassium_level: 6.8, unit: 'mEq/L', reference_range: '3.5 - 5.0' },
        },
      });

      // Lab / alerting engine creates critical alert
      await prisma.alert.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          alertType: 'critical_result',
          level: 3,
          message: `CRITICAL LAB RESULT: Serum Potassium 6.8 mEq/L (Hyperkalemia)`,
          sourceType: 'service_order',
          sourceId: criticalOrder.id,
          toUserId: primaryDoctor.id,
          ackDueAt: new Date(Date.now() + 30 * 60 * 1000),
          status: 'open',
        },
      });
    });

    it('prevents critical acknowledgement on non-critical orders', async () => {
      const routineOrder = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'lab',
        serviceCode: 'URINE-RE',
        serviceName: 'Urine Routine Examination',
        priority: 'routine',
      });

      await expect(
        acknowledgeCriticalResult(hospitalId, routineOrder.id, primaryDoctor.id, {
          comment: 'Acknowledged',
        }),
      ).rejects.toThrow('ORDER_NOT_CRITICAL');
    });

    it('acknowledges critical result and marks associated alert acknowledged', async () => {
      const acked = await acknowledgeCriticalResult(
        hospitalId,
        criticalOrder.id,
        primaryDoctor.id,
        {
          comment: 'Notified on-call resident, Calcium gluconate IV ordered immediately',
        },
      );

      expect(acked.criticalAckBy).toBe(primaryDoctor.id);
      expect(acked.criticalAckAt).toBeDefined();

      // Verify alert was resolved
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'service_order',
          sourceId: criticalOrder.id,
        },
      });
      expect(alert?.status).toBe('acknowledged');
      expect(alert?.acknowledgedBy).toBe(primaryDoctor.id);
    });
  });

  describe('5. Doctor Review of Results', () => {
    it('records doctor review timestamp and clinical comment', async () => {
      const order = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'radiology',
        serviceCode: 'CT-BRAIN',
        serviceName: 'CT Brain Plain',
        priority: 'urgent',
      });

      await prisma.serviceOrder.update({
        where: { id: order.id },
        data: {
          resultStatus: 'final',
          resultReadyAt: new Date(),
          clinical: { report: 'No acute intracranial hemorrhage or mass effect seen.' },
        },
      });

      const reviewed = await reviewResult(hospitalId, order.id, primaryDoctor.id, {
        comment: 'Normal scan reviewed. No acute intervention needed.',
      });

      expect(reviewed.reviewedBy).toBe(primaryDoctor.id);
      expect(reviewed.reviewedAt).toBeDefined();
      expect(reviewed.reviewComment).toBe('Normal scan reviewed. No acute intervention needed.');
    });
  });

  describe('6. Consult Workflow (Request, Pending List, Reply Note)', () => {
    let consultOrder: any;

    it('places a consult order to a specialist doctor and creates an alert', async () => {
      consultOrder = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: testEncounter.id,
        orderType: 'consult',
        serviceCode: 'CONSULT-CARDIO',
        serviceName: 'Cardiology Bedside Consult',
        priority: 'urgent',
        clinicalQuestion: 'Patient experiencing persistent sinus tachycardia with elevated troponin',
        consultToUserId: consultantDoctor.id,
        consultSpeciality: 'Cardiology',
      });

      expect(consultOrder.orderType).toBe('consult');
      expect(consultOrder.consultToUserId).toBe(consultantDoctor.id);
      expect(consultOrder.consultSpeciality).toBe('Cardiology');

      // Verify alert created for consultant doctor
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'service_order',
          sourceId: consultOrder.id,
          toUserId: consultantDoctor.id,
        },
      });
      expect(alert).toBeDefined();
      expect(alert?.alertType).toBe('consult_requested');
      expect(alert?.status).toBe('open');
    });

    it('lists pending consults for the recipient specialist', async () => {
      const pendingList = await listPendingConsults(hospitalId, consultantDoctor.id);
      expect(pendingList.length).toBeGreaterThanOrEqual(1);

      const found = pendingList.find((c) => c.id === consultOrder.id);
      expect(found).toBeDefined();
      expect(found?.patient.fullName).toBe('Phase 4 Diagnostics Patient');
    });

    it('allows specialist to reply to consult, generating a signed consult_reply note', async () => {
      const replyResult = await replyToConsult(
        hospitalId,
        consultOrder.id,
        consultantDoctor.id,
        'consultant',
        {
          content: {
            impression: 'Sinus tachycardia secondary to systemic response. 2D Echo recommended.',
            recommendations: [
              'Start Tab Ivabradine 5mg BD',
              'Repeat Troponin I at 6 hours',
              'Perform bedside 2D Echocardiography',
            ],
          },
          freeText: 'Bedside evaluation complete. Detailed findings documented in reply note.',
        },
      );

      expect(replyResult.replyNote).toBeDefined();
      expect(replyResult.replyNote.noteType).toBe('consult_reply');
      expect(replyResult.replyNote.status).toBe('signed');
      expect(replyResult.replyNote.authorId).toBe(consultantDoctor.id);

      expect(replyResult.order.consultReplyNoteId).toBe(replyResult.replyNote.id);
      expect(replyResult.order.status).toBe('completed');
      expect(replyResult.order.resultStatus).toBe('final');

      // Verify alert resolved
      const alert = await prisma.alert.findFirst({
        where: {
          hospitalId,
          sourceType: 'service_order',
          sourceId: consultOrder.id,
        },
      });
      expect(alert?.status).toBe('acknowledged');
    });
  });

  describe('7. Results Gating Engine (Discharge Blocker)', () => {
    let gatingEncounter: any;
    let gatingCriticalOrder: any;
    let gatingNormalOrder: any;

    beforeAll(async () => {
      gatingEncounter = await prisma.encounter.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterType: 'ipd',
          encounterNo: `IPD-GATING-${Date.now().toString().slice(-6)}`,
          doctorUserId: primaryDoctor.id,
          status: 'open',
        },
      });

      // Critical order unacknowledged
      gatingCriticalOrder = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: gatingEncounter.id,
        orderType: 'lab',
        serviceCode: 'TROP-I',
        serviceName: 'Troponin I (Critical)',
        priority: 'stat',
      });
      await prisma.serviceOrder.update({
        where: { id: gatingCriticalOrder.id },
        data: { isCritical: true, resultStatus: 'final', resultReadyAt: new Date() },
      });

      // Normal order unreviewed
      gatingNormalOrder = await placeSingleOrder(hospitalId, primaryDoctor.id, {
        encounterId: gatingEncounter.id,
        orderType: 'radiology',
        serviceCode: 'XR-KNEE',
        serviceName: 'X-Ray Right Knee',
        priority: 'routine',
      });
      await prisma.serviceOrder.update({
        where: { id: gatingNormalOrder.id },
        data: { resultStatus: 'final', resultReadyAt: new Date() },
      });
    });

    it('blocks discharge when critical results are unacknowledged or results unreviewed', async () => {
      const check1 = await checkResultsGating(hospitalId, gatingEncounter.id);
      expect(check1.canDischarge).toBe(false);
      expect(check1.unacknowledgedCritical.length).toBe(1);
      expect(check1.unreviewedResults.length).toBe(2);
      expect(check1.reasons.length).toBe(2);
    });

    it('allows discharge once critical results are acknowledged and results are reviewed', async () => {
      // 1. Acknowledge critical
      await acknowledgeCriticalResult(
        hospitalId,
        gatingCriticalOrder.id,
        primaryDoctor.id,
        { comment: 'Critical troponin noted' },
      );

      // 2. Review both results
      await reviewResult(hospitalId, gatingCriticalOrder.id, primaryDoctor.id, {
        comment: 'Reviewed',
      });
      await reviewResult(hospitalId, gatingNormalOrder.id, primaryDoctor.id, {
        comment: 'Reviewed',
      });

      // 3. Re-check gating
      const check2 = await checkResultsGating(hospitalId, gatingEncounter.id);
      expect(check2.canDischarge).toBe(true);
      expect(check2.unacknowledgedCritical.length).toBe(0);
      expect(check2.unreviewedResults.length).toBe(0);
      expect(check2.reasons.length).toBe(0);
    });
  });

  describe('8. Order Sets (Favourites)', () => {
    let orderSetId: string;

    it('saves a customized order set template', async () => {
      const orderSet = await saveOrderSet(hospitalId, primaryDoctor.id, {
        name: 'Pre-Op Laparoscopic Cholecystectomy Package',
        shared: true,
        items: [
          {
            orderType: 'lab',
            serviceCode: 'CBC-PREOP',
            serviceName: 'Complete Blood Count (Pre-op)',
            priority: 'routine',
          },
          {
            orderType: 'radiology',
            serviceCode: 'CXR-PREOP',
            serviceName: 'Chest X-Ray PA (Pre-op)',
            priority: 'routine',
          },
          {
            orderType: 'diet',
            serviceCode: 'DIET-NPO',
            serviceName: 'NPO 6 Hours Prior to Surgery',
            priority: 'routine',
            details: { diet_type: 'npo' },
          },
        ],
      });

      expect(orderSet.id).toBeDefined();
      expect(orderSet.name).toBe('Pre-Op Laparoscopic Cholecystectomy Package');
      expect(orderSet.shared).toBe(true);
      orderSetId = orderSet.id;
    });

    it('lists order sets available to the doctor', async () => {
      const sets = await listOrderSets(hospitalId, primaryDoctor.id);
      expect(sets.length).toBeGreaterThanOrEqual(1);
      const found = sets.find((s) => s.id === orderSetId);
      expect(found).toBeDefined();
    });

    it('applies an order set to an encounter, placing all orders at once', async () => {
      const placed = await applyOrderSet(
        hospitalId,
        testEncounter.id,
        orderSetId,
        primaryDoctor.id,
      );

      expect(placed).toHaveLength(3);
      expect(placed[0].serviceCode).toBe('CBC-PREOP');
      expect(placed[1].serviceCode).toBe('CXR-PREOP');
      expect(placed[2].serviceCode).toBe('DIET-NPO');
    });

    it('deletes an order set', async () => {
      const res = await deleteOrderSet(hospitalId, orderSetId, primaryDoctor.id);
      expect(res.success).toBe(true);

      const sets = await listOrderSets(hospitalId, primaryDoctor.id);
      expect(sets.find((s) => s.id === orderSetId)).toBeUndefined();
    });
  });
});
