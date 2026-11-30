# Complete Postman Collection Guide: Hospital Marketing & Partnerships Portal

<style>
/* CSS snippet for Markdown Previewers to float copy button on the left side of code blocks */
.copy-box, pre {
  position: relative !important;
}
.copy-button, pre button, .copy-code-button {
  left: 10px !important;
  right: auto !important;
  top: 8px !important;
  position: absolute !important;
}
</style>

> **Environment Setup:**  
> - `{{baseUrl}}`: `http://localhost:3000`  
> - `{{token}}`: Bearer JWT token returned by Action 1.1 or 1.2 (Marketing Staff / Manager Login)  
> - **Direct Concrete IDs**: Pre-filled into all URLs and payloads (no placeholders like `{{id}}` in URLs).  
> - **Format**: Every Title, URL, Headers, and JSON Body is provided in its own dedicated, easily copyable code block.

---

# Module 1: Authentication & User Profile

### 1.1 Title:
```text
Marketing Executive Login
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/auth/login
```

### Headers:
```http
Content-Type: application/json
```

### JSON Body:
```json
{
  "email": "marketing.exec@sunrisehospital.in",
  "password": "Password@123"
}
```

---

### 1.2 Title:
```text
Marketing Manager Login
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/auth/login
```

### Headers:
```http
Content-Type: application/json
```

### JSON Body:
```json
{
  "email": "marketing.manager@sunrisehospital.in",
  "password": "Password@123"
}
```

---

### 1.3 Title:
```text
Refresh Marketing User JWT Session
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/auth/refresh
```

### Headers:
```http
Content-Type: application/json
```

### JSON Body:
```json
{
  "refreshToken": "d0000000-0000-4000-8000-000000000001"
}
```

---

### 1.4 Title:
```text
Get Current Marketing Staff Profile
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/auth/me
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 1.5 Title:
```text
Update Marketing Staff Password
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/auth/change-password
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "currentPassword": "Password@123",
  "newPassword": "NewStrongPassword@2026"
}
```

---

### 1.6 Title:
```text
Logout Marketing Session
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/auth/logout
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

# Module 2: Referral Partners & Network Onboarding (RMPs, Clinics, Doctors)

### 2.1 Title:
```text
List All Registered Referral Partners
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties?partyType=referral_partner&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 2.2 Title:
```text
Search Active Referral Partners by Name or Code
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties?partyType=referral_partner&status=active&search=Gupta&page=1&limit=10
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 2.3 Title:
```text
Onboard New RMP Doctor / Clinic Referral Partner
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "partyType": "referral_partner",
  "code": "REF-RMP-2026-01",
  "name": "Dr. Ramesh Gupta Clinic",
  "gstin": null,
  "contact": {
    "contact_person": "Dr. Ramesh Gupta",
    "phone": "+919876543210",
    "email": "dr.gupta@cityclinic.in",
    "address": "Opposite Civil Hospital, Bus Stand Road",
    "city": "Hyderabad",
    "state": "Telangana",
    "pincode": "500001"
  },
  "attributes": {
    "qualification": "BAMS, General Physician",
    "registration_no": "TSMC/2014/9912",
    "specialty": "Family Medicine",
    "village": "Shadnagar",
    "commission_tier": "tier_1_gold",
    "bank_account": {
      "account_number": "918237461928",
      "ifsc_code": "SBIN0001234",
      "bank_name": "State Bank of India",
      "account_holder_name": "Ramesh Gupta"
    }
  }
}
```

---

### 2.4 Title:
```text
Get Referral Partner Profile by ID
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties/c0000000-0000-4000-8000-000000000921
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 2.5 Title:
```text
Update Referral Partner Contact & Commission Attributes
```

### Method:
`PATCH`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties/c0000000-0000-4000-8000-000000000921
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "name": "Dr. Ramesh Gupta Multispeciality Clinic",
  "contact": {
    "contact_person": "Dr. Ramesh Gupta",
    "phone": "+919876543211",
    "email": "contact@guptaclinic.in",
    "address": "Plot 42, New Commercial Complex",
    "city": "Hyderabad",
    "state": "Telangana",
    "pincode": "500001"
  },
  "attributes": {
    "qualification": "BAMS, MD",
    "registration_no": "TSMC/2014/9912",
    "specialty": "Family Medicine & Diabetology",
    "village": "Shadnagar",
    "commission_tier": "tier_1_platinum"
  },
  "status": "active"
}
```

