import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';

export async function getMorningSummary(
  hospitalId: string,
  dateStr?: string,
  branchId?: string | null,
) {
  // Determine date window (00:00 to 08:00 IST of target date)
  const now = new Date();
  const targetDate = dateStr ? new Date(dateStr) : now;

  const startUtc = new Date(
    Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), targetDate.getUTCDate(), 0, 0, 0),
  );
  const endUtc = new Date(
    Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), targetDate.getUTCDate(), 8, 0, 0),
  );

  const branchFilter = branchId ? { OR: [{ branchId }, { branchId: null }] } : {};

  // Parallel queries for morning metrics
  const [
    hospital,
    totalBeds,
    occupiedBeds,
    cleaningBeds,
    blockedBeds,
    admissions,
    discharges,
    deaths,
    mlcEncounters,
    vipPatients,
    emergencyCodes,
    diversionEntries,
    massCasualtyEntries,
    modAlerts,
    tempMoves,
  ] = await Promise.all([
    prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { name: true, code: true },
    }),
    prisma.location.count({
      where: { hospitalId, locationType: 'bed', status: 'active', ...branchFilter },
    }),
    prisma.location.count({
      where: { hospitalId, locationType: 'bed', bedStatus: 'occupied', status: 'active', ...branchFilter },
    }),
    prisma.location.count({
      where: { hospitalId, locationType: 'bed', bedStatus: 'cleaning', status: 'active', ...branchFilter },
    }),
    prisma.location.count({
      where: { hospitalId, locationType: 'bed', bedStatus: 'blocked', status: 'active', ...branchFilter },
    }),
    prisma.encounter.findMany({
      where: {
        hospitalId,
        createdAt: { gte: startUtc, lte: endUtc },
        encounterType: { in: ['ipd', 'emergency', 'daycare'] },
        ...branchFilter,
      },
      select: {
        id: true,
        encounterNo: true,
        encounterType: true,
        admittedAt: true,
        createdAt: true,
        patient: { select: { fullName: true, patientNo: true } },
      },
    }),
    prisma.encounter.findMany({
      where: {
        hospitalId,
        dischargedAt: { gte: startUtc, lte: endUtc },
        status: { in: ['discharged', 'completed', 'closed'] },
        ...branchFilter,
      },
      select: {
        id: true,
        encounterNo: true,
        dischargedAt: true,
        discharge: true,
        patient: { select: { fullName: true, patientNo: true } },
      },
    }),
    prisma.encounter.findMany({
      where: {
        hospitalId,
        status: 'expired',
        expiredAt: { gte: startUtc, lte: endUtc },
        ...branchFilter,
      },
      select: {
        id: true,
        encounterNo: true,
        expiredAt: true,
        discharge: true,
        patient: { select: { fullName: true, patientNo: true } },
      },
    }),
    prisma.encounter.findMany({
      where: {
        hospitalId,
        mlc: true,
        createdAt: { gte: startUtc, lte: endUtc },
        ...branchFilter,
      },
      select: {
        id: true,
        encounterNo: true,
        mlcDetails: true,
        patient: { select: { fullName: true, patientNo: true } },
      },
    }),
    prisma.patient.findMany({
      where: {
        hospitalId,
        flags: { has: 'vip' },
        encounters: { some: { status: { in: ['open', 'admitted'] } } },
      },
      select: { id: true, patientNo: true, fullName: true },
      take: 20,
    }),
    prisma.modLogEntry.findMany({
      where: {
        hospitalId,
        entryType: 'code',
        startedAt: { gte: startUtc, lte: endUtc },
        ...branchFilter,
      },
      select: {
        id: true,
        title: true,
        startedAt: true,
        endedAt: true,
        outcome: true,
        details: true,
      },
    }),
    prisma.modLogEntry.findMany({
      where: {
        hospitalId,
        entryType: 'diversion',
        startedAt: { gte: startUtc, lte: endUtc },
        ...branchFilter,
      },
      select: {
        id: true,
        startedAt: true,
        endedAt: true,
        status: true,
        details: true,
      },
    }),
    prisma.modLogEntry.findMany({
      where: {
        hospitalId,
        entryType: 'emergency_mode',
        startedAt: { gte: startUtc, lte: endUtc },
        ...branchFilter,
      },
      select: {
        id: true,
        startedAt: true,
        status: true,
        details: true,
      },
    }),
    prisma.alert.findMany({
      where: {
        hospitalId,
        modLevelAt: { gte: startUtc, lte: endUtc },
      },
      select: {
        id: true,
        level: true,
        status: true,
        message: true,
        actionNote: true,
      },
    }),
    prisma.dutyRoster.findMany({
      where: {
        hospitalId,
        dutyKind: 'temp_move',
        publishedAt: { gte: startUtc, lte: endUtc },
      },
      select: {
        id: true,
        shiftName: true,
        user: { select: { name: true } },
      },
    }),
  ]);

  // Aggregate stats
  const availableBeds = Math.max(0, totalBeds - occupiedBeds - cleaningBeds - blockedBeds);
  const occupancyPercent = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  let totalDiversionMinutes = 0;
  for (const div of diversionEntries) {
    const end = div.endedAt || (div.status === 'active' ? endUtc : div.startedAt);
    const diffMs = Math.max(0, end.getTime() - div.startedAt.getTime());
    totalDiversionMinutes += Math.round(diffMs / 60000);
  }

  const dischargeBreakdown = {
    total: discharges.length,
    routine: 0,
    lama: 0,
    absconded: 0,
  };

  for (const d of discharges) {
    const dType = (d.discharge as any)?.type;
    if (dType === 'lama') dischargeBreakdown.lama++;
    else if (dType === 'absconded') dischargeBreakdown.absconded++;
    else dischargeBreakdown.routine++;
  }

  return {
    hospital: hospital?.name || 'Hospital Management System',
    reporting_period: {
      date: targetDate.toISOString().slice(0, 10),
      start_time: startUtc.toISOString(),
      end_time: endUtc.toISOString(),
      timezone: 'Asia/Kolkata',
    },
    census_and_bed_status: {
      total_beds: totalBeds,
      occupied_beds: occupiedBeds,
      available_beds: availableBeds,
      cleaning_beds: cleaningBeds,
      blocked_beds: blockedBeds,
      occupancy_percent: occupancyPercent,
    },
    clinical_movement: {
      admissions_count: admissions.length,
      admissions: admissions.map((a) => ({
        encounter_no: a.encounterNo,
        patient_name: a.patient.fullName,
        type: a.encounterType,
        admitted_at: a.admittedAt || a.createdAt,
      })),
      discharges_count: discharges.length,
      discharge_breakdown: dischargeBreakdown,
      deaths_count: deaths.length,
      deaths: deaths.map((d) => ({
        encounter_no: d.encounterNo,
        patient_name: d.patient.fullName,
        time_of_death: d.expiredAt,
      })),
      mlc_count: mlcEncounters.length,
      vip_in_house_count: vipPatients.length,
    },
    emergencies_and_modes: {
      emergency_codes_count: emergencyCodes.length,
      emergency_codes: emergencyCodes.map((c) => ({
        id: String(c.id),
        title: c.title,
        outcome: c.outcome,
        started_at: c.startedAt,
      })),
      ambulance_diversion_minutes: totalDiversionMinutes,
      diversions_count: diversionEntries.length,
      mass_casualty_active: massCasualtyEntries.some((m) => m.status === 'active'),
    },
    operational_governance: {
      mod_escalations_count: modAlerts.length,
      mod_escalations_closed: modAlerts.filter((a) => a.status === 'closed').length,
      temporary_staff_moves_count: tempMoves.length,
    },
    generated_at: now.toISOString(),
  };
}

