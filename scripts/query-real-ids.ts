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

  const targetHospital = hospitals.find(h => h.id === '0add58bb-8e09-4373-9f0b-66ad5e34e9e6') || hospitals[0];
  const hospitalId = targetHospital?.id;

  const users = await prisma.user.findMany({
    where: { hospitalId },
    select: { id: true, email: true, role: true, status: true, departmentId: true }
  });

  const roles = await prisma.role.findMany({
    where: { hospitalId },
    select: { id: true, name: true, hospitalId: true }
  });

  const departments = await prisma.department.findMany({
    where: { hospitalId },
    select: { id: true, name: true, code: true, deptType: true }
  });

  const locations = await prisma.location.findMany({
    where: { hospitalId },
    select: { id: true, name: true, locationType: true, status: true }
  });

  const patients = await prisma.patient.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, patientNo: true, fullName: true, gender: true, status: true }
  });

  const encounters = await prisma.encounter.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, encounterNo: true, encounterType: true, patientId: true, doctorUserId: true, status: true }
  });

  const bills = await prisma.bill.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, billNo: true, billType: true, patientId: true, encounterId: true, status: true }
  });

  const items = await prisma.item.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, name: true, code: true, status: true }
  });

  const plans = await prisma.plan.findMany({
    take: 10,
    select: { id: true, name: true, code: true, status: true }
  });

  const employees = await prisma.employee.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, employeeCode: true, fullName: true, email: true }
  });

  const devices = await prisma.device.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, assetTag: true, deviceType: true, status: true }
  });

  const modShifts = await prisma.modShift.findMany({
    where: { hospitalId },
    take: 5,
    select: { id: true, shiftNo: true, shiftDate: true, status: true, modUserId: true }
  });

  const campaigns = await prisma.campaign.findMany({
    where: { hospitalId },
    take: 5,
    select: { id: true, name: true, campaignNo: true, status: true }
  });

  const parties = await prisma.party.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, name: true, code: true, status: true }
  });

  const data = {
    superadmin,
    targetHospital,
    hospitals,
    users,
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
    campaigns,
    parties
  };

  fs.writeFileSync('real_db_records.json', JSON.stringify(data, null, 2));
  console.log('Successfully wrote real_db_records.json with actual records!');
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
