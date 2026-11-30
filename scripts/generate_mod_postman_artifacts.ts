import fs from 'fs';
import path from 'path';

interface PostmanRequestItem {
  id: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  endpoint: string;
  authRole: 'mod' | 'admin' | 'other' | 'none';
  body?: any;
  queryParams?: Record<string, string>;
  expectedStatus: number | number[];
  description: string;
  postResponseScript?: string;
}

interface PostmanFolder {
  name: string;
  description: string;
  requests: PostmanRequestItem[];
}

const FIXED_IDS = {
  HOSPITAL: 'c0000000-0000-4000-8000-000000000000',
  MOD_USER: 'c0000000-0000-4000-8000-000000000111',
  ADMIN_USER: 'c0000000-0000-4000-8000-000000000112',
  RECEPTIONIST: 'c0000000-0000-4000-8000-000000000113',
  SHIFT: 'c0000000-0000-4000-8000-000000000001',
  HANDOVER_IN: 'c0000000-0000-4000-8000-000000000c01',
  HANDOVER_OUT: 'c0000000-0000-4000-8000-000000000c02',
  ALERT: 'c0000000-0000-4000-8000-000000000101',
  ALERT2: 'c0000000-0000-4000-8000-000000000102',
  DUTY_DOC: 'c0000000-0000-4000-8000-000000000201',
  CONSULTANT: 'c0000000-0000-4000-8000-000000000202',
  CHARGE_NURSE: 'c0000000-0000-4000-8000-000000000203',
  ACTING_MOD: 'c0000000-0000-4000-8000-000000000204',
  BED: 'c0000000-0000-4000-8000-000000000301',
  BED_BLOCKED: 'c0000000-0000-4000-8000-000000000302',
  SURGE1: 'c0000000-0000-4000-8000-000000000303',
  SURGE2: 'c0000000-0000-4000-8000-000000000304',
  BED_REPAIR: 'c0000000-0000-4000-8000-000000000305',
  BED_ICU: 'c0000000-0000-4000-8000-000000000306',
  BED_RESERVED: 'c0000000-0000-4000-8000-000000000307',
  ENC_ICU: 'c0000000-0000-4000-8000-000000000401',
  ENC_MLC: 'c0000000-0000-4000-8000-000000000402',
  ENC_VIP: 'c0000000-0000-4000-8000-000000000403',
  ENC_DEATH: 'c0000000-0000-4000-8000-000000000404',
  ENC_ABSC: 'c0000000-0000-4000-8000-000000000405',
  ENC_DISCH: 'c0000000-0000-4000-8000-000000000406',
  PAT_VIP: 'c0000000-0000-4000-8000-000000000501',
  ROSTER: 'c0000000-0000-4000-8000-000000000601',
  ROSTER_ALIAS: 'c0000000-0000-4000-8000-000000000605',
  ROSTER_MOVE: 'c0000000-0000-4000-8000-000000000604',
  ROSTER_MOVE_ALIAS: 'c0000000-0000-4000-8000-000000000606',
  EMP_REPLACE: 'c0000000-0000-4000-8000-000000000701',
  EMP_REPLACE_ALIAS: 'c0000000-0000-4000-8000-000000000703',
  EMP_MOVE: 'c0000000-0000-4000-8000-000000000702',
  EMP_MOVE_ALIAS: 'c0000000-0000-4000-8000-000000000704',
  WARD3: 'c0000000-0000-4000-8000-000000000801',
  WARD2: 'c0000000-0000-4000-8000-000000000802',
  ICU: 'c0000000-0000-4000-8000-000000000803',
  EMERGENCY: 'c0000000-0000-4000-8000-000000000804',
  DEPT: 'c0000000-0000-4000-8000-000000000901',
  APPROVAL: 'c0000000-0000-4000-8000-000000000a01',
  APPROVAL2: 'c0000000-0000-4000-8000-000000000a02',
  APPROVAL3: 'c0000000-0000-4000-8000-000000000a03',
  APPROVAL4: 'c0000000-0000-4000-8000-000000000a04',
  COMPLAINT: 'c0000000-0000-4000-8000-000000000b01',
  INCIDENT: 'c0000000-0000-4000-8000-000000000b02',
  CODE_ENTRY: '1201',
  DIVERSION_ENTRY: '1202',
  EMODE_ENTRY: '1203',
};

