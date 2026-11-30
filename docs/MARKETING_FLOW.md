# Marketing & Partnerships Portal: Complete Operational Flows (PART F)

This document details all 12 operational end-to-end flows for the Marketing Portal backend, including concrete request and response payloads.

---

## Flow F1: New Referral Partner Onboarding & Card Sharing
**Scenario:** A Public Relations Officer (PRO) visits a rural clinic, gathers partner credentials, runs duplicate checks, generates an automated referral code, and shares a digital QR partner card.

### Step 1: Duplicate Pre-Check
`POST /api/v1/hospital/marketing/partners/duplicate-check`
```json
{
  "mobile": "9848012345",
  "name": "Dr. Ramesh Babu",
  "village": "Kothapalli"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "isDuplicate": false,
    "warning": null,
    "matches": []
  }
}
```

### Step 2: Register Partner & Generate Referral Code
`POST /api/v1/hospital/marketing/partners`
```json
{
  "name": "Dr. Ramesh Babu",
  "partnerType": "rmp",
  "qualification": "BAMS",
  "registrationNo": "AP-7841",
  "clinicName": "Sri Sai Clinic",
  "village": "Kothapalli",
  "mandal": "Kothapalli Mandal",
  "district": "Karimnagar",
  "address": "Opp. Gram Panchayat Hall, Main Road",
  "mobile": "9848012345",
  "altMobile": "9848012346",
  "email": "dr.ramesh@gmail.com",
  "geo": { "lat": 18.4385, "lng": 79.1287 },
  "assignedExecutiveUserId": "e1f181f2-9571-46be-91c6-d98cbeee4312"
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "id": "a901842e-13c5-4309-9b93-8b8989eef110",
    "code": "REF-1001",
    "name": "Dr. Ramesh Babu",
    "partnerType": "rmp",
    "clinicName": "Sri Sai Clinic",
    "village": "Kothapalli",
    "mobile": "9848012345",
    "status": "active",
    "createdAt": "2026-11-26T10:00:00.000Z"
  }
}
```

### Step 3: Referral Coordinator Records Encrypted Payment Details
`PUT /api/v1/hospital/marketing/partners/a901842e-13c5-4309-9b93-8b8989eef110/payment`
```json
{
  "bankAccount": "50100234567890",
  "ifsc": "HDFC0001234",
  "upi": "9848012345@upi",
  "pan": "ABCDE1234F"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "a901842e-13c5-4309-9b93-8b8989eef110",
    "paymentLast4": "7890",
    "isConfigured": true,
    "updatedAt": "2026-11-26T10:05:00.000Z"
  }
}
```

### Step 4: Share Partner Card with QR
`POST /api/v1/hospital/marketing/partners/a901842e-13c5-4309-9b93-8b8989eef110/card/send`
```json
{
  "channel": "whatsapp"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "partnerId": "a901842e-13c5-4309-9b93-8b8989eef110",
    "channel": "whatsapp",
    "sentTo": "9848012345",
    "status": "dispatched"
  }
}
```

---

## Flow F2: Referral Progression & Shielded Outcome Lifecycle
**Scenario:** A patient arrives at Reception, states they were referred by Dr. Ramesh Babu (`REF-1001`). The patient is admitted, operated, and discharged. Marketing tracks non-clinical conversion milestones.

### Step 1: Reception Captures Referral (Outside Marketing)
Encounter created at reception with:
`referral: { type: "partner", ref_id: "a901842e-13c5-4309-9b93-8b8989eef110", code: "REF-1001", name: "Dr. Ramesh Babu" }`

