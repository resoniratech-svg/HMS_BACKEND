# End-to-End Demo Script: Marketing & Partnerships Portal
**Multi-Tenant SaaS Hospital Management System (Hospital Side)**

This interactive script provides an end-to-end, runnable walkthrough of the Marketing Portal backend APIs across all core user roles: Marketing Manager, Field Executive (PRO), Referral Coordinator, and Receptionist / Patient.

---

## 1. Authentication & Role Tokens

Set your hospital code and obtain Bearer JWT tokens for each persona:
```bash
export API_BASE="http://localhost:3000/api/v1"
export HOSPITAL_CODE="HOSP001"

# 1. Marketing Manager
MGR_TOKEN=$(curl -s -X POST "$API_BASE/hospital/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"manager.marketing@hospital.local","password":"Password123!"}' | jq -r .data.token)

# 2. Field Executive (PRO)
PRO_TOKEN=$(curl -s -X POST "$API_BASE/hospital/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"pro.ramesh@hospital.local","password":"Password123!"}' | jq -r .data.token)

# 3. Referral Coordinator
REF_TOKEN=$(curl -s -X POST "$API_BASE/hospital/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"referral.coordinator@hospital.local","password":"Password123!"}' | jq -r .data.token)
```

---

## 2. Field Duty ("My Day") & Live Tracking

### Step 2.1: Start Duty with Tracking Consent (PRO)
```bash
curl -s -X POST "$API_BASE/hospital/marketing/duty/start" \
  -H "Authorization: Bearer $PRO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "tracking_consent": true,
    "battery_pct": 92,
    "app_version": "2.4.1"
  }' | jq .
```

### Step 2.2: Ingest GPS Breadcrumbs (PRO)
```bash
curl -s -X POST "$API_BASE/hospital/marketing/tracking/points" \
  -H "Authorization: Bearer $PRO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "points": [
      {
        "recorded_at": "'$(date -u +"%Y-%m-%dT%H:%M:%SZ")'",
        "lat": 17.4485,
        "lng": 78.3758,
        "accuracy_m": 12.5,
        "speed_kmh": 24.2,
        "battery_pct": 91
      },
      {
        "recorded_at": "'$(date -u -v +1M +"%Y-%m-%dT%H:%M:%SZ")'",
        "lat": 17.4498,
        "lng": 78.3772,
        "accuracy_m": 15.0,
        "speed_kmh": 22.0,
        "battery_pct": 90
      }
    ]
  }' | jq .
```

### Step 2.3: Live Executive Locations Map (Manager / Admin)
```bash
curl -s -X GET "$API_BASE/hospital/marketing/tracking/live" \
  -H "Authorization: Bearer $MGR_TOKEN" | jq .
```

---

## 3. Referral Partner Management

### Step 3.1: Register New Partner with Encrypted Bank Credentials
```bash
PARTNER_RESP=$(curl -s -X POST "$API_BASE/hospital/marketing/partners" \
  -H "Authorization: Bearer $REF_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Dr. Suresh Reddy",
    "partner_type": "rmp",
    "qualification": "BAMS",
    "clinic_name": "Suresh Poly Clinic",
    "village": "Gachibowli",
    "district": "Rangareddy",
    "mobile": "9876543210",
    "payment": {
      "bank_account": "12345678901234",
      "ifsc": "HDFC0001234",
      "pan": "ABCDE1234F"
    }
  }')

PARTNER_ID=$(echo $PARTNER_RESP | jq -r .data.id)
echo "Registered Partner ID: $PARTNER_ID, Masked Bank Last 4: $(echo $PARTNER_RESP | jq -r .data.payment_last4)"
```

### Step 3.2: Download Printable Partner Card PDF & QR Code
```bash
# Download PDF
curl -s -X GET "$API_BASE/hospital/marketing/partners/$PARTNER_ID/card" \
  -H "Authorization: Bearer $REF_TOKEN" --output partner_card.pdf

# Download QR PNG
curl -s -X GET "$API_BASE/hospital/marketing/partners/$PARTNER_ID/qr" \
  -H "Authorization: Bearer $REF_TOKEN" --output partner_qr.png
```

---

## 4. Field Visits ("My Day" Execution)

### Step 4.1: Record Arrival at Partner Clinic
```bash
# Plan visit
VISIT_ID=$(curl -s -X POST "$API_BASE/hospital/marketing/visits" \
  -H "Authorization: Bearer $PRO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "partner_id": "'$PARTNER_ID'",
    "planned_date": "'$(date +"%Y-%m-%d")'",
    "purpose": "relationship"
  }' | jq -r .data.id)

# Record Arrival Check-in
curl -s -X POST "$API_BASE/hospital/marketing/visits/$VISIT_ID/arrive" \
  -H "Authorization: Bearer $PRO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"lat": 17.4485, "lng": 78.3758}' | jq .
```

### Step 4.2: Complete Visit with Notes & Discussion Summary
```bash
curl -s -X POST "$API_BASE/hospital/marketing/visits/$VISIT_ID/complete" \
  -H "Authorization: Bearer $PRO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "summary": "Met Dr. Suresh, shared orthopaedic & cardiology department brochures. Promised 4-5 surgical referrals.",
    "partner_feedback": "Requested fast-track bed allocation for emergency cases."
  }' | jq .
```

---

## 5. Health Camp Screening & Conversion

### Step 5.1: Plan and Approve Health Camp
```bash
CAMP_RESP=$(curl -s -X POST "$API_BASE/hospital/marketing/camps" \
  -H "Authorization: Bearer $MGR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Community Cardiac Screening Camp",
    "location": "Panchayat Hall, Shamshabad",
    "scheduled_date": "'$(date -v +3d +"%Y-%m-%d")'",
    "proposed_budget": 15000,
    "specialties": ["cardiology", "general_medicine"]
  }')
CAMP_ID=$(echo $CAMP_RESP | jq -r .data.id)

# Approve Camp
curl -s -X POST "$API_BASE/hospital/marketing/camps/$CAMP_ID/approve" \
  -H "Authorization: Bearer $MGR_TOKEN" | jq .
```