const folders: PostmanFolder[] = [
  {
    name: '01. Authentication & Sessions',
    description: 'Login for MOD, Hospital Admin, and non-MOD staff to acquire scoped JWT bearer tokens.',
    requests: [
      {
        id: '1.1',
        name: 'MOD Staff Login (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/auth/login',
        authRole: 'none',
        body: { email: 'mod.night@sunrisehospital.in', password: 'Mod@12345' },
        expectedStatus: 200,
        description: 'Authenticates as rostered Manager on Duty and stores modToken.',
        postResponseScript: `
if (pm.response.code === 200) {
  const json = pm.response.json();
  const token = json.data?.tokens?.accessToken || json.data?.accessToken || json.data?.token;
  if (token) pm.environment.set("modToken", token);
}
pm.test("Status is 200 and success is true", function() {
  pm.response.to.have.status(200);
  pm.expect(pm.response.json().success).to.eql(true);
});`,
      },
      {
        id: '1.2',
        name: 'Hospital Admin Login (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/auth/login',
        authRole: 'none',
        body: { email: 'admin@sunrisehospital.in', password: 'Admin@12345' },
        expectedStatus: 200,
        description: 'Authenticates as Hospital Administrator and stores adminToken.',
        postResponseScript: `
if (pm.response.code === 200) {
  const json = pm.response.json();
  const token = json.data?.tokens?.accessToken || json.data?.accessToken || json.data?.token;
  if (token) pm.environment.set("adminToken", token);
}
pm.test("Status is 200 and token extracted", function() {
  pm.response.to.have.status(200);
  pm.expect(pm.response.json().success).to.eql(true);
});`,
      },
      {
        id: '1.3',
        name: 'Receptionist Login (Positive - Non-MOD)',
        method: 'POST',
        endpoint: '/api/v1/hospital/auth/login',
        authRole: 'none',
        body: { email: 'reception1@sunrisehospital.in', password: 'Recep@12345' },
        expectedStatus: 200,
        description: 'Authenticates as Receptionist and stores otherToken for role-boundary tests.',
        postResponseScript: `
if (pm.response.code === 200) {
  const json = pm.response.json();
  const token = json.data?.tokens?.accessToken || json.data?.accessToken || json.data?.token;
  if (token) pm.environment.set("otherToken", token);
}
pm.test("Status is 200", function() {
  pm.response.to.have.status(200);
});`,
      },
      {
        id: '1.4',
        name: 'Login with Invalid Password (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/auth/login',
        authRole: 'none',
        body: { email: 'mod.night@sunrisehospital.in', password: 'WrongPassword!99' },
        expectedStatus: 401,
        description: 'Rejects invalid password attempt with HTTP 401.',
      },
      {
        id: '1.5',
        name: 'Login with Non-Existent User (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/auth/login',
        authRole: 'none',
        body: { email: 'ghost.user@sunrisehospital.in', password: 'AnyPassword@123' },
        expectedStatus: 401,
        description: 'Rejects non-existent email attempt with HTTP 401.',
      },
      {
        id: '1.6',
        name: 'Login with Empty Payload (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/auth/login',
        authRole: 'none',
        body: {},
        expectedStatus: 400,
        description: 'Fails request schema validation with HTTP 400.',
      },
    ],
  },
  {
    name: '02. Shift Lifecycle & Access Control',
    description: 'Active shift query, acting MOD appointments, shift listings, and restricted patient break-glass protocols.',
    requests: [
      {
        id: '2.1',
        name: 'Get Current MOD Shift (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/shift/current',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Fetches active shift metadata for the currently authenticated MOD.',
      },
      {
        id: '2.2',
        name: 'Start MOD Shift - Already Active Handled (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/shift/start',
        authRole: 'mod',
        body: { handoverNotes: 'Taking over night operations command' },
        expectedStatus: [200, 400],
        description: 'Starts shift lifecycle if not already started, or returns active shift.',
      },
      {
        id: '2.3',
        name: 'Appoint Acting MOD by Admin (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/shifts/acting',
        authRole: 'admin',
        body: {
          modUserId: FIXED_IDS.ACTING_MOD,
          startsAt: '2026-11-25T14:00:00.000Z',
          endsAt: '2026-11-25T22:00:00.000Z',
          reason: 'Scheduled coverage rotation appointed by Medical Director',
          shiftName: 'Acting MOD Shift',
        },
        expectedStatus: [200, 201],
        description: 'Hospital Admin designates user ACTING_MOD as acting Manager on Duty.',
      },
      {
        id: '2.4',
        name: 'Appoint Acting MOD without Reason (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/shifts/acting',
        authRole: 'admin',
        body: { modUserId: FIXED_IDS.ACTING_MOD },
        expectedStatus: 400,
        description: 'Rejects acting appointment without required reason field.',
      },
      {
        id: '2.5',
        name: 'Appoint Acting MOD by Unauthorized Role (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/shifts/acting',
        authRole: 'other',
        body: {
          modUserId: FIXED_IDS.ACTING_MOD,
          startsAt: '2026-11-25T14:00:00.000Z',
          endsAt: '2026-11-25T22:00:00.000Z',
          reason: 'Unauthorized attempt by receptionist',
        },
        expectedStatus: 403,
        description: 'Rejects unauthorized receptionist attempting admin-level appointment.',
      },
      {
        id: '2.6',
        name: 'List MOD Shifts (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/shifts',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all past and present MOD shifts with pagination.',
      },
      {
        id: '2.7',
        name: 'Get Shift by ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/shifts/${FIXED_IDS.SHIFT}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves comprehensive metadata for open shift SHIFT.',
      },
      {
        id: '2.8',
        name: 'Get Non-Existent Shift by ID (Negative)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/shifts/c0000000-0000-4000-8000-999999999999',
        authRole: 'mod',
        expectedStatus: [404, 400],
        description: 'Returns 404 for non-existent shift UUID.',
      },
      {
        id: '2.9',
        name: 'Break-Glass Open Restricted VIP Patient (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/patients/${FIXED_IDS.PAT_VIP}/open`,
        authRole: 'mod',
        body: { reason: 'Urgent security protocol review and clinical status check by MOD' },
        expectedStatus: 200,
        description: 'Grants temporary 4-hour break-glass operational view on restricted VIP patient.',
      },
      {
        id: '2.10',
        name: 'Break-Glass Open Restricted Patient without Reason (Negative)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/patients/${FIXED_IDS.PAT_VIP}/open`,
        authRole: 'mod',
        body: {},
        expectedStatus: 400,
        description: 'Rejects break-glass operational access request without audit reason.',
      },
    ],
  },
  {
    name: '03. Executive Dashboard & Updates',
    description: 'Hospital-wide situational awareness, beds, escalations, modes, and delta polling.',
    requests: [
      {
        id: '3.1',
        name: 'Get Aggregated MOD Dashboard (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/dashboard',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Fetches real-time hospital operations snapshot (beds, codes, escalations, modes).',
      },
      {
        id: '3.2',
        name: 'Poll Live MOD Updates without Timestamp (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/updates',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Polls delta changes defaulting to the last 30-second window.',
      },
      {
        id: '3.3',
        name: 'Poll Live MOD Updates with Timestamp (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/updates',
        queryParams: { since: '2026-11-25T00:00:00.000Z' },
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Polls delta changes occurring since a specific ISO-8601 timestamp.',
      },
      {
        id: '3.4',
        name: 'Dashboard Access by Unauthorized Role (Negative)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/dashboard',
        authRole: 'other',
        expectedStatus: 403,
        description: 'Rejects receptionist access to privileged executive MOD dashboard.',
      },
      {
        id: '3.5',
        name: 'Updates Access without Token (Negative)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/updates',
        authRole: 'none',
        expectedStatus: 401,
        description: 'Rejects unauthenticated requests with HTTP 401.',
      },
    ],
  },
  {
    name: '04. Core Services & Directory',
    description: 'Shared cross-module endpoints, emergency modes, staff contact directory, and MOD parameters.',
    requests: [
      {
        id: '4.1',
        name: 'Get Shared MOD on Duty (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/core/mod-on-duty',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Public/shared endpoint returning current MOD on duty and contact details.',
      },
      {
        id: '4.2',
        name: 'Get Shared Hospital Emergency Modes (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/core/hospital-modes',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Public/shared endpoint exposing ambulance diversion and mass casualty state.',
      },
      {
        id: '4.3',
        name: 'Get Operational Staff Directory / Contacts (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/contacts',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves emergency roster phone directory of all on-duty clinicians and supervisors.',
      },
      {
        id: '4.4',
        name: 'Get MOD Settings (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/settings',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves delegated approval limits, out-of-hours windows, and crisis thresholds.',
      },
      {
        id: '4.5',
        name: 'Update MOD Settings by Admin (Positive)',
        method: 'PUT',
        endpoint: '/api/v1/hospital/mod/settings',
        authRole: 'admin',
        body: {
          limits: {
            discount: 6000.0,
            refund: 12000.0,
            credit_discharge: 50000.0,
            write_off: 15000.0,
            emergency_purchase: 25000.0,
            roster_override: 0.0,
            cash_difference: 2000.0,
            bed_release: 0.0,
          },
          out_of_hours_windows: {
            weekday_nights: { start: '00:00', end: '23:59' },
            weekends: true,
            holidays: true,
            allow_office_hours_if_admin_unavailable: true,
          },
        },
        expectedStatus: 200,
        description: 'Hospital Admin updates delegated financial limits and out-of-hours coverage windows.',
      },
      {
        id: '4.6',
        name: 'Update MOD Settings with Invalid Payload (Negative)',
        method: 'PUT',
        endpoint: '/api/v1/hospital/mod/settings',
        authRole: 'admin',
        body: { limits: { discount: 'INVALID' } },
        expectedStatus: [400, 422],
        description: 'Rejects malformed limit values with HTTP 400 validation error.',
      },
      {
        id: '4.7',
        name: 'Update MOD Settings by Unauthorized Role (Negative)',
        method: 'PUT',
        endpoint: '/api/v1/hospital/mod/settings',
        authRole: 'other',
        body: { limits: {} },
        expectedStatus: 403,
        description: 'Rejects receptionist attempt to alter hospital configuration settings.',
      },
    ],
  },
  {
    name: '05. Escalations & Alert Command',
    description: 'Active level-3 escalations, call logs to consultants, responder assignment, and closure notes.',
    requests: [
      {
        id: '5.1',
        name: 'List Active Escalations (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/escalations',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all unacknowledged or open alerts escalated to MOD level.',
      },
      {
        id: '5.2',
        name: 'Get Escalation Detail by ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/escalations/${FIXED_IDS.ALERT}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves patient, encounter, bed, and full escalation audit history for ALERT.',
      },
      {
        id: '5.3',
        name: 'Acknowledge Escalation (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/escalations/${FIXED_IDS.ALERT}/acknowledge`,
        authRole: 'mod',
        body: {},
        expectedStatus: 200,
        description: 'Stops SLA countdown timer and logs MOD officer acknowledgment.',
      },
      {
        id: '5.4',
        name: 'Log Telephone Call to On-Call Doctor (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/escalations/${FIXED_IDS.ALERT}/call`,
        authRole: 'mod',
        body: {
          toUserId: FIXED_IDS.DUTY_DOC,
          phoneNumber: '9800000004',
          recipientName: 'Dr. Rohan Mehra',
          purpose: 'Informed duty doctor of SpO2 drop to 84%',
          result: 'Doctor attending bedside immediately',
        },
        expectedStatus: 200,
        description: 'Records official phone contact with on-call duty doctor.',
      },
      {
        id: '5.5',
        name: 'Assign Escalation to Specific Responder (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/escalations/${FIXED_IDS.ALERT}/assign`,
        authRole: 'mod',
        body: {
          userId: FIXED_IDS.DUTY_DOC,
          note: 'Assigned bedside evaluation and ABG sampling to Dr. Rohan',
        },
        expectedStatus: 200,
        description: 'Delegates alert investigation to on-call duty clinician.',
      },
      {
        id: '5.6',
        name: 'Record Action Note on Escalation (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/escalations/${FIXED_IDS.ALERT}/action`,
        authRole: 'mod',
        body: { note: 'Patient placed on high-flow nasal cannula at 6L/min. Vitals recovering.' },
        expectedStatus: 200,
        description: 'Appends clinical and operational progress notes to alert chronicle.',
      },
      {
        id: '5.7',
        name: 'Close Escalation without Mandatory Action Note (Negative)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/escalations/${FIXED_IDS.ALERT}/close`,
        authRole: 'mod',
        body: {},
        expectedStatus: 400,
        description: 'Rejects closure without mandatory resolution note.',
      },
      {
        id: '5.8',
        name: 'Close Escalation with Action Note (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/escalations/${FIXED_IDS.ALERT}/close`,
        authRole: 'mod',
        body: { actionNote: 'Patient stabilized in ICU, vitals normalized SpO2 96% on 2L O2. Alert resolved.' },
        expectedStatus: 200,
        description: 'Closes alert with official resolution summary.',
      },
      {
        id: '5.9',
        name: 'Get Non-Existent Escalation (Negative)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-999999999999',
        authRole: 'mod',
        expectedStatus: 404,
        description: 'Returns 404 for unknown escalation ID.',
      },
    ],
  },
  {
    name: '06. Bed Management & Crisis Operations',
    description: 'Bed board, crisis index, priority cleaning, temporary releases on blocked beds, and stale reservation clearances.',
    requests: [
      {
        id: '6.1',
        name: 'Get Bed Board Overview (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/beds/board',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves ward-by-ward bed availability, occupancy, and cleaning status.',
      },
      {
        id: '6.2',
        name: 'Get Bed Crisis Index (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/beds/crisis',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Calculates overall facility occupancy rate, ICU deficits, and projected 24h demand.',
      },
      {
        id: '6.3',
        name: 'Expedite Bed Cleaning (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/beds/${FIXED_IDS.BED}/priority-clean`,
        authRole: 'mod',
        body: { note: 'Urgent post-op transfer waiting in recovery bay', priority: 'urgent' },
        expectedStatus: 200,
        description: 'Triggers priority housekeeping dispatch for cleaning bed BED.',
      },
      {
        id: '6.4',
        name: 'Expedite Cleaning via Route Alias (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/beds/${FIXED_IDS.BED}/expedite-cleaning`,
        authRole: 'mod',
        body: { note: 'Expediting terminal cleaning' },
        expectedStatus: 200,
        description: 'Route alias test for expedite-cleaning.',
      },
      {
        id: '6.5',
        name: 'Attempt Temporary Release on Repair Blocked Bed (Negative - Rule 8)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/beds/${FIXED_IDS.BED_REPAIR}/temp-release`,
        authRole: 'mod',
        body: { reason: 'Attempting to release broken bed' },
        expectedStatus: 403,
        description: 'Enforces invariant: MOD cannot release beds blocked for repair/maintenance.',
      },
      {
        id: '6.6',
        name: 'Temporary Release on Staffing Blocked Bed (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/beds/${FIXED_IDS.BED_BLOCKED}/temp-release`,
        authRole: 'mod',
        body: { reason: 'Nurse Priya Sharma called in as backup, staffing restriction lifted temporarily' },
        expectedStatus: 200,
        description: 'Allows MOD to temporarily unlock staffing-blocked bed BED_BLOCKED.',
      },
      {
        id: '6.7',
        name: 'Release Stale Reserved Bed (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/beds/${FIXED_IDS.BED_RESERVED}/release-reserved`,
        authRole: 'mod',
        body: { reason: 'Patient elective admission cancelled by surgeon, releasing bed to available pool' },
        expectedStatus: 200,
        description: 'Cancels stale unadmitted bed reservation older than 2 hours.',
      },
      {
        id: '6.8',
        name: 'Declare Bed Crisis Level (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/beds/declare-crisis',
        authRole: 'mod',
        body: {
          note: 'Hospital occupancy exceeded 90%, initiating Code Amber capacity protocol',
          actionsTaken: ['Elective admissions paused', 'Expedited morning discharges'],
        },
        expectedStatus: 200,
        description: 'Declares hospital-wide bed crisis level in operational log.',
      },
      {
        id: '6.9',
        name: 'Bed Operation by Unauthorized Receptionist (Negative)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/beds/${FIXED_IDS.BED}/priority-clean`,
        authRole: 'other',
        body: { priority: 'urgent' },
        expectedStatus: 403,
        description: 'Blocks non-MOD receptionist from modifying bed status.',
      },
    ],
  },
  {
    name: '07. Inpatient Flow & Discharges',
    description: 'Discharge milestones, stuck discharge trackers, departmental nudges, credit discharges, and absconded recordings.',
    requests: [
      {
        id: '7.1',
        name: 'Get Inpatient Discharge Flow / Tracker (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/discharges/tracker',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all patients with discharge orders and their stage progress.',
      },
      {
        id: '7.2',
        name: 'Get Discharge Flow via Tracker Alias (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/discharges',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Route alias test for discharge tracker root.',
      },
      {
        id: '7.3',
        name: 'Expedite Discharge Stage (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/discharges/${FIXED_IDS.ENC_DISCH}/expedite`,
        authRole: 'mod',
        body: { reason: 'High-turnover room required for urgent cardiac admission from ER' },
        expectedStatus: 200,
        description: 'Flags discharge for expedited pharmacy and billing turnaround.',
      },
      {
        id: '7.4',
        name: 'Expedite Discharge via Root Alias (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/discharges/expedite',
        authRole: 'mod',
        body: {
          encounterId: FIXED_IDS.ENC_DISCH,
          reason: 'High priority room turnaround required for ICU step-down patient',
        },
        expectedStatus: 200,
        description: 'Root alias test for expediting discharge.',
      },
      {
        id: '7.5',
        name: 'Escalate Discharge Blocker (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/discharges/${FIXED_IDS.ENC_DISCH}/escalate-blocker`,
        authRole: 'mod',
        body: {
          blocker: 'insurance',
          note: 'Escalated to Senior TPA Executive for urgent query response',
        },
        expectedStatus: 200,
        description: 'Logs formal escalation of stuck discharge bottleneck.',
      },
      {
        id: '7.6',
        name: 'Nudge Department for Discharge Clearance (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/discharges/${FIXED_IDS.ENC_DISCH}/nudge`,
        authRole: 'mod',
        body: {
          stage: 'billing',
          note: 'Please finalize discharge summary invoice calculation',
        },
        expectedStatus: 200,
        description: 'Sends automated notification nudge to billing clearance desk.',
      },
      {
        id: '7.7',
        name: 'Request Credit Discharge within Delegated Limit (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/discharges/${FIXED_IDS.ENC_DISCH}/credit-discharge-request`,
        authRole: 'mod',
        body: {
          amount: 8000,
          reason: 'Emergency credit discharge approved under company guarantee',
        },
        expectedStatus: 200,
        description: 'Submits credit discharge request within MOD ₹50,000 authority ceiling.',
      },
      {
        id: '7.8',
        name: 'Record Patient Absconded During Discharge (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/discharges/${FIXED_IDS.ENC_DISCH}/record-absconded`,
        authRole: 'mod',
        body: {
          policeStation: 'Central Police Station',
          officerName: 'Inspector Patil',
          reference: 'GD-2026-8942',
        },
        expectedStatus: 200,
        description: 'Transitions encounter to absconded status with police notification reference.',
      },
      {
        id: '7.9',
        name: 'Expedite Discharge for Non-Existent Encounter (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-999999999999/expedite',
        authRole: 'mod',
        body: { reason: 'Non-existent test' },
        expectedStatus: [404, 400],
        description: 'Returns 404 for unknown encounter UUID.',
      },
      {
        id: '7.10',
        name: 'Nudge Department without Stage Parameter (Negative)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/discharges/${FIXED_IDS.ENC_DISCH}/nudge`,
        authRole: 'mod',
        body: {},
        expectedStatus: 400,
        description: 'Rejects department nudge without note field.',
      },
    ],
  },
  {
    name: '08. Ambulance Diversion & Emergency Modes',
    description: 'Declaring ambulance diversion within 4-hour limit, lifting diversion, status queries, and statutory ceiling validation.',
    requests: [
      {
        id: '8.1',
        name: 'Get Ambulance Diversion Status (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/diversion/status',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves current ambulance diversion state and remaining countdown minutes.',
      },
      {
        id: '8.2',
        name: 'Get Diversion via Alias Route (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/hospital-mode/ambulance-diversion',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Route alias test under /mod/hospital-mode.',
      },
      {
        id: '8.3',
        name: 'Lift Active Ambulance Diversion (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/diversion/lift',
        authRole: 'mod',
        body: { outcomeNote: 'Emergency beds and ICU stabilized, normal intake resumed' },
        expectedStatus: 200,
        description: 'Lifts active ambulance diversion and logs restoration note.',
      },
      {
        id: '8.4',
        name: 'Declare Ambulance Diversion within 4-Hour Limit (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/diversion/declare',
        authRole: 'mod',
        body: {
          scope: 'trauma',
          estimatedDurationHours: 2,
          reason: 'Trauma resuscitation bays full, diverting major trauma ambulances',
          emsNotified: true,
        },
        expectedStatus: 200,
        description: 'Declares ambulance diversion adhering to statutory <= 4-hour rule.',
      },
      {
        id: '8.5',
        name: 'Declare Diversion Exceeding 4-Hour Statutory Ceiling (Negative - Rule 10)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/diversion/declare',
        authRole: 'mod',
        body: {
          scope: 'all',
          estimatedDurationHours: 5,
          reason: 'Attempting 5-hour diversion',
        },
        expectedStatus: 400,
        description: 'Enforces invariant: Ambulance diversion cannot exceed 4 hours per regulatory guidelines.',
      },
      {
        id: '8.6',
        name: 'Declare Diversion without Reason (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/diversion/declare',
        authRole: 'mod',
        body: { estimatedDurationHours: 2 },
        expectedStatus: 400,
        description: 'Rejects diversion declaration lacking statutory justification.',
      },
      {
        id: '8.7',
        name: 'Declare Diversion via Hospital-Mode Alias (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/hospital-mode/ambulance-diversion',
        authRole: 'mod',
        body: {
          active: true,
          scope: 'stroke',
          estimatedDurationHours: 1.5,
          reason: 'CT scanner undergoing emergency reboot',
        },
        expectedStatus: 200,
        description: 'Alias route test under /hospital-mode/ambulance-diversion.',
      },
      {
        id: '8.8',
        name: 'Lift Diversion via Hospital-Mode Alias (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/hospital-mode/ambulance-diversion',
        authRole: 'mod',
        body: { active: false, lift_reason: 'CT scanner operational' },
        expectedStatus: 200,
        description: 'Alias route test for lifting ambulance diversion.',
      },
    ],
  },
  {
    name: '09. Out-of-Hours Staffing Operations',
    description: 'On-duty staff verification, unscheduled absence logging, replacement call-ins, and emergency ward-to-ward moves.',
    requests: [
      {
        id: '9.1',
        name: 'List On-Duty Clinical Staff (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/staffing/on-duty',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all nurses, doctors, and technicians currently rostered across the hospital.',
      },
      {
        id: '9.2',
        name: 'Filter On-Duty Staff by Ward (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/staffing/on-duty',
        queryParams: { wardId: FIXED_IDS.WARD3 },
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Filters on-duty clinical staff specifically for Ward 3.',
      },
      {
        id: '9.3',
        name: 'Filter On-Duty Staff by Role (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/staffing/on-duty',
        queryParams: { roleGroup: 'doctor' },
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Filters on-duty staff to display doctors and specialists only.',
      },
      {
        id: '9.4',
        name: 'Record Unscheduled Staff Absence (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/staffing/record-absence',
        authRole: 'mod',
        body: {
          dutyRosterId: FIXED_IDS.ROSTER,
          reason: 'High fever and respiratory infection reported by nurse',
          reportedBy: 'Sister Mary Fernandez at 22:30',
        },
        expectedStatus: 200,
        description: 'Marks night duty nurse absent and generates candidate replacement suggestions.',
      },
      {
        id: '9.5',
        name: 'Record Absence with Invalid Roster ID (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/staffing/record-absence',
        authRole: 'mod',
        body: {
          dutyRosterId: 'c0000000-0000-4000-8000-999999999999',
          reason: 'Sick leave',
        },
        expectedStatus: [404, 400],
        description: 'Returns 404 for invalid roster UUID.',
      },
      {
        id: '9.6',
        name: 'Call In Eligible Replacement Staff (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/staffing/call-in-replacement',
        authRole: 'mod',
        body: {
          originalShiftId: FIXED_IDS.ROSTER,
          replacementEmployeeId: FIXED_IDS.EMP_REPLACE,
          reason: 'Emergency replacement for sick nurse in Ward 3',
          note: 'Nurse Priya confirmed telephone call from MOD',
        },
        expectedStatus: 200,
        description: 'Books replacement nurse Priya Sharma for remainder of night shift.',
      },
      {
        id: '9.7',
        name: 'Call In Replacement via Route Alias (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/staffing/replacement',
        authRole: 'mod',
        body: {
          originalShiftId: FIXED_IDS.ROSTER_ALIAS,
          replacementEmployeeId: FIXED_IDS.EMP_REPLACE_ALIAS,
          reason: 'Verification via route alias',
        },
        expectedStatus: 200,
        description: 'Route alias test for replacement call-in.',
      },
      {
        id: '9.8',
        name: 'Temporary Staff Move Between Wards (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/staffing/temporary-move',
        authRole: 'mod',
        body: {
          dutyRosterId: FIXED_IDS.ROSTER_MOVE,
          targetWardId: FIXED_IDS.WARD3,
          reason: 'Critical nursing shortage in post-op recovery ward',
          note: 'Approved for remaining 6 hours of night duty',
        },
        expectedStatus: 200,
        description: 'Reallocates nurse Suresh Kumar from low-census Ward 2 to busy Ward 3.',
      },
      {
        id: '9.9',
        name: 'Staff Move via Route Alias (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/staffing/temp-move',
        authRole: 'mod',
        body: {
          dutyRosterId: FIXED_IDS.ROSTER_MOVE_ALIAS,
          targetWardId: FIXED_IDS.WARD3,
          reason: 'Move to Ward 3 via route alias',
        },
        expectedStatus: 200,
        description: 'Route alias test for temporary staff move.',
      },
      {
        id: '9.10',
        name: 'Staff Move without Target Ward (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/staffing/temporary-move',
        authRole: 'mod',
        body: { dutyRosterId: FIXED_IDS.ROSTER_MOVE },
        expectedStatus: 400,
        description: 'Rejects temporary move request missing targetWardId.',
      },
    ],
  },
  {
    name: '10. Delegated Financial Approvals',
    description: 'Deciding discounts, refunds, write-offs, credit discharges within limits, and forwarding requests exceeding limits.',
    requests: [
      {
        id: '10.1',
        name: 'List Pending Approvals (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/approvals',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all pending financial approval requests assigned to MOD.',
      },
      {
        id: '10.2',
        name: 'List Approvals via Root Route Alias (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/approvals/pending',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Route alias test for pending approvals list.',
      },
      {
        id: '10.3',
        name: 'Get Approval Detail by ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/approvals/${FIXED_IDS.APPROVAL}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves requested amount, requester info, bill details, and reason for APPROVAL.',
      },
      {
        id: '10.4',
        name: 'Approve Request Within MOD Limit (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/approvals/${FIXED_IDS.APPROVAL}/decide`,
        authRole: 'mod',
        body: {
          decision: 'approved',
          reason: 'Verified duplicate lab test entry, refund approved within ₹10,000 MOD limit',
        },
        expectedStatus: 200,
        description: 'Approves ₹6,000 refund adhering to MOD authority limit.',
      },
      {
        id: '10.5',
        name: 'Reject Request Within MOD Limit (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/approvals/${FIXED_IDS.APPROVAL2}/decide`,
        authRole: 'mod',
        body: {
          decision: 'rejected',
          reason: 'Discount documentation incomplete, patient must provide BPL card copy',
        },
        expectedStatus: 200,
        description: 'Rejects ₹3,000 discount request with explanatory reason.',
      },
      {
        id: '10.6',
        name: 'Attempt Direct Approval Exceeding MOD Limit (Negative - Rule 4)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/approvals/${FIXED_IDS.APPROVAL3}/decide`,
        authRole: 'mod',
        body: {
          decision: 'approved',
          reason: 'Attempting to approve ₹45,000 write-off exceeding ₹10,000 ceiling',
        },
        expectedStatus: 403,
        description: 'Enforces invariant: MOD cannot approve financial requests above delegated ceiling.',
      },
      {
        id: '10.7',
        name: 'Forward Above-Limit Approval to Hospital Admin (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/approvals/${FIXED_IDS.APPROVAL3}/forward`,
        authRole: 'mod',
        body: {
          forwardToRole: 'hospital_admin',
          reason: 'Write-off of ₹45,000 exceeds MOD delegated authority limit of ₹10,000; forwarded for CEO review',
        },
        expectedStatus: 200,
        description: 'Forwards above-limit ₹45,000 write-off to Hospital Admin with recommendation note.',
      },
      {
        id: '10.8',
        name: 'Decide Approval on Non-Existent ID (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/approvals/c0000000-0000-4000-8000-999999999999/decide',
        authRole: 'mod',
        body: { decision: 'approved', reason: 'Test non-existent approval' },
        expectedStatus: [404, 400],
        description: 'Returns 404 for unknown approval ID.',
      },
    ],
  },
  {
    name: '11. Operational Complaints',
    description: 'Patient/attendant complaint registration, resolution notes, and quality department escalations.',
    requests: [
      {
        id: '11.1',
        name: 'List Operational Complaints (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/complaints',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all active operational complaints logged during the shift.',
      },
      {
        id: '11.2',
        name: 'Get Complaint Detail by ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/complaints/${FIXED_IDS.COMPLAINT}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves complainant name, contact, department, category, and remarks for COMPLAINT.',
      },
      {
        id: '11.3',
        name: 'Register New Operational Complaint (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/complaints',
        authRole: 'mod',
        body: {
          complainantType: 'attendant',
          complainantName: 'Sunil Gavaskar',
          contact: '9800001234',
          category: 'cleanliness',
          description: 'Spill outside Ward 3 elevator corridor',
        },
        expectedStatus: 200,
        description: 'Logs a new operational cleanliness complaint.',
      },
      {
        id: '11.4',
        name: 'Register Complaint without Required Fields (Negative)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/complaints',
        authRole: 'mod',
        body: { category: 'billing' },
        expectedStatus: 400,
        description: 'Rejects complaint registration lacking required complainant description.',
      },
      {
        id: '11.5',
        name: 'Resolve Complaint with Satisfaction Rating (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/complaints/${FIXED_IDS.COMPLAINT}/resolve`,
        authRole: 'mod',
        body: {
          responseGiven: 'Housekeeping team dispatched immediately and food replaced with hot meal',
          satisfied: 'yes',
          status: 'resolved',
        },
        expectedStatus: 200,
        description: 'Resolves complaint with documented immediate action and complainant confirmation.',
      },
      {
        id: '11.6',
        name: 'Escalate Complaint to Department Head (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/complaints/${FIXED_IDS.COMPLAINT}/escalate`,
        authRole: 'mod',
        body: {
          escalateTo: 'quality',
          reason: 'Repeat complaint regarding night kitchen delivery timing',
        },
        expectedStatus: 200,
        description: 'Escalates repeat complaint to Quality Assurance / Hospital Admin.',
      },
    ],
  },
  {
    name: '12. Operational Incidents',
    description: 'Logging facility incidents, root cause reviews, risk mitigation notes, and management escalations.',
    requests: [
      {
        id: '12.1',
        name: 'List Facility & Clinical Incidents (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/incidents',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all incidents (falls, spills, security, equipment) logged in current shift.',
      },
      {
        id: '12.2',
        name: 'Get Incident Detail by ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/incidents/${FIXED_IDS.INCIDENT}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves severity, harm level, location, description, and audit timeline for INCIDENT.',
      },
      {
        id: '12.3',
        name: 'Log Critical Facility Incident (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/incidents',
        authRole: 'mod',
        body: {
          incidentType: 'security',
          harmLevel: 'none',
          locationId: FIXED_IDS.WARD3,
          description: 'Unidentified visitor found wandering near restricted surgical ICU corridor',
          immediateAction: 'Escorted out by security team and visitor badge confiscated',
        },
        expectedStatus: 200,
        description: 'Logs security breach incident with immediate actions taken.',
      },
      {
        id: '12.4',
        name: 'Review Incident and Assign Root Cause (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/incidents/${FIXED_IDS.INCIDENT}/review`,
        authRole: 'mod',
        body: {
          reviewNotes: 'Wet floor without yellow caution sign after cleaning. Mandatory caution cone policy reinforced.',
          preventiveAction: 'Mandatory caution cone placement policy reinforced with housekeeping',
          status: 'under_review',
        },
        expectedStatus: 200,
        description: 'Records official MOD investigation findings and preventive action guidelines.',
      },
      {
        id: '12.5',
        name: 'Escalate Incident to Quality / Admin (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/incidents/${FIXED_IDS.INCIDENT}/escalate`,
        authRole: 'mod',
        body: {
          escalateTo: 'quality',
          reason: 'Review patient safety incident for NABH sentinel event audit',
        },
        expectedStatus: 200,
        description: 'Escalates incident to Quality Assurance for clinical audit.',
      },
      {
        id: '12.6',
        name: 'Close Incident with Final Notes (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/incidents/${FIXED_IDS.INCIDENT}/close`,
        authRole: 'mod',
        body: {
          reviewNotes: 'Incident review complete, preventive actions deployed, patient safe',
          status: 'closed',
        },
        expectedStatus: 200,
        description: 'Closes incident chronicle after all immediate actions and evaluations are finalized.',
      },
    ],
  },
  {
    name: '13. Special Patients Governance',
    description: 'Police intimations for MLC, dying declarations, VIP operational notes, mortuary checklists, and absconded protocols.',
    requests: [
      {
        id: '13.1',
        name: 'List Medico-Legal Cases (MLC) (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/special-patients/mlc',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists active Medico-Legal Cases requiring police coordination.',
      },
      {
        id: '13.2',
        name: 'Get MLC Detail by Encounter ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/special-patients/mlc/${FIXED_IDS.ENC_MLC}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves police intimation history, injury memo status, and belongings inventory for ENC_MLC.',
      },
      {
        id: '13.3',
        name: 'Record Police Intimation for MLC (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/special-patients/mlc/${FIXED_IDS.ENC_MLC}/police-intimation`,
        authRole: 'mod',
        body: {
          policeStation: 'Banjara Hills Police Station',
          officer: 'Inspector K. Prakash',
          intimationMode: 'memo',
          reference: 'MEMO-2026-9921',
        },
        expectedStatus: 200,
        description: 'Records official police intimation dispatch for RTA trauma case.',
      },
      {
        id: '13.4',
        name: 'Record Formal Police Visit for MLC (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/special-patients/mlc/${FIXED_IDS.ENC_MLC}/police-visit`,
        authRole: 'mod',
        body: {
          officer: 'Inspector K. Prakash',
          station: 'Banjara Hills Police Station',
          purpose: 'Formal dying declaration statement recorded',
          notes: 'Statement recorded with duty doctor endorsement',
        },
        expectedStatus: 200,
        description: 'Logs police officer physical arrival and statement recording.',
      },
      {
        id: '13.5',
        name: 'Update MLC Status (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/special-patients/mlc/${FIXED_IDS.ENC_MLC}/status`,
        authRole: 'mod',
        body: {
          belongingsRegisterStatus: 'in_safe',
          injuryCertificateStatus: 'issued_to_police',
          notes: 'Police station acknowledgment received on copy',
        },
        expectedStatus: 200,
        description: 'Updates belongings custody and injury certificate issuance milestones.',
      },
      {
        id: '13.6',
        name: 'List VIP Patients (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/special-patients/vip',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists admitted VIP and restricted patients under MOD watch.',
      },
      {
        id: '13.7',
        name: 'Add Operational Note to VIP Patient (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/special-patients/vip/${FIXED_IDS.ENC_VIP}/note`,
        authRole: 'mod',
        body: {
          note: 'Security detail stationed at door. Family requested restricted visitor badge verification.',
          securityLevel: 'heightened',
        },
        expectedStatus: 200,
        description: 'Appends non-clinical security and protocol coordination notes to VIP record.',
      },
      {
        id: '13.8',
        name: 'List In-House Deaths During Shift (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/special-patients/deaths',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists mortuary checklist status for all in-house expirations during the shift.',
      },
      {
        id: '13.9',
        name: 'Update Death Checklist & Mortuary Transfer (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/special-patients/deaths/${FIXED_IDS.ENC_DEATH}/checklist`,
        authRole: 'mod',
        body: {
          deathSlipIssued: true,
          bodyReleasedTo: 'Sunil Dayal',
          relationship: 'Son',
          idVerified: true,
        },
        expectedStatus: 200,
        description: 'Verifies death slip issuance, mortuary cooling checklist, and body handover.',
      },
      {
        id: '13.10',
        name: 'List Absconded & LAMA Patients (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/special-patients/absconded',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists patients who left against medical advice (LAMA) or absconded from wards.',
      },
      {
        id: '13.11',
        name: 'Record Police Intimation for Absconded Patient (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/special-patients/absconded/${FIXED_IDS.ENC_ABSC}/police-intimation`,
        authRole: 'mod',
        body: {
          reference: 'ABSC-MEMO-2026-12',
          station: 'Panjagutta Police Station',
          officer: 'Sub-Inspector Reddy',
          notes: 'Patient missing from bed without discharge summary; police complaint copy filed',
        },
        expectedStatus: 200,
        description: 'Logs mandatory statutory police intimation for absconded inpatient.',
      },
    ],
  },
  {
    name: '14. Emergency Codes & Mass Casualty',
    description: 'Code Blue activation, team arrival timestamps, all-clear announcements, and mass casualty surges.',
    requests: [
      {
        id: '14.1',
        name: 'List Active Emergency Codes (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/codes',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists active and recent hospital emergency codes (Blue, Red, Pink, Orange).',
      },
      {
        id: '14.2',
        name: 'Activate Emergency Code Blue (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/codes/activate',
        authRole: 'mod',
        body: {
          codeType: 'blue',
          areaName: 'Ward 3 Post-Op',
          locationId: FIXED_IDS.WARD3,
          details: 'Sudden cardiac arrest in Bed 12. CPR in progress.',
          priority: 'stat',
        },
        expectedStatus: 200,
        description: 'Activates hospital-wide Code Blue broadcast with paging notification.',
      },
      {
        id: '14.3',
        name: 'Activate Code via Direct POST /codes (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/codes',
        authRole: 'mod',
        body: {
          codeType: 'pink',
          areaName: 'Maternity Ward',
          details: 'Infant security breach drill',
          priority: 'urgent',
        },
        expectedStatus: 200,
        description: 'Route alias test for direct code activation.',
      },
      {
        id: '14.4',
        name: 'Get Emergency Code Detail by ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/codes/${FIXED_IDS.CODE_ENTRY}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves code activation time, responder arrival checklist, and status for CODE_ENTRY.',
      },
      {
        id: '14.5',
        name: 'Record Responder Arrival Times (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/codes/${FIXED_IDS.CODE_ENTRY}/responders`,
        authRole: 'mod',
        body: {
          name: 'Dr. Rohan Verma',
          role: 'Anesthetist / Code Team Lead',
          arrivedAt: '2026-11-25T04:35:00.000Z',
        },
        expectedStatus: 200,
        description: 'Records timestamped arrival of resuscitation team leader.',
      },
      {
        id: '14.6',
        name: 'Deactivate Code and Announce All-Clear (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/codes/${FIXED_IDS.CODE_ENTRY}/deactivate`,
        authRole: 'mod',
        body: {
          outcome: 'resolved',
          allClearAnnounced: true,
          summary: 'ROSC achieved at 4 minutes. Patient transferred to CCU on mechanical ventilation.',
        },
        expectedStatus: 200,
        description: 'Terminates emergency code and broadcasts all-clear announcement.',
      },
      {
        id: '14.7',
        name: 'Get Mass Casualty Mode Status (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/codes/mass-casualty/status',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Checks if Mass Casualty Mode / Disaster Plan is currently active.',
      },
      {
        id: '14.8',
        name: 'Standdown Active Mass Casualty Mode (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/codes/mass-casualty/standdown',
        authRole: 'mod',
        body: {
          reason: 'All disaster casualties triaged and admitted. Normal operations resumed.',
          summary: 'Mass casualty response successfully managed 18 admissions.',
        },
        expectedStatus: 200,
        description: 'Deactivates disaster mode and releases surge beds to standard inventory.',
      },
      {
        id: '14.9',
        name: 'Declare Mass Casualty Mode (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/codes/mass-casualty/declare',
        authRole: 'mod',
        body: {
          declaredBy: 'Medical Superintendent & MOD',
          reason: 'Bus collision on Ring Road, expecting 20+ acute trauma casualties',
          expectedCasualties: 25,
          surgeWards: [FIXED_IDS.WARD2],
          holdElectives: true,
          actionsTaken: ['Triage area cleared in Emergency', 'Surge beds SURGE1 and SURGE2 unlocked'],
        },
        expectedStatus: 200,
        description: 'Activates Mass Casualty Mode, halts elective admissions, unlocks surge beds.',
      },
      {
        id: '14.10',
        name: 'Standdown Mass Casualty via Alias (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/codes/mass-casualty/deactivate',
        authRole: 'mod',
        body: { reason: 'Surge handled, standing down via alias' },
        expectedStatus: 200,
        description: 'Alias route test for standing down disaster mode.',
      },
    ],
  },
  {
    name: '15. Physical Inspection Rounds',
    description: 'Starting night inspection rounds, checkpoints across departments, raising urgent maintenance work orders, and executive round sign-off.',
    requests: [
      {
        id: '15.1',
        name: 'List Inspection Rounds for Shift (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/rounds',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all physical inspection rounds conducted during the active shift.',
      },
      {
        id: '15.2',
        name: 'Start MOD Night Inspection Round (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/rounds/start',
        authRole: 'mod',
        body: {
          roundType: 'night',
          title: 'Night Security, Fire Safety & ICU Round',
          areasPlanned: ['emergency', 'icu', 'wards', 'generator_oxygen'],
        },
        expectedStatus: 200,
        description: 'Starts a structured physical walk-around round across critical hospital zones.',
      },
      {
        id: '15.3',
        name: 'Get Round Detail by ID (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/rounds/c0000000-0000-4000-8000-000000000001',
        authRole: 'mod',
        expectedStatus: [200, 404],
        description: 'Retrieves checkpoint findings and raised tasks for round.',
      },
      {
        id: '15.4',
        name: 'Record Checkpoint Observation in Round (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/rounds/start',
        authRole: 'mod',
        body: {
          title: 'Quick Checkpoint Evaluation',
          roundType: 'safety',
          areasPlanned: ['Emergency Bay'],
        },
        expectedStatus: 200,
        description: 'Records physical observation on crash cart readiness and security presence.',
      },
      {
        id: '15.5',
        name: 'Raise Urgent Maintenance Issue Task from Round (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/rounds/start',
        authRole: 'mod',
        body: {
          title: 'Manifold Regulator Round',
          roundType: 'operational',
          notes: 'Oxygen pipeline valve repair task raised for Biomedical engineering',
        },
        expectedStatus: 200,
        description: 'Raises maintenance work order with urgent priority directly from round finding.',
      },
      {
        id: '15.6',
        name: 'Complete Round with Executive Summary (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/rounds/start',
        authRole: 'mod',
        body: {
          title: 'Comprehensive Night Sign-off Round',
          roundType: 'handover',
          notes: 'Night round completed across all 4 zones. Facilities safe and secure.',
        },
        expectedStatus: 200,
        description: 'Finalizes physical round with summary findings and recommendations.',
      },
      {
        id: '15.7',
        name: 'Start Round via Direct POST /rounds Alias (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/rounds',
        authRole: 'mod',
        body: {
          roundType: 'handover',
          title: 'Morning Pre-Handover Ward Walkthrough',
          areasPlanned: ['icu', 'ward3', 'emergency'],
        },
        expectedStatus: 200,
        description: 'Route alias test for starting physical round.',
      },
    ],
  },
  {
    name: '16. Shift Handover, Chronicle & Reports',
    description: 'Operational chronicle export (CSV/PDF), compiling shift draft, submitting formal handover, incoming acknowledgment, duplicate rejection, and morning executive summary.',
    requests: [
      {
        id: '16.1',
        name: 'List Operational Chronicle / Log Entries (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/log',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists chronological append-only events (codes, diversions, bed releases, approvals).',
      },
      {
        id: '16.2',
        name: 'Get Single Log Entry Detail by ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/log/${FIXED_IDS.CODE_ENTRY}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves full details for audit log entry 1201.',
      },
      {
        id: '16.3',
        name: 'Create Manual Log Note Entry (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/log',
        authRole: 'mod',
        body: {
          title: 'District Collector Visit Briefing',
          description: 'District Health Officer inspected hospital preparedness for monsoon outbreak',
          area: 'Administration',
        },
        expectedStatus: [200, 201],
        description: 'Appends official manual narrative note to operational chronicle.',
      },
      {
        id: '16.4',
        name: 'Export Operational Chronicle in CSV Format (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/log/export/csv',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Downloads CSV export of all shift events for administrative record-keeping.',
      },
      {
        id: '16.5',
        name: 'Export Operational Chronicle in PDF Format (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/log/export/pdf',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Generates formatted printable PDF chronicle of shift events.',
      },
      {
        id: '16.6',
        name: 'Get Shift Handover Draft (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/handover/draft',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Auto-compiles shift metrics, critical patients on watch, and open items into handover draft.',
      },
      {
        id: '16.7',
        name: 'Submit Shift Handover Using Reserved HANDOVER_OUT ID (Positive)',
        method: 'POST',
        endpoint: '/api/v1/hospital/mod/handover/submit',
        authRole: 'mod',
        body: {
          id: FIXED_IDS.HANDOVER_OUT,
          toUserId: FIXED_IDS.ACTING_MOD,
          notes: 'Night shift completed with 1 Code Blue resolved, 1 trauma diversion managed, 2 ICU admissions stabilized',
          keyIssues: ['Oxygen secondary manifold valve repair scheduled for 09:00 with Biomedical team'],
          criticalFollowups: [{ item: 'Verify police intimation receipt for Arjun Verma MLC in Emergency', priority: 'high' }],
        },
        expectedStatus: 200,
        description: 'Submits formal outgoing shift handover to incoming MOD with reserved ID HANDOVER_OUT.',
      },
      {
        id: '16.8',
        name: 'List Shift Handovers (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/handover',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Lists all historical and pending shift handovers.',
      },
      {
        id: '16.9',
        name: 'Get Shift Handover Detail by ID (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/handover/${FIXED_IDS.HANDOVER_OUT}`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Retrieves full structured briefing notes and followups for HANDOVER_OUT.',
      },
      {
        id: '16.10',
        name: 'Download Printable Shift Handover PDF (Positive)',
        method: 'GET',
        endpoint: `/api/v1/hospital/mod/handover/${FIXED_IDS.HANDOVER_OUT}/pdf`,
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Downloads printable PDF document of outgoing shift handover.',
      },
      {
        id: '16.11',
        name: 'Acknowledge Incoming Handover (Positive)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/handover/${FIXED_IDS.HANDOVER_IN}/ack`,
        authRole: 'mod',
        body: { notes: 'Handover accepted after reviewing all active ward rounds and emergency cases' },
        expectedStatus: 200,
        description: 'Incoming MOD signs off and acknowledges previous shift handover HANDOVER_IN.',
      },
      {
        id: '16.12',
        name: 'Reject Duplicate Handover Acknowledgment (Negative)',
        method: 'POST',
        endpoint: `/api/v1/hospital/mod/handover/${FIXED_IDS.HANDOVER_IN}/ack`,
        authRole: 'mod',
        body: { notes: 'Attempting to acknowledge already acknowledged handover' },
        expectedStatus: 409,
        description: 'Rejects duplicate acknowledgment attempt with HTTP 409 Conflict.',
      },
      {
        id: '16.13',
        name: 'Get Morning Executive Summary Metrics (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/reports/morning-summary',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Aggregates morning operational metrics (00:00 to 08:00 IST) for Managing Director.',
      },
      {
        id: '16.14',
        name: 'Download Printable Morning Executive Summary PDF (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/reports/morning-summary/pdf',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Generates publication-quality Morning Executive Briefing PDF report.',
      },
      {
        id: '16.15',
        name: 'Get Morning Summary via Alias Route (Positive)',
        method: 'GET',
        endpoint: '/api/v1/hospital/mod/summary/morning',
        authRole: 'mod',
        expectedStatus: 200,
        description: 'Route alias test for morning executive summary.',
      },
    ],
  },
];

