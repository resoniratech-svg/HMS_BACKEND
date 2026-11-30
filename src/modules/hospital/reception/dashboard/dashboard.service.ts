import { prisma } from '../../../../db/prisma';
import { getBedBoardCore } from '../../core/bed-flow.core';

/**
 * Module 1: Receptionist Operational Dashboard Service
 *
 * Aggregates real-time front-desk operational metrics:
 * 1. Today's appointments (booked / arrived / no-show / completed)
 * 2. Patients waiting per doctor (with longest wait time)
 * 3. Walk-ins count today
 * 4. Unpaid diagnostic and procedure orders (waiting for billing)
 * 5. Admission requests pending bed allocation
 * 6. Live bed availability breakdown by bed type (general, semi-private, private, icu, nicu)
 * 7. Discharges pending at billing settlement or bed release
 * 8. Current user's counter cash ledger status (opening, cash collected, expected cash in hand)
 * 9. Low deposit alert counter (patients whose bill crossed the deposit alert threshold)
 * 10. Bills flagged by Accounts
 * 11. Emergency pre-alerts log
 * 12. Quick action lists (Waiting queue, Admissions, Discharges, Unpaid orders, Flagged bills)
 */
export async function getReceptionistDashboard(
  hospitalId: string,
  userId: string,
  branchId?: string,
) {
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);

  // Common branch filter
  const branchFilter: Record<string, unknown> = branchId ? { branchId } : {};

  // Parallel Execution of Core Queries
  const [
    todayEncounters,
    unpaidOrdersList,
    pendingAdmissionEncounters,
    bedsList,
    pendingDischargeEncounters,
    myActiveLedger,
    flaggedBillsList,
    emergencyPreAlertsList,
    activeIpdEncounters,
    receptionTasksList,
  ] = await Promise.all([
    // 1 & 2 & 3: Today's OPD Encounters (Appointments, Walk-ins, Queue)
    prisma.encounter.findMany({
      where: {
        hospitalId,
        ...branchFilter,
        encounterType: 'opd',
        OR: [
          { scheduledAt: { gte: startOfDay, lte: endOfDay } },
          { arrivedAt: { gte: startOfDay, lte: endOfDay } },
          { createdAt: { gte: startOfDay, lte: endOfDay } },
        ],
      },
      select: {
        id: true,
        encounterNo: true,
        tokenNo: true,
        channel: true,
        queueStatus: true,
        status: true,
        scheduledAt: true,
        arrivedAt: true,
        doctorUserId: true,
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        doctorUser: { select: { id: true, name: true } },
        department: { select: { id: true, name: true, code: true } },
      },
      orderBy: { tokenNo: 'asc' },
    }),

    // 4: Unpaid diagnostic/procedure orders
    prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        paymentStatus: 'unpaid',
        status: 'placed',
      },
      select: {
        id: true,
        orderNo: true,
        orderType: true,
        serviceCode: true,
        serviceName: true,
        priority: true,
        createdAt: true,
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        encounter: { select: { id: true, encounterNo: true, encounterType: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),

    // 5: Admission requests pending bed allocation
    prisma.encounter.findMany({
      where: {
        hospitalId,
        ...branchFilter,
        encounterType: 'ipd',
        status: { in: ['open', 'booked'] },
        currentBedId: null,
      },
      select: {
        id: true,
        encounterNo: true,
        admission: true,
        createdAt: true,
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        doctorUser: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 15,
    }),

    // 6: Beds by category
    getBedBoardCore(hospitalId, { branchId }),

    // 7: Inpatients with discharge advised
    prisma.encounter.findMany({
      where: {
        hospitalId,
        ...branchFilter,
        encounterType: 'ipd',
        status: { in: ['discharge_advised', 'open'] },
        currentBedId: { not: null },
      },
      select: {
        id: true,
        encounterNo: true,
        status: true,
        discharge: true,
        admittedAt: true,
        currentBedId: true,
        currentBed: { select: { id: true, code: true, name: true } },
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        bills: {
          select: { id: true, billNo: true, status: true, totals: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      take: 25,
    }),

    // 8: Current user's open cash drawer ledger
    prisma.cashLedger.findFirst({
      where: {
        hospitalId,
        userId,
        status: 'open',
      },
      include: {
        counter: { select: { id: true, name: true, code: true } },
      },
      orderBy: { openedAt: 'desc' },
    }),

    // 10: Bills flagged by Accounts
    prisma.bill.findMany({
      where: {
        hospitalId,
        ...branchFilter,
        status: { notIn: ['cancelled'] },
      },
      select: {
        id: true,
        billNo: true,
        billType: true,
        status: true,
        totals: true,
        verification: true,
        createdAt: true,
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),

    // 11: Emergency Pre-alerts
    prisma.encounter.findMany({
      where: {
        hospitalId,
        encounterType: 'emergency',
        preAlert: { not: null as any },
        createdAt: { gte: new Date(now.getTime() - 24 * 3600 * 1000) },
      },
      select: {
        id: true,
        encounterNo: true,
        preAlert: true,
        arrivedAt: true,
        triageLevel: true,
        createdAt: true,
        patient: { select: { id: true, patientNo: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),

    // Active IPD for Deposit Alert Calculation
    prisma.encounter.findMany({
      where: {
        hospitalId,
        ...branchFilter,
        encounterType: 'ipd',
        status: { in: ['open', 'admitted'] },
      },
      select: {
        id: true,
        encounterNo: true,
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true } },
        charges: {
          where: { status: { not: 'cancelled' } },
          select: { net: true },
        },
        payments: {
          where: { status: 'done', paymentType: 'deposit' },
          select: { amount: true },
        },
      },
      take: 50,
    }),

    // 10: Reception actionable tasks (appointment_request, referral_correction)
    prisma.task.findMany({
      where: {
        hospitalId,
        taskType: { in: ['referral_correction', 'appointment_request'] },
        status: { in: ['pending', 'in_progress', 'open'] },
      },
      select: {
        id: true,
        taskNo: true,
        taskType: true,
        title: true,
        priority: true,
        details: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  // ─── 1. Appointments Summary ───────────────────────────────────────────────
  const appointmentsToday = {
    total: todayEncounters.length,
    booked: todayEncounters.filter((e) => e.queueStatus === 'booked').length,
    arrived: todayEncounters.filter((e) => e.queueStatus === 'arrived' || e.queueStatus === 'waiting' || e.queueStatus === 'with_doctor').length,
    completed: todayEncounters.filter((e) => e.queueStatus === 'completed').length,
    noShow: todayEncounters.filter((e) => e.queueStatus === 'no_show').length,
    cancelled: todayEncounters.filter((e) => e.queueStatus === 'cancelled').length,
  };

  // ─── 2. Walk-ins Today ─────────────────────────────────────────────────────
  const walkInsToday = todayEncounters.filter(
    (e) => e.channel === 'front_desk' && e.arrivedAt != null,
  ).length;

  // ─── 3. Patients Waiting Per Doctor (With Longest Wait) ─────────────────────
  const waitingEncounters = todayEncounters.filter(
    (e) => e.queueStatus === 'waiting' || e.queueStatus === 'arrived',
  );

  const doctorWaitMap = new Map<string, {
    doctorId: string;
    doctorName: string;
    departmentName: string;
    waitingCount: number;
    longestWaitMinutes: number;
    patients: Array<{
      encounterId: string;
      tokenNo: number | null;
      patientName: string;
      waitMinutes: number;
    }>;
  }>();

  for (const enc of waitingEncounters) {
    const docId = enc.doctorUserId || 'unassigned';
    const docName = enc.doctorUser?.name || 'Duty Medical Officer';
    const deptName = enc.department?.name || 'General OPD';
    const waitTimeMinutes = enc.arrivedAt
      ? Math.max(0, Math.round((now.getTime() - new Date(enc.arrivedAt).getTime()) / 60000))
      : 0;

    if (!doctorWaitMap.has(docId)) {
      doctorWaitMap.set(docId, {
        doctorId: docId,
        doctorName: docName,
        departmentName: deptName,
        waitingCount: 0,
        longestWaitMinutes: 0,
        patients: [],
      });
    }

    const docEntry = doctorWaitMap.get(docId)!;
    docEntry.waitingCount += 1;
    if (waitTimeMinutes > docEntry.longestWaitMinutes) {
      docEntry.longestWaitMinutes = waitTimeMinutes;
    }
    docEntry.patients.push({
      encounterId: enc.id,
      tokenNo: enc.tokenNo,
      patientName: enc.patient.fullName,
      waitMinutes: waitTimeMinutes,
    });
  }

  const patientsWaitingPerDoctor = Array.from(doctorWaitMap.values()).sort(
    (a, b) => b.longestWaitMinutes - a.longestWaitMinutes,
  );

  // ─── 4. Unpaid Orders Card ─────────────────────────────────────────────────
  const unpaidOrdersCount = unpaidOrdersList.length;

  // ─── 5. Pending Admission Requests ─────────────────────────────────────────
  const pendingAdmissionsCount = pendingAdmissionEncounters.length;

  // ─── 6. Beds Available by Bed Type ─────────────────────────────────────────
  const availableBeds = bedsList.filter((b) => b.bedStatus === 'available');
  const bedTypesCount: Record<string, number> = {
    general: 0,
    semi_private: 0,
    private: 0,
    icu: 0,
    nicu: 0,
    other: 0,
  };

  for (const bed of availableBeds) {
    const attrs = (bed.attributes as Record<string, unknown>) || {};
    const rawType = String(attrs.bed_type || attrs.type || bed.code.toLowerCase());

    if (rawType.includes('icu') && !rawType.includes('nicu')) {
      bedTypesCount.icu += 1;
    } else if (rawType.includes('nicu')) {
      bedTypesCount.nicu += 1;
    } else if (rawType.includes('semi')) {
      bedTypesCount.semi_private += 1;
    } else if (rawType.includes('private')) {
      bedTypesCount.private += 1;
    } else if (rawType.includes('gen')) {
      bedTypesCount.general += 1;
    } else {
      bedTypesCount.other += 1;
    }
  }

  const bedsAvailableByType = {
    totalAvailable: availableBeds.length,
    totalBeds: bedsList.length,
    byType: bedTypesCount,
  };

  // ─── 7. Discharges Pending ─────────────────────────────────────────────────
  const pendingDischargesList = pendingDischargeEncounters.filter((e) => {
    const discharge = (e.discharge as Record<string, unknown>) || {};
    return e.status === 'discharge_advised' || discharge.advised_at != null;
  });

  const dischargesPendingAtBilling = pendingDischargesList.filter((e) => {
    const latestBill = e.bills[0];
    return !latestBill || latestBill.status !== 'paid';
  }).length;

  const dischargesPendingAtBedRelease = pendingDischargesList.filter((e) => {
    const latestBill = e.bills[0];
    return latestBill && latestBill.status === 'paid' && e.currentBedId != null;
  }).length;

  // ─── 8. My Cash Ledger Calculation ─────────────────────────────────────────
  let myCashLedgerSummary: Record<string, unknown> = {
    hasOpenLedger: false,
    status: 'none',
    message: 'No open cash ledger. Open a ledger at your counter before receiving cash payments.',
  };

  if (myActiveLedger) {
    const [paymentsSum, refundsSum, expensesSum] = await Promise.all([
      prisma.payment.aggregate({
        where: { ledgerId: myActiveLedger.id, status: 'done', paymentType: { not: 'refund' } },
        _sum: { cashAmount: true },
      }),
      prisma.payment.aggregate({
        where: { ledgerId: myActiveLedger.id, status: 'done', paymentType: 'refund' },
        _sum: { cashAmount: true },
      }),
      prisma.cashLedgerEntry.aggregate({
        where: { ledgerId: myActiveLedger.id, status: 'counted', direction: 'out' },
        _sum: { amount: true },
      }),
    ]);

    const opening = Number(myActiveLedger.openingBalance || 0);
    const cashCollected = Number(paymentsSum._sum.cashAmount || 0);
    const cashRefunded = Number(refundsSum._sum.cashAmount || 0);
    const pettyExpenses = Number(expensesSum._sum.amount || 0);
    const expectedInHand = opening + cashCollected - cashRefunded - pettyExpenses;

    myCashLedgerSummary = {
      hasOpenLedger: true,
      ledgerId: myActiveLedger.id,
      ledgerNo: myActiveLedger.ledgerNo,
      counterName: myActiveLedger.counter?.name || 'Front Counter',
      shiftName: myActiveLedger.shiftName || 'Morning Shift',
      openedAt: myActiveLedger.openedAt,
      openingBalance: opening,
      cashCollected,
      cashRefunded,
      pettyExpenses,
      expectedCashInHand: Math.round(expectedInHand * 100) / 100,
      status: 'open',
    };
  }

  // ─── 9. Low Deposits Counter (Crossed Deposit Alert %) ─────────────────────
  const depositAlertThresholdPercent = 80; // standard 80% threshold
  const lowDepositPatients: Array<{
    encounterId: string;
    encounterNo: string;
    patientName: string;
    patientNo: string;
    totalCharges: number;
    totalDeposits: number;
    consumptionPercent: number;
  }> = [];

  for (const ipd of activeIpdEncounters) {
    const totalCharges = ipd.charges.reduce((acc, c) => acc + Number(c.net || 0), 0);
    const totalDeposits = ipd.payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);

    if (totalDeposits > 0) {
      const consumption = Math.round((totalCharges / totalDeposits) * 100);
      if (consumption >= depositAlertThresholdPercent) {
        lowDepositPatients.push({
          encounterId: ipd.id,
          encounterNo: ipd.encounterNo,
          patientName: ipd.patient.fullName,
          patientNo: ipd.patient.patientNo,
          totalCharges: Math.round(totalCharges * 100) / 100,
          totalDeposits: Math.round(totalDeposits * 100) / 100,
          consumptionPercent: consumption,
        });
      }
    } else if (totalCharges > 1000) {
      // Charges accumulating without any advance deposit
      lowDepositPatients.push({
        encounterId: ipd.id,
        encounterNo: ipd.encounterNo,
        patientName: ipd.patient.fullName,
        patientNo: ipd.patient.patientNo,
        totalCharges: Math.round(totalCharges * 100) / 100,
        totalDeposits: 0,
        consumptionPercent: 999,
      });
    }
  }

  // ─── 10. Flagged Bills by Accounts ─────────────────────────────────────────
  const flaggedBills = flaggedBillsList.filter((b) => {
    const ver = (b.verification as Record<string, unknown>) || {};
    return ver.flag != null || ver.flagged === true;
  });

  // ─── 11. Emergency Pre-alerts ──────────────────────────────────────────────
  const activeEmergencyPreAlerts = emergencyPreAlertsList.filter((e) => e.arrivedAt == null);

  // ─── Quick Actions Construct ───────────────────────────────────────────────
  const quickActionLists = {
    // Waiting queue top items (Action: Call next / Skip)
    waitingQueue: waitingEncounters.slice(0, 8).map((enc) => ({
      encounterId: enc.id,
      tokenNo: enc.tokenNo,
      patientName: enc.patient.fullName,
      patientNo: enc.patient.patientNo,
      doctorName: enc.doctorUser?.name || 'Doctor',
      departmentName: enc.department?.name || 'OPD',
      waitMinutes: enc.arrivedAt
        ? Math.max(0, Math.round((now.getTime() - new Date(enc.arrivedAt).getTime()) / 60000))
        : 0,
      suggestedAction: 'Call next / Skip',
    })),

    // Admission requests top items (Action: Admit)
    admissionRequests: pendingAdmissionEncounters.slice(0, 6).map((enc) => {
      const adm = (enc.admission as Record<string, unknown>) || {};
      return {
        encounterId: enc.id,
        encounterNo: enc.encounterNo,
        patientName: enc.patient.fullName,
        patientNo: enc.patient.patientNo,
        doctorName: enc.doctorUser?.name || 'Primary Consultant',
        admissionType: adm.admission_type || 'planned',
        requestedAt: enc.createdAt,
        suggestedAction: 'Admit',
      };
    }),

    // Discharges top items (Action: Open discharge desk)
    discharges: pendingDischargesList.slice(0, 6).map((enc) => ({
      encounterId: enc.id,
      encounterNo: enc.encounterNo,
      patientName: enc.patient.fullName,
      patientNo: enc.patient.patientNo,
      bedCode: enc.currentBed?.code || 'BED',
      latestBillStatus: enc.bills[0]?.status || 'unbilled',
      suggestedAction: 'Open discharge desk',
    })),

    // Unpaid orders top items (Action: Bill now)
    unpaidOrders: unpaidOrdersList.slice(0, 6).map((ord) => ({
      orderId: ord.id,
      orderNo: ord.orderNo,
      orderType: ord.orderType,
      serviceName: ord.serviceName,
      patientName: ord.patient.fullName,
      patientNo: ord.patient.patientNo,
      priority: ord.priority,
      createdAt: ord.createdAt,
      suggestedAction: 'Bill now',
    })),

    // Flagged bills top items (Action: Open)
    flaggedBills: flaggedBills.slice(0, 6).map((b) => {
      const ver = (b.verification as Record<string, unknown>) || {};
      const totals = (b.totals as Record<string, unknown>) || {};
      return {
        billId: b.id,
        billNo: b.billNo,
        patientName: b.patient?.fullName ?? ((b as any).customer?.name || 'Walk-in Customer'),
        netAmount: totals.net ?? 0,
        flagReason: (ver.flag as Record<string, unknown>)?.reason || 'Clarification requested by Accounts',
        suggestedAction: 'Open',
      };
    }),

    // Marketing requests top items (Action: Review / Process)
    marketingRequests: receptionTasksList.map((t) => ({
      taskId: t.id,
      taskNo: t.taskNo,
      taskType: t.taskType,
      title: t.title,
      priority: t.priority,
      createdAt: t.createdAt,
      suggestedAction: t.taskType === 'appointment_request' ? 'Book Appointment' : 'Review Referral',
    })),
  };

  return {
    kpis: {
      appointmentsToday,
      walkInsToday,
      unpaidOrdersCount,
      pendingAdmissionsCount,
      pendingMarketingTasksCount: receptionTasksList.length,
      bedsAvailableByType,
      dischargesPending: {
        atBilling: dischargesPendingAtBilling,
        atBedRelease: dischargesPendingAtBedRelease,
        totalPending: pendingDischargesList.length,
      },
      lowDepositsCount: lowDepositPatients.length,
      flaggedBillsCount: flaggedBills.length,
      activePreAlertsCount: activeEmergencyPreAlerts.length,
    },
    doctorWaitingQueues: patientsWaitingPerDoctor,
    myCashLedger: myCashLedgerSummary,
    lowDepositAlerts: lowDepositPatients.slice(0, 5),
    emergencyPreAlerts: activeEmergencyPreAlerts.slice(0, 5),
    quickActionLists,
  };
}
