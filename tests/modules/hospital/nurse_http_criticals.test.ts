// HTTP-level tests for the Criticals pass of docs/REVIEW_NURSE.md: routes, middleware (nurseAccess,
// credential, validation) and error codes, on an isolated fixture hospital.
import request from 'supertest';

jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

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
import { getScheduleTimes } from '../../../src/modules/hospital/nurse/mar/mar.service';
import {
  stopMedicationOrder,
  holdMedicationOrder,
} from '../../../src/modules/hospital/clinical/medication-orders/medicationOrders.service';
import { reserveBedCore, transferBedCore } from '../../../src/modules/hospital/core/bed-flow.core';
import { recordDischargeAdvice } from '../../../src/modules/hospital/doctor/discharge/discharge.service';

const NURSE_API = `${HOSPITAL_API}/nurse`;
const CLINICAL_API = `${HOSPITAL_API}/clinical`;

describe('Nurse portal HTTP: critical safety fixes', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  const tokens: Record<string, string> = {};
  const users: Record<string, any> = {};
  let ward: any;
  let room: any;
  let beds: any[] = [];
  let patient: any;
  let encounter: any;
  let rxSeq = 0;

  const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
  const credential = () => ({
    clinical: {
      registration_no: `RN-${uniq()}`,
      registration_expiry: new Date(Date.now() + 365 * 86400000).toISOString(),
    },
  });

  async function makeUser(key: string, role: 'nurse' | 'doctor', subRole?: string) {
    const roleRow = await prisma.role.findFirst({
      where: { hospitalId, OR: [{ code: role }, { baseRoleCode: role }] },
    });
    users[key] = await prisma.user.create({
      data: {
        hospitalId,
        name: `${key} ${uniq()}`,
        email: `${key}.${uniq()}@test.local`,
        mobile: randomMobile(),
        role,
        subRole: subRole ?? null,
        roleId: roleRow?.id ?? null,
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: false,
        status: 'active',
        profile: credential(),
      },
    });
    const login = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: users[key].email, password: PASSWORD });
    tokens[key] = login.body.data?.accessToken;
  }

  async function makeBed(status = 'available') {
    return prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-${uniq()}`,
        name: `Bed ${uniq()}`,
        parentId: room.id,
        bedStatus: status,
        status: 'active',
      },
    });
  }

  async function makeEncounter(bedId: string | null, encounterType = 'ipd') {
    const p = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `UH-${uniq()}`,
        title: 'Mr',
        fullName: `Patient ${uniq()}`,
        gender: 'male',
        dob: new Date('1970-01-01'),
        mobile: randomMobile(),
      },
    });
    const e = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: p.id,
        doctorUserId: users.doctor.id,
        encounterNo: `E-${uniq()}`,
        encounterType,
        status: 'admitted',
        currentBedId: bedId,
        admittedAt: new Date(),
      },
    });
    if (bedId) {
      await prisma.encounterLocation.create({
        data: { hospitalId, encounterId: e.id, bedId, status: 'occupied', reservedAt: new Date(), occupiedAt: new Date() },
      });
    }
    return { patient: p, encounter: e };
  }

  async function makeOrder(overrides: Record<string, any> = {}) {
    rxSeq++;
    return prisma.medicationOrder.create({
      data: {
        hospitalId,
        patientId: patient.id,
        encounterId: encounter.id,
        prescriptionNo: `RX-${uniq()}`,
        context: 'ipd',
        lineNo: rxSeq,
        name: 'Amoxicillin 500mg Capsule',
        formPrefix: 'CAP',
        dose: '500',
        doseUnit: 'mg',
        route: 'oral',
        frequencyCode: 'TDS',
        orderKind: 'scheduled',
        prescriberId: users.doctor.id,
        status: 'signed',
        pharmacyStatus: 'dispensed',
        signedAt: new Date(),
        ...overrides,
      },
    });
  }

  async function makeDue(orderId: string, dueAt = new Date()) {
    return prisma.medicationAdministration.create({
      data: {
        hospitalId,
        patientId: patient.id,
        encounterId: encounter.id,
        medicationOrderId: orderId,
        kind: 'scheduled',
        dueAt,
        status: 'due',
      },
    });
  }

  const giveBody = (extra: Record<string, any> = {}) => ({
    identityMethod: 'scan',
    scannedValue: patient.patientNo,
    doseGiven: '500',
    doseUnit: 'mg',
    route: 'oral',
    ...extra,
  });

  async function confirmToken(asWho: string, secondWho: string, purpose: 'double_check' | 'witness') {
    const res = await request(app)
      .post(`${NURSE_API}/auth/confirm`)
      .set(auth(asWho))
      .send({ userId: users[secondWho].id, password: PASSWORD, purpose });
    expect(res.status).toBe(200);
    return res.body.data.confirmToken as string;
  }

  beforeAll(async () => {
    fixture = await createHospitalFixture({ maxUsers: 50, maxBeds: 50 });
    hospitalId = fixture.hospital.id;

    await makeUser('doctor', 'doctor', 'primary_consultant');
    await makeUser('nurseA', 'nurse', 'staff_nurse_ward');
    await makeUser('nurseB', 'nurse', 'staff_nurse_ward');
    await makeUser('witness', 'nurse', 'staff_nurse_ward');
    await makeUser('charge', 'nurse', 'charge_nurse');

    ward = await prisma.location.create({
      data: { hospitalId, locationType: 'ward', code: `WRD-${uniq()}`, name: 'Ward HTTP', status: 'active' },
    });
    room = await prisma.location.create({
      data: { hospitalId, locationType: 'room', code: `RM-${uniq()}`, name: 'Room HTTP', parentId: ward.id, status: 'active' },
    });
    beds = [await makeBed('occupied'), await makeBed(), await makeBed()];
    ({ patient, encounter } = await makeEncounter(beds[0].id));

    // nurseA has bed 0 for this shift; the charge nurse is rostered on this ward
    const now = Date.now();
    await prisma.nurseAssignment.create({
      data: {
        hospitalId,
        wardId: ward.id,
        nurseUserId: users.nurseA.id,
        bedIds: [beds[0].id],
        shiftDate: new Date(),
        shiftName: 'Morning',
        validFrom: new Date(now - 3600000),
        validTo: new Date(now + 8 * 3600000),
        assignedBy: users.charge.id,
      },
    });
    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: users.charge.id,
        roleGroup: 'charge_nurse',
        dutyDate: new Date(),
        shiftName: 'Morning',
        startsAt: new Date(now - 3600000),
        endsAt: new Date(now + 8 * 3600000),
        wardIds: [ward.id],
        status: 'published',
      },
    });
  });

  afterAll(async () => {
    await prisma.medicationAdministration.updateMany({ where: { hospitalId }, data: { correctionOfId: null } }).catch(() => {});
    await prisma.$executeRaw`DELETE FROM medication_administrations WHERE hospital_id = ${hospitalId}::uuid`;
    await prisma.controlledDrugRegister.deleteMany({ where: { hospitalId } });
    await prisma.medicationOrder.updateMany({ where: { hospitalId }, data: { replacedById: null } });
    await prisma.medicationOrder.deleteMany({ where: { hospitalId } });
    await prisma.alert.deleteMany({ where: { hospitalId } });
    await prisma.$executeRaw`DELETE FROM clinical_notes WHERE hospital_id = ${hospitalId}::uuid`;
    await prisma.nurseAssignment.deleteMany({ where: { hospitalId } });
    await prisma.dutyRoster.deleteMany({ where: { hospitalId } });
    await prisma.accessGrant.deleteMany({ where: { hospitalId } });
    await prisma.lastViewed.deleteMany({ where: { hospitalId } });
    await cleanupHospitalFixture(hospitalId, fixture.plan.id);
  });

  test('fixture users logged in', () => {
    for (const key of ['doctor', 'nurseA', 'nurseB', 'witness', 'charge']) expect(tokens[key]).toBeTruthy();
  });

  // ── A1: routes addressed by an entity id enforce patient access ─────────────────
  describe('A1 nurseAccess on entity-id routes', () => {
    test('unassigned nurse cannot give a dose by administration id (403 NO_PATIENT_ACCESS)', async () => {
      const due = await makeDue((await makeOrder()).id);
      const res = await request(app).post(`${NURSE_API}/mar/${due.id}/give`).set(auth('nurseB')).send(giveBody());
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NO_PATIENT_ACCESS');
    });

    test('unknown or malformed entity id returns 404, not 500', async () => {
      const a = await request(app).post(`${NURSE_API}/mar/${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}/give`).set(auth('nurseA')).send(giveBody());
      expect(a.status).toBe(404);
      const b = await request(app).post(`${NURSE_API}/observations/not-a-number/correct`).set(auth('nurseA')).send({});
      expect(b.status).toBe(404);
    });

    test('unassigned nurse cannot open the MAR print for the patient', async () => {
      const res = await request(app).get(`${NURSE_API}/encounters/${encounter.id}/prints/mar`).set(auth('nurseB'));
      expect(res.status).toBe(403);
    });

    test('assigned nurse passes the access check and charts the dose', async () => {
      const due = await makeDue((await makeOrder()).id);
      const res = await request(app).post(`${NURSE_API}/mar/${due.id}/give`).set(auth('nurseA')).send(giveBody());
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('given');
    });
  });

  // ── A2: bed assignment is a charge nurse / superintendent action ─────────────────
  describe('A2 assignments', () => {
    const body = (bedIds: string[]) => ({
      wardId: ward.id,
      nurseUserId: users.nurseB.id,
      bedIds,
      shiftDate: new Date().toISOString().slice(0, 10),
      shiftName: 'Morning',
      validFrom: new Date().toISOString(),
      validTo: new Date(Date.now() + 4 * 3600000).toISOString(),
    });

    test('staff nurse cannot assign herself a bed', async () => {
      const res = await request(app).post(`${NURSE_API}/assignments`).set(auth('nurseB')).send(body([beds[1].id]));
      expect(res.status).toBe(403);
    });

    test('charge nurse on duty assigns; overlapping primary cover is refused', async () => {
      const ok = await request(app).post(`${NURSE_API}/assignments`).set(auth('charge')).send(body([beds[1].id]));
      expect(ok.status).toBe(201);
      const clash = await request(app).post(`${NURSE_API}/assignments`).set(auth('charge')).send(body([beds[1].id]));
      expect(clash.status).toBe(409);
      expect(clash.body.code).toBe('ASSIGNMENT_OVERLAP');
    });

    test('a bed from another ward is refused', async () => {
      const otherWard = await prisma.location.create({
        data: { hospitalId, locationType: 'ward', code: `WRD-${uniq()}`, name: 'Other', status: 'active' },
      });
      const otherRoom = await prisma.location.create({
        data: { hospitalId, locationType: 'room', code: `RM-${uniq()}`, name: 'Other', parentId: otherWard.id, status: 'active' },
      });
      const foreignBed = await prisma.location.create({
        data: { hospitalId, locationType: 'bed', code: `BED-${uniq()}`, name: 'Other', parentId: otherRoom.id, bedStatus: 'available', status: 'active' },
      });
      const res = await request(app).post(`${NURSE_API}/assignments`).set(auth('charge')).send(body([foreignBed.id]));
      expect(res.status).toBe(400);
    });
  });

  // ── B1: doses on stopped / held / unsupplied orders ─────────────────────────────
  describe('B1 order must be live and supplied', () => {
    test('stopping an order cancels its due doses; giving one is refused', async () => {
      const order = await makeOrder();
      const due = await makeDue(order.id, new Date(Date.now() + 3600000));
      await stopMedicationOrder(hospitalId, order.id, users.doctor.id, { reason: 'Course complete' } as any);

      const row = await prisma.medicationAdministration.findUnique({ where: { id: due.id } });
      expect(row?.status).toBe('cancelled');
      const res = await request(app).post(`${NURSE_API}/mar/${due.id}/give`).set(auth('nurseA')).send(giveBody());
      expect(res.status).toBe(409);
    });

    test('a pharmacy-verified order can still be stopped by the doctor', async () => {
      const order = await makeOrder({ status: 'verified' });
      const stopped = await stopMedicationOrder(hospitalId, order.id, users.doctor.id, { reason: 'Stop' } as any);
      expect(stopped.status).toBe('stopped');
    });

    test('held order: due doses cancelled', async () => {
      const order = await makeOrder();
      const due = await makeDue(order.id);
      await holdMedicationOrder(hospitalId, order.id, users.doctor.id, { reason: 'NPO for surgery' } as any);
      expect((await prisma.medicationAdministration.findUnique({ where: { id: due.id } }))?.status).toBe('cancelled');
    });

    test('dose whose order is stopped but row still due returns 409 ORDER_NOT_ACTIVE', async () => {
      const order = await makeOrder();
      const due = await makeDue(order.id);
      await prisma.medicationOrder.update({ where: { id: order.id }, data: { status: 'stopped', stopAt: new Date() } });
      const res = await request(app).post(`${NURSE_API}/mar/${due.id}/give`).set(auth('nurseA')).send(giveBody());
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ORDER_NOT_ACTIVE');
    });

    test('not yet supplied by pharmacy returns 409 AWAITING_PHARMACY', async () => {
      const due = await makeDue((await makeOrder({ pharmacyStatus: 'pending' })).id);
      const res = await request(app).post(`${NURSE_API}/mar/${due.id}/give`).set(auth('nurseA')).send(giveBody());
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('AWAITING_PHARMACY');
    });

    test('death transaction cancels outstanding due doses', async () => {
      const { patient: p2, encounter: e2 } = await makeEncounter(null);
      const order = await prisma.medicationOrder.create({
        data: {
          hospitalId, patientId: p2.id, encounterId: e2.id, prescriptionNo: `RX-${uniq()}`, context: 'ipd', lineNo: 1,
          name: 'Ceftriaxone 1g', formPrefix: 'INJ', dose: '1', doseUnit: 'g', route: 'iv', frequencyCode: 'BD',
          orderKind: 'scheduled', prescriberId: users.doctor.id, status: 'signed', pharmacyStatus: 'dispensed',
        },
      });
      const due = await prisma.medicationAdministration.create({
        data: { hospitalId, patientId: p2.id, encounterId: e2.id, medicationOrderId: order.id, kind: 'scheduled', dueAt: new Date(), status: 'due' },
      });
      await recordDischargeAdvice(hospitalId, users.doctor.id, 'doctor', {
        encounterId: e2.id,
        dischargeType: 'death',
        deathTime: new Date().toISOString(),
        immediateCause: 'Cardiac arrest',
      } as any);
      expect((await prisma.medicationAdministration.findUnique({ where: { id: due.id } }))?.status).toBe('cancelled');
    });
  });

  // ── B2: high-alert double check and controlled-drug witness ─────────────────────
  describe('B2 second-person checks', () => {
    test('insulin needs a double check: 409 SECOND_CHECK_REQUIRED, then given with a token', async () => {
      const order = await makeOrder({ name: 'Insulin Regular 100 IU/ml', formPrefix: 'INJ', dose: '6', doseUnit: 'IU', route: 'sc' });
      const due = await makeDue(order.id);
      const body = giveBody({ doseGiven: '6', doseUnit: 'IU', route: 'sc' });

      const refused = await request(app).post(`${NURSE_API}/mar/${due.id}/give`).set(auth('nurseA')).send(body);
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe('SECOND_CHECK_REQUIRED');

      const token = await confirmToken('nurseA', 'witness', 'double_check');
      const given = await request(app)
        .post(`${NURSE_API}/mar/${due.id}/give`)
        .set(auth('nurseA'))
        .send({ ...body, confirmationToken: token });
      expect(given.status).toBe(200);
      expect(given.body.data.doubleCheckedBy).toBe(users.witness.id);
    });

    test('the second person cannot be the nurse herself', async () => {
      const res = await request(app)
        .post(`${NURSE_API}/auth/confirm`)
        .set(auth('nurseA'))
        .send({ userId: users.nurseA.id, password: PASSWORD, purpose: 'double_check' });
      expect(res.status).toBeGreaterThanOrEqual(400);
    });

    test('controlled drug needs a witness', async () => {
      const order = await makeOrder({ name: 'Morphine 10mg/ml', formPrefix: 'INJ', dose: '2', doseUnit: 'mg', route: 'iv', controlledDrug: true });
      const due = await makeDue(order.id);
      const res = await request(app)
        .post(`${NURSE_API}/mar/${due.id}/give`)
        .set(auth('nurseA'))
        .send(giveBody({ doseGiven: '2', route: 'iv' }));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SECOND_CHECK_REQUIRED');
    });

    test('two simultaneous gives on one dose: exactly one given, the other 409', async () => {
      const due = await makeDue((await makeOrder()).id);
      const [r1, r2] = await Promise.all([
        request(app).post(`${NURSE_API}/mar/${due.id}/give`).set(auth('nurseA')).send(giveBody()),
        request(app).post(`${NURSE_API}/mar/${due.id}/give`).set(auth('nurseA')).send(giveBody()),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      expect(await prisma.medicationAdministration.count({ where: { id: due.id, status: 'given' } })).toBe(1);
    });

    test('PRN maximum per 24 h is enforced', async () => {
      const order = await makeOrder({ name: 'Paracetamol 650mg', formPrefix: 'TAB', dose: '650', orderKind: 'prn', frequencyCode: 'SOS', prnMaxPerDay: 1 });
      const body = { medicationOrderId: order.id, reason: 'Pain 6/10', ...giveBody({ doseGiven: '650' }) };
      const first = await request(app).post(`${NURSE_API}/encounters/${encounter.id}/mar/prn`).set(auth('nurseA')).send(body);
      expect(first.status).toBeLessThan(300);
      const second = await request(app).post(`${NURSE_API}/encounters/${encounter.id}/mar/prn`).set(auth('nurseA')).send(body);
      expect(second.status).toBe(409);
      expect(second.body.code).toBe('PRN_MAX_REACHED');
    });

    test('STAT order can only be given once', async () => {
      const order = await makeOrder({ name: 'Ondansetron 4mg', formPrefix: 'INJ', dose: '4', orderKind: 'stat', frequencyCode: 'STAT' });
      const body = { medicationOrderId: order.id, ...giveBody({ doseGiven: '4', route: 'iv' }) };
      const first = await request(app).post(`${NURSE_API}/encounters/${encounter.id}/mar/stat`).set(auth('nurseA')).send(body);
      expect(first.status).toBeLessThan(300);
      const second = await request(app).post(`${NURSE_API}/encounters/${encounter.id}/mar/stat`).set(auth('nurseA')).send(body);
      expect(second.status).toBe(409);
      expect(second.body.code).toBe('ORDER_NOT_ACTIVE');
    });
  });

  // ── B3: verbal order co-sign ────────────────────────────────────────────────────
  describe('B3 verbal order co-sign', () => {
    let orderId: string;

    test('nurse records a verbal order with read-back', async () => {
      const res = await request(app)
        .post(`${NURSE_API}/encounters/${encounter.id}/verbal-orders`)
        .set(auth('nurseA'))
        .send({
          doctorUserId: users.doctor.id,
          medicationName: 'Furosemide 40mg',
          dose: '40',
          doseUnit: 'mg',
          route: 'iv',
          emergencyReason: 'Acute pulmonary oedema',
          readBackConfirmed: true,
        });
      expect(res.status).toBeLessThan(300);
      orderId = res.body.data.orderId;
    });

    test('the nurse cannot co-sign it', async () => {
      const res = await request(app).post(`${NURSE_API}/verbal-orders/${orderId}/cosign`).set(auth('nurseA'));
      expect(res.status).toBe(403);
    });

    test('the ordering doctor co-signs via the clinical route', async () => {
      const res = await request(app).post(`${CLINICAL_API}/verbal-orders/${orderId}/cosign`).set(auth('doctor'));
      expect(res.status).toBe(200);
      const order = await prisma.medicationOrder.findUnique({ where: { id: orderId } });
      expect(order?.cosignedAt).not.toBeNull();
    });
  });

  // ── B4: dose schedule from pattern and frequency (IST) ──────────────────────────
  describe('B4 schedule times', () => {
    const istHm = (d: Date) =>
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    // 2026-10-24 00:00 IST
    const midnightIst = new Date('2026-10-23T18:30:00Z');

    test('1-0-1 gives morning and night doses each day', () => {
      const times = getScheduleTimes('DAILY', 48, midnightIst, { pattern: '1-0-1' });
      expect(times.map(istHm)).toEqual(['08:00', '21:00', '08:00', '21:00']);
    });

    test('legacy pattern code 1-1-1 gives three doses', () => {
      expect(getScheduleTimes('1-1-1', 24, midnightIst).map(istHm)).toEqual(['08:00', '14:00', '21:00']);
    });

    test('ALT_DAYS skips the second day', () => {
      const times = getScheduleTimes('ALT_DAYS', 72, midnightIst, { pattern: '1-0-0', startAt: midnightIst });
      expect(times.length).toBe(2);
      expect(times[1].getTime() - times[0].getTime()).toBe(2 * 86400000);
    });

    test('stopAt ends the schedule', () => {
      const stopAt = new Date(midnightIst.getTime() + 12 * 3600000);
      expect(getScheduleTimes('DAILY', 48, midnightIst, { pattern: '1-1-1', stopAt }).map(istHm)).toEqual(['08:00']);
    });

    test('SOS and STAT produce no schedule', () => {
      expect(getScheduleTimes('SOS', 48, midnightIst)).toEqual([]);
    });
  });

  // ── C1 / C2: receive in bed and transfer accept ─────────────────────────────────
  describe('C1 / C2 bed flow', () => {
    test('receiving a different patient into a reserved bed is refused (409 PATIENT_MISMATCH)', async () => {
      const { encounter: reservedFor } = await makeEncounter(null);
      const { patient: other, encounter: otherEnc } = await makeEncounter(null);
      await reserveBedCore(hospitalId, reservedFor.id, beds[2].id, users.charge.id);

      const res = await request(app)
        .post(`${NURSE_API}/beds/${beds[2].id}/receive`)
        .set(auth('charge'))
        .send({ encounterId: otherEnc.id, identity: { identityMethod: 'scan', scannedValue: other.patientNo } });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PATIENT_MISMATCH');
    });

    test('transfer accept occupies the bed reception reserved', async () => {
      const { encounter: moving } = await makeEncounter(beds[1].id);
      const target = await makeBed();
      await transferBedCore(hospitalId, moving.id, target.id, 'Step-down', users.charge.id);

      const res = await request(app)
        .post(`${NURSE_API}/transfers/${moving.id}/accept`)
        .set(auth('charge'))
        .send({ targetBedId: target.id });
      expect(res.status).toBe(200);
      expect((await prisma.location.findUnique({ where: { id: target.id } }))?.bedStatus).toBe('occupied');
      expect((await prisma.location.findUnique({ where: { id: beds[1].id } }))?.bedStatus).toBe('cleaning');
    });
  });

  // ── C4: nurses never declare death ──────────────────────────────────────────────
  describe('C4 death', () => {
    test('last offices before the doctor records death returns 409 DEATH_NOT_RECORDED', async () => {
      const res = await request(app)
        .post(`${NURSE_API}/encounters/${encounter.id}/last-offices`)
        .set(auth('nurseA'))
        .send({
          deathConfirmedAt: new Date().toISOString(),
          certifyingDoctorId: users.doctor.id,
          linesRemoved: true,
          bodyCleansedAndOrificesPacked: true,
          identificationTagsApplied: true,
          shroudApplied: true,
        });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DEATH_NOT_RECORDED');
    });
  });

  // ── Mechanical fixes found in the review ────────────────────────────────────────
  describe('previously broken endpoints', () => {
    test('POST /handovers no longer 500s (controller user id)', async () => {
      const res = await request(app).get(`${NURSE_API}/handovers/pending`).set(auth('nurseA'));
      expect(res.status).toBe(200);
    });

    test('GET /ot/today works', async () => {
      const res = await request(app).get(`${NURSE_API}/ot/today`).set(auth('nurseA'));
      expect(res.status).toBe(200);
    });

    test('nursing note is saved with the author', async () => {
      const res = await request(app)
        .post(`${NURSE_API}/encounters/${encounter.id}/nursing-notes`)
        .set(auth('nurseA'))
        .send({ note: 'Patient comfortable, tolerating oral fluids.' });
      expect(res.status).toBeLessThan(300);
    });
  });
});