export async function generateMorningSummaryPdf(
  hospitalId: string,
  dateStr?: string,
  branchId?: string | null,
): Promise<Buffer> {
  const summary = await getMorningSummary(hospitalId, dateStr, branchId);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    const margin = 36;
    const pageWidth = 523;

    // Header bar
    doc.rect(margin, 24, pageWidth, 4).fillColor('#0284C7').fill();
    doc
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor('#0F172A')
      .text(summary.hospital.toUpperCase(), margin, 34, { width: pageWidth, align: 'center' });

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#0369A1')
      .text('EXECUTIVE MORNING OPERATIONAL SUMMARY (00:00 - 08:00)', margin, 52, {
        width: pageWidth,
        align: 'center',
      });

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#64748B')
      .text(
        `Date: ${summary.reporting_period.date} | Generated: ${new Date(summary.generated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`,
        margin,
        68,
        { width: pageWidth, align: 'center' },
      );

    doc.strokeColor('#CBD5E1').lineWidth(0.5).moveTo(margin, 82).lineTo(margin + pageWidth, 82).stroke();

    // KPI Cards Grid (4 boxes)
    const cardTop = 90;
    const cardWidth = 124;
    const cardHeight = 44;
    const cardGap = 9;

    const kpis = [
      { label: 'BED OCCUPANCY', value: `${summary.census_and_bed_status.occupancy_percent}%`, sub: `${summary.census_and_bed_status.occupied_beds}/${summary.census_and_bed_status.total_beds} Beds` },
      { label: 'NIGHT ADMISSIONS', value: `${summary.clinical_movement.admissions_count}`, sub: 'Overnight IPD/ER' },
      { label: 'DISCHARGES', value: `${summary.clinical_movement.discharges_count}`, sub: `${summary.clinical_movement.discharge_breakdown.lama} LAMA / Abscond` },
      { label: 'DEATHS / EXPIRED', value: `${summary.clinical_movement.deaths_count}`, sub: `${summary.clinical_movement.mlc_count} MLC Cases` },
    ];

    kpis.forEach((kpi, idx) => {
      const x = margin + idx * (cardWidth + cardGap);
      doc.rect(x, cardTop, cardWidth, cardHeight).fillColor('#F8FAFC').fill();
      doc.strokeColor('#E2E8F0').lineWidth(0.5).rect(x, cardTop, cardWidth, cardHeight).stroke();

      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748B').text(kpi.label, x + 6, cardTop + 6, { width: cardWidth - 12 });
      doc.font('Helvetica-Bold').fontSize(14).fillColor('#0284C7').text(kpi.value, x + 6, cardTop + 16, { width: cardWidth - 12 });
      doc.font('Helvetica').fontSize(7).fillColor('#94A3B8').text(kpi.sub, x + 6, cardTop + 32, { width: cardWidth - 12 });
    });

    let y = 146;

    // Section 1: Bed Status Breakdown
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0369A1').text('1. CENSUS & BED DISTRIBUTION', margin, y);
    y += 14;

    doc.rect(margin, y, pageWidth, 28).fillColor('#F1F5F9').fill();
    doc.strokeColor('#CBD5E1').lineWidth(0.5).rect(margin, y, pageWidth, 28).stroke();

    const c = summary.census_and_bed_status;
    doc.font('Helvetica').fontSize(8).fillColor('#1E293B');
    doc.text(`Available Beds: ${c.available_beds}`, margin + 12, y + 9);
    doc.text(`Occupied: ${c.occupied_beds}`, margin + 120, y + 9);
    doc.text(`Cleaning / Turnover: ${c.cleaning_beds}`, margin + 220, y + 9);
    doc.text(`Blocked: ${c.blocked_beds}`, margin + 350, y + 9);
    doc.text(`Capacity: ${c.total_beds}`, margin + 440, y + 9);

    y += 38;

    // Section 2: Clinical Events (Emergency Codes, MLC, VIP)
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0369A1').text('2. SPECIAL INCIDENTS, CODES & SPECIAL PATIENTS', margin, y);
    y += 14;

    const em = summary.emergencies_and_modes;
    const cl = summary.clinical_movement;

    doc.font('Helvetica').fontSize(8.5).fillColor('#334155');
    doc.text(`• Emergency Codes Activated: ${em.emergency_codes_count} (Code Blue/Red/Pink events)`, margin + 8, y);
    y += 13;
    doc.text(`• Ambulance Diversion: ${em.diversions_count > 0 ? `${em.ambulance_diversion_minutes} minutes logged` : 'None (Full Acceptance)'}`, margin + 8, y);
    y += 13;
    doc.text(`• Mass Casualty Mode: ${em.mass_casualty_active ? 'ACTIVE (Disaster protocol operational)' : 'Normal Status'}`, margin + 8, y);
    y += 13;
    doc.text(`• Police / Medico-Legal Cases (MLC): ${cl.mlc_count} cases processed overnight`, margin + 8, y);
    y += 13;
    doc.text(`• VIP Patients Currently In-House: ${cl.vip_in_house_count} patients with high privacy protocol`, margin + 8, y);
    y += 18;

    // Section 3: Operational Governance & Staffing
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0369A1').text('3. OPERATIONAL GOVERNANCE & STAFF ADJUSTMENTS', margin, y);
    y += 14;

    const gov = summary.operational_governance;
    doc.font('Helvetica').fontSize(8.5).fillColor('#334155');
    doc.text(`• Escalated Alerts Reaching MOD: ${gov.mod_escalations_count} (${gov.mod_escalations_closed} resolved/closed overnight)`, margin + 8, y);
    y += 13;
    doc.text(`• Temporary Staff Ward Moves: ${gov.temporary_staff_moves_count} ward balance redeployments`, margin + 8, y);
    y += 25;

    // Executive Sign-off Block
    doc.strokeColor('#CBD5E1').lineWidth(0.5).moveTo(margin, y).lineTo(margin + pageWidth, y).stroke();
    y += 20;

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155');
    doc.text('PREPARED BY: MANAGER ON DUTY (MOD)', margin + 20, y);
    doc.text('REVIEWED BY: MEDICAL SUPERINTENDENT', margin + 300, y);

    y += 35;
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B');
    doc.text('Official Night Shift Handover & Morning Executive Briefing Document', margin + 20, y);
    doc.text('Countersigned for Executive Review', margin + 300, y);

    doc.end();
  });
}
