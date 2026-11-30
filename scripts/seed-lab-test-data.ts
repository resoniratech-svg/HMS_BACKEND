import { prisma } from '../src/db/prisma';

async function main() {
  const hospitalId = '73c070fe-523f-4bae-8d79-90ea7181e2e9';
  const patientId = 'a5d7b779-438b-4954-aaf9-ad4c46a21085';
  const encounterId = '0a7faa95-38d6-462c-9b84-7f9bd0ce04bd';
  const doctorId = 'be90fd01-2675-4b63-9def-cc295b13ea33';
  const now = new Date();

  // 0. Lab Test Master Items (CBC, LYTES, GLU)
  const cbcMaster = await prisma.masterItem.upsert({
    where: { id: 'daaaaaaa-2222-3333-4444-555555555551' },
    update: { status: 'active' },
    create: {
      id: 'daaaaaaa-2222-3333-4444-555555555551',
      hospitalId,
      masterType: 'lab_test',
      code: 'CBC',
      name: 'Complete Blood Count',
      status: 'active',
      data: {
        section: 'haematology',
        sample_type: 'whole_blood',
        container: 'edta',
        volume_ml: 3.0,
        parameters: [
          {
            code: 'HB',
            name: 'Hemoglobin',
            unit: 'g/dL',
            decimals: 1,
            result_type: 'number',
            critical_low: 7.0,
            critical_high: 20.0,
            ranges: [{ gender: 'all', age_from_days: 0, age_to_days: 43800, low: 12.0, high: 16.0 }],
          },
          {
            code: 'WBC',
            name: 'Total Leucocyte Count',
            unit: 'cells/cu.mm',
            decimals: 0,
            result_type: 'number',
            critical_low: 2000,
            critical_high: 30000,
            ranges: [{ gender: 'all', age_from_days: 0, age_to_days: 43800, low: 4000, high: 11000 }],
          },
          {
            code: 'PLT',
            name: 'Platelet Count',
            unit: 'lakhs/cu.mm',
            decimals: 2,
            result_type: 'number',
            critical_low: 0.5,
            critical_high: 10.0,
            ranges: [{ gender: 'all', age_from_days: 0, age_to_days: 43800, low: 1.5, high: 4.5 }],
          },
        ],
        version: 1,
      },
    },
  });

  const gluMaster = await prisma.masterItem.upsert({
    where: { id: 'daaaaaaa-2222-3333-4444-555555555552' },
    update: { status: 'active' },
    create: {
      id: 'daaaaaaa-2222-3333-4444-555555555552',
      hospitalId,
      masterType: 'lab_test',
      code: 'GLU',
      name: 'Fasting Blood Glucose',
      status: 'active',
      data: {
        section: 'biochemistry',
        sample_type: 'plasma',
        container: 'fluoride',
        volume_ml: 2.0,
        fasting_required: true,
        parameters: [
          {
            code: 'GLU',
            name: 'Fasting Blood Sugar',
            unit: 'mg/dL',
            decimals: 0,
            result_type: 'number',
            critical_low: 50,
            critical_high: 400,
            ranges: [{ gender: 'all', age_from_days: 0, age_to_days: 43800, low: 70, high: 100 }],
          },
        ],
        version: 1,
      },
    },
  });

  // 1. Routine CBC Order (orderId for Worklist, Collection, Cancel)
  const order1 = await prisma.serviceOrder.upsert({
    where: { id: 'b1111111-2222-3333-4444-555555555551' },
    update: { labStatus: 'to_collect', status: 'placed' },
    create: {
      id: 'b1111111-2222-3333-4444-555555555551',
      hospitalId,
      patientId,
      encounterId,
      orderedBy: doctorId,
      orderNo: 'ORD-2026-CBC-001',
      orderType: 'lab',
      serviceCode: 'CBC',
      serviceName: 'Complete Blood Count',
      priority: 'routine',
      status: 'placed',
      labStatus: 'to_collect',
      tatDueAt: new Date(now.getTime() + 4 * 3600000),
    },
  });

  // 2. STAT Electrolytes Order (orderId for STAT Board, Critical call-log)
  const order2 = await prisma.serviceOrder.upsert({
    where: { id: 'b1111111-2222-3333-4444-555555555552' },
    update: { labStatus: 'in_process', priority: 'stat', status: 'in_progress', isCritical: true },
    create: {
      id: 'b1111111-2222-3333-4444-555555555552',
      hospitalId,
      patientId,
      encounterId,
      orderedBy: doctorId,
      orderNo: 'ORD-2026-STAT-002',
      orderType: 'lab',
      serviceCode: 'ELECTROLYTES',
      serviceName: 'Serum Electrolytes (Na, K, Cl)',
      priority: 'stat',
      status: 'in_progress',
      labStatus: 'in_process',
      isCritical: true,
      tatDueAt: new Date(now.getTime() + 45 * 60000),
    },
  });

  // 3. Glucose Order linked to collected specimen
  const order3 = await prisma.serviceOrder.upsert({
    where: { id: 'b1111111-2222-3333-4444-555555555553' },
    update: { labStatus: 'collected', status: 'in_progress' },
    create: {
      id: 'b1111111-2222-3333-4444-555555555553',
      hospitalId,
      patientId,
      encounterId,
      orderedBy: doctorId,
      orderNo: 'ORD-2026-GLU-003',
      orderType: 'lab',
      serviceCode: 'GLU',
      serviceName: 'Blood Glucose Fasting',
      priority: 'routine',
      status: 'in_progress',
      labStatus: 'collected',
      tatDueAt: new Date(now.getTime() + 2 * 3600000),
    },
  });

  // 4. Accessioned Specimen
  const spec = await prisma.specimen.upsert({
    where: { hospitalId_barcode: { hospitalId, barcode: 'BC-2026-0001' } },
    update: { status: 'collected' },
    create: {
      hospitalId,
      patientId,
      encounterId,
      barcode: 'BC-2026-0001',
      orderIds: ['b1111111-2222-3333-4444-555555555553'],
      sampleType: 'Fluoride Plasma',
      container: 'Gray Top Tube',
      section: 'biochemistry',
      collectedAt: now,
      status: 'collected',
    },
  });

  // 5. Blood Donor
  const donor = await prisma.bloodDonor.upsert({
    where: { id: 'd1111111-2222-3333-4444-555555555551' },
    update: { status: 'active' },
    create: {
      id: 'd1111111-2222-3333-4444-555555555551',
      hospitalId,
      donorNo: 'DNR-2026-001',
      fullName: 'Karan Malhotra',
      gender: 'male',
      dob: new Date('1994-08-15'),
      mobile: '9811223344',
      bloodGroup: 'B+',
      donorType: 'voluntary',
      status: 'active',
    },
  });

  // 6. Blood Unit
  const bloodUnit = await prisma.bloodUnit.upsert({
    where: { id: 'bbbbbbbb-2222-3333-4444-555555555551' },
    update: { status: 'available' },
    create: {
      id: 'bbbbbbbb-2222-3333-4444-555555555551',
      hospitalId,
      unitNo: 'BU-2026-B-0089',
      bloodGroup: 'B+',
      component: 'prbc',
      volumeMl: 300,
      collectedAt: new Date(now.getTime() - 2 * 24 * 3600000),
      expiresAt: new Date(now.getTime() + 35 * 24 * 3600000),
      status: 'available',
      tests: { tti: 'non_reactive' },
    },
  });

  // 7. Crossmatch Requisition
  const crossmatch = await prisma.crossmatch.upsert({
    where: { id: 'c1111111-2222-3333-4444-555555555551' },
    update: { status: 'requested' },
    create: {
      id: 'c1111111-2222-3333-4444-555555555551',
      hospitalId,
      patientId,
      encounterId,
      orderId: order1.id,
      crossmatchNo: 'XM-2026-001',
      patientGroup: 'B+',
      component: 'prbc',
      unitsRequested: 1,
      urgency: 'routine',
      status: 'requested',
    },
  });

  // 8. Home Collection Task
  const task = await prisma.task.upsert({
    where: { id: 'eeeeeeee-2222-3333-4444-555555555551' },
    update: { status: 'pending' },
    create: {
      id: 'eeeeeeee-2222-3333-4444-555555555551',
      hospitalId,
      patientId,
      encounterId,
      taskNo: 'TSK-HOME-001',
      taskType: 'home_collection',
      sourceType: 'service_order',
      title: 'Home Sample Collection for Sunita Sharma',
      status: 'pending',
      priority: 'normal',
      dueAt: new Date(now.getTime() + 24 * 3600000),
      details: {
        order_ids: [order1.id],
        contact_phone: '9876543210',
        address: { line1: 'Flat 302, Green Glen Apartments', city: 'Bengaluru', pincode: '560103' },
      },
    },
  });

  // 9. Approved Lab Report (for Report PDF/Send endpoints)
  const report = await prisma.labReport.upsert({
    where: { id: 'faaaaaaa-2222-3333-4444-555555555551' },
    update: { status: 'approved' },
    create: {
      id: 'faaaaaaa-2222-3333-4444-555555555551',
      hospitalId,
      orderId: order3.id,
      patientId,
      encounterId,
      reportNo: 'REP-2026-GLU-001',
      version: 1,
      reportKind: 'standard',
      status: 'approved',
      approvedBy: doctorId,
      approvedAt: now,
      interpretation: 'Blood glucose normal fasting',
      details: {
        summary: 'Blood glucose normal fasting',
        results: [{ parameterCode: 'GLU', name: 'Fasting Blood Sugar', value: 94, unit: 'mg/dL', flag: 'normal' }],
      },
    },
  });

  console.log('=== SEEDED LAB TEST IDS ===');
  console.log('hospitalId:', hospitalId);
  console.log('patientId:', patientId);
  console.log('orderId (Routine):', order1.id);
  console.log('orderId (STAT):', order2.id);
  console.log('orderId (Collected):', order3.id);
  console.log('specimenBarcode:', spec.barcode);
  console.log('donorId:', donor.id);
  console.log('bloodUnitId:', bloodUnit.id);
  console.log('crossmatchId:', crossmatch.id);
  console.log('taskId (Home Collection):', task.id);
  console.log('reportId:', report.id);
}

main().finally(() => prisma.$disconnect());
