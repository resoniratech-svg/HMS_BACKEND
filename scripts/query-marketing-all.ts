import { prisma } from '../src/db/prisma';
import * as fs from 'fs';

async function main() {
  const marketingUsers = await prisma.user.findMany({
    where: { role: 'marketing' },
    select: { id: true, email: true, role: true, subRole: true, hospitalId: true }
  });

  const hospitalId = marketingUsers[0]?.hospitalId || 'c0000000-0000-4000-8000-000000000000';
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

  const leads = await prisma.lead.findMany({
    where: { hospitalId },
    select: { id: true, name: true, leadNo: true, status: true }
  });

  const camps = await prisma.healthCamp.findMany({
    where: { hospitalId },
    select: { id: true, name: true, campNo: true, status: true }
  });

  const campaigns = await prisma.campaign.findMany({
    where: { hospitalId },
    select: { id: true, name: true, campaignNo: true, status: true }
  });

  const fieldDutySessions = await prisma.fieldDutySession.findMany({
    where: { hospitalId },
    select: { id: true, status: true, startedAt: true }
  });

  const fieldVisits = await prisma.fieldVisit.findMany({
    where: { hospitalId },
    select: { id: true, status: true, purpose: true }
  });

  const feedbacks = await prisma.feedback.findMany({
    where: { hospitalId },
    select: { id: true, trigger: true, comments: true }
  });

  const patients = await prisma.patient.findMany({
    where: { hospitalId },
    take: 5,
    select: { id: true, patientNo: true, fullName: true, mobile: true }
  });

  const encounters = await prisma.encounter.findMany({
    where: { hospitalId },
    take: 5,
    select: { id: true, encounterNo: true, patientId: true }
  });

  const data = {
    marketingUsers,
    hospital,
    partners,
    corporates,
    leads,
    camps,
    campaigns,
    fieldDutySessions,
    fieldVisits,
    feedbacks,
    patients,
    encounters
  };

  fs.writeFileSync('marketing_db_records.json', JSON.stringify(data, null, 2));
  console.log('Successfully saved marketing_db_records.json!');
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
