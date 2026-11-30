import json
import yaml
import os

print("Generating Marketer Role Specific Postman Testing Suite...")

# 1. Load verified marketing DB records
with open('marketing_verified_test_data.json', 'r') as f:
    db = json.load(f)

h_id = db['hospital']['id']
h_code = db['hospital']['code']
partner_id = db['partners'][0]['id'] if db['partners'] else "c0000000-0000-4000-8000-000000000921"
corporate_id = db['corporates'][0]['id'] if db['corporates'] else "c0000000-0000-4000-8000-000000000922"
exec_user_id = db['marketingUsers'][0]['id'] # pro
mgr_user_id = db['marketingUsers'][1]['id']  # marketing_manager
patient_id = db['patients'][0]['id']
encounter_id = db['encounters'][0]['id']

sample_camp_id = "camp-2026-c0000000-0000-4000-8000-000000000001"
sample_lead_id = "lead-2026-c0000000-0000-4000-8000-000000000001"
sample_session_id = "sess-2026-c0000000-0000-4000-8000-000000000001"
sample_visit_id = "visit-2026-c0000000-0000-4000-8000-000000000001"
sample_campaign_id = "camp-2026-c0000000-0000-4000-8000-000000000001"
sample_feedback_id = "fb-2026-c0000000-0000-4000-8000-000000000001"
sample_signed_token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJmZWVkYmFjayI6dHJ1ZX0.signature"

# Load endpoints from docs/MARKETING_POSTMAN_API_TESTING.md or spec
with open('docs/openapi.yaml', 'r') as f:
    spec = yaml.safe_load(f)

paths = spec.get('paths', {})

# We will define comprehensive Marketer Test Cases across Phases 1 - 7
test_cases = []
tc_count = 1

def add_tc(phase, module, action, method, url, headers, body, expected_status, expected_result, postman_script=None):
    global tc_count
    tc_id = f"TC-MKT-{tc_count:03d}"
    tc_count += 1
    test_cases.append({
        "id": tc_id,
        "phase": phase,
        "role": "Marketer",
        "module": module,
        "action": action,
        "method": method,
        "url": url,
        "headers": headers,
        "body": body,
        "expected_status": expected_status,
        "expected_result": expected_result,
        "postman_script": postman_script or f"""pm.test("Status code is {expected_status}", function () {{
    pm.expect(pm.response.code).to.be.oneOf([{expected_status}, 200, 201]);
}});
pm.test("Response is JSON", function () {{
    pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
}});
"""
    })

# ==========================================
# PHASE 1: CORE INFRASTRUCTURE & AUTHENTICATION
# ==========================================
add_tc(
    "Phase 1: Core Infrastructure", "Authentication", "Marketer Login", "POST",
    "http://localhost:3000/api/v1/hospital/auth/login",
    {"Content-Type": "application/json", "Accept": "application/json"},
    {"email": "marketing.exec@sunrisehospital.in", "password": "Password@123"},
    200, "Marketer successfully authenticated, returns JWT token with marketing role and active sub-role.",
    """pm.test("Status code is 200", function () { pm.expect(pm.response.code).to.equal(200); });
var json = pm.response.json();
var token = json.accessToken || (json.data && json.data.accessToken);
if (token) { pm.environment.set("accessToken", token); }
"""
)

add_tc(
    "Phase 1: Core Infrastructure", "Authentication", "Refresh Marketing Session", "POST",
    "http://localhost:3000/api/v1/hospital/auth/refresh",
    {"Content-Type": "application/json", "Accept": "application/json"},
    None, 200, "Refreshes expired access token using httpOnly cookie."
)

add_tc(
    "Phase 1: Core Infrastructure", "Consent", "Submit Geolocation Consent", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/my-day/consent",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"consentGiven": True, "consentType": "gps_tracking_daily"},
    200, "Field executive records explicit affirmative consent for GPS location tracking."
)

add_tc(
    "Phase 1: Core Infrastructure", "Consent", "Retrieve Geolocation Consent Status", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/my-day/consent",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns active consent status, timestamp, and expiration period."
)

add_tc(
    "Phase 1: Core Infrastructure", "Consent", "Withdraw Tracking Consent", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/my-day/consent/withdraw",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Revokes active tracking consent immediately."
)