### Step 2: Marketing Views Shielded Referral Outcomes
`GET /api/v1/hospital/marketing/referrals?partnerId=a901842e-13c5-4309-9b93-8b8989eef110`
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "encounterId": "78a9c211-163e-4509-9831-c49120de8401",
        "encounterNo": "OPD/2026-27/00452",
        "patientInitials": "S. K.",
        "patientNoMasked": "UHID-****52",
        "visitDate": "2026-11-20T09:30:00.000Z",
        "visitType": "opd",
        "department": "Orthopaedics",
        "admitted": true,
        "surgeryDone": true,
        "dischargeDate": "2026-11-25T14:00:00.000Z",
        "billTotal": null
      }
    ],
    "pagination": { "total": 1, "page": 1, "limit": 20 }
  }
}
```
*Note: Clinical diagnoses, operation notes, prescription items, and individual bill lines are completely omitted from the serializer.*

---

## Flow F3: Field Day Execution ("My Day") with Consent & Tracking
**Scenario:** A field executive starts duty, visits 3 planned partners, completes an unplanned visit, logs a lead, and checks out.

### Step 1: Fetch Tracking Consent Text
`GET /api/v1/hospital/marketing/tracking/consent`
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "templateVersion": "v1.0",
    "consentDocument": "I agree to transmit my live location during active field duty hours for travel reimbursement and route coordination.",
    "alreadyAccepted": false
  }
}
```

### Step 2: Start Field Duty
`POST /api/v1/hospital/marketing/duty/start`
```json
{
  "consentAccepted": true,
  "geo": { "lat": 18.4385, "lng": 79.1287, "accuracy": 10.0 }
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "sessionId": "4bb91230-01dc-49f1-a1be-71029cfa9012",
    "status": "on_duty",
    "startedAt": "2026-11-26T08:30:00.000Z",
    "trackingActive": true
  }
}
```

### Step 3: Stream Batch Location Points
`POST /api/v1/hospital/marketing/duty/points`
```json
{
  "sessionId": "4bb91230-01dc-49f1-a1be-71029cfa9012",
  "points": [
    {
      "recordedAt": "2026-11-26T08:45:00.000Z",
      "lat": 18.4395,
      "lng": 79.1301,
      "accuracy": 12.0,
      "battery": 88
    },
    {
      "recordedAt": "2026-11-26T09:00:00.000Z",
      "lat": 18.4450,
      "lng": 79.1380,
      "accuracy": 8.5,
      "battery": 86
    }
  ]
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "acceptedCount": 2,
    "rejectedCount": 0
  }
}
```

### Step 4: Visit Check-in (Arrival)
`POST /api/v1/hospital/marketing/visits/92c10101-3820-410a-b312-d981881fa812/arrive`
```json
{
  "geo": { "lat": 18.4450, "lng": 79.1380, "accuracy": 8.5 },
  "clientRef": "offline-v-001"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "visitId": "92c10101-3820-410a-b312-d981881fa812",
    "status": "in_progress",
    "arrivedAt": "2026-11-26T09:00:15.000Z"
  }
}
```

### Step 5: Visit Completion with Notes & Photos
`POST /api/v1/hospital/marketing/visits/92c10101-3820-410a-b312-d981881fa812/complete`
```json
{
  "peopleMet": "Dr. Ramesh Babu and Clinic Assistant",
  "notes": "Discussed recent orthopaedic camp success and revised package rates.",
  "outcome": "Promised to refer 2 knee arthroplasty patients next week.",
  "nextVisitDate": "2026-12-15",
  "photos": [
    { "url": "/uploads/marketing/visits/visit_photo_1.jpg", "caption": "Clinic board" }
  ]
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "visitId": "92c10101-3820-410a-b312-d981881fa812",
    "status": "done",
    "leftAt": "2026-11-26T09:35:00.000Z"
  }
}
```

### Step 6: Log Unplanned Visit
`POST /api/v1/hospital/marketing/visits/unplanned`
```json
{
  "village": "Manakondur",
  "purpose": "new_partner",
  "notes": "Visited Sri Laxmi Medical & General Stores, met Pharmacist Suresh.",
  "geo": { "lat": 18.4110, "lng": 79.1820, "accuracy": 14.0 },
  "clientRef": "offline-unplanned-01"
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "id": "e4412211-1901-4402-a129-38198deef101",
    "visitNo": "VISIT-1042",
    "status": "done",
    "planned": false
  }
}
```