---

### 2.6 Title:
```text
Deactivate Referral Partner
```

### Method:
`PATCH`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties/c0000000-0000-4000-8000-000000000921
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "status": "inactive"
}
```

---

### 2.7 Title:
```text
Reactivate Referral Partner
```

### Method:
`PATCH`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties/c0000000-0000-4000-8000-000000000921
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "status": "active"
}
```

---

# Module 3: Corporate Tie-ups & Institutional Alliances

### 3.1 Title:
```text
List Corporate Client Empanelments
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties?partyType=corporate&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 3.2 Title:
```text
Register New Corporate Tie-up Partner
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "partyType": "corporate",
  "code": "CORP-TECH-2026",
  "name": "Zenith Infotech Private Limited",
  "gstin": "36AABCZ1234A1Z5",
  "contact": {
    "contact_person": "Vikram Seth, Head of People Operations",
    "phone": "+919811223344",
    "email": "wellness@zenithinfo.com",
    "address": "Cyber Heights Tower B, HITEC City",
    "city": "Hyderabad",
    "state": "Telangana",
    "pincode": "500081"
  },
  "attributes": {
    "employee_strength": 1200,
    "annual_health_checkup_agreement": true,
    "opd_discount_percentage": 15,
    "ipd_tariff_concession": 10,
    "mou_effective_date": "2026-01-01",
    "mou_expiry_date": "2027-12-31",
    "payment_terms_days": 30
  }
}
```

---

### 3.3 Title:
```text
Get Corporate Client Agreement Details
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties/c0000000-0000-4000-8000-000000000922
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 3.4 Title:
```text
Update Corporate Credit & Agreement Terms
```

### Method:
`PATCH`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties/c0000000-0000-4000-8000-000000000922
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "name": "Zenith Infotech Global Solutions Pvt Ltd",
  "attributes": {
    "employee_strength": 1500,
    "annual_health_checkup_agreement": true,
    "opd_discount_percentage": 20,
    "ipd_tariff_concession": 12,
    "mou_expiry_date": "2028-12-31",
    "payment_terms_days": 45
  }
}
```

---

### 3.5 Title:
```text
List Health Scheme & NGO Partners
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties?partyType=scheme&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 3.6 Title:
```text
Register Community Welfare Health Scheme
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/parties
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "partyType": "scheme",
  "code": "SCHEME-RURAL-2026",
  "name": "Gramin Arogya Seva Foundation",
  "gstin": null,
  "contact": {
    "contact_person": "P. Ramachandra Rao",
    "phone": "+919948001122",
    "email": "contact@graminarogya.org",
    "address": "Zilla Parishad Road",
    "city": "Mahabubnagar",
    "state": "Telangana",
    "pincode": "509001"
  },
  "attributes": {
    "scheme_coverage": "Rural Maternal & Child Screening",
    "free_opd_consultations": true,
    "subsidized_lab_tests": true,
    "reimbursement_cycle": "monthly"
  }
}
```

---

# Module 4: Patient Referral Source Search & Attribution

### 4.1 Title:
```text
Search Referral Partner Sources for Registration Attribution
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reception/referral-sources?type=partner&search=Gupta
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 4.2 Title:
```text
Search Doctor Referral Sources
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reception/referral-sources?type=doctor&search=Dr
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 4.3 Title:
```text
Search Existing Patient Referral Sources (Word of Mouth)
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reception/referral-sources?type=patient&search=9876543210
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 4.4 Title:
```text
Search Hospital Staff & Employee Referral Sources
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reception/referral-sources?type=employee&search=Nurse
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

# Module 5: Marketing Campaigns & Coupon Management