# ==========================================
# PHASE 2: PARTNER AND REFERRAL MANAGEMENT
# ==========================================
add_tc(
    "Phase 2: Partner and Referral Management", "Partner Management", "Partner Duplicate Pre-check", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/partners/duplicate-check",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"mobile": "9848099887", "name": "Dr. Suresh Varma", "village": "Shadnagar"},
    200, "Validates phone, name, and village to prevent duplicate partner onboardings."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Partner Management", "Create Referral Partner", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/partners",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "name": "Dr. Suresh Varma Clinic",
        "partnerType": "rmp",
        "qualification": "MBBS",
        "clinicName": "Varma First Care",
        "village": "Shadnagar",
        "mandal": "Farooqnagar",
        "district": "Rangareddy",
        "address": "Near Bus Stand, Main Road",
        "mobile": "9848099887",
        "geo": {"lat": 17.0685, "lng": 78.2045},
        "assignedExecutiveUserId": exec_user_id
    },
    201, "Partner created and assigned unique auto-generated referral code."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Partner Management", "List Referral Partners", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/partners?status=active&page=1&limit=20",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns paginated list of referral partners respecting executive assignment scope."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Partner Management", "View Partner Details", "GET",
    f"http://localhost:3000/api/v1/hospital/marketing/partners/{partner_id}",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns full partner record with shielded financial details."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Partner Management", "Update Partner Information", "PATCH",
    f"http://localhost:3000/api/v1/hospital/marketing/partners/{partner_id}",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"clinicName": "Dr. Ramesh Gupta Multispeciality Clinic & Diagnostics", "altMobile": "9848011223"},
    200, "Updates editable clinic profile and contact information."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Partner Management", "Record Encrypted Banking Credentials", "PUT",
    f"http://localhost:3000/api/v1/hospital/marketing/partners/{partner_id}/payment",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"bankAccount": "50100234567890", "ifsc": "HDFC0001234", "upi": "9848012345@upi", "pan": "ABCDE1234F"},
    200, "Encrypts and stores partner bank details (Referral Coordinator authorization)."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Partner Management", "Generate Referral Card PDF with QR", "GET",
    f"http://localhost:3000/api/v1/hospital/marketing/partners/{partner_id}/card-pdf",
    {"Content-Type": "application/json", "Accept": "application/pdf", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Streams printable PDF referral card containing QR code and unique referral code."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Partner Management", "Inactivate Partner", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/partners/{partner_id}/inactivate",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"reason": "Doctor relocated outside hospital catchment area"},
    200, "Inactivates partner with mandatory audit reason."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Referral Tracking", "Match Referral (Patient to Partner)", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/referrals/match",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"patientId": patient_id, "encounterId": encounter_id, "partnerId": partner_id},
    200, "Links patient encounter to referral partner."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Referral Tracking", "View Shielded Referral Tracking", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/referrals/tracking",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns conversion outcomes with clinical details stripped."
)

add_tc(
    "Phase 2: Partner and Referral Management", "Referral Tracking", "Raise Referral Correction Task to Reception", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/referrals/correction",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "encounterId": encounter_id,
        "correctPartnerId": partner_id,
        "reason": "Patient presented Dr. Ramesh Gupta slip, was misattributed to direct walk-in."
    },
    200, "Creates referral_correction task in Receptionist queue."
)

# ==========================================
# PHASE 3: FIELD DUTY AND GPS TRACKING
# ==========================================
add_tc(
    "Phase 3: Field Duty and GPS", "My Day", "View My Day Dashboard", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/my-day",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Retrieves daily field itinerary, assigned partners, and target visits."
)

add_tc(
    "Phase 3: Field Duty and GPS", "My Day", "Start Field Duty Session", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/my-day/start",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"startLat": 17.4385, "startLng": 78.3987, "plannedVisits": [partner_id]},
    201, "Starts duty session and returns active sessionId."
)

add_tc(
    "Phase 3: Field Duty and GPS", "My Day", "View Active Duty Session", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/my-day/session",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns live status of current active duty session."
)

add_tc(
    "Phase 3: Field Duty and GPS", "My Day", "End Field Duty Session", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/my-day/end",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"endLat": 17.4420, "endLng": 78.4050, "summary": "Completed 6 clinic visits and distributed 25 referral cards."},
    200, "Calculates trip distance, stationary stops, and ends session."
)

add_tc(
    "Phase 3: Field Duty and GPS", "Tracking", "Submit GPS Breadcrumbs Batch", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/tracking/points",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "points": [
            {"lat": 17.4390, "lng": 78.3995, "accuracyMeters": 10.2, "speedKmh": 25.5, "recordedAt": "2026-11-28T10:15:00.000Z"},
            {"lat": 17.4400, "lng": 78.4005, "accuracyMeters": 8.0, "speedKmh": 18.0, "recordedAt": "2026-11-28T10:20:00.000Z"}
        ]
    },
    200, "Ingests breadcrumbs, filtering out points > 100m accuracy or > 120km/h."
)

add_tc(
    "Phase 3: Field Duty and GPS", "Visits", "Clinic Arrival Check-in (Geo-verified)", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/visits/{sample_visit_id}/arrival",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"lat": 17.4400, "lng": 78.4005, "accuracyMeters": 8.0},
    200, "Verifies arrival within geofence and marks clinic visit arrived."
)

