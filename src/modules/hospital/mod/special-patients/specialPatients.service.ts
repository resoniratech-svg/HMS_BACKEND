import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { writeModLog } from '../../core/mod-log.service';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import {
  ListMlcQuery,
  UpdatePoliceIntimationInput,
  RecordPoliceVisitInput,
  UpdateMlcStatusInput,
  ListVipQuery,
  AddVipNoteInput,
  ListDeathsQuery,
  UpdateDeathChecklistInput,
  ListAbscondedQuery,
  RecordAbscondedPoliceIntimationInput,
} from './specialPatients.schemas';

// ==========================================
// 1. MEDICO-LEGAL CASES (MLC)
// ==========================================

export async function listMlcEncounters(
  hospitalId: string,
  query: ListMlcQuery,
  branchId?: string | null,
) {
  const where: any = {
    hospitalId,
    mlc: true,
  };

  if (branchId) {
    where.OR = [{ branchId }, { branchId: null }];
  }

  if (query.status === 'active') {
    where.status = { notIn: ['discharged', 'cancelled'] };
  } else if (query.status === 'discharged') {
    where.status = 'discharged';
  }

  if (query.search) {
    where.OR = [
      { encounterNo: { contains: query.search, mode: 'insensitive' } },
      { mlcNo: { contains: query.search, mode: 'insensitive' } },
      { patient: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { patientNo: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.encounter.count({ where }),
    prisma.encounter.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true, dob: true } },
        doctorUser: { select: { id: true, name: true, role: true } },
        department: { select: { id: true, name: true, code: true } },
        currentBed: { select: { id: true, name: true, code: true, parent: { select: { name: true } } } },
      },
    }),
  ]);

  return {
    items: items.map((e) => ({
      encounter_id: e.id,
      encounter_no: e.encounterNo,
      encounter_type: e.encounterType,
      status: e.status,
      admitted_at: e.admittedAt,
      mlc_no: e.mlcNo,
      mlc_details: e.mlcDetails,
      patient: e.patient,
      doctor: e.doctorUser,
      department: e.department,
      bed: e.currentBed
        ? {
            id: e.currentBed.id,
            name: e.currentBed.name,
            ward: e.currentBed.parent?.name || null,
          }
        : null,
      created_at: e.createdAt,
    })),
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit),
  };
}

export async function getMlcEncounterById(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId, mlc: true },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true, dob: true, address: true } },
      doctorUser: { select: { id: true, name: true, role: true, mobile: true } },
      department: { select: { id: true, name: true, code: true } },
      currentBed: { select: { id: true, name: true, code: true, parent: { select: { name: true } } } },
    },
  });

  return {
    encounter_id: encounter.id,
    encounter_no: encounter.encounterNo,
    encounter_type: encounter.encounterType,
    status: encounter.status,
    admitted_at: encounter.admittedAt,
    mlc_no: encounter.mlcNo,
    mlc_details: encounter.mlcDetails,
    patient: encounter.patient,
    doctor: encounter.doctorUser,
    department: encounter.department,
    bed: encounter.currentBed
      ? {
          id: encounter.currentBed.id,
          name: encounter.currentBed.name,
          ward: encounter.currentBed.parent?.name || null,
        }
      : null,
    created_at: encounter.createdAt,
  };
}

export async function updatePoliceIntimation(
  hospitalId: string,
  encounterId: string,
  input: UpdatePoliceIntimationInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const encounter = await tx.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId, mlc: true },
      include: { patient: true },
    });

    const currentDetails = (encounter.mlcDetails as any) || {};
    const intimationAt = input.intimationAt ? new Date(input.intimationAt).toISOString() : new Date().toISOString();

    const updatedMlcDetails = {
      ...currentDetails,
      police_station: input.policeStation,
      officer: input.officer,
      officer_phone: input.officerPhone || currentDetails.officer_phone || null,
      intimation_at: intimationAt,
      intimation_mode: input.intimationMode,
      reference: input.reference || currentDetails.reference || null,
      copy_file: input.copyFile || currentDetails.copy_file || null,
      intimation_updated_by: actor.userId,
    };

    const updated = await tx.encounter.update({
      where: { id: encounterId },
      data: { mlcDetails: updatedMlcDetails },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'police_mlc',
        linkedType: 'encounter',
        linkedId: encounter.id,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        title: `Police Intimation Recorded: MLC #${encounter.mlcNo || encounter.encounterNo}`,
        description: `MOD updated police intimation for MLC patient ${encounter.patient?.fullName}. Station: ${input.policeStation}, Officer: ${input.officer}, Mode: ${input.intimationMode}, Ref: ${input.reference || 'N/A'}`,
        details: {
          encounterNo: encounter.encounterNo,
          mlcNo: encounter.mlcNo,
          policeStation: input.policeStation,
          officer: input.officer,
          reference: input.reference,
          intimationMode: input.intimationMode,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.mlc_police_intimation_updated',
      module: 'mod',
      entityId: encounter.id,
      newValues: { policeStation: input.policeStation, officer: input.officer, reference: input.reference },
    });

    return updated;
  });
}

