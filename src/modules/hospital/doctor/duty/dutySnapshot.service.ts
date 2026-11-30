import { prisma } from '../../../../db/prisma';
import { getCurrentDoctorDuty } from '../../clinical/duty-roster/dutyRoster.service';
import { listIncomingHandovers } from '../../clinical/handovers/handovers.service';
import { listPendingConsults } from '../orders/orders.service';

/**
 * Returns comprehensive shift intake snapshot for duty doctor:
 * Assigned wards, admitted patients, incoming handovers, alerts, and pending consults.
 */
export async function getDutyShiftSnapshot(hospitalId: string, doctorUserId: string) {
  // 1. Current duty roster & covered patients
  const currentDuty = await getCurrentDoctorDuty(hospitalId, doctorUserId);

  const wardIds = currentDuty.coveredWards.map((w: any) => w.id);

  // 2. Incoming handovers awaiting acknowledgement
  const incomingHandovers = await listIncomingHandovers(hospitalId, doctorUserId, wardIds);

  // 3. Open high-priority clinical alerts
  const alerts = await prisma.alert.findMany({
    where: {
      hospitalId,
      status: 'open',
      OR: [
        { toUserId: doctorUserId },
        { toUserId: null },
      ],
    },
    orderBy: [{ level: 'desc' }, { createdAt: 'desc' }],
    take: 20,
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true } },
      encounter: { select: { id: true, encounterNo: true } },
    },
  });

  // 4. Pending consults for this doctor
  const pendingConsults = await listPendingConsults(hospitalId, doctorUserId);

  return {
    onDuty: currentDuty.onDuty,
    shift: currentDuty.shift,
    coveredWards: currentDuty.coveredWards,
    coveredPatientsCount: currentDuty.coveredPatients.length,
    coveredPatients: currentDuty.coveredPatients,
    incomingHandoversCount: incomingHandovers.length,
    incomingHandovers,
    openAlertsCount: alerts.length,
    alerts,
    pendingConsultsCount: pendingConsults.length,
    pendingConsults,
  };
}
