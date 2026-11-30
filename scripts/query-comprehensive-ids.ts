import { prisma } from '../src/db/prisma';
import * as fs from 'fs';

async function main() {
  const superadmin = await prisma.user.findFirst({
    where: { role: 'super_admin' },
    select: { id: true, email: true, role: true, status: true }
  });

  const hospitals = await prisma.hospital.findMany({
    select: { id: true, name: true, code: true, status: true }
  });

  const targetHospitalId = '0add58bb-8e09-4373-9f0b-66ad5e34e9e6';
  const sunshineHospitalId = '73c070fe-523f-4bae-8d79-90ea7181e2e9';

  const users = await prisma.user.findMany({
    where: { hospitalId: targetHospitalId },
    select: { id: true, email: true, role: true, status: true }
  });

  const sunshineUsers = await prisma.user.findMany({
    where: { hospitalId: sunshineHospitalId },
    select: { id: true, email: true, role: true, status: true }
  });

  const roles = await prisma.role.findMany({
    take: 30,
    select: { id: true, name: true, hospitalId: true }
  });

  const departments = await prisma.department.findMany({
    take: 20,
    select: { id: true, name: true, code: true, deptType: true, hospitalId: true }
  });

  const locations = await prisma.location.findMany({
    take: 30,
    select: { id: true, name: true, locationType: true, hospitalId: true, status: true }
  });

  const patients = await prisma.patient.findMany({
    where: { hospitalId: targetHospitalId },
    take: 15,
    select: { id: true, patientNo: true, fullName: true, gender: true, status: true, hospitalId: true }
  });

  const encounters = await prisma.encounter.findMany({
    where: { hospitalId: targetHospitalId },
    take: 15,
    select: { id: true, encounterNo: true, encounterType: true, patientId: true, doctorUserId: true, status: true, hospitalId: true }
  });

  const bills = await prisma.bill.findMany({
    take: 15,
    select: { id: true, billNo: true, billType: true, patientId: true, encounterId: true, status: true, hospitalId: true }
  });

  const items = await prisma.item.findMany({
    take: 15,
    select: { id: true, name: true, code: true, status: true, hospitalId: true }
  });

  const plans = await prisma.plan.findMany({
    take: 10,
    select: { id: true, name: true, code: true, status: true }
  });

  const employees = await prisma.employee.findMany({
    take: 15,
    select: { id: true, employeeCode: true, fullName: true, email: true, hospitalId: true }
  });

  const devices = await prisma.device.findMany({
    take: 10,
    select: { id: true, assetTag: true, deviceType: true, status: true, hospitalId: true }
  });

  const modShifts = await prisma.modShift.findMany({
    take: 10,
    select: { id: true, shiftNo: true, shiftDate: true, status: true, modUserId: true, hospitalId: true }
  });

  const parties = await prisma.party.findMany({
    take: 15,
    select: { id: true, name: true, code: true, status: true, hospitalId: true }
  });

  const templates = await prisma.template.findMany({
    take: 10,
    select: { id: true, name: true, code: true, type: true }
  });

  const supportTickets = await prisma.supportTicket.findMany({
    take: 10,
    select: { id: true, ticketNo: true, subject: true, status: true }
  });

  const fullData = {
    superadmin,
    hospitals,
    primaryHospital: hospitals.find(h => h.id === targetHospitalId),
    sunshineHospital: hospitals.find(h => h.id === sunshineHospitalId),
    users: [...users, ...sunshineUsers],
    roles,
    departments,
    locations,
    patients,
    encounters,
    bills,
    items,
    plans,
    employees,
    devices,
    modShifts,
    parties,
    templates,
    supportTickets
  };

  fs.writeFileSync('comprehensive_db_ids.json', JSON.stringify(fullData, null, 2));
  console.log('Successfully written comprehensive_db_ids.json!');
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