export async function recordPoliceVisit(
  hospitalId: string,
  encounterId: string,
  input: RecordPoliceVisitInput,
  actor: { userId: string; modShiftId?: string | null; name?: string },
) {
  return await prisma.$transaction(async (tx: any) => {
    const encounter = await tx.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId, mlc: true },
      include: { patient: true },
    });

    const currentDetails = (encounter.mlcDetails as any) || {};
    const visits = Array.isArray(currentDetails.visits) ? [...currentDetails.visits] : [];
    const visitAt = input.at ? new Date(input.at).toISOString() : new Date().toISOString();

    const newVisit = {
      at: visitAt,
      officer: input.officer,
      station: input.station || null,
      purpose: input.purpose,
      by: actor.name || actor.userId,
      notes: input.notes || null,
    };

    visits.push(newVisit);

    const updatedMlcDetails = {
      ...currentDetails,
      visits,
    };

    const updated = await tx.encounter.update({
      where: { id: encounterId },
      data: { mlcDetails: updatedMlcDetails },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'police_mlc',
        linkedType: 'encounter',
        linkedId: encounter.id,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        title: `Police Visit Logged: MLC #${encounter.mlcNo || encounter.encounterNo}`,
        description: `Police officer ${input.officer} visited for MLC patient ${encounter.patient?.fullName}. Purpose: ${input.purpose}`,
        details: {
          encounterNo: encounter.encounterNo,
          officer: input.officer,
          station: input.station,
          purpose: input.purpose,
          notes: input.notes,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.mlc_police_visit_recorded',
      module: 'mod',
      entityId: encounter.id,
      newValues: { officer: input.officer, purpose: input.purpose },
    });

    return updated;
  });
}

export async function updateMlcStatus(
  hospitalId: string,
  encounterId: string,
  input: UpdateMlcStatusInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const encounter = await tx.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId, mlc: true },
      include: { patient: true },
    });

    const currentDetails = (encounter.mlcDetails as any) || {};
    const updatedMlcDetails = {
      ...currentDetails,
      ...(input.belongingsRegisterStatus ? { belongings_register_status: input.belongingsRegisterStatus } : {}),
      ...(input.injuryCertificateStatus ? { injury_certificate_status: input.injuryCertificateStatus } : {}),
      ...(input.notes ? { status_notes: input.notes } : {}),
      status_updated_at: new Date().toISOString(),
      status_updated_by: actor.userId,
    };

    const updated = await tx.encounter.update({
      where: { id: encounterId },
      data: { mlcDetails: updatedMlcDetails },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'police_mlc',
        linkedType: 'encounter',
        linkedId: encounter.id,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        title: `MLC Status Updated: #${encounter.mlcNo || encounter.encounterNo}`,
        description: `MOD updated MLC status for patient ${encounter.patient?.fullName}. Belongings: ${input.belongingsRegisterStatus || 'unchanged'}, Injury Cert: ${input.injuryCertificateStatus || 'unchanged'}`,
        details: {
          belongingsRegisterStatus: input.belongingsRegisterStatus,
          injuryCertificateStatus: input.injuryCertificateStatus,
          notes: input.notes,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    return updated;
  });
}

// ==========================================
// 2. VIP PATIENTS
// ==========================================

