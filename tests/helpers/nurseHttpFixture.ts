// Shared fixture for nurse-portal HTTP tests: an isolated hospital with a ward, beds, a doctor, nurses
// (assigned / unassigned / witness / rostered charge nurse) and one admitted patient, plus request helpers.
// Every test file creates its own fixture and removes it in afterAll with ctx.cleanup().
import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { hashPassword } from '../../src/utils/crypto';
import { createHospitalFixture, cleanupHospitalFixture, HOSPITAL_API, PASSWORD, uniq, randomMobile } from './hospitalTestHelper';

export const NURSE_API = `${HOSPITAL_API}/nurse`;
export const CLINICAL_API = `${HOSPITAL_API}/clinical`;
export { PASSWORD, uniq, randomMobile };

// Child tables first; cleanup retries tables blocked by a foreign key until none are left
const HOSPITAL_TABLES = [
  'medication_administrations', 'controlled_drug_register', 'patient_devices', 'incidents', 'nurse_assignments',
  'handovers', 'alerts', 'observations', 'tasks', 'stock_movements', 'charges', 'payments', 'cash_ledger_entries',
  'bills', 'cash_ledgers', 'service_orders', 'surgeries', 'medication_orders', 'diagnoses', 'allergies',
  'clinical_notes', 'encounter_locations', 'access_grants', 'last_viewed', 'favourites', 'duty_roster',
  'notifications', 'stock_documents', 'approvals', 'mrd_entries', 'compliance_records',
];

export type NurseFixture = Awaited<ReturnType<typeof createNurseHttpFixture>>;

export function credential(expiresInDays = 365) {
  return {
    clinical: {
      registration_no: `RN-${uniq()}`,
      registration_expiry: new Date(Date.now() + expiresInDays * 86400000).toISOString(),
    },
  };
}