### 5.1 Title:
```text
List Active Promotional & Health Camp Campaigns
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/coupons/campaigns
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 5.2 Title:
```text
Create New Medical Camp Marketing Campaign
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/coupons/campaigns
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "campaignName": "Rural Cardiac & Diabetic Health Camp 2026",
  "description": "Free ECG, Blood Sugar Screening, and 50% discount on Doctor Consultation",
  "discountType": "percentage",
  "discountValue": 50,
  "maxDiscountAmount": 1500,
  "validFrom": "2026-11-01T00:00:00.000Z",
  "validTo": "2026-12-31T23:59:59.000Z",
  "usesAllowed": 500,
  "isSingleUsePerPatient": true,
  "serviceCategories": [
    "consultation",
    "opd_service",
    "health_package"
  ],
  "minBillAmount": 200
}
```

---

### 5.3 Title:
```text
Issue Targeted Marketing Coupon Voucher
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/coupons
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "code": "CARDIAC50",
  "campaignName": "Rural Cardiac & Diabetic Health Camp 2026",
  "couponType": "discount",
  "discountType": "percentage",
  "discountValue": 50,
  "maxDiscountAmount": 1000,
  "validFrom": "2026-11-01T00:00:00.000Z",
  "validTo": "2026-12-31T23:59:59.000Z",
  "usesAllowed": 200,
  "issueReason": "Health Camp Distribution in Shadnagar Gram Panchayat",
  "assignedPatientId": null
}
```

---

### 5.4 Title:
```text
Issue Patient Referral Twin Coupons (Referrer & Referred)
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/coupons/referral
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "referringPatientId": "c0000000-0000-4000-8000-000000000501",
  "referredPatientId": "c0000000-0000-4000-8000-000000000502",
  "discountValue": 250,
  "validDays": 60
}
```

---

### 5.5 Title:
```text
List All Generated Coupons with Filter
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/coupons?status=active&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 5.6 Title:
```text
Get Specific Coupon Details by ID
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/coupons/c0000000-0000-4000-8000-000000000651
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 5.7 Title:
```text
Validate Coupon Code Pre-Redemption Preview
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/coupons/validate?code=CARDIAC50
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 5.8 Title:
```text
Void / Invalidate Coupon Voucher
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/coupons/c0000000-0000-4000-8000-000000000651/void
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "voidReason": "Promotional campaign discontinued due to budget capping"
}
```

---

### 5.9 Title:
```text
Counter Validate Coupon for Billing Checkout
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reception/coupons/validate
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "code": "CARDIAC50",
  "patientId": "c0000000-0000-4000-8000-000000000501",
  "billAmount": 1500
}
```

---

# Module 6: Referral Commission Rules & Pricing Catalogs

### 6.1 Title:
```text
List Active Referral Commission Rules
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/pricing/rules?ruleType=referral_commission
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 6.2 Title:
```text
Create Referral Commission Structure for RMP Partners
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/pricing/rules
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "ruleType": "referral_commission",
  "name": "Standard RMP Inpatient Admission Commission",
  "description": "10% commission on non-pharmacy inpatient bills referred by empanelled RMP doctors",
  "conditions": {
    "party_type": "referral_partner",
    "encounter_type": "inpatient",
    "min_bill_amount": 5000
  },
  "actions": {
    "commission_type": "percentage",
    "commission_rate": 10,
    "max_commission_cap": 7500,
    "payable_after_discharge": true
  },
  "priority": 1,
  "status": "active"
}
```

---

### 6.3 Title:
```text
List Marketing Attribution Channel Rules
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/pricing/rules?ruleType=attribution
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 6.4 Title:
```text
Create Digital Campaign Channel Attribution Rule
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/pricing/rules
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "ruleType": "attribution",
  "name": "Digital Ad Campaign Attribution Matrix",
  "description": "Maps inbound social media and search leads to Cardiology and General Surgery",
  "conditions": {
    "source_channel": "digital_campaign",
    "campaign_code": "CAMP_CARDIAC_2026"
  },
  "actions": {
    "department_attribution": "Cardiology",
    "campaign_roi_tracking": true
  },
  "priority": 2,
  "status": "active"
}
```

---

### 6.5 Title:
```text
Browse Hospital Master Tariff Price List
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/pricing/tariffs?page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 6.6 Title:
```text
Get Specific Price Item Details by ID
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/pricing/c0000000-0000-4000-8000-000000000881
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 6.7 Title:
```text
Export Comprehensive Price Catalog Spreadsheet
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/pricing/export
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

# Module 7: Doctor Targets & Marketing Performance Quotas

### 7.1 Title:
```text
List All Doctor Revenue & Patient Targets for Period
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/targets/doctors?periodMonth=2026-11
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 7.2 Title:
```text
Set Monthly Performance Targets for Consultant Doctor
```

### Method:
`PUT`