export async function listVipEncounters(
  hospitalId: string,
  query: ListVipQuery,
  branchId?: string | null,
) {
  const where: any = {
    hospitalId,
    status: { notIn: ['discharged', 'cancelled'] },
    OR: [
      { priority: 'vip' },
      { patient: { flags: { has: 'vip' } } },
    ],
  };

  if (branchId) {
    where.branchId = branchId;
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.encounter.count({ where }),
    prisma.encounter.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, flags: true } },
        doctorUser: { select: { id: true, name: true, role: true } },
        department: { select: { id: true, name: true, code: true } },
        currentBed: { select: { id: true, name: true, code: true, parent: { select: { name: true } } } },
      },
    }),
  ]);

  return {
    items: items.map((e) => ({
      encounter_id: e.id,
      encounter_no: e.encounterNo,
      encounter_type: e.encounterType,
      status: e.status,
      priority: e.priority,
      patient: e.patient,
      doctor: e.doctorUser,
      department: e.department,
      bed: e.currentBed
        ? {
            id: e.currentBed.id,
            name: e.currentBed.name,
            ward: e.currentBed.parent?.name || null,
          }
        : null,
      admitted_at: e.admittedAt,
    })),
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit),
  };
}

export async function addVipNote(
  hospitalId: string,
  encounterId: string,
  input: AddVipNoteInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const encounter = await tx.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
      include: { patient: true },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'special_patient',
        linkedType: 'encounter',
        linkedId: encounter.id,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        title: `VIP Patient Note: ${encounter.patient?.fullName}`,
        description: `MOD VIP Note (${input.securityLevel} security): ${input.note}`,
        details: {
          encounterNo: encounter.encounterNo,
          securityLevel: input.securityLevel,
          note: input.note,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.vip_note_added',
      module: 'mod',
      entityId: encounter.id,
      newValues: { securityLevel: input.securityLevel, note: input.note },
    });

    return {
      success: true,
      message: 'VIP operational note recorded successfully',
    };
  });
}

// ==========================================
// 3. IN-HOSPITAL DEATHS & MORTUARY CHECKLIST
// ==========================================

export async function listDeaths(
  hospitalId: string,
  query: ListDeathsQuery,
  branchId?: string | null,
) {
  const where: any = {
    hospitalId,
    OR: [
      { status: 'expired' },
      { discharge: { path: ['type'], equals: 'deceased' } },
      { discharge: { path: ['type'], equals: 'expired' } },
    ],
  };

  if (branchId) {
    where.branchId = branchId;
  }

  if (query.from || query.to) {
    where.updatedAt = {};
    if (query.from) where.updatedAt.gte = new Date(query.from);
    if (query.to) where.updatedAt.lte = new Date(query.to);
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.encounter.count({ where }),
    prisma.encounter.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true, dob: true } },
        doctorUser: { select: { id: true, name: true, role: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    }),
  ]);

  return {
    items: items.map((e) => {
      const dischargeJson = (e.discharge as any) || {};
      return {
        encounter_id: e.id,
        encounter_no: e.encounterNo,
        encounter_type: e.encounterType,
        status: e.status,
        mlc: e.mlc,
        mlc_no: e.mlcNo,
        discharge_details: dischargeJson,
        mortuary_checklist: dischargeJson.mortuary_checklist || null,
        patient: e.patient,
        doctor: e.doctorUser,
        department: e.department,
        death_time: dischargeJson.deceased_at || e.updatedAt,
      };
    }),
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit),
  };
}