### Step 5.2: Screen Participant & Generate Referral Slip PDF
```bash
PARTICIPANT_RESP=$(curl -s -X POST "$API_BASE/hospital/marketing/camps/$CAMP_ID/participants" \
  -H "Authorization: Bearer $PRO_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "K. Venkatesh",
    "mobile": "9988776655",
    "gender": "male",
    "age": 52,
    "vitals": {"bp": "150/95", "rbs": 210},
    "suspected_condition": "hypertension",
    "referred_specialty": "cardiology"
  }')
PARTICIPANT_ID=$(echo $PARTICIPANT_RESP | jq -r .data.id)

# Download Referral Slip PDF
curl -s -X GET "$API_BASE/hospital/marketing/camps/$CAMP_ID/participants/$PARTICIPANT_ID/slip" \
  -H "Authorization: Bearer $PRO_TOKEN" --output camp_slip.pdf
```

---

## 6. Leads Funnel & Reception Integration

### Step 6.1: Capture Lead & Request Appointment Task
```bash
LEAD_ID=$(curl -s -X POST "$API_BASE/hospital/marketing/leads" \
  -H "Authorization: Bearer $MGR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Sunita Sharma",
    "mobile": "9812345678",
    "source": "website",
    "department": "orthopaedics",
    "consent_messages": true
  }' | jq -r .data.id)

# Dispatch appointment_request task to Receptionist
curl -s -X POST "$API_BASE/hospital/marketing/leads/$LEAD_ID/appointment-request" \
  -H "Authorization: Bearer $MGR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "preferred_date": "'$(date -v +2d +"%Y-%m-%d")'",
    "notes": "Patient inquiring about knee arthroscopy consultation"
  }' | jq .
```

---

## 7. Commissions & Corporate Sales

### Step 7.1: View Read-Only Commissions with NMC Notice
```bash
curl -s -X GET "$API_BASE/hospital/marketing/commissions" \
  -H "Authorization: Bearer $REF_TOKEN" | jq .
```

### Step 7.2: Corporate Prospect Signing -> Trigger Setup Task
```bash
CORP_ID=$(curl -s -X POST "$API_BASE/hospital/marketing/corporates" \
  -H "Authorization: Bearer $MGR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "TechCorp India Ltd",
    "contact_person": "Pooja Mehta (HR VP)",
    "mobile": "9123456780",
    "employees_count": 850
  }' | jq -r .data.id)

# Mark Agreement Signed -> triggers corporate_setup task to Hospital Admin
curl -s -X POST "$API_BASE/hospital/marketing/corporates/$CORP_ID/signed" \
  -H "Authorization: Bearer $MGR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "agreement_ref": "AGR-TECH-2026",
    "renewal_date": "'$(date -v +1y +"%Y-%m-%d")'"
  }' | jq .
```

---

## 8. Campaigns, Feedback & Public Opt-Out

### Step 8.1: Audience Estimation (Consent & Cap Guarded)
```bash
CAMPAIGN_ID=$(curl -s -X POST "$API_BASE/hospital/marketing/campaigns" \
  -H "Authorization: Bearer $MGR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "World Heart Day Health Check",
    "channel": "sms",
    "provider_template_id": "TPL_CARDIAC_CHECKUP_01",
    "audience_filters": {
      "city": "Hyderabad",
      "min_age": 40
    }
  }' | jq -r .data.id)

# Estimate non-clinical, consent-verified audience size
curl -s -X GET "$API_BASE/hospital/marketing/campaigns/$CAMPAIGN_ID/audience/estimate" \
  -H "Authorization: Bearer $MGR_TOKEN" | jq .
```

### Step 8.2: Public Feedback Submission & Auto Grievance Escalation
```bash
# Assume feedback token received via SMS link
TOKEN="<signed-7-day-feedback-token>"

# Patient submits low rating (<= 2)
curl -s -X POST "$API_BASE/public/hospital/$HOSPITAL_CODE/feedback/$TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "overall_rating": 2,
    "touchpoint_ratings": {
      "doctor_consultation": 2,
      "nursing": 3,
      "pharmacy_billing": 1
    },
    "comments": "Extremely long billing delay and medicine out of stock.",
    "contact_consent": true
  }' | jq .
# -> System automatically generates complaint in `incidents` assigned to MOD & Quality team!
```

---

## 9. Reports & Dashboard

### Step 9.1: Real-time Dashboard KPIs & Delta Polling
```bash
# KPI Overview
curl -s -X GET "$API_BASE/hospital/marketing/dashboard/kpis" \
  -H "Authorization: Bearer $MGR_TOKEN" | jq .

# Delta polling since 10 minutes ago
curl -s -X GET "$API_BASE/hospital/marketing/dashboard/updates?since=$(date -u -v -10M +"%Y-%m-%dT%H:%M:%SZ")" \
  -H "Authorization: Bearer $MGR_TOKEN" | jq .
```

### Step 9.2: Generate Reports & Export Excel
```bash
# JSON Report: Leads Funnel
curl -s -X GET "$API_BASE/hospital/marketing/reports/leads-funnel" \
  -H "Authorization: Bearer $MGR_TOKEN" | jq .

# Excel Export: Partner Referrals
curl -s -X GET "$API_BASE/hospital/marketing/reports/partner-referrals/export" \
  -H "Authorization: Bearer $MGR_TOKEN" --output partner_referrals.xlsx
```