### URL:
```text
{{baseUrl}}/api/v1/hospital/targets/c0000000-0000-4000-8000-000000000201/2026-11
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "opdPatients": 350,
  "ipdAdmissions": 30,
  "surgeries": 12,
  "revenue": 1800000
}
```

---

### 7.3 Title:
```text
Create Next Month Doctor Target via POST Endpoint
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/targets/doctors
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "doctorId": "c0000000-0000-4000-8000-000000000201",
  "periodMonth": "2026-12",
  "opdPatients": 400,
  "ipdAdmissions": 35,
  "surgeries": 15,
  "revenue": 2200000
}
```

---

### 7.4 Title:
```text
Get Doctor Target Realisation & Actual Progress
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/targets/c0000000-0000-4000-8000-000000000201/2026-11/progress
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 7.5 Title:
```text
Get Historical Target Achievement for Doctor
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/targets/doctors/c0000000-0000-4000-8000-000000000201
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

# Module 8: Employee Referral Tracking

### 8.1 Title:
```text
Get Employee Inbound Referral Conversion History
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/hr/employees/c0000000-0000-4000-8000-000000000701/referrals?from=2026-01-01&to=2026-12-31
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

# Module 9: Delegated Financial Approvals (Commissions & Marketing Discounts)

### 9.1 Title:
```text
List Pending Financial Approvals (Referral Commissions & Discounts)
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/approvals?status=pending&page=1&limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 9.2 Title:
```text
Get Approval Request Detail by ID
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/approvals/c0000000-0000-4000-8000-000000000a01
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 9.3 Title:
```text
Approve Referral Commission Payout Request
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/approvals/c0000000-0000-4000-8000-000000000a01/approve
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "notes": "Verified against patient discharge and settled IPD invoice. Approved for referral disbursement."
}
```

---

### 9.4 Title:
```text
Reject Ineligible Referral Commission / Discount Request
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/approvals/c0000000-0000-4000-8000-000000000a02/reject
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Patient bill cancelled and refunded; referral commission not applicable."
}
```

---

# Module 10: Field Marketing Live Tracking & Duty Configuration

### 10.1 Title:
```text
View Field Executive Live Tracking Hospital Settings
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/settings/live_tracking
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 10.2 Title:
```text
Update Field Executive Live Duty Tracking Policy
```

### Method:
`PUT`

### URL:
```text
{{baseUrl}}/api/v1/hospital/settings/live_tracking
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "only_during_duty": true,
  "update_interval_minutes": 2,
  "history_days": 90,
  "consent_required": true
}
```

---

### 10.3 Title:
```text
Reset Live Tracking Policy to Factory Defaults
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/settings/live_tracking/reset
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

# Module 11: Marketing Analytics, Footfall & Performance Reports

### 11.1 Title:
```text
Fetch Marketing Executive Performance Summary Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reports/marketing
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 11.2 Title:
```text
Export Marketing Performance Report to Excel
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reports/marketing/export
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 11.3 Title:
```text
Download Printable Marketing Summary PDF Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reports/marketing/print
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 11.4 Title:
```text
Fetch Promotional Coupon & Campaign Performance Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reports/coupons
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 11.5 Title:
```text
Fetch OPD Footfall & Registration Source Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reports/opd
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 11.6 Title:
```text
Fetch Revenue & Service Channel Attribution Breakdown Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reports/revenue
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 11.7 Title:
```text
Schedule Automated Email Delivery of Marketing Reports
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reports/schedules
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reportType": "marketing",
  "frequency": "weekly",
  "recipients": [
    "marketing.head@sunrisehospital.in",
    "director@sunrisehospital.in"
  ],
  "format": "excel",
  "time": "08:00"
}
```

---

### 11.8 Title:
```text
List Scheduled Automated Marketing Report Jobs
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/reports/schedules
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

# Module 12: Notifications & Marketing Operational Alerts

### 12.1 Title:
```text
List In-App Marketing Notifications
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/notifications?limit=20
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 12.2 Title:
```text
Mark Marketing Alert as Read
```

### Method:
`PATCH`

### URL:
```text
{{baseUrl}}/api/v1/hospital/notifications/c0000000-0000-4000-8000-000000000f01/read
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```

---

### 12.3 Title:
```text
Mark All In-App Marketing Notifications as Read
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/notifications/mark-all-read
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{}
```
