import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { UpdateMarketingSettingsInput } from './settings.schema';

export const DEFAULT_MARKETING_SETTINGS = {
  partner_types: ['rmp', 'sarpanch', 'clinic', 'pharmacy', 'asha', 'other'],
  inactive_partner_days: 60,
  auto_check_out_time: '20:00',
  no_update_alert_minutes: 60,
  location_min_accuracy_meters: 100,
  location_max_speed_kmh: 120,
  location_retention_days: 90,
  campaign_quiet_hours: { start: '21:00', end: '08:00' },
  campaign_frequency_limit: { maxCount: 2, windowDays: 30 },
  campaign_approval_required: true,
  feedback_triggers: { opd_hours: 2, discharge_hours: 24 },
  feedback_questions: [
    { id: 'cleanliness', text: 'Cleanliness and hygiene', scale: 5 },
    { id: 'staff_behavior', text: 'Staff behavior and courtesy', scale: 5 },
    { id: 'wait_time', text: 'Wait time and promptness', scale: 5 },
    { id: 'overall', text: 'Overall satisfaction', scale: 5 },
  ],
  low_rating_threshold: 2,
  camp_screening_fields: ['bp', 'blood_sugar', 'bmi', 'vision', 'ecg', 'notes'],
  show_bill_total: false,
  show_procedure_name: false,
  referral_match_window_days: 30,
};

export async function getMarketingSettings(hospitalId: string) {
  const row = await prisma.hospitalSetting.findUnique({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'marketing',
      },
    },
  });

  const existingData = (row?.value as Record<string, any>) || {};
  return {
    ...DEFAULT_MARKETING_SETTINGS,
    ...existingData,
  };
}

export async function updateMarketingSettings(
  hospitalId: string,
  input: UpdateMarketingSettingsInput,
  userId?: string,
  userRole?: string
) {
  const current = await getMarketingSettings(hospitalId);
  const updatedData = {
    ...current,
    ...input,
  };

  const saved = await prisma.hospitalSetting.upsert({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'marketing',
      },
    },
    create: {
      hospitalId,
      section: 'marketing',
      value: updatedData,
    },
    update: {
      value: updatedData,
    },
  });

  await audit({
    hospitalId,
    userId,
    userRole: userRole || 'hospital_admin',
    action: 'marketing.settings.update',
    module: 'marketing',
    entityId: `${hospitalId}:marketing`,
    oldValues: current,
    newValues: updatedData,
  });

  return saved.value;
}
