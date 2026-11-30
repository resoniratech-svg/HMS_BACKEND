import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export type CareRole =
  | 'primary_consultant'
  | 'treating_doctor'
  | 'consultant'
  | 'anaesthetist'
  | 'intensivist'
  | 'neonatologist'
  | 'emergency_doctor';

export interface CareTeamMemberItem {
  user_id: string;
  care_role: CareRole;
  from: string;
  to?: string | null;
  added_by: string;
}

export async function getCareTeam(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    select: {
      id: true,
      doctorUserId: true,
      careTeam: true,
      doctorUser: {
        select: { id: true, name: true, profile: true },
      },
    },
  });

  if (!encounter) {
    throw new Error('ENCOUNTER_NOT_FOUND');
  }

  const rawTeam = Array.isArray(encounter.careTeam) ? (encounter.careTeam as unknown as CareTeamMemberItem[]) : [];

  // Collect all user IDs
  const userIds = new Set<string>();
  if (encounter.doctorUserId) userIds.add(encounter.doctorUserId);
  rawTeam.forEach((m) => userIds.add(m.user_id));

  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(userIds) } },
    select: { id: true, name: true, profile: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  const enrichedTeam = rawTeam.map((m) => {
    const user = userMap.get(m.user_id);
    return {
      userId: m.user_id,
      careRole: m.care_role,
      from: m.from,
      to: m.to ?? null,
      addedBy: m.added_by,
      fullName: user?.name ?? 'Unknown Doctor',
      speciality: (user?.profile as any)?.clinical?.speciality ?? null,
    };
  });

  return {
    primaryDoctor: encounter.doctorUser
      ? {
          userId: encounter.doctorUser.id,
          fullName: encounter.doctorUser.name,
          careRole: 'primary_consultant' as CareRole,
          speciality: (encounter.doctorUser.profile as any)?.clinical?.speciality ?? null,
        }
      : null,
    members: enrichedTeam,
  };
}

export async function addCareTeamMember(
  hospitalId: string,
  encounterId: string,
  userId: string,
  input: {
    userId: string;
    careRole: CareRole;
    from?: string;
    to?: string | null;
  },
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    select: { id: true, careTeam: true },
  });

  if (!encounter) {
    throw new Error('ENCOUNTER_NOT_FOUND');
  }

  const currentTeam: CareTeamMemberItem[] = Array.isArray(encounter.careTeam)
    ? [...(encounter.careTeam as unknown as CareTeamMemberItem[])]
    : [];

  const now = new Date().toISOString();
  const newMember: CareTeamMemberItem = {
    user_id: input.userId,
    care_role: input.careRole,
    from: input.from ?? now,
    to: input.to ?? null,
    added_by: userId,
  };

  // If user already active in the same role, update dates
  const existingIdx = currentTeam.findIndex(
    (m) => m.user_id === input.userId && m.care_role === input.careRole && !m.to,
  );

  if (existingIdx >= 0) {
    currentTeam[existingIdx] = { ...currentTeam[existingIdx], ...newMember };
  } else {
    currentTeam.push(newMember);
  }

  const updated = await prisma.encounter.update({
    where: { id: encounterId },
    data: { careTeam: currentTeam as any },
    select: { id: true, careTeam: true },
  });

  await audit({
    userId,
    hospitalId,
    action: 'care_team.member_added',
    module: 'clinical',
    entityId: encounterId,
    newValues: { memberUserId: input.userId, careRole: input.careRole },
  });

  return updated;
}

export async function removeCareTeamMember(
  hospitalId: string,
  encounterId: string,
  userId: string,
  memberUserId: string,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    select: { id: true, careTeam: true },
  });

  if (!encounter) {
    throw new Error('ENCOUNTER_NOT_FOUND');
  }

  const currentTeam: CareTeamMemberItem[] = Array.isArray(encounter.careTeam)
    ? [...(encounter.careTeam as unknown as CareTeamMemberItem[])]
    : [];

  const now = new Date().toISOString();
  let found = false;

  const updatedTeam = currentTeam.map((m) => {
    if (m.user_id === memberUserId && (!m.to || new Date(m.to) > new Date())) {
      found = true;
      return { ...m, to: now };
    }
    return m;
  });

  if (!found) {
    throw new Error('CARE_TEAM_MEMBER_NOT_FOUND');
  }

  const updated = await prisma.encounter.update({
    where: { id: encounterId },
    data: { careTeam: updatedTeam as any },
    select: { id: true, careTeam: true },
  });

  await audit({
    userId,
    hospitalId,
    action: 'care_team.member_removed',
    module: 'clinical',
    entityId: encounterId,
    newValues: { memberUserId },
  });

  return updated;
}
