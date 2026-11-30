import { prisma } from '../../../../db/prisma';

export async function getDoctorUpdates(
  hospitalId: string,
  userId: string,
  since: Date,
) {
  // Find open encounters under user's care team or assigned to user
  const myEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      status: { in: ['open', 'admitted', 'in_consultation', 'awaiting_results', 'discharge_advised', 'booked'] },
      OR: [
        { doctorUserId: userId },
        { careTeam: { array_contains: [{ user_id: userId }] } },
      ],
    },
    select: { id: true },
  });
  const encounterIds = myEncounters.map((e) => e.id);

  const [alerts, newResults, cosignNotes, cosignMedOrders, pendingHandovers] = await Promise.all([
    // 1. Alerts for user
    prisma.alert.findMany({
      where: {
        hospitalId,
        status: { in: ['open', 'escalated'] },
        OR: [{ toUserId: userId }, { toUserId: null }],
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),

    // 2. Diagnostic results ready since timestamp
    prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        encounterId: { in: encounterIds },
        resultStatus: { in: ['preliminary', 'final', 'amended'] },
        resultReadyAt: { gte: since },
      },
      select: {
        id: true,
        orderNo: true,
        orderType: true,
        serviceCode: true,
        serviceName: true,
        resultStatus: true,
        resultReadyAt: true,
        isCritical: true,
        reviewedAt: true,
        encounterId: true,
        patientId: true,
      },
      orderBy: { resultReadyAt: 'desc' },
      take: 20,
    }),

    // 3. Notes awaiting co-sign
    prisma.clinicalNote.findMany({
      where: {
        hospitalId,
        cosignerId: userId,
        status: { in: ['cosign_pending', 'draft'] },
        createdAt: { gte: since },
      },
      select: {
        id: true,
        noteType: true,
        authorId: true,
        authorRole: true,
        cosignDueAt: true,
        encounterId: true,
        patientId: true,
      },
      take: 20,
    }),

    // 4. Verbal medication orders awaiting co-sign
    prisma.medicationOrder.findMany({
      where: {
        hospitalId,
        prescriberId: userId,
        verbalOrder: true,
        cosignedAt: null,
        createdAt: { gte: since },
      },
      select: {
        id: true,
        prescriptionNo: true,
        name: true,
        dose: true,
        enteredBy: true,
        cosignDueAt: true,
        encounterId: true,
      },
      take: 20,
    }),

    // 5. Incoming handovers pending acknowledgement
    prisma.handover.findMany({
      where: {
        hospitalId,
        toUserId: userId,
        status: 'pending',
        createdAt: { gte: since },
      },
      select: {
        id: true,
        scope: true,
        fromUserId: true,
        shiftName: true,
        ackDueAt: true,
        createdAt: true,
      },
      take: 10,
    }),
  ]);

  return {
    timestamp: new Date(),
    since,
    counts: {
      alerts: alerts.length,
      newResults: newResults.length,
      cosignItems: cosignNotes.length + cosignMedOrders.length,
      pendingHandovers: pendingHandovers.length,
    },
    alerts,
    newResults,
    cosignItems: {
      notes: cosignNotes,
      verbalOrders: cosignMedOrders,
    },
    pendingHandovers,
  };
}
