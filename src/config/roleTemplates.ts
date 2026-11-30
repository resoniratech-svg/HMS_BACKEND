export type PermissionAction = 'view' | 'create' | 'edit' | 'approve' | 'deactivate' | 'export' | 'print';

export interface RoleTemplateDefinition {
  code: string;
  roleCode: string;
  parentRoleCode: string | null;
  name: string;
  description: string;
  requiredModules: string[];
  permissions: Record<string, PermissionAction[]>;
  shiftBased: boolean;
  handoverRequired: boolean;
  // V2: named parts of an extended module this role owns (see ROLE_CAPABILITIES)
  capabilities?: RoleCapability[];
  // Rule 15: users in this role write clinical records and need a council registration number
  requiresCouncilRegistration?: boolean;
}

/**
 * V2 capabilities: the billing, pharmacy and live_tracking modules now cover several jobs that
 * different roles own. Permissions stay { moduleKey: [actions] }; a capability names the part of
 * the module a role's actions apply to, so the hospital portal knows which screens to show.
 */
export const ROLE_CAPABILITIES = {
  opd_billing: 'billing', ipd_billing: 'billing', lab_billing: 'billing', radiology_billing: 'billing',
  counter_cash_ledger: 'billing', split_payments: 'billing',
  receptionist_billing_verify: 'billing', main_cash_ledger: 'billing', deposits: 'billing',
  payments: 'billing', bank_deposits: 'billing', card_upi_reconciliation: 'billing',
  inhouse_pharmacy: 'pharmacy', otc_sales: 'pharmacy', stock_entry: 'pharmacy',
  module_access: 'registration', custom_roles: 'registration', user_extra_access: 'registration',
  inspections: 'inspections',
  live_tracking_map: 'live_tracking', live_tracking_own: 'live_tracking',
} as const;
export type RoleCapability = keyof typeof ROLE_CAPABILITIES;
export const ROLE_CAPABILITY_KEYS = Object.keys(ROLE_CAPABILITIES) as RoleCapability[];

export interface RoleTreeNode extends RoleTemplateDefinition {
  subRoles: RoleTreeNode[];
}