### Step 7: End Duty (Check-out) & Calculate Day Summary
`POST /api/v1/hospital/marketing/duty/end`
```json
{
  "geo": { "lat": 18.4385, "lng": 79.1287, "accuracy": 11.0 }
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "sessionId": "4bb91230-01dc-49f1-a1be-71029cfa9012",
    "status": "ended",
    "endedAt": "2026-11-26T17:30:00.000Z",
    "summary": {
      "visitsCount": 4,
      "distanceKm": 34.6,
      "stopsCount": 4,
      "pointsCount": 185
    }
  }
}
```

---

## Flow F4: Marketing Manager Live Fleet Oversight
**Scenario:** Marketing Manager views the live team map, notices an executive has not reported coordinates for over 60 minutes, and reviews their breadcrumb route.

### Step 1: Live Team Tracking
`GET /api/v1/hospital/marketing/tracking/live`
**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "executiveId": "e1f181f2-9571-46be-91c6-d98cbeee4312",
      "executiveName": "Kiran Kumar",
      "sessionId": "4bb91230-01dc-49f1-a1be-71029cfa9012",
      "status": "on_duty",
      "lastPoint": {
        "lat": 18.4450,
        "lng": 79.1380,
        "recordedAt": "2026-11-26T14:10:00.000Z",
        "batteryPct": 42
      },
      "minutesSinceUpdate": 75,
      "alertNoUpdate": true,
      "currentVisit": {
        "visitId": "92c10101-3820-410a-b312-d981881fa812",
        "partnerName": "Dr. Ramesh Babu",
        "village": "Kothapalli"
      }
    }
  ]
}
```

### Step 2: Route Replay Inspection
`GET /api/v1/hospital/marketing/tracking/routes?userId=e1f181f2-9571-46be-91c6-d98cbeee4312&date=2026-11-26`
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "userId": "e1f181f2-9571-46be-91c6-d98cbeee4312",
    "date": "2026-11-26",
    "totalDistanceKm": 34.6,
    "points": [
      { "lat": 18.4385, "lng": 79.1287, "recordedAt": "2026-11-26T08:30:00Z" }
    ],
    "stops": [
      {
        "lat": 18.4450,
        "lng": 79.1380,
        "from": "2026-11-26T09:00:00Z",
        "to": "2026-11-26T09:35:00Z",
        "durationMinutes": 35
      }
    ],
    "visits": [
      { "visitNo": "VISIT-1041", "village": "Kothapalli", "status": "done" }
    ]
  }
}
```

---

## Flow F5: Health Camp Execution, Screening Slips & Accounts Draft
**Scenario:** A rural camp is planned, submitted, approved, executed with patient screenings and QR referral slips, followed by expense routing to Accounts.

### Step 1: Create Health Camp Plan
`POST /api/v1/hospital/marketing/camps`
```json
{
  "name": "Kothapalli Mega Diabetes & Cardiac Camp",
  "campType": "diabetes_bp",
  "campDate": "2026-11-30",
  "venue": {
    "village": "Kothapalli",
    "place": "Zilla Parishad High School",
    "address": "Opp. Water Tank, Kothapalli"
  },
  "organisedWith": {
    "partyId": "a901842e-13c5-4309-9b93-8b8989eef110",
    "name": "Dr. Ramesh Babu Clinic",
    "type": "partner"
  },
  "team": [
    { "employeeId": "d1010101-9999-4444-aaaa-bbbbccccdddd", "role": "Camp Doctor" }
  ],
  "services": [
    { "name": "Random Blood Sugar", "free": true, "charge": 0 },
    { "name": "Blood Pressure", "free": true, "charge": 0 }
  ],
  "targetParticipants": 150,
  "budget": 5000.00
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "id": "c1010101-5555-4444-9999-000011112222",
    "campNo": "CMP-2611-01",
    "campCode": "CMPKOTH",
    "status": "planned"
  }
}
```