export async function updateDeathChecklist(
  hospitalId: string,
  encounterId: string,
  input: UpdateDeathChecklistInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const encounter = await tx.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
      include: { patient: true },
    });

    const currentDischarge = (encounter.discharge as any) || {};
    const currentChecklist = currentDischarge.mortuary_checklist || {};

    const updatedChecklist = {
      ...currentChecklist,
      ...(input.bodySentToMortuaryAt !== undefined ? { body_sent_to_mortuary_at: input.bodySentToMortuaryAt } : {}),
      ...(input.deathSlipIssued !== undefined ? { death_slip_issued: input.deathSlipIssued } : {}),
      ...(input.bodyReleasedTo !== undefined ? { body_released_to: input.bodyReleasedTo } : {}),
      ...(input.relationship !== undefined ? { relationship: input.relationship } : {}),
      ...(input.idVerified !== undefined ? { id_verified: input.idVerified } : {}),
      ...(input.releasedAt !== undefined ? { released_at: input.releasedAt } : {}),
      ...(input.mlcClearanceObtained !== undefined ? { mlc_clearance_obtained: input.mlcClearanceObtained } : {}),
      ...(input.policeNocReference !== undefined ? { police_noc_reference: input.policeNocReference } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      updated_by: actor.userId,
      updated_at: new Date().toISOString(),
    };

    const updated = await tx.encounter.update({
      where: { id: encounterId },
      data: {
        discharge: {
          ...currentDischarge,
          mortuary_checklist: updatedChecklist,
        },
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'special_patient',
        linkedType: 'encounter',
        linkedId: encounter.id,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        title: `Death / Mortuary Checklist Updated: ${encounter.patient?.fullName}`,
        description: `MOD updated mortuary & body release checklist for patient ${encounter.patient?.fullName} (${encounter.encounterNo})`,
        details: {
          encounterNo: encounter.encounterNo,
          checklist: updatedChecklist,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.death_checklist_updated',
      module: 'mod',
      entityId: encounter.id,
      newValues: { checklist: updatedChecklist },
    });

    return updated;
  });
}

// ==========================================
// 4. LAMA / ABSCONDED PATIENTS
// ==========================================

export async function listAbscondedEncounters(
  hospitalId: string,
  query: ListAbscondedQuery,
  branchId?: string | null,
) {
  const where: any = {
    hospitalId,
  };

  if (branchId) {
    where.branchId = branchId;
  }

  if (query.type && query.type !== 'all') {
    where.discharge = { path: ['type'], equals: query.type };
  } else {
    where.OR = [
      { discharge: { path: ['type'], equals: 'lama' } },
      { discharge: { path: ['type'], equals: 'absconded' } },
    ];
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.encounter.count({ where }),
    prisma.encounter.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: 'desc' },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true, dob: true } },
        doctorUser: { select: { id: true, name: true, role: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    }),
  ]);

  return {
    items: items.map((e) => {
      const dischargeJson = (e.discharge as any) || {};
      return {
        encounter_id: e.id,
        encounter_no: e.encounterNo,
        encounter_type: e.encounterType,
        status: e.status,
        discharge_type: dischargeJson.type,
        discharge_details: dischargeJson,
        absconded_report: dischargeJson.absconded_report || null,
        patient: e.patient,
        doctor: e.doctorUser,
        department: e.department,
        occurred_at: dischargeJson.discharged_at || e.updatedAt,
      };
    }),
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit),
  };
}

export async function recordAbscondedPoliceIntimation(
  hospitalId: string,
  encounterId: string,
  input: RecordAbscondedPoliceIntimationInput,
  actor: { userId: string; modShiftId?: string | null },
) {
  return await prisma.$transaction(async (tx: any) => {
    const encounter = await tx.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
      include: { patient: true },
    });

    const currentDischarge = (encounter.discharge as any) || {};
    const policeInformedAt = input.policeInformedAt
      ? new Date(input.policeInformedAt).toISOString()
      : new Date().toISOString();

    const abscondedReport = {
      police_informed_at: policeInformedAt,
      reference: input.reference,
      officer: input.officer || null,
      station: input.station || null,
      notes: input.notes || null,
      informed_by: actor.userId,
    };

    const updated = await tx.encounter.update({
      where: { id: encounterId },
      data: {
        discharge: {
          ...currentDischarge,
          absconded_report: abscondedReport,
        },
      },
    });

    // Write to MOD log
    await writeModLog(
      {
        hospitalId,
        modShiftId: actor.modShiftId ?? null,
        entryType: 'police_mlc',
        linkedType: 'encounter',
        linkedId: encounter.id,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        title: `Absconded Patient Police Intimated: ${encounter.patient?.fullName}`,
        description: `MOD informed police for absconded patient ${encounter.patient?.fullName} (${encounter.encounterNo}). Diary Ref: ${input.reference}, Station: ${input.station || 'N/A'}`,
        details: {
          encounterNo: encounter.encounterNo,
          reference: input.reference,
          policeInformedAt,
          officer: input.officer,
          station: input.station,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.absconded_police_intimated',
      module: 'mod',
      entityId: encounter.id,
      newValues: { reference: input.reference, station: input.station },
    });

    return updated;
  });
}