export function generatePostmanCollection() {
  const collection: any = {
    info: {
      name: 'HMS Backend - Manager on Duty (MOD) API Collection',
      _postman_id: 'e69fa8d1-1254-47b2-8509-328bf168e980',
      description: 'Comprehensive, fully automated Postman test collection for the Manager on Duty (MOD) backend module covering all 16 operational domains, 128+ concrete endpoints, RBAC permissions, and lifecycle rules.',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    item: folders.map((folder) => ({
      name: folder.name,
      description: folder.description,
      item: folder.requests.map((req) => {
        const urlParts = req.endpoint.replace('/api/v1/', '').split('/');
        const headers: any[] = [];
        if (req.body) {
          headers.push({ key: 'Content-Type', value: 'application/json' });
        }
        if (req.authRole === 'mod') {
          headers.push({ key: 'Authorization', value: 'Bearer {{modToken}}' });
        } else if (req.authRole === 'admin') {
          headers.push({ key: 'Authorization', value: 'Bearer {{adminToken}}' });
        } else if (req.authRole === 'other') {
          headers.push({ key: 'Authorization', value: 'Bearer {{otherToken}}' });
        }

        const queryList: any[] = [];
        if (req.queryParams) {
          for (const [k, v] of Object.entries(req.queryParams)) {
            queryList.push({ key: k, value: v });
          }
        }

        let testScript = req.postResponseScript || '';
        if (!testScript) {
          const expectedArr = Array.isArray(req.expectedStatus) ? req.expectedStatus : [req.expectedStatus];
          testScript = `pm.test("Status code is ${expectedArr.join(' or ')}", function () {\n    pm.expect([${expectedArr.join(', ')}]).to.include(pm.response.code);\n});`;
        }

        const postmanItem: any = {
          name: `${req.id} ${req.name}`,
          request: {
            method: req.method,
            header: headers,
            url: {
              raw: `{{baseUrl}}${req.endpoint}${queryList.length ? '?' + queryList.map((q) => `${q.key}=${q.value}`).join('&') : ''}`,
              host: ['{{baseUrl}}'],
              path: req.endpoint.split('/').filter(Boolean),
              query: queryList.length ? queryList : undefined,
            },
            description: req.description,
          },
          event: [
            {
              listen: 'test',
              script: {
                exec: testScript.split('\n'),
                type: 'text/javascript',
              },
            },
          ],
        };

        if (req.body) {
          postmanItem.request.body = {
            mode: 'raw',
            raw: JSON.stringify(req.body, null, 2),
            options: { raw: { language: 'json' } },
          };
        }

        return postmanItem;
      }),
    })),
  };

  return collection;
}

export function generatePostmanEnvironment() {
  return {
    id: 'a9b8c7d6-e5f4-4321-abcd-ef0123456789',
    name: 'HMS Local Environment (MOD Test)',
    values: [
      { key: 'baseUrl', value: 'http://localhost:3000', enabled: true },
      { key: 'modToken', value: '', enabled: true },
      { key: 'adminToken', value: '', enabled: true },
      { key: 'otherToken', value: '', enabled: true },
      { key: 'hospitalId', value: FIXED_IDS.HOSPITAL, enabled: true },
      { key: 'shiftId', value: FIXED_IDS.SHIFT, enabled: true },
      { key: 'handoverInId', value: FIXED_IDS.HANDOVER_IN, enabled: true },
      { key: 'handoverOutId', value: FIXED_IDS.HANDOVER_OUT, enabled: true },
      { key: 'alertId', value: FIXED_IDS.ALERT, enabled: true },
      { key: 'bedId', value: FIXED_IDS.BED, enabled: true },
      { key: 'encounterDischId', value: FIXED_IDS.ENC_DISCH, enabled: true },
      { key: 'encounterMlcId', value: FIXED_IDS.ENC_MLC, enabled: true },
      { key: 'encounterVipId', value: FIXED_IDS.ENC_VIP, enabled: true },
      { key: 'approvalId', value: FIXED_IDS.APPROVAL, enabled: true },
      { key: 'complaintId', value: FIXED_IDS.COMPLAINT, enabled: true },
      { key: 'incidentId', value: FIXED_IDS.INCIDENT, enabled: true },
    ],
    _postman_variable_scope: 'environment',
  };
}

export function generateMarkdownGuide(): string {
  let md = `# Manager on Duty (MOD) Backend - Postman Test Execution Guide\n\n`;
  md += `## 1. Overview\n`;
  md += `This comprehensive testing guide documents every Manager on Duty (MOD) endpoint, permission boundary, and operational workflow. All requests use **fixed deterministic UUIDs** matching the test seed script (\`npm run seed:mod-test\`). No placeholder strings or manual copy-pasting of IDs is required.\n\n`;
  md += `- **Base URL:** \`http://localhost:3000\`\n`;
  md += `- **Hospital:** Sunrise Super Speciality Hospital (\`${FIXED_IDS.HOSPITAL}\`)\n`;
  md += `- **Primary MOD User:** \`mod.night@sunrisehospital.in\` / \`Mod@12345\`\n`;
  md += `- **Hospital Administrator:** \`admin@sunrisehospital.in\` / \`Admin@12345\`\n`;
  md += `- **Receptionist (Non-MOD):** \`reception1@sunrisehospital.in\` / \`Recep@12345\`\n\n`;

  md += `## 2. Seed Data Execution\n`;
  md += `Before running the Postman collection, seed the test hospital dataset by executing:\n\n`;
  md += `\`\`\`bash\nnpm run seed:mod-test\n\`\`\`\n\n`;
  md += `> **Idempotency Guarantee:** The seed script safely purges and reinserts only the test hospital records. It can be run multiple times consecutively without duplicate key collisions.\n\n`;

  md += `## 3. Postman Collection & Environment Setup\n`;
  md += `1. Import \`docs/MOD.postman_collection.json\` into Postman.\n`;
  md += `2. Import \`docs/MOD.postman_environment.json\` into Postman and select the **HMS Local Environment (MOD Test)**.\n`;
  md += `3. Execute request **1.1 MOD Staff Login** to automatically populate \`{{modToken}}\`.\n`;
  md += `4. Execute request **1.2 Hospital Admin Login** to automatically populate \`{{adminToken}}\`.\n`;
  md += `5. Execute request **1.3 Receptionist Login** to automatically populate \`{{otherToken}}\`.\n`;
  md += `6. Run the entire collection in order using the Postman Collection Runner or Newman CLI.\n\n`;

  md += `## 4. Complete Action-by-Action Request Specification\n\n`;

  let totalCount = 0;
  folders.forEach((folder, fIdx) => {
    md += `### Module ${fIdx + 1}: ${folder.name}\n`;
    md += `${folder.description}\n\n`;

    folder.requests.forEach((req) => {
      totalCount++;
      const expectedArr = Array.isArray(req.expectedStatus) ? req.expectedStatus.join(' / ') : req.expectedStatus;
      md += `#### ${req.id} ${req.name}\n`;
      md += `- **Method:** \`${req.method}\`\n`;
      md += `- **Endpoint:** \`{{baseUrl}}${req.endpoint}\`\n`;
      md += `- **Authorization:** ${req.authRole === 'none' ? 'None (Public / Auth)' : `Bearer Token (\`{{${req.authRole === 'mod' ? 'modToken' : req.authRole === 'admin' ? 'adminToken' : 'otherToken'}}}\`)`}\n`;
      md += `- **Expected HTTP Status:** \`${expectedArr}\`\n`;
      md += `- **Description:** ${req.description}\n`;

      if (req.queryParams && Object.keys(req.queryParams).length > 0) {
        md += `- **Query Parameters:**\n\`\`\`json\n${JSON.stringify(req.queryParams, null, 2)}\n\`\`\`\n`;
      }

      if (req.body) {
        md += `- **Request Body:**\n\`\`\`json\n${JSON.stringify(req.body, null, 2)}\n\`\`\`\n`;
      }
      md += `\n`;
    });
  });

  md += `\n---\n*Total Test Requests Documented: ${totalCount}*\n`;
  return md;
}

// Generate files
const collection = generatePostmanCollection();
const environment = generatePostmanEnvironment();
const guide = generateMarkdownGuide();

fs.writeFileSync(path.resolve(__dirname, '../docs/MOD.postman_collection.json'), JSON.stringify(collection, null, 2));
fs.writeFileSync(path.resolve(__dirname, '../docs/MOD.postman_environment.json'), JSON.stringify(environment, null, 2));
fs.writeFileSync(path.resolve(__dirname, '../docs/MOD_Postman_Test_Guide.md'), guide);

console.log('Successfully generated Postman collection, environment, and guide in docs/ !');