### Step 2: Manager Approves Camp
`POST /api/v1/hospital/marketing/camps/c1010101-5555-4444-9999-000011112222/approve`
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "campId": "c1010101-5555-4444-9999-000011112222",
    "status": "approved",
    "approval": {
      "managerBy": "e1f181f2-9571-46be-91c6-d98cbeee4312",
      "at": "2026-11-26T11:00:00.000Z"
    }
  }
}
```

### Step 3: Register Participant & Screening
`POST /api/v1/hospital/marketing/camps/c1010101-5555-4444-9999-000011112222/participants`
```json
{
  "name": "M. Venkat Rao",
  "age": 58,
  "gender": "male",
  "mobile": "9848099887",
  "village": "Kothapalli",
  "consent": { "followUp": true, "messages": true },
  "screening": { "bp": "160/100", "sugar": "220 mg/dL" },
  "advice": "Consult Cardiologist at Sunrise Hospital immediately"
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "pid": "P-001",
    "campCode": "CMPKOTH",
    "slipCode": "CMPKOTH-P001",
    "name": "M. Venkat Rao"
  }
}
```

### Step 4: Dispatch Camp Expenses to Accounts
`POST /api/v1/hospital/marketing/camps/c1010101-5555-4444-9999-000011112222/expenses/send-to-accounts`
```json
{
  "expenses": [
    { "item": "Tent & Seating Arrangement", "amount": 2500.00, "billFile": "/uploads/camps/tent_bill.pdf" },
    { "item": "Drinking Water & Logistics", "amount": 1200.00, "billFile": "/uploads/camps/water_bill.pdf" }
  ]
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "campId": "c1010101-5555-4444-9999-000011112222",
    "voucherId": "v7712211-8899-4411-b112-9988aabbccdd",
    "voucherNo": "VCH/2026-27/00312",
    "grossAmount": 3700.00,
    "status": "draft",
    "payeeType": "other"
  }
}
```

---

## Flow F6: Lead Intake, Follow-up & Appointment Request
**Scenario:** A prospective patient calls inquiring about knee replacement surgery packages. Marketing creates a lead, shares package pricing, and dispatches an appointment request task to Reception.

### Step 1: Create Lead
`POST /api/v1/hospital/marketing/leads`
```json
{
  "name": "Anil Reddy",
  "mobile": "9849011223",
  "villageCity": "Karimnagar",
  "interest": "Total Knee Replacement Package",
  "source": "phone",
  "consentMessages": true
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "id": "l1112222-3333-4444-5555-666677778888",
    "leadNo": "LEAD-1025",
    "status": "new"
  }
}
```

### Step 2: Log Follow-up Call
`POST /api/v1/hospital/marketing/leads/l1112222-3333-4444-5555-666677778888/followups`
```json
{
  "mode": "phone",
  "note": "Shared package brochure. Patient requested appointment on Monday morning with Dr. Rao.",
  "nextAt": "2026-11-28T10:00:00.000Z"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "leadId": "l1112222-3333-4444-5555-666677778888",
    "status": "interested"
  }
}
```

### Step 3: Trigger Appointment Request Task to Reception
`POST /api/v1/hospital/marketing/leads/l1112222-3333-4444-5555-666677778888/appointment-request`
```json
{
  "departmentId": "d0010010-1111-2222-3333-444455556666",
  "doctorUserId": "u9999888-7777-6666-5555-444433332222",
  "preferredDate": "2026-11-30"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "leadId": "l1112222-3333-4444-5555-666677778888",
    "taskId": "t8818818-1111-2222-3333-444455556666",
    "taskNo": "TSK-10882",
    "status": "appointment_requested"
  }
}
```

---

## Flow F7: Unmatched Referral Identification & Correction Task
**Scenario:** A patient registration text notes "Referred by Dr. Ramesh Babu", but no partner code was entered. Marketing raises a `referral_correction` task to Reception.

### Step 1: List Unmatched Registrations
`GET /api/v1/hospital/marketing/referrals/unmatched`
**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "encounterId": "e9910011-2233-4455-6677-8899aabbccdd",
      "encounterNo": "OPD/2026-27/00512",
      "patientName": "K. Srinivas",
      "rawReferralText": "Dr. Ramesh Babu from Kothapalli",
      "createdAt": "2026-11-26T09:15:00.000Z"
    }
  ]
}
```

