import { prisma } from '../src/db/prisma';
import * as fs from 'fs';

async function main() {
  const marketingUsers = await prisma.user.findMany({
    where: { role: 'marketing' },
    select: { id: true, email: true, role: true, subRole: true, hospitalId: true }
  });

  const hospitalId = 'c0000000-0000-4000-8000-000000000000'; // Sunrise
  const hospital = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: { id: true, code: true, name: true }
  });

  const partners = await prisma.party.findMany({
    where: { hospitalId, partyType: 'referral_partner' },
    select: { id: true, name: true, code: true, partyType: true, status: true, contact: true }
  });

  const corporates = await prisma.party.findMany({
    where: { hospitalId, partyType: 'corporate' },
    select: { id: true, name: true, code: true, status: true, contact: true }
  });

  const patients = await prisma.patient.findMany({
    take: 10,
    select: { id: true, patientNo: true, fullName: true, mobile: true, hospitalId: true }
  });

  const encounters = await prisma.encounter.findMany({
    take: 10,
    select: { id: true, encounterNo: true, patientId: true, hospitalId: true }
  });

  const data = {
    marketingUsers,
    hospital,
    partners,
    corporates,
    patients,
    encounters
  };

  fs.writeFileSync('marketing_verified_test_data.json', JSON.stringify(data, null, 2));
  console.log('Saved marketing_verified_test_data.json!');
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
