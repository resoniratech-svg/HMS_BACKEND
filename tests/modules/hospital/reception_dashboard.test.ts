import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  uniq,
  randomMobile,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';

describe('Receptionist Portal Module 1: Front Desk Operational Dashboard', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let receptionistToken: string;
  let receptionistUser: any;
  let doctorUser: any;
  let opdDepartment: any;
  let counterLocation: any;
  let openLedger: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['dashboard', 'registration', 'billing', 'opd', 'ipd', 'emergency'],
    });

    opdDepartment = await prisma.department.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `OPD-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Internal Medicine OPD',
        deptType: 'clinical',
        status: 'active',
      },
    });

    const receptionistRole = await prisma.role.findFirst({
      where: {
        hospitalId: fixture.hospital.id,
        OR: [{ code: 'receptionist' }, { baseRoleCode: 'receptionist' }],
      },
    });

    receptionistUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Dashboard Receptionist',
        email: `recep.dash.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'receptionist',
        roleId: receptionistRole?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
      },
    });

    doctorUser = await prisma.user.create({
      data: {
        hospitalId: fixture.hospital.id,
        name: 'Dr. Dashboard Specialist',
        email: `dr.dash.${uniq()}@test.local`,
        mobile: randomMobile(),
        role: 'doctor',
        passwordHash: await hashPassword(PASSWORD),
        departmentId: opdDepartment.id,
        status: 'active',
      },
    });

    counterLocation = await prisma.location.create({
      data: {
        hospitalId: fixture.hospital.id,
        code: `CTR-${uniq().slice(0, 4).toUpperCase()}`,
        name: 'Main Reception Counter 1',
        locationType: 'counter',
        status: 'active',
      },
    });

    // Login receptionist
    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: receptionistUser.email, password: PASSWORD });
    receptionistToken = loginRes.body.data.accessToken;

    // Open a cash ledger
    openLedger = await prisma.cashLedger.create({
      data: {
        hospitalId: fixture.hospital.id,
        ledgerNo: `CSH-${uniq().slice(0, 6)}`,
        counterId: counterLocation.id,
        userId: receptionistUser.id,
        shiftName: 'Morning Shift',
        openingBalance: 1500,
        status: 'open',
      },
    });
  });

  afterAll(async () => {
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  it('retrieves the complete Receptionist Operational Dashboard (Module 1)', async () => {
    const res = await request(app)
      .get(`${HOSPITAL_API}/reception/dashboard`)
      .set('Authorization', `Bearer ${receptionistToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const data = res.body.data;
    expect(data).toHaveProperty('kpis');
    expect(data.kpis).toHaveProperty('appointmentsToday');
    expect(data.kpis).toHaveProperty('walkInsToday');
    expect(data.kpis).toHaveProperty('unpaidOrdersCount');
    expect(data.kpis).toHaveProperty('pendingAdmissionsCount');
    expect(data.kpis).toHaveProperty('bedsAvailableByType');
    expect(data.kpis).toHaveProperty('dischargesPending');
    expect(data.kpis).toHaveProperty('lowDepositsCount');
    expect(data.kpis).toHaveProperty('flaggedBillsCount');
    expect(data.kpis).toHaveProperty('activePreAlertsCount');

    // Drawer info
    expect(data).toHaveProperty('myCashLedger');
    expect(data.myCashLedger.hasOpenLedger).toBe(true);
    expect(data.myCashLedger.ledgerId).toBe(openLedger.id);
    expect(data.myCashLedger.openingBalance).toBe(1500);

    // Quick actions
    expect(data).toHaveProperty('quickActionLists');
    expect(data.quickActionLists).toHaveProperty('waitingQueue');
    expect(data.quickActionLists).toHaveProperty('admissionRequests');
    expect(data.quickActionLists).toHaveProperty('discharges');
    expect(data.quickActionLists).toHaveProperty('unpaidOrders');
    expect(data.quickActionLists).toHaveProperty('flaggedBills');
  });
});