export const ALL_ROLE_TEMPLATES: RoleTemplateDefinition[] = [
  // ─── 1. Hospital Admin ───────────────────────────────────────────────────────
  {
    code: 'ROLE_HOSPITAL_ADMIN',
    roleCode: 'hospital_admin',
    parentRoleCode: null,
    name: 'Hospital Administrator',
    description: 'Full hospital administrative setup, pricing, staff roles, approvals, stores, housekeeping and reports. No clinical charting, IT hardware or shift MOD operations.',
    requiredModules: ['registration', 'billing'],
    permissions: {
      registration: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      opd: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      billing: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      reports: ['view', 'export', 'print'],
      housekeeping: ['view', 'create', 'edit', 'approve'],
      medical_records: ['view', 'approve', 'export', 'print'],
      store: ['view', 'create', 'edit', 'approve', 'export'],
      insurance: ['view', 'approve'],
      aarogyasri: ['view', 'approve'],
      coupons: ['view', 'create', 'edit', 'approve'],
      inspections: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_BRANCH_ADMIN',
    roleCode: 'branch_admin',
    parentRoleCode: 'hospital_admin',
    name: 'Branch Administrator',
    description: 'Branch-level administration, local pricing execution, daily approvals, store and branch reports.',
    requiredModules: ['registration', 'billing'],
    permissions: {
      registration: ['view', 'create', 'edit', 'approve', 'print'],
      opd: ['view', 'create', 'edit', 'print'],
      billing: ['view', 'create', 'edit', 'approve', 'print'],
      reports: ['view', 'print'],
      housekeeping: ['view', 'create', 'edit'],
      store: ['view', 'create', 'approve'],
      inspections: ['view', 'create', 'edit', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },

  // ─── 2. Receptionist ─────────────────────────────────────────────────────────
  {
    code: 'ROLE_RECEPTIONIST',
    roleCode: 'receptionist',
    parentRoleCode: null,
    name: 'Receptionist / Front Desk',
    description: 'Patient search, quick registration, appointments, queue, ALL patient billing (OPD, IPD, lab, radiology), counter cash ledger, IPD admission bed allocation, bed transfer, emergency registration.',
    requiredModules: ['registration'],
    permissions: {
      registration: ['view', 'create', 'edit', 'export', 'print'],
      opd: ['view'],
      billing: ['view', 'create', 'edit', 'print'],
      ipd: ['view', 'edit'],
      emergency: ['view', 'create', 'print'],
      coupons: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_REGISTRATION_CLERK',
    roleCode: 'registration_clerk',
    parentRoleCode: 'receptionist',
    name: 'Registration Clerk',
    description: 'Front-desk patient registration, search, token issuance, and consultation billing.',
    requiredModules: ['registration'],
    permissions: {
      registration: ['view', 'create', 'edit', 'print'],
      billing: ['view', 'create', 'print'],
      coupons: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: false,
  },
  {
    code: 'ROLE_CALL_CENTRE_AGENT',
    roleCode: 'call_centre_agent',
    parentRoleCode: 'receptionist',
    name: 'Call Centre Agent',
    description: 'Telephonic appointment booking and patient query assistance.',
    requiredModules: ['registration'],
    permissions: {
      registration: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: false,
  },
  {
    code: 'ROLE_ADMISSION_DESK',
    roleCode: 'admission_desk',
    parentRoleCode: 'receptionist',
    name: 'IPD Admission Desk',
    description: 'IPD registration, bed reservation, ward allocation, initial deposit, and admission billing.',
    requiredModules: ['registration', 'ipd'],
    permissions: {
      registration: ['view', 'edit'],
      ipd: ['view', 'edit'],
      billing: ['view', 'create', 'edit', 'print'],
    },
    shiftBased: true,
    handoverRequired: true,
  },

  // ─── 3. Doctor ───────────────────────────────────────────────────────────────
  {
    code: 'ROLE_DOCTOR',
    roleCode: 'doctor',
    parentRoleCode: null,
    name: 'Doctor / Consultant',
    description: 'Clinical consultations, diagnoses, orders (lab, radiology, medicine), surgical notes, discharge summaries. NO ward chart entry or medication administration (delegated to nurses); retains view on nursing.',
    requiredModules: ['opd'],
    permissions: {
      opd: ['view', 'create', 'edit', 'print'],
      ipd: ['view', 'create', 'edit'],
      nursing: ['view'],
      icu_nicu: ['view'],
      ot: ['view', 'create', 'edit'],
      lab: ['view', 'create'],
      radiology: ['view', 'create'],
      pharmacy: ['view', 'create'],
      medical_records: ['view', 'create', 'edit'],
      coupons: ['view', 'create'],
      insurance: ['view', 'edit'],
      aarogyasri: ['view', 'edit'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_OPD_CONSULTANT',
    roleCode: 'opd_consultant',
    parentRoleCode: 'doctor',
    name: 'OPD Consultant',
    description: 'Outpatient consultations, digital prescriptions, lab and radiology orders.',
    requiredModules: ['opd'],
    permissions: {
      opd: ['view', 'create', 'edit', 'print'],
      lab: ['view', 'create'],
      radiology: ['view', 'create'],
      pharmacy: ['view', 'create'],
      coupons: ['view', 'create'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_PRIMARY_CONSULTANT',
    roleCode: 'primary_consultant',
    parentRoleCode: 'doctor',
    name: 'Primary Consultant (Attending)',
    description: 'Lead physician overseeing inpatient admission, care plans, OT clearance, and final discharge sign-off.',
    requiredModules: ['opd', 'ipd'],
    permissions: {
      opd: ['view', 'create', 'edit', 'print'],
      ipd: ['view', 'create', 'edit', 'approve'],
      nursing: ['view'],
      icu_nicu: ['view'],
      ot: ['view', 'create', 'edit', 'approve'],
      lab: ['view', 'create'],
      radiology: ['view', 'create'],
      pharmacy: ['view', 'create'],
      medical_records: ['view', 'create', 'edit', 'approve'],
    },
    shiftBased: false,
    handoverRequired: true,
  },
  {
    code: 'ROLE_TREATING_DOCTOR',
    roleCode: 'treating_doctor',
    parentRoleCode: 'doctor',
    name: 'Treating Doctor',
    description: 'Inpatient rounds, daily progress notes, diagnostic reviews, and medication adjustments.',
    requiredModules: ['ipd'],
    permissions: {
      ipd: ['view', 'create', 'edit'],
      nursing: ['view'],
      lab: ['view', 'create'],
      radiology: ['view', 'create'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_DUTY_DOCTOR',
    roleCode: 'duty_doctor',
    parentRoleCode: 'doctor',
    name: 'Resident / Duty Doctor',
    description: '24/7 ward coverage, urgent clinical assessments, co-signing verbal orders, emergency stabilizations.',
    requiredModules: ['ipd'],
    permissions: {
      ipd: ['view', 'create', 'edit'],
      nursing: ['view'],
      emergency: ['view', 'create', 'edit'],
      lab: ['view', 'create'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_EMERGENCY_DOCTOR',
    roleCode: 'emergency_doctor',
    parentRoleCode: 'doctor',
    name: 'Emergency Physician',
    description: 'Casualty resuscitation, emergency triage review, MLC certifications, urgent admissions.',
    requiredModules: ['emergency'],
    permissions: {
      emergency: ['view', 'create', 'edit', 'approve', 'print'],
      opd: ['view', 'create', 'edit'],
      ipd: ['view', 'create'],
      nursing: ['view'],
      lab: ['view', 'create'],
      radiology: ['view', 'create'],
      pharmacy: ['view', 'create'],
      medical_records: ['view', 'create', 'edit'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_ANAESTHETIST',
    roleCode: 'anaesthetist',
    parentRoleCode: 'doctor',
    name: 'Anaesthetist',
    description: 'Pre-anaesthetic checkup (PAC), intra-operative anaesthesia charting, PACU recovery monitoring.',
    requiredModules: ['ot'],
    permissions: {
      ot: ['view', 'create', 'edit', 'approve', 'print'],
      icu_nicu: ['view', 'create', 'edit'],
      nursing: ['view'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_INTENSIVIST',
    roleCode: 'intensivist',
    parentRoleCode: 'doctor',
    name: 'Intensivist (ICU Specialist)',
    description: 'ICU critical care management, mechanical ventilation orders, invasive line protocols.',
    requiredModules: ['icu_nicu'],
    permissions: {
      icu_nicu: ['view', 'create', 'edit', 'approve', 'print'],
      nursing: ['view'],
      lab: ['view', 'create'],
      radiology: ['view', 'create'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_NEONATOLOGIST',
    roleCode: 'neonatologist',
    parentRoleCode: 'doctor',
    name: 'Neonatologist (NICU Specialist)',
    description: 'NICU care, preterm infant protocols, phototherapy and neonatal ventilation orders.',
    requiredModules: ['icu_nicu'],
    permissions: {
      icu_nicu: ['view', 'create', 'edit', 'approve', 'print'],
      nursing: ['view'],
      lab: ['view', 'create'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },

  // ─── 4. Nurse ────────────────────────────────────────────────────────────────
  {
    code: 'ROLE_NURSE',
    roleCode: 'nurse',
    parentRoleCode: null,
    name: 'Nurse (General / Inpatient)',
    description: 'Takes over ALL nursing work: vitals, scores, medication administration chart, intake/output, drips/drains, bedside samples, shift handover.',
    requiredModules: ['nursing'],
    permissions: {
      nursing: ['view', 'create', 'edit', 'approve', 'print'],
      ipd: ['view', 'edit'],
      pharmacy: ['view', 'create'],
      lab: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_NURSING_SUPERINTENDENT',
    roleCode: 'nursing_superintendent',
    parentRoleCode: 'nurse',
    name: 'Nursing Superintendent / Chief Nurse',
    description: 'Overall nursing clinical leadership, staffing ratios, ward oversight, quality and safety compliance.',
    requiredModules: ['nursing'],
    permissions: {
      nursing: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      ipd: ['view', 'approve'],
      icu_nicu: ['view', 'approve'],
      ot: ['view', 'approve'],
      hr_payroll: ['view'],
      reports: ['view', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_CHARGE_NURSE',
    roleCode: 'charge_nurse',
    parentRoleCode: 'nurse',
    name: 'Charge Nurse / Ward In-charge',
    description: 'Bed-to-nurse shift assignment, ward board supervision, abnormal findings escalation, handover oversight.',
    requiredModules: ['nursing'],
    permissions: {
      nursing: ['view', 'create', 'edit', 'approve', 'print'],
      ipd: ['view', 'edit'],
      pharmacy: ['view', 'create', 'approve'],
      housekeeping: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_STAFF_NURSE_WARD',
    roleCode: 'staff_nurse_ward',
    parentRoleCode: 'nurse',
    name: 'Staff Nurse (Ward)',
    description: 'Patient bedside care, medication administration, vitals recording, doctor order execution.',
    requiredModules: ['nursing'],
    permissions: {
      nursing: ['view', 'create', 'edit', 'print'],
      ipd: ['view'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_STAFF_NURSE_ICU',
    roleCode: 'staff_nurse_icu',
    parentRoleCode: 'nurse',
    name: 'Staff Nurse (ICU)',
    description: 'Hourly critical care charting, arterial line/CVP monitoring, blood transfusion checks, ventilator logs.',
    requiredModules: ['nursing', 'icu_nicu'],
    permissions: {
      nursing: ['view', 'create', 'edit', 'print'],
      icu_nicu: ['view', 'create', 'edit', 'print'],
      pharmacy: ['view', 'create'],
      lab: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_STAFF_NURSE_NICU',
    roleCode: 'staff_nurse_nicu',
    parentRoleCode: 'nurse',
    name: 'Staff Nurse (NICU)',
    description: 'Neonatal vitals, incubator temperature, gavage feeding charts, APGAR tracking.',
    requiredModules: ['nursing', 'icu_nicu'],
    permissions: {
      nursing: ['view', 'create', 'edit', 'print'],
      icu_nicu: ['view', 'create', 'edit', 'print'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_STAFF_NURSE_OT',
    roleCode: 'staff_nurse_ot',
    parentRoleCode: 'nurse',
    name: 'OT Nurse (Scrub / Circulating)',
    description: 'Surgical safety checklists, surgical counts (swabs, needles, instruments), OT consumable logging.',
    requiredModules: ['nursing', 'ot'],
    permissions: {
      nursing: ['view', 'create', 'edit'],
      ot: ['view', 'create', 'edit', 'print'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_STAFF_NURSE_EMERGENCY',
    roleCode: 'staff_nurse_emergency',
    parentRoleCode: 'nurse',
    name: 'Emergency Room Nurse',
    description: 'Trauma bay nursing, rapid triage vitals, emergency drug administration, crash cart logging.',
    requiredModules: ['nursing', 'emergency'],
    permissions: {
      nursing: ['view', 'create', 'edit', 'print'],
      emergency: ['view', 'create', 'edit', 'print'],
      pharmacy: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_TRIAGE_NURSE',
    roleCode: 'triage_nurse',
    parentRoleCode: 'nurse',
    name: 'Triage Nurse',
    description: 'Emergency triage assessment (Red, Orange, Yellow, Green), MLC flagging, fast-track routing.',
    requiredModules: ['emergency'],
    permissions: {
      emergency: ['view', 'create', 'edit', 'approve', 'print'],
      nursing: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },

  // ─── 5. Lab Technician ───────────────────────────────────────────────────────
  {
    code: 'ROLE_LAB_TECHNICIAN',
    roleCode: 'lab_technician',
    parentRoleCode: null,
    name: 'Laboratory Technician',
    description: 'Sample collection with barcode scanning, test accession, result entry, pathologist review, critical alerts.',
    requiredModules: ['lab'],
    permissions: {
      lab: ['view', 'create', 'edit', 'approve', 'print'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_PHLEBOTOMIST',
    roleCode: 'phlebotomist',
    parentRoleCode: 'lab_technician',
    name: 'Phlebotomist',
    description: 'Blood sample drawing, barcode label printing, sample handover to processing bench.',
    requiredModules: ['lab'],
    permissions: {
      lab: ['view', 'create', 'print'],
    },
    shiftBased: true,
    handoverRequired: false,
  },
  {
    code: 'ROLE_PATHOLOGIST',
    roleCode: 'pathologist',
    parentRoleCode: 'lab_technician',
    name: 'Pathologist (MD)',
    description: 'Validation of test results, critical alert release, report digital signing.',
    requiredModules: ['lab'],
    permissions: {
      lab: ['view', 'edit', 'approve', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_BLOOD_BANK_TECHNICIAN',
    roleCode: 'blood_bank_technician',
    parentRoleCode: 'lab_technician',
    name: 'Blood Bank Technician',
    description: 'Blood grouping, cross-matching, component inventory and emergency issue logging.',
    requiredModules: ['lab'],
    permissions: {
      lab: ['view', 'create', 'edit', 'approve', 'print'],
    },
    shiftBased: true,
    handoverRequired: true,
  },

  // ─── 6. Radiology ────────────────────────────────────────────────────────────
  {
    code: 'ROLE_RADIOLOGY',
    roleCode: 'radiology',
    parentRoleCode: null,
    name: 'Radiology Team',
    description: 'Scan scheduling, image acquisition and upload (X-ray, CT, MRI, USG), radiologist reporting and signing.',
    requiredModules: ['radiology'],
    permissions: {
      radiology: ['view', 'create', 'edit', 'approve', 'print'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_RADIOLOGY_DESK',
    roleCode: 'radiology_desk',
    parentRoleCode: 'radiology',
    name: 'Radiology Desk',
    description: 'Scheduling diagnostic imaging appointments and patient contrast preparation check.',
    requiredModules: ['radiology'],
    permissions: {
      radiology: ['view', 'create', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_RADIOLOGY_TECHNICIAN',
    roleCode: 'radiology_technician',
    parentRoleCode: 'radiology',
    name: 'Radiology Technician / Radiographer',
    description: 'Operating imaging machines, patient positioning, and DICOM/JPEG scan image upload.',
    requiredModules: ['radiology'],
    permissions: {
      radiology: ['view', 'create', 'edit'],
    },
    shiftBased: true,
    handoverRequired: false,
  },
  {
    code: 'ROLE_RADIOLOGIST',
    roleCode: 'radiologist',
    parentRoleCode: 'radiology',
    name: 'Radiologist (MD)',
    description: 'Scan interpretation, diagnostic reporting, critical findings notification, digital signature.',
    requiredModules: ['radiology'],
    permissions: {
      radiology: ['view', 'edit', 'approve', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },

  // ─── 7. Pharmacist ───────────────────────────────────────────────────────────
  {
    code: 'ROLE_PHARMACIST',
    roleCode: 'pharmacist',
    parentRoleCode: null,
    name: 'Pharmacist',
    description: 'In-house pharmacy (OPD counter, IPD ward supply) and OTC sales; dispensing against doctor prescriptions (none needed for OTC and Schedule S), allergy checks, earliest-expiry batch picking, stock entry with brand, batch, expiry and optional schedule, returns, H1/X register.',
    requiredModules: ['pharmacy'],
    permissions: {
      pharmacy: ['view', 'create', 'edit', 'approve', 'print'],
      billing: ['view', 'create', 'print'],
      store: ['view', 'create'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_PHARMACY_INCHARGE',
    roleCode: 'pharmacy_incharge',
    parentRoleCode: 'pharmacist',
    name: 'Pharmacy In-charge / Chief Pharmacist',
    description: 'Pharmacy stock audit, purchase indent authorization, controlled substance dual-witness register.',
    requiredModules: ['pharmacy'],
    permissions: {
      pharmacy: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      billing: ['view', 'approve', 'print'],
      store: ['view', 'create', 'edit', 'approve'],
    },
    shiftBased: false,
    handoverRequired: false,
  },

  // ─── 8. Accounts & Billing ───────────────────────────────────────────────────
  {
    code: 'ROLE_ACCOUNTS',
    roleCode: 'accounts',
    parentRoleCode: null,
    name: 'Accounts & Finance',
    description: 'Verifies every receptionist bill (verify or flag back), main cash ledger, counter handovers, deposits, payments in and out, bank deposits, card/UPI reconciliation, insurance TPA and Aarogyasri claims.',
    requiredModules: ['billing'],
    permissions: {
      billing: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      insurance: ['view', 'create', 'edit', 'approve'],
      aarogyasri: ['view', 'create', 'edit', 'approve'],
      coupons: ['view', 'edit', 'approve'],
      reports: ['view', 'export'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_CASHIER',
    roleCode: 'cashier',
    parentRoleCode: 'accounts',
    name: 'Billing Cashier',
    description: 'Cash, Card and UPI fee collection, receipt printing, daily cash box shift reconciliation.',
    requiredModules: ['billing'],
    permissions: {
      billing: ['view', 'create', 'print'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_BILLING_EXECUTIVE',
    roleCode: 'billing_executive',
    parentRoleCode: 'accounts',
    name: 'IPD Billing Executive',
    description: 'Bed charge calculation, interim bills, deposit top-ups, discharge final bill generation.',
    requiredModules: ['billing'],
    permissions: {
      billing: ['view', 'create', 'edit', 'print'],
    },
    shiftBased: true,
    handoverRequired: false,
  },
  {
    code: 'ROLE_INSURANCE_DESK',
    roleCode: 'insurance_desk',
    parentRoleCode: 'accounts',
    name: 'Insurance / TPA Executive',
    description: 'TPA pre-authorization, query settlement, claim enhancement, final approval letters.',
    requiredModules: ['billing', 'insurance'],
    permissions: {
      insurance: ['view', 'create', 'edit', 'approve', 'print'],
      billing: ['view', 'edit'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_AAROGYASRI_DESK',
    roleCode: 'aarogyasri_desk',
    parentRoleCode: 'accounts',
    name: 'Aarogyasri / Government Schemes Desk',
    description: 'Government scheme pre-auth, package cashless billing (zero patient charge), claim submission.',
    requiredModules: ['billing', 'aarogyasri'],
    permissions: {
      aarogyasri: ['view', 'create', 'edit', 'approve', 'print'],
      billing: ['view', 'edit'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_FINANCE_MANAGER',
    roleCode: 'finance_manager',
    parentRoleCode: 'accounts',
    name: 'Finance Manager',
    description: 'Refund approvals, doctor payout calculations, GST compliance, ledger balancing.',
    requiredModules: ['billing'],
    permissions: {
      billing: ['view', 'create', 'edit', 'approve', 'export', 'print'],
      reports: ['view', 'export', 'print'],
      insurance: ['view', 'approve'],
      aarogyasri: ['view', 'approve'],
    },
    shiftBased: false,
    handoverRequired: false,
  },

  // ─── 9. Human Resources (HR) ─────────────────────────────────────────────────
  {
    code: 'ROLE_HR',
    roleCode: 'hr',
    parentRoleCode: null,
    name: 'Human Resources (HR)',
    description: 'Staff credentials, duty rosters for doctors and nurses by ward and shift, leave management, attendance, payroll and payslips.',
    requiredModules: ['hr_payroll'],
    permissions: {
      hr_payroll: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_HR_EXECUTIVE',
    roleCode: 'hr_executive',
    parentRoleCode: 'hr',
    name: 'HR Executive',
    description: 'Employee profiles, credential expiry tracking, onboarding, leave and attendance records.',
    requiredModules: ['hr_payroll'],
    permissions: {
      hr_payroll: ['view', 'create', 'edit'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_ROSTER_MANAGER',
    roleCode: 'roster_manager',
    parentRoleCode: 'hr',
    name: 'Duty Roster Manager',
    description: 'Authoring shift rosters for doctors and nurses across wards, on-call schedules, shift swap approvals.',
    requiredModules: ['hr_payroll'],
    permissions: {
      hr_payroll: ['view', 'create', 'edit', 'approve', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_PAYROLL_OFFICER',
    roleCode: 'payroll_officer',
    parentRoleCode: 'hr',
    name: 'Payroll Officer',
    description: 'Monthly payroll processing, statutory deductions, payslip generation, payout records.',
    requiredModules: ['hr_payroll'],
    permissions: {
      hr_payroll: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    },
    shiftBased: false,
    handoverRequired: false,
  },

  // ─── 10. IT Support ──────────────────────────────────────────────────────────
  {
    code: 'ROLE_IT',
    roleCode: 'it',
    parentRoleCode: null,
    name: 'IT Support & Administration',
    description: 'Counter-to-printer mapping, wristband/barcode printers, user unlocks, password resets, integration health. No clinical or billing data.',
    requiredModules: ['it_management'],
    permissions: {
      it_management: ['view', 'create', 'edit', 'approve'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_IT_ADMIN',
    roleCode: 'it_admin',
    parentRoleCode: 'it',
    name: 'IT Administrator',
    description: 'Hardware, printers, network devices, downtime mode toggling, machine interface diagnostics.',
    requiredModules: ['it_management'],
    permissions: {
      it_management: ['view', 'create', 'edit', 'approve'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_IT_HELPDESK',
    roleCode: 'it_helpdesk',
    parentRoleCode: 'it',
    name: 'IT Helpdesk Officer',
    description: 'Staff password resets, locked account unlocks, user device troubleshooting.',
    requiredModules: ['it_management'],
    permissions: {
      it_management: ['view', 'edit'],
    },
    shiftBased: false,
    handoverRequired: false,
  },

  // ─── 11. Manager on Duty (MOD) ───────────────────────────────────────────────
  {
    code: 'ROLE_MANAGER_ON_DUTY',
    roleCode: 'manager_on_duty',
    parentRoleCode: null,
    name: 'Manager on Duty (MOD)',
    description: 'Hospital-wide operational control for the shift: census, bed board, crisis escalations, staffing gaps, complaints, VIPs, out-of-hours approvals, MOD log & handover.',
    requiredModules: ['mod_operations'],
    permissions: {
      mod_operations: ['view', 'create', 'edit', 'approve', 'print'],
      ipd: ['view'],
      emergency: ['view'],
      nursing: ['view'],
      housekeeping: ['view'],
    },
    shiftBased: true,
    handoverRequired: true,
  },
  {
    code: 'ROLE_SHIFT_MOD',
    roleCode: 'shift_mod',
    parentRoleCode: 'manager_on_duty',
    name: 'Shift MOD Officer',
    description: 'Active shift operational oversight, incident logging, emergency coordination, shift handover.',
    requiredModules: ['mod_operations'],
    permissions: {
      mod_operations: ['view', 'create', 'edit', 'approve', 'print'],
      ipd: ['view'],
      emergency: ['view'],
      nursing: ['view'],
    },
    shiftBased: true,
    handoverRequired: true,
  },

  // ─── 12. Marketing ───────────────────────────────────────────────────────────
  {
    code: 'ROLE_MARKETING',
    roleCode: 'marketing',
    parentRoleCode: null,
    name: 'Marketing & Partnerships',
    description: 'Referral partners (RMP doctors, clinics, sarpanches), health camps, lead tracking, referral commissions (view only), live tracking of field executives on duty. No clinical data.',
    requiredModules: ['marketing'],
    permissions: {
      marketing: ['view', 'create', 'edit', 'export', 'print'],
      live_tracking: ['view', 'create', 'edit'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_MARKETING_MANAGER',
    roleCode: 'marketing_manager',
    parentRoleCode: 'marketing',
    name: 'Marketing Manager',
    description: 'Partner strategy, camp scheduling, referral commission review, corporate tie-ups, live map tracking of field executives.',
    requiredModules: ['marketing'],
    permissions: {
      marketing: ['view', 'create', 'edit', 'approve', 'export'],
      live_tracking: ['view', 'approve', 'export'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_PRO',
    roleCode: 'pro',
    parentRoleCode: 'marketing',
    name: 'Public Relations Officer (PRO)',
    description: 'Patient relationship management, corporate client visits, VIP patient facilitation, field check-ins.',
    requiredModules: ['marketing'],
    permissions: {
      marketing: ['view', 'create', 'edit'],
      live_tracking: ['view', 'create'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_REFERRAL_COORDINATOR',
    roleCode: 'referral_coordinator',
    parentRoleCode: 'marketing',
    name: 'Referral Coordinator',
    description: 'RMP partner field onboarding, doctor outreach, referral conversion tracking, on-duty field visit check-ins.',
    requiredModules: ['marketing'],
    permissions: {
      marketing: ['view', 'create', 'edit'],
      live_tracking: ['view', 'create'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
  {
    code: 'ROLE_CAMP_COORDINATOR',
    roleCode: 'camp_coordinator',
    parentRoleCode: 'marketing',
    name: 'Health Camp Coordinator',
    description: 'Village and community medical camps, patient screening registration, camp reports, field check-ins.',
    requiredModules: ['marketing'],
    permissions: {
      marketing: ['view', 'create', 'edit', 'print'],
      live_tracking: ['view', 'create'],
    },
    shiftBased: false,
    handoverRequired: false,
  },
];

// Section 2 lists hospital_admin, lab_technician and pharmacist as sub-roles of parents with the same
// code: the default sub-role inherits the parent's permissions unchanged. Stored under their own
// template codes so they do not collide with the parent row.
for (const roleCode of ['hospital_admin', 'lab_technician', 'pharmacist']) {
  const idx = ALL_ROLE_TEMPLATES.findIndex((t) => t.roleCode === roleCode && t.parentRoleCode === null);
  const parent = ALL_ROLE_TEMPLATES[idx];
  ALL_ROLE_TEMPLATES.splice(idx + 1, 0, {
    ...parent,
    code: `${parent.code}_STAFF`,
    parentRoleCode: roleCode,
    name: `${parent.name} (staff)`,
    description: `Default ${roleCode} sub-role: inherits the ${parent.name} permissions unchanged.`,
    permissions: structuredClone(parent.permissions),
  });
}

// V2 default capabilities (rule 17). Roles not listed own none.
const CAPABILITY_DEFAULTS: Record<string, RoleCapability[]> = {
  hospital_admin: ['module_access', 'custom_roles', 'user_extra_access', 'inspections'],
  branch_admin: ['inspections'],
  receptionist: ['opd_billing', 'ipd_billing', 'lab_billing', 'radiology_billing', 'counter_cash_ledger', 'split_payments'],
  registration_clerk: ['opd_billing', 'lab_billing', 'radiology_billing', 'counter_cash_ledger', 'split_payments'],
  admission_desk: ['ipd_billing', 'counter_cash_ledger', 'split_payments'],
  accounts: ['receptionist_billing_verify', 'main_cash_ledger', 'deposits', 'payments', 'bank_deposits', 'card_upi_reconciliation'],
  cashier: ['main_cash_ledger', 'deposits', 'bank_deposits'],
  billing_executive: ['receptionist_billing_verify', 'deposits'],
  finance_manager: ['receptionist_billing_verify', 'main_cash_ledger', 'deposits', 'payments', 'bank_deposits', 'card_upi_reconciliation'],
  pharmacist: ['inhouse_pharmacy', 'otc_sales', 'stock_entry'],
  pharmacy_incharge: ['inhouse_pharmacy', 'otc_sales', 'stock_entry'],
  // The manager sees the live map; executives only their own tracking
  marketing: ['live_tracking_own'],
  marketing_manager: ['live_tracking_map', 'live_tracking_own'],
  pro: ['live_tracking_own'],
  referral_coordinator: ['live_tracking_own'],
  camp_coordinator: ['live_tracking_own'],
};

// Rule 15: clinical writers. Other roles' write actions on clinical modules (admission and bed
// actions at the front desk) are administrative and do not need a registration.
const COUNCIL_REGISTERED_ROOTS = ['doctor', 'nurse', 'pharmacist'];
const COUNCIL_REGISTERED_SUB_ROLES = ['pathologist', 'radiologist'];

for (const t of ALL_ROLE_TEMPLATES) {
  t.capabilities = CAPABILITY_DEFAULTS[t.roleCode] ?? [];
  t.requiresCouncilRegistration = COUNCIL_REGISTERED_ROOTS.includes(t.parentRoleCode ?? t.roleCode)
    || COUNCIL_REGISTERED_SUB_ROLES.includes(t.roleCode);
}

/**
 * Builds the hierarchical role tree of parent roles and their child sub-roles. A sub-role hangs
 * under the root template whose roleCode equals its parentRoleCode.
 */
export function buildRoleTree<T extends RoleTemplateDefinition>(templates: T[] = ALL_ROLE_TEMPLATES as T[]): (T & { subRoles: T[] })[] {
  const roots = templates.filter((t) => !t.parentRoleCode).map((t) => ({ ...t, subRoles: [] as T[] }));
  const byRole = new Map(roots.map((r) => [r.roleCode, r]));
  for (const t of templates) {
    if (t.parentRoleCode) byRole.get(t.parentRoleCode)?.subRoles.push(t);
  }
  return roots;
}

/**
 * Finds a template by roleCode or template code (case-insensitive). On a roleCode shared by a root
 * and its default sub-role, the root wins.
 */
export function getRoleTemplateByCode<T extends RoleTemplateDefinition>(
  codeOrRoleCode: string, templates: T[] = ALL_ROLE_TEMPLATES as T[],
): T | undefined {
  const n = codeOrRoleCode.trim().toLowerCase();
  return templates.find((t) => t.code.toLowerCase() === n)
    ?? templates.find((t) => t.roleCode.toLowerCase() === n && !t.parentRoleCode)
    ?? templates.find((t) => t.roleCode.toLowerCase() === n);
}
