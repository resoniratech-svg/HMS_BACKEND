import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { resolveBedWardId } from '../common/nurseAccess';

export async function requestNurseBreakGlassAccess(
  hospitalId: string,
  userId: string,
  patientId: string,
  reason: string,
) {
  if (!reason || reason.trim().length < 5) {
    throw Object.assign(new Error('A valid clinical reason (minimum 5 characters) is required for nurse break-glass access'), {
      status: 400,
      code: 'REASON_REQUIRED',
    });
  }

  const patient = await prisma.patient.findFirstOrThrow({
    where: { id: patientId, hospitalId },
    select: { id: true, patientNo: true, fullName: true },
  });

  const now = new Date();
  const validTo = new Date(now.getTime() + 4 * 60 * 60 * 1000); // 4 hours

  const grant = await prisma.accessGrant.create({
    data: {
      hospitalId,
      grantType: 'break_glass',
      fromUserId: null,
      toUserId: userId,
      patientId: patient.id,
      scope: { fullAccess: true, grantedBy: 'nurse_break_glass' },
      reason: reason.trim(),
      validFrom: now,
      validTo,
      status: 'active',
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.break_glass.granted',
    module: 'nurse',
    entityId: patient.id,
    newValues: {
      grantId: grant.id,
      patientNo: patient.patientNo,
      patientName: patient.fullName,
      reason: reason.trim(),
      validFrom: now,
      validTo,
    },
  });

  // Notify nursing superintendents (sub-role), hospital admins and the charge nurse on duty for the patient's ward
  const notifyUsers = await prisma.user.findMany({
    where: {
      hospitalId,
      status: 'active',
      OR: [{ role: 'hospital_admin' }, { subRole: 'nursing_superintendent' }],
    },
    select: { id: true },
  });
  const openEncounter = await prisma.encounter.findFirst({
    where: { hospitalId, patientId: patient.id, currentBedId: { not: null }, status: { in: ['admitted', 'open', 'discharge_advised'] } },
    select: { currentBedId: true },
  });
  const wardId = openEncounter?.currentBedId ? await resolveBedWardId(hospitalId, openEncounter.currentBedId) : null;
  if (wardId) {
    const charge = await prisma.dutyRoster.findMany({
      where: { hospitalId, roleGroup: 'charge_nurse', status: 'published', absent: false, startsAt: { lte: now }, endsAt: { gte: now }, wardIds: { has: wardId } },
      select: { userId: true },
    });
    for (const c of charge) if (c.userId && !notifyUsers.some((u) => u.id === c.userId)) notifyUsers.push({ id: c.userId });
  }

  const nurseUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true },
  });

  for (const recipient of notifyUsers) {
    await createNotification(hospitalId, recipient.id, {
      type: 'NURSE_BREAK_GLASS_ALERT',
      title: 'Nurse Emergency Break-Glass Invoked',
      body: `Nurse ${nurseUser?.name || 'Staff Nurse'} invoked emergency 4-hour break-glass access for patient ${patient.fullName} (${patient.patientNo}). Reason: ${reason.trim()}`,
      data: {
        grantId: grant.id,
        patientId: patient.id,
        nurseUserId: userId,
      },
    }).catch(() => {});
  }

  return grant;
}