### Step 2: Request Referral Correction
`POST /api/v1/hospital/marketing/referrals/unmatched/e9910011-2233-4455-6677-8899aabbccdd/link-request`
```json
{
  "partnerId": "a901842e-13c5-4309-9b93-8b8989eef110",
  "reason": "Patient indicated Dr. Ramesh Babu (REF-1001) as primary referral source."
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "encounterId": "e9910011-2233-4455-6677-8899aabbccdd",
    "taskId": "t4455667-1111-2222-3333-444455556666",
    "taskNo": "TSK-10883",
    "taskType": "referral_correction",
    "assignedRole": "receptionist"
  }
}
```

---

## Flow F8: Referral Commission Statement Inspection & Query Task
**Scenario:** Referral coordinator reviews a monthly commission statement prepared by Accounts. The partner disputes an unlisted referral. Marketing raises a query to Accounts.

### Step 1: Fetch Commission Statements
`GET /api/v1/hospital/marketing/commissions?partnerId=a901842e-13c5-4309-9b93-8b8989eef110`
**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "statementId": "p7711223-4455-6677-8899-001122334455",
      "voucherNo": "VCH/2026-27/00299",
      "partnerName": "Dr. Ramesh Babu",
      "periodFrom": "2026-10-01",
      "periodTo": "2026-10-31",
      "grossCommission": 15000.00,
      "tdsAmount": 1500.00,
      "netPayable": 13500.00,
      "status": "approved",
      "statutoryNotice": "Reminder: National Medical Commission (NMC) regulations prohibit fee-splitting or commissions for referring registered medical patients."
    }
  ]
}
```

### Step 2: Raise Commission Query to Accounts
`POST /api/v1/hospital/marketing/commissions/p7711223-4455-6677-8899-001122334455/query`
```json
{
  "reason": "Partner reports missing referral credit for patient S. K. admitted on Oct 24.",
  "encounterIds": ["78a9c211-163e-4509-9831-c49120de8401"]
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "taskId": "t1122334-4455-6677-8899-001122334455",
    "taskType": "commission_query",
    "assignedRole": "accounts",
    "status": "pending"
  }
}
```

---

## Flow F9: Corporate Tie-up Pipeline to Hospital Admin Handover
**Scenario:** Marketing closes an employee healthcare tie-up with an IT company. Upon contract execution, a `corporate_setup` task is dispatched to Hospital Admin.

### Step 1: Create Corporate Prospect
`POST /api/v1/hospital/marketing/corporates`
```json
{
  "name": "Infotech Solutions Pvt Ltd",
  "contactPerson": "Raghav Sharma, HR Head",
  "mobile": "9812345678",
  "email": "hr@infotech.com",
  "employeesCount": 850,
  "interest": ["Employee Annual Health Checks", "Credit Inpatient Treatment"]
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "id": "c8888777-6666-5555-4444-333322221111",
    "name": "Infotech Solutions Pvt Ltd",
    "status": "prospect",
    "stage": "lead"
  }
}
```

### Step 2: Finalize Agreement & Trigger Admin Setup
`POST /api/v1/hospital/marketing/corporates/c8888777-6666-5555-4444-333322221111/signed`
```json
{
  "agreementFile": "/uploads/marketing/agreements/infotech_mou.pdf",
  "termsSummary": "15% discount on OPD investigations; 30-day credit window for IPD with 5 Lakh limit; Valid for 1 year.",
  "renewalDate": "2027-11-25"
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "corporateId": "c8888777-6666-5555-4444-333322221111",
    "status": "active",
    "stage": "agreement_signed",
    "taskId": "t9988776-5544-3322-1100-aabbccddeeff",
    "taskType": "corporate_setup",
    "assignedRole": "hospital_admin"
  }
}
```

---

## Flow F10: Consent-Only Marketing Campaign Dispatch & Instant Opt-out
**Scenario:** Marketing drafts a health camp WhatsApp invitation to consented patients in 5 villages. The manager approves, the batch is sent outside quiet hours, and an opt-out is honored immediately.

### Step 1: Preview Filtered Audience
`POST /api/v1/hospital/marketing/campaigns/preview`
```json
{
  "purpose": "camp_invite",
  "channel": "whatsapp",
  "templateId": "t7777666-5555-4444-3333-222211110000",
  "audience": {
    "kind": "patients",
    "filters": {
      "village": ["Kothapalli", "Manakondur"],
      "ageFrom": 40,
      "ageTo": 75
    }
  }
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "eligibleAudienceCount": 240,
    "excludedDueToNoConsent": 180,
    "excludedDueToFrequencyCap": 15,
    "creditsRequired": 240,
    "sampleRecipients": ["V. R. (UHID-****12)", "M. S. (UHID-****88)"]
  }
}
```

### Step 2: Recipient Opt-Out via Public Form
`POST /api/v1/public/hospital/SUNRISE/opt-out/opt_sig_token_hash_value`
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "message": "You have been successfully unsubscribed from marketing and promotional messages."
  }
}
```

