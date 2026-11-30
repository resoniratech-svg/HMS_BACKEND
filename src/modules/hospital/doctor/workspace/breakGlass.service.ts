import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';

export async function requestBreakGlassAccess(
  hospitalId: string,
  userId: string,
  patientId: string,
  reason: string,
) {
  if (!reason || reason.trim().length < 5) {
    throw Object.assign(new Error('A valid clinical reason (minimum 5 characters) is required for break-glass access'), {
      status: 400,
      code: 'REASON_REQUIRED',
    });
  }

  const patient = await prisma.patient.findFirstOrThrow({
    where: { id: patientId, hospitalId },
    select: { id: true, patientNo: true, fullName: true },
  });

  const now = new Date();
  const validTo = new Date(now.getTime() + 4 * 60 * 60 * 1000); // exactly 4 hours

  const grant = await prisma.accessGrant.create({
    data: {
      hospitalId,
      grantType: 'break_glass',
      fromUserId: null,
      toUserId: userId,
      patientId: patient.id,
      scope: { fullAccess: true, grantedBy: 'break_glass' },
      reason: reason.trim(),
      validFrom: now,
      validTo,
      status: 'active',
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'patient.break_glass.granted',
    module: 'clinical',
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

  // Notify Hospital Admins / Medical Superintendent
  const adminUsers = await prisma.user.findMany({
    where: {
      hospitalId,
      status: 'active',
      role: { in: ['hospital_admin', 'medical_superintendent'] },
    },
    select: { id: true },
  });

  const requestingUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true },
  });

  for (const admin of adminUsers) {
    await createNotification(hospitalId, admin.id, {
      type: 'BREAK_GLASS_ACCESS_ALERT',
      title: 'Emergency Break-Glass Access Granted',
      body: `Dr. ${requestingUser?.name || 'Doctor'} invoked 4-hour break-glass access for patient ${patient.fullName} (${patient.patientNo}). Reason: ${reason.trim()}`,
      data: {
        grantId: grant.id,
        patientId: patient.id,
        doctorId: userId,
      },
    }).catch(() => {});
  }

  return grant;
}