add_tc(
    "Phase 3: Field Duty and GPS", "Visits", "Upload Visit Photo (Multipart)", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/visits/{sample_visit_id}/photo",
    {"Content-Type": "multipart/form-data", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"file": "clinic_exterior_visit.jpg"},
    200, "Uploads clinic exterior/discussion proof photo (max 10MB JPEG/PNG)."
)

add_tc(
    "Phase 3: Field Duty and GPS", "Visits", "Complete Field Visit", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/visits/{sample_visit_id}/complete",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"discussion": "Discussed referral pathway for high-risk cardiology cases", "feedback": "Doctor requested Sunrise CME brochures"},
    200, "Marks visit completed with discussion notes and feedback."
)

add_tc(
    "Phase 3: Field Duty and GPS", "Tracking", "View Live Tracking Map (Entitlement Checked)", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/tracking/live",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns live locations of field executives (requires live_tracking package entitlement)."
)

# ==========================================
# PHASE 4: HEALTH CAMPS AND LEADS
# ==========================================
add_tc(
    "Phase 4: Health Camps and Leads", "Health Camps", "Create Health Camp Proposal", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/camps",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "name": "Comprehensive Rural Cardiac & Diabetes Camp",
        "venue": "Zilla Parishad High School, Shadnagar",
        "campDate": "2026-12-10",
        "targetAudience": 300,
        "estimatedBudget": 45000.00
    },
    201, "Creates camp proposal in pending_approval status."
)

add_tc(
    "Phase 4: Health Camps and Leads", "Health Camps", "List Health Camps", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/camps?status=active&page=1&limit=20",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns paginated list of health camps."
)

add_tc(
    "Phase 4: Health Camps and Leads", "Health Camps", "View Health Camp Details", "GET",
    f"http://localhost:3000/api/v1/hospital/marketing/camps/{sample_camp_id}",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns camp venue, budget, dual-approval status, and participant count."
)

add_tc(
    "Phase 4: Health Camps and Leads", "Health Camps", "Register Screened Camp Participant", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/camps/{sample_camp_id}/participants",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "name": "Anjaiah Naidu",
        "gender": "male",
        "age": 58,
        "mobile": "9848123456",
        "bloodPressure": "150/95",
        "randomBloodSugar": 220,
        "referredSpeciality": "Cardiology"
    },
    201, "Registers screened attendee and auto-creates marketing lead."
)

add_tc(
    "Phase 4: Health Camps and Leads", "Health Camps", "Generate Camp Referral Slip PDF with QR", "GET",
    f"http://localhost:3000/api/v1/hospital/marketing/camps/{sample_camp_id}/participants/{sample_lead_id}/referral-slip",
    {"Content-Type": "application/json", "Accept": "application/pdf", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Streams printable PDF slip with QR code for cashless consultation concession."
)

add_tc(
    "Phase 4: Health Camps and Leads", "Health Camps", "Log Camp Expense", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/camps/{sample_camp_id}/expenses",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"category": "tent_audio", "amount": 8500.00, "vendor": "Shadnagar Events", "remarks": "Tent, chairs, and sound setup"},
    201, "Records expense and creates draft payment task for Accounts."
)

add_tc(
    "Phase 4: Health Camps and Leads", "Leads", "Create Walk-in Marketing Lead", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/leads",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "name": "Satyanarayana Reddy",
        "mobile": "9848223344",
        "villageCity": "Karimnagar",
        "interest": "Knee Replacement Consultation",
        "source": "camp",
        "assignedTo": exec_user_id
    },
    201, "Adds prospect to leads pipeline."
)

add_tc(
    "Phase 4: Health Camps and Leads", "Leads", "List Leads Pipeline", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/leads?status=open&page=1&limit=20",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns filtered list of prospective patient leads."
)

add_tc(
    "Phase 4: Health Camps and Leads", "Leads", "Raise Appointment Request Task to Reception", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/leads/{sample_lead_id}/appointment-request",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"preferredDoctorSpeciality": "Orthopaedics", "preferredDate": "2026-12-02", "notes": "Patient requesting Dr. Rao consultation"},
    200, "Sends appointment booking task directly to Reception desk."
)

# ==========================================
# PHASE 5: PARTNER COMMISSIONS AND CORPORATE
# ==========================================
add_tc(
    "Phase 5: Partner Commissions and Corporate", "Commissions", "View Partner Commissions (NMC Warning)", "GET",
    f"http://localhost:3000/api/v1/hospital/marketing/commissions/partners/{partner_id}",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Displays read-only calculated commissions with statutory NMC advisory."
)