---

## Flow F11: Patient Feedback Submission & MOD Complaint Escalation
**Scenario:** A discharged patient submits a rating of 1/5 for billing with negative comments. A complaint is automatically generated for the Manager on Duty (MOD).

### Step 1: Patient Submits Public Feedback
`POST /api/v1/public/hospital/SUNRISE/feedback/fb_token_hash_abc123`
```json
{
  "ratings": {
    "overall": 2,
    "doctor": 5,
    "nursing": 4,
    "billing": 1,
    "cleanliness": 4
  },
  "recommend": false,
  "comments": "Billing counter was completely disorganized and took 3 hours to process discharge.",
  "contactConsent": true
}
```
**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "feedbackId": "f1234567-89ab-cdef-0123-456789abcdef",
    "status": "submitted",
    "escalatedToIncident": true,
    "complaintNo": "INC-10992"
  }
}
```

---

## Flow F12: Inactive Partner Identification & Re-engagement Visit
**Scenario:** Automated 07:00 cron detects partners with no referrals in 60 days and alerts the assigned executive to schedule a field visit.

### Step 1: Query Inactive Referral Partners
`GET /api/v1/hospital/marketing/partners?inactiveDays=60`
**Response (200 OK):**
```json
{
  "success": true,
  "data": [
    {
      "id": "a901842e-13c5-4309-9b93-8b8989eef110",
      "code": "REF-1001",
      "name": "Dr. Ramesh Babu",
      "village": "Kothapalli",
      "daysSinceLastReferral": 72,
      "assignedExecutive": "Kiran Kumar"
    }
  ]
}
```

### Step 2: Schedule Re-engagement Field Visit
`POST /api/v1/hospital/marketing/visit-plans`
```json
{
  "userId": "e1f181f2-9571-46be-91c6-d98cbeee4312",
  "date": "2026-11-28",
  "items": [
    {
      "partnerId": "a901842e-13c5-4309-9b93-8b8989eef110",
      "purpose": "relationship",
      "notes": "Follow-up regarding inactive referral status."
    }
  ]
}
```
**Response (201 Created):**
```json
{
  "success": true,
  "data": {
    "scheduledCount": 1,
    "date": "2026-11-28"
  }
}
```