export async function createNurseHttpFixture(opts: { enabledModules?: string[] } = {}) {
  const fixture = await createHospitalFixture({ maxUsers: 200, maxBeds: 200, maxBranches: 5, enabledModules: opts.enabledModules });
  const hospitalId = fixture.hospital.id;
  const users: Record<string, any> = {};
  const tokens: Record<string, string> = {};
  let rxSeq = 0;
  const hour = 3600000;

  const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

  async function login(key: string) {
    const res = await request(app).post(`${HOSPITAL_API}/auth/login`).send({ emailOrMobile: users[key].email, password: PASSWORD });
    tokens[key] = res.body.data?.accessToken;
    return tokens[key];
  }

  /** Creates a hospital user with the role's system role row; nurses and doctors get a valid credential by default */
  async function makeUser(
    key: string,
    role: string,
    subRole?: string | null,
    o: { credentialDays?: number | null; profile?: Record<string, unknown>; departmentId?: string } = {},
  ) {
    const roleRow = await prisma.role.findFirst({ where: { hospitalId, OR: [{ code: role }, { baseRoleCode: role }] } });
    const clinical = ['nurse', 'doctor'].includes(role) && o.credentialDays !== null;
    users[key] = await prisma.user.create({
      data: {
        hospitalId,
        name: `${key} ${uniq()}`,
        email: `${key.toLowerCase()}.${uniq()}@test.local`,
        mobile: randomMobile(),
        role,
        subRole: subRole ?? null,
        roleId: roleRow?.id ?? null,
        departmentId: o.departmentId ?? null,
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: false,
        status: 'active',
        profile: (o.profile ?? (clinical ? credential(o.credentialDays ?? 365) : {})) as any,
      },
    });
    await login(key);
    return users[key];
  }

  async function makeWard(name = 'Ward') {
    const ward = await prisma.location.create({
      data: { hospitalId, locationType: 'ward', code: `WRD-${uniq()}`, name: `${name} ${uniq()}`, status: 'active' },
    });
    const room = await prisma.location.create({
      data: { hospitalId, locationType: 'room', code: `RM-${uniq()}`, name: `Room ${uniq()}`, parentId: ward.id, status: 'active' },
    });
    return { ward, room };
  }

  async function makeBed(status = 'available', roomId?: string, attributes?: Record<string, unknown>) {
    return prisma.location.create({
      data: {
        hospitalId,
        locationType: 'bed',
        code: `BED-${uniq()}`,
        name: `Bed ${uniq()}`,
        parentId: roomId ?? room.id,
        bedStatus: status,
        status: 'active',
        ...(attributes ? { attributes: attributes as any } : {}),
      },
    });
  }

  /** Patient + encounter; with a bed the encounter occupies it (encounter_locations row) */
  async function makeEncounter(
    o: { bedId?: string | null; encounterType?: string; status?: string; flags?: string[]; dob?: Date; departmentId?: string; extra?: Record<string, unknown> } = {},
  ) {
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `UH-${uniq()}`,
        title: 'Mr',
        fullName: `Patient ${uniq()}`,
        gender: 'male',
        dob: o.dob ?? new Date('1970-01-01'),
        mobile: randomMobile(),
        ...(o.flags ? { flags: o.flags } : {}),
      },
    });
    const encounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: patient.id,
        doctorUserId: users.doctor?.id ?? null,
        encounterNo: `E-${uniq()}`,
        encounterType: o.encounterType ?? 'ipd',
        status: o.status ?? 'admitted',
        currentBedId: o.bedId ?? null,
        admittedAt: new Date(),
        ...(o.departmentId ? { departmentId: o.departmentId } : {}),
        ...((o.extra ?? {}) as any),
      },
    });
    if (o.bedId) {
      await prisma.location.update({ where: { id: o.bedId }, data: { bedStatus: 'occupied' } });
      await prisma.encounterLocation.create({
        data: { hospitalId, encounterId: encounter.id, bedId: o.bedId, status: 'occupied', reservedAt: new Date(), occupiedAt: new Date() },
      });
    }
    return { patient, encounter };
  }

  async function makeOrder(enc: { id: string; patientId: string }, overrides: Record<string, any> = {}) {
    rxSeq++;
    return prisma.medicationOrder.create({
      data: {
        hospitalId,
        patientId: enc.patientId,
        encounterId: enc.id,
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

  async function makeDue(enc: { id: string; patientId: string }, orderId: string, dueAt = new Date(), extra: Record<string, any> = {}) {
    return prisma.medicationAdministration.create({
      data: { hospitalId, patientId: enc.patientId, encounterId: enc.id, medicationOrderId: orderId, kind: 'scheduled', dueAt, status: 'due', ...extra },
    });
  }

  /** Active nurse_assignments row for `nurseKey` covering now */
  async function assign(nurseKey: string, bedIds: string[], o: { wardId?: string; type?: string; fromH?: number; toH?: number } = {}) {
    return prisma.nurseAssignment.create({
      data: {
        hospitalId,
        wardId: o.wardId ?? ward.id,
        nurseUserId: users[nurseKey].id,
        bedIds,
        shiftDate: new Date(),
        shiftName: 'Morning',
        validFrom: new Date(Date.now() + (o.fromH ?? -1) * hour),
        validTo: new Date(Date.now() + (o.toH ?? 8) * hour),
        assignmentType: o.type ?? 'primary',
        assignedBy: users.charge?.id ?? users[nurseKey].id,
      },
    });
  }

  /** duty_roster row covering now (role_group varchar(20): charge_nurse, superintendent, ot_nurse, …, duty_doctor, mod) */
  async function roster(userKey: string, roleGroup: string, wardIds: string[] = [], o: { fromH?: number; toH?: number } = {}) {
    return prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: users[userKey].id,
        roleGroup,
        dutyDate: new Date(),
        shiftName: `S-${uniq()}`,
        startsAt: new Date(Date.now() + (o.fromH ?? -1) * hour),
        endsAt: new Date(Date.now() + (o.toH ?? 8) * hour),
        wardIds,
        status: 'published',
      },
    });
  }

  const giveBody = (patient: { patientNo: string }, extra: Record<string, any> = {}) => ({
    identityMethod: 'scan',
    scannedValue: patient.patientNo,
    doseGiven: '500',
    doseUnit: 'mg',
    route: 'oral',
    ...extra,
  });

  async function confirmToken(asKey: string, secondKey: string, purpose: 'double_check' | 'witness' | 'general' = 'double_check') {
    const res = await request(app).post(`${NURSE_API}/auth/confirm`).set(auth(asKey)).send({ userId: users[secondKey].id, password: PASSWORD, purpose });
    if (res.status !== 200) throw new Error(`confirm token failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.data.confirmToken as string;
  }

  const api = {
    get: (path: string, who: string, query: Record<string, any> = {}) => request(app).get(`${NURSE_API}${path}`).set(auth(who)).query(query),
    post: (path: string, who: string, body: Record<string, any> = {}) => request(app).post(`${NURSE_API}${path}`).set(auth(who)).send(body),
    patch: (path: string, who: string, body: Record<string, any> = {}) => request(app).patch(`${NURSE_API}${path}`).set(auth(who)).send(body),
    clinical: {
      get: (path: string, who: string, query: Record<string, any> = {}) => request(app).get(`${CLINICAL_API}${path}`).set(auth(who)).query(query),
      post: (path: string, who: string, body: Record<string, any> = {}) => request(app).post(`${CLINICAL_API}${path}`).set(auth(who)).send(body),
    },
  };

  async function cleanup() {
    let pending = [...HOSPITAL_TABLES];
    for (let pass = 0; pass < 6 && pending.length; pass++) {
      const failed: string[] = [];
      for (const table of pending) {
        try {
          await prisma.$executeRawUnsafe(`DELETE FROM ${table} WHERE hospital_id = $1::uuid`, hospitalId);
        } catch {
          failed.push(table);
        }
      }
      pending = failed;
    }
    await cleanupHospitalFixture(hospitalId, fixture.plan.id);
  }

  // Base world: one ward, three beds, an admitted patient on bed 0 assigned to nurseA; charge nurse rostered on the ward
  const { ward, room } = await makeWard('Ward');
  const beds = [await makeBed(), await makeBed(), await makeBed()];
  await makeUser('doctor', 'doctor', 'primary_consultant');
  await makeUser('nurseA', 'nurse', 'staff_nurse_ward');
  await makeUser('nurseB', 'nurse', 'staff_nurse_ward');
  await makeUser('witness', 'nurse', 'staff_nurse_ward');
  await makeUser('charge', 'nurse', 'charge_nurse');
  const { patient, encounter } = await makeEncounter({ bedId: beds[0].id });
  await assign('nurseA', [beds[0].id]);
  await roster('charge', 'charge_nurse', [ward.id]);

  return {
    fixture, hospitalId, users, tokens, ward, room, beds, patient, encounter,
    auth, login, makeUser, makeWard, makeBed, makeEncounter, makeOrder, makeDue, assign, roster, giveBody, confirmToken,
    api, cleanup,
  };
}