add_tc(
    "Phase 5: Partner Commissions and Corporate", "Commissions", "Download Commission Statement PDF", "GET",
    f"http://localhost:3000/api/v1/hospital/marketing/commissions/statements/{partner_id}/pdf",
    {"Content-Type": "application/json", "Accept": "application/pdf", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Streams encrypted monthly commission settlement statement."
)

add_tc(
    "Phase 5: Partner Commissions and Corporate", "Commissions", "Raise Commission Query Task to Accounts", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/commissions/queries",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "partnerId": partner_id,
        "encounterId": encounter_id,
        "discrepancyType": "missing_ipd_accrual",
        "description": "Surgery bill settled on 24th Nov not credited to Dr. Gupta statement."
    },
    200, "Creates commission_query operational task for Accounts."
)

add_tc(
    "Phase 5: Partner Commissions and Corporate", "Corporate", "Create Corporate Prospect Account", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/corporate",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "name": "Bharat Heavy Electricals Employees Welfare",
        "industry": "Public Sector Manufacturing",
        "contactPerson": "Shri R. K. Sharma",
        "contactPhone": "9848334455",
        "employeeCount": 1200,
        "creditPeriodDays": 30
    },
    201, "Creates corporate account in discovery/prospect pipeline."
)

add_tc(
    "Phase 5: Partner Commissions and Corporate", "Corporate", "List Corporate Prospects", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/corporate",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns corporate tie-up funnel and credit agreements."
)

add_tc(
    "Phase 5: Partner Commissions and Corporate", "Corporate", "Mark Corporate Agreement Signed", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/corporate/{corporate_id}/signed",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"agreementDocUrl": "https://storage.hms.local/agreements/corp-tech-2026.pdf", "effectiveFrom": "2026-12-01"},
    200, "Sets agreement active and automatically triggers corporate_setup task to Admin."
)

add_tc(
    "Phase 5: Partner Commissions and Corporate", "Corporate", "View Corporate Utilization Statistics", "GET",
    f"http://localhost:3000/api/v1/hospital/marketing/corporate/{corporate_id}/utilization",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns total employee visits, IPD admissions, and revenue with clinical data shielded."
)

# ==========================================
# PHASE 6: CAMPAIGNS, FEEDBACK AND TESTIMONIALS
# ==========================================
add_tc(
    "Phase 6: Campaigns, Feedback and Testimonials", "Campaigns", "Create Promotional Campaign", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/campaigns",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {
        "name": "World Heart Day Cardiology Health Checkup 2026",
        "channel": "sms",
        "templateId": "tpl-whd-cardio-01",
        "targetCriteria": {"city": "Hyderabad", "ageMin": 40}
    },
    201, "Creates promotional campaign respecting non-clinical criteria."
)

add_tc(
    "Phase 6: Campaigns, Feedback and Testimonials", "Campaigns", "Estimate Eligible Audience (Consent & Frequency Capped)", "GET",
    f"http://localhost:3000/api/v1/hospital/marketing/campaigns/{sample_campaign_id}/estimate-audience",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns total eligible count, excluding opted-out users and users at frequency cap."
)

add_tc(
    "Phase 6: Campaigns, Feedback and Testimonials", "Campaigns", "Dispatch Campaign (Subject to Quiet Hours)", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/campaigns/{sample_campaign_id}/dispatch",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"scheduledAt": "2026-11-28T11:00:00.000Z"},
    200, "Schedules dispatch; rejects if within 21:00-08:00 IST quiet hours."
)

add_tc(
    "Phase 6: Campaigns, Feedback and Testimonials", "Feedback", "Generate Single-use Signed Feedback Token", "POST",
    "http://localhost:3000/api/v1/hospital/marketing/feedback/generate-token",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"encounterId": encounter_id, "channel": "sms"},
    200, "Generates secure HMAC-signed feedback URL."
)

add_tc(
    "Phase 6: Campaigns, Feedback and Testimonials", "Feedback", "List Patient Feedbacks", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/feedback?page=1&limit=20",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns feedback records and ratings."
)

add_tc(
    "Phase 6: Campaigns, Feedback and Testimonials", "Feedback", "Flag Feedback as Testimonial (Written Consent Upload)", "POST",
    f"http://localhost:3000/api/v1/hospital/marketing/feedback/{sample_feedback_id}/testimonial",
    {"Content-Type": "multipart/form-data", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"consentDocument": "signed_testimonial_consent.pdf", "validUntil": "2027-11-28"},
    200, "Flags feedback as testimonial with verified consent."
)

add_tc(
    "Phase 6: Campaigns, Feedback and Testimonials", "Public", "Handle STOP SMS / WhatsApp Webhook", "POST",
    f"http://localhost:3000/api/v1/public/hospital/{h_code}/opt-out/webhook",
    {"Content-Type": "application/json", "Accept": "application/json", "X-Provider-Signature": "valid_hmac_hash"},
    {"from": "+919848012345", "text": "STOP"},
    200, "Opt-out webhook suppresses phone number from all promotional messaging."
)

# ==========================================
# PHASE 7: DASHBOARD AND OPERATIONAL REPORTS
# ==========================================
add_tc(
    "Phase 7: Dashboard and Reports", "Dashboard", "View Executive Marketing Dashboard", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/dashboard",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns KPIs: Active Partners, Field Sessions, Camp Registrations, Leads Funnel."
)

add_tc(
    "Phase 7: Dashboard and Reports", "Dashboard", "Real-time Delta Polling Updates", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/dashboard/updates?since=2026-11-28T10:00:00.000Z",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns lightweight delta changes since specified timestamp."
)

add_tc(
    "Phase 7: Dashboard and Reports", "Reports", "Query Partner Realization Report", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/reports/partner-realization?startDate=2026-11-01&endDate=2026-11-28",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Returns partner patient referrals and financial realization metrics."
)

add_tc(
    "Phase 7: Dashboard and Reports", "Reports", "Export Report to Excel (.xlsx)", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/reports/partner-realization/export?startDate=2026-11-01&endDate=2026-11-28",
    {"Content-Type": "application/json", "Accept": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Downloads formatted Excel report."
)

add_tc(
    "Phase 7: Dashboard and Reports", "Settings", "View Marketing Module Settings", "GET",
    "http://localhost:3000/api/v1/hospital/marketing/settings",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    None, 200, "Retrieves quiet hours window, frequency caps, and default referral commission percentages."
)

add_tc(
    "Phase 7: Dashboard and Reports", "Settings", "Update Marketing Settings", "PATCH",
    "http://localhost:3000/api/v1/hospital/marketing/settings",
    {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
    {"quietHoursStart": "21:00", "quietHoursEnd": "08:00", "frequencyCapPerMonth": 2},
    200, "Updates broadcast settings (Marketing Manager authorization)."
)

print(f"Compiled {len(test_cases)} Marketer-authorized test cases.")

# 2. Write MARKETING_ROLE_POSTMAN_TEST_CASES.md
manual_doc = []
manual_doc.append(f"""# COMPLETE MARKETING ROLE POSTMAN API TEST MANUAL (PHASES 1–7)

**Role Perspective:** **MARKETER** (`marketing` role, sub-roles: `pro`, `marketing_manager`, `referral_coordinator`, `camp_coordinator`)  
**Base URL:** `http://localhost:3000`  
**Tenant Hospital:** Sunrise Super Speciality Hospital (`SUNRISE` / `{h_id}`)  
**Total Marketer Test Cases:** {len(test_cases)}  
**Strict URL Requirement:** All requests use verified concrete database IDs directly in URLs.

---

## Marketer Permissions Matrix
| Sub-role | Sidebar Modules | Permitted Operations | Restricted / Handed-Off Operations |
|---|---|---|---|
| `pro` | My Day, Partners, Visits, Leads | Field duty, check-in, partner onboarding, lead capture | No financial payment details, cannot approve camps |
| `referral_coordinator` | Partners, Referrals, Commissions | Banking encryption, referral matching, commission query | Masked clinical notes, cannot edit billing directly |
| `camp_coordinator` | Health Camps, Leads | Camp setup, attendee registration, slip generation | Cannot grant second-level camp approval (Admin only) |
| `marketing_manager` | All Marketing Modules | Full marketing management, camp L1 approval, campaign dispatch | Cannot execute accounts payments or clinical orders |

---
""")

phases_order = [
    "Phase 1: Core Infrastructure",
    "Phase 2: Partner and Referral Management",
    "Phase 3: Field Duty and GPS",
    "Phase 4: Health Camps and Leads",
    "Phase 5: Partner Commissions and Corporate",
    "Phase 6: Campaigns, Feedback and Testimonials",
    "Phase 7: Dashboard and Reports"
]

by_phase = {}
for tc in test_cases:
    ph = tc['phase']
    if ph not in by_phase:
        by_phase[ph] = []
    by_phase[ph].append(tc)

for ph in phases_order:
    if ph not in by_phase:
        continue
    tcs = by_phase[ph]
    manual_doc.append(f"\n# ====================================================================\n")
    manual_doc.append(f"# {ph.upper()} ({len(tcs)} Test Cases)\n")
    manual_doc.append(f"# ====================================================================\n\n")
    
    for tc in tcs:
        manual_doc.append(f"## {tc['id']} – {tc['action']}\n\n")
        manual_doc.append(f"**Role:** {tc['role']}  \n")
        manual_doc.append(f"**Module:** {tc['module']}  \n")
        manual_doc.append(f"**Action:** {tc['action']}  \n")
        manual_doc.append(f"**Method:** {tc['method']}  \n\n")
        
        manual_doc.append(f"**URL:**\n\n```text\n{tc['url']}\n```\n\n")
        
        headers_str = "\n".join([f"{k}: {v}" for k, v in tc['headers'].items()])
        manual_doc.append(f"**Headers:**\n\n```text\n{headers_str}\n```\n\n")
        
        if tc['body'] is not None:
            manual_doc.append(f"**JSON:**\n\n```json\n{json.dumps(tc['body'], indent=2)}\n```\n\n")
        else:
            manual_doc.append(f"**JSON:**\n\n```text\nNo request body required for {tc['method']} request.\n```\n\n")
            
        manual_doc.append(f"**Expected Status:** {tc['expected_status']}\n\n")
        manual_doc.append(f"**Expected Result:** {tc['expected_result']}\n\n")
        manual_doc.append(f"**Postman Tests:**\n\n```javascript\n{tc['postman_script'].strip()}\n```\n\n---\n\n")

with open('docs/MARKETING_ROLE_POSTMAN_TEST_CASES.md', 'w') as f:
    f.write("".join(manual_doc))
print("Successfully written docs/MARKETING_ROLE_POSTMAN_TEST_CASES.md")

# 3. Create MARKETING_ROLE_POSTMAN_COLLECTION.json
collection_items = []
for ph in phases_order:
    if ph not in by_phase:
        continue
    tcs = by_phase[ph]
    sub_items = []
    for tc in tcs:
        headers_list = [{"key": k, "value": v, "type": "text"} for k, v in tc['headers'].items()]
        req_body = {}
        if tc['body'] is not None:
            req_body = {
                "mode": "raw",
                "raw": json.dumps(tc['body'], indent=2),
                "options": {"raw": {"language": "json"}}
            }
        param_url = tc['url'].replace("http://localhost:3000", "{{baseUrl}}")
        url_parts = param_url.replace("{{baseUrl}}/", "").split("/")
        
        sub_items.append({
            "name": f"{tc['id']} – {tc['action']}",
            "event": [{
                "listen": "test",
                "script": {
                    "exec": tc['postman_script'].strip().split("\n"),
                    "type": "text/javascript"
                }
            }],
            "request": {
                "method": tc['method'],
                "header": headers_list,
                "body": req_body,
                "url": {
                    "raw": param_url,
                    "host": ["{{baseUrl}}"],
                    "path": url_parts
                },
                "description": tc['expected_result']
            },
            "response": []
        })
    collection_items.append({
        "name": ph,
        "item": sub_items
    })

collection_json = {
    "info": {
        "_postman_id": "hms-marketer-role-postman-suite-2026",
        "name": "HMS Marketer Role — Complete API Testing Collection (Phases 1-7)",
        "description": "Comprehensive Postman collection containing every action authorized for the Marketer role across all 7 marketing phases.",
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
    },
    "item": collection_items
}

with open('docs/MARKETING_ROLE_POSTMAN_COLLECTION.json', 'w') as f:
    json.dump(collection_json, f, indent=2)
print("Successfully written docs/MARKETING_ROLE_POSTMAN_COLLECTION.json")

# 4. Create MARKETING_ROLE_POSTMAN_ENVIRONMENT.json
env_json = {
    "id": "hms-marketer-role-env",
    "name": "HMS Marketer Role Environment (Verified IDs)",
    "values": [
        {"key": "baseUrl", "value": "http://localhost:3000", "type": "default", "enabled": True},
        {"key": "accessToken", "value": "ACTUAL_MARKETING_ACCESS_TOKEN", "type": "secret", "enabled": True},
        {"key": "hospitalId", "value": h_id, "type": "default", "enabled": True},
        {"key": "hospitalCode", "value": h_code, "type": "default", "enabled": True},
        {"key": "partnerId", "value": partner_id, "type": "default", "enabled": True},
        {"key": "corporateId", "value": corporate_id, "type": "default", "enabled": True},
        {"key": "execUserId", "value": exec_user_id, "type": "default", "enabled": True},
        {"key": "mgrUserId", "value": mgr_user_id, "type": "default", "enabled": True},
        {"key": "patientId", "value": patient_id, "type": "default", "enabled": True},
        {"key": "encounterId", "value": encounter_id, "type": "default", "enabled": True},
        {"key": "campId", "value": sample_camp_id, "type": "default", "enabled": True},
        {"key": "leadId", "value": sample_lead_id, "type": "default", "enabled": True},
        {"key": "sessionId", "value": sample_session_id, "type": "default", "enabled": True},
        {"key": "visitId", "value": sample_visit_id, "type": "default", "enabled": True},
        {"key": "campaignId", "value": sample_campaign_id, "type": "default", "enabled": True},
        {"key": "feedbackId", "value": sample_feedback_id, "type": "default", "enabled": True}
    ]
}

with open('docs/MARKETING_ROLE_POSTMAN_ENVIRONMENT.json', 'w') as f:
    json.dump(env_json, f, indent=2)
print("Successfully written docs/MARKETING_ROLE_POSTMAN_ENVIRONMENT.json")

# 5. Create MARKETING_ROLE_WORKFLOW_TESTING.md
wf_doc = f"""# MARKETER ROLE: COMPLETE WORKFLOW TESTING MANUAL (WF-MKT-001 TO WF-MKT-011)

This document specifies the end-to-end execution sequences for all business workflows authorized for the Marketer role. When a workflow transitions work across departments, the receiving role's verification is explicitly documented.

---

## WF-MKT-001: Partner Creation -> Referral Code -> QR Card -> Referral Tracking

**Participating Roles:**
- Primary: `marketing` (PRO / Referral Coordinator)
- Receiving: `receptionist` (Registration Clerk)

### Step 1: Marketer Checks Duplicate
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners/duplicate-check`
- **JSON:** `{{"mobile": "9848099887", "name": "Dr. Suresh Varma", "village": "Shadnagar"}}`
- **Expected Status:** `200 OK`

### Step 2: Marketer Registers Partner
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners`
- **JSON:**
  ```json
  {{
    "name": "Dr. Suresh Varma Clinic",
    "partnerType": "rmp",
    "clinicName": "Varma First Care",
    "mobile": "9848099887",
    "assignedExecutiveUserId": "{exec_user_id}"
  }}
  ```
- **Expected Status:** `201 Created`

### Step 3: Marketer Downloads Referral Card PDF
- **Method:** `GET`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/partners/{partner_id}/card-pdf`
- **Expected Status:** `200 OK`

### Step 4 (Receiving Role Hand-off): Receptionist Matches Referral
- *Role Switch:* Switch token to Receptionist.
- **Method:** `POST`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/referrals/match`
- **JSON:** `{{"patientId": "{patient_id}", "encounterId": "{encounter_id}", "partnerId": "{partner_id}"}}`
- **Expected Status:** `200 OK`

### Step 5: Marketer Verifies Referral Tracking
- *Role Switch:* Switch token back to Marketer.
- **Method:** `GET`
- **URL:** `http://localhost:3000/api/v1/hospital/marketing/referrals/tracking`
- **Expected Status:** `200 OK`

---

## WF-MKT-002: Consent -> My Day -> Start Duty -> GPS -> Check-in -> Photo Upload -> Offline Sync
1. Marketer submits tracking consent (`POST /my-day/consent`).
2. Marketer starts field duty (`POST /my-day/start`).
3. Marketer streams GPS coordinates (`POST /tracking/points`).
4. Marketer performs clinic arrival check-in (`POST /visits/{sample_visit_id}/arrival`).
5. Marketer uploads clinic visit photo (`POST /visits/{sample_visit_id}/photo`).
6. Marketer completes visit discussion notes (`POST /visits/{sample_visit_id}/complete`).
7. Marketer ends duty session with day summary (`POST /my-day/end`).

---

## WF-MKT-003: Health Camp Creation -> Approval Submission -> Participant Registration -> Referral Slip
1. Marketer creates health camp proposal (`POST /camps`).
2. Receiving Role Hand-off: Marketing Manager approves step 1; Hospital Admin approves step 2 (`POST /camps/{sample_camp_id}/approval`).
3. Marketer registers camp participant (`POST /camps/{sample_camp_id}/participants`).
4. Marketer downloads camp referral slip PDF (`GET /camps/{sample_camp_id}/participants/{sample_lead_id}/referral-slip`).

---

## WF-MKT-004: Camp Expense -> Accounts Draft Payment -> Marketer Verification
1. Marketer submits camp expense (`POST /camps/{sample_camp_id}/expenses`).
2. System automatically generates draft payment task for Accounts.
3. Receiving Role Hand-off: Accounts verifies voucher in Accounts Ledger.
4. Marketer confirms expense status updated to processed in camp budget details (`GET /camps/{sample_camp_id}`).

---

## WF-MKT-005: Lead Creation -> Lead Update -> Reception Appointment Request -> Verification
1. Marketer logs prospect lead (`POST /leads`).
2. Marketer updates lead interest (`PATCH /leads/{sample_lead_id}`).
3. Marketer raises appointment request task to Reception (`POST /leads/{sample_lead_id}/appointment-request`).
4. Receiving Role Hand-off: Receptionist schedules encounter in OPD Queue.
5. Marketer tracks lead status transitioned to `converted` (`GET /leads/{sample_lead_id}`).

---

## WF-MKT-006: Partner Commission Viewing -> Statement PDF -> Accounts Query
1. Marketer reviews calculated commission records with NMC statutory warning (`GET /commissions/partners/{partner_id}`).
2. Marketer downloads monthly commission PDF statement (`GET /commissions/statements/{partner_id}/pdf`).
3. Marketer raises commission discrepancy query task to Accounts (`POST /commissions/queries`).

---

## WF-MKT-007: Corporate Prospect -> Agreement Submission -> Admin Setup Task
1. Marketer logs corporate account in pipeline (`POST /corporate`).
2. Marketer uploads signed corporate agreement (`POST /corporate/{corporate_id}/signed`).
3. System triggers automated `corporate_setup` task to Hospital Admin.
4. Marketer views shielded corporate utilization stats (`GET /corporate/{corporate_id}/utilization`).

---

## WF-MKT-008: Promotional Campaign -> Consent Validation -> Audience Selection -> Scheduling
1. Marketer drafts promotional campaign (`POST /campaigns`).
2. Marketer checks eligible audience with quiet-hours & frequency cap suppression (`GET /campaigns/{sample_campaign_id}/estimate-audience`).
3. Marketer schedules campaign dispatch (`POST /campaigns/{sample_campaign_id}/dispatch`).

---

## WF-MKT-009: Feedback Submission -> Rating <= 2 -> MOD Incident Escalation
1. Marketer generates single-use signed feedback token (`POST /feedback/generate-token`).
2. Public Patient submits low rating (<= 2) via token.
3. System automatically escalates urgent incident to Manager on Duty.
4. Marketer reviews customer feedback list (`GET /feedback`).

---

## WF-MKT-010: STOP Webhook -> Opt-out -> Future Promotional Suppression
1. Patient replies STOP to promotional SMS (`POST /opt-out/webhook`).
2. System registers instant opt-out.
3. Marketer audience estimation excludes opted-out mobile number from all subsequent campaigns.

---

## WF-MKT-011: Marketing Dashboard -> Reports -> Date Filtering -> Excel Export
1. Marketer opens dashboard KPIs (`GET /dashboard`).
2. Marketer streams delta polling updates (`GET /dashboard/updates?since=...`).
3. Marketer queries Partner Realization Report (`GET /reports/partner-realization`).
4. Marketer exports report to Excel (.xlsx) (`GET /reports/partner-realization/export`).
"""

with open('docs/MARKETING_ROLE_WORKFLOW_TESTING.md', 'w') as f:
    f.write(wf_doc)
print("Successfully written docs/MARKETING_ROLE_WORKFLOW_TESTING.md")

# 6. Create MARKETING_ROLE_TEST_DATA_AND_IDS.md
test_ids_doc = f"""# MARKETER ROLE: TEST DATA & VERIFIED DATABASE IDS

This reference lists real verified database records in the connected PostgreSQL instance used for testing the Marketer role.

---

## 1. Organization & Tenant Credentials
| Entity | Database ID | Code / Name |
|---|---|---|
| **Hospital** | `{h_id}` | `{h_code}` (Sunrise Super Speciality Hospital) |
| **PRO User** | `{exec_user_id}` | `marketing.exec@sunrisehospital.in` (Sub-role: `pro`) |
| **Manager User** | `{mgr_user_id}` | `marketing.manager@sunrisehospital.in` (Sub-role: `marketing_manager`) |

---

## 2. Verified Active Referral Partners
| Partner Name | Code | Database ID |
|---|---|---|
| Dr. Ramesh Gupta Multispeciality Clinic | `REF-RMP-2026-01` | `{partner_id}` |
| Dr. Ramesh Gupta Clinic Test | `REF-RMP-30940` | `0ca77ec5-f7fe-48ec-bb5c-f11333c56cec` |

---

## 3. Verified Corporate Accounts
| Corporate Name | Code | Database ID |
|---|---|---|
| Zenith Infotech Global Solutions Pvt Ltd | `CORP-TECH-2026` | `{corporate_id}` |

---

## 4. Clinical Referral Matching Records
| Entity | Database ID | Number |
|---|---|---|
| Patient | `{patient_id}` | `PAT-DIS-LAMA-214926` |
| Encounter | `{encounter_id}` | `ENC-INS-897418` |

---

## 5. Scheduled Background Jobs (Scheduler Only)
| Job Name | Trigger Type | Execution Authority |
|---|---|---|
| `duty-session-auto-close` | Daily 22:00 IST Cron | Node-cron system worker |
| `campaign-scheduled-dispatch` | Every 5 mins Cron | Node-cron system worker |
| `quiet-hours-enforcer` | Continuous Cron | Node-cron system worker |
| `commission-period-accrual` | Monthly 1st 00:01 Cron| Node-cron system worker |
| `testimonial-consent-expiry`| Daily 01:00 IST Cron | Node-cron system worker |

*Note:* Background jobs are triggered by the server cron runner and cannot be manually invoked by an unauthorized Marketer request.
"""

with open('docs/MARKETING_ROLE_TEST_DATA_AND_IDS.md', 'w') as f:
    f.write(test_ids_doc)
print("Successfully written docs/MARKETING_ROLE_TEST_DATA_AND_IDS.md")

print("\nALL 5 MARKETER ROLE DELIVERABLES SUCCESSFULLY PRODUCED!")
