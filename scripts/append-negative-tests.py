import json

with open('marketing_verified_test_data.json', 'r') as f:
    db = json.load(f)

h_id = db['hospital']['id']
h_code = db['hospital']['code']
partner_id = db['partners'][0]['id'] if db['partners'] else "c0000000-0000-4000-8000-000000000921"
corporate_id = db['corporates'][0]['id'] if db['corporates'] else "c0000000-0000-4000-8000-000000000922"
patient_id = db['patients'][0]['id']
encounter_id = db['encounters'][0]['id']

negative_tests = [
    {
        "id": "NEG-001",
        "title": "Missing Authentication Token on Partner List",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners",
        "headers": {
            "Content-Type": "application/json",
            "Accept": "application/json"
        },
        "body": None,
        "expected_status": 401,
        "expected_response": {
            "success": False,
            "error": "Unauthorized",
            "message": "Authentication token missing"
        },
        "description": "Verifies that accessing marketing protected endpoints without a Bearer token returns 401 Unauthorized."
    },
    {
        "id": "NEG-002",
        "title": "Invalid / Tampered JWT Bearer Token",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/dashboard",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.tampered.token",
            "Accept": "application/json"
        },
        "body": None,
        "expected_status": 401,
        "expected_response": {
            "success": False,
            "error": "Unauthorized",
            "message": "Invalid token signature"
        },
        "description": "Verifies that supplying a malformed or forged JWT Bearer token is rejected with 401."
    },
    {
        "id": "NEG-003",
        "title": "Unauthorized Role (Doctor attempting Marketing Manager Approval)",
        "method": "POST",
        "url": f"http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{doctorAccessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "approvalStep": "manager",
            "decision": "approved"
        },
        "expected_status": 403,
        "expected_response": {
            "success": False,
            "error": "Forbidden",
            "message": "Access denied for role: doctor"
        },
        "description": "Verifies that non-marketing roles are prevented from performing marketing operations."
    },
    {
        "id": "NEG-004",
        "title": "Missing Required Fields on Partner Creation",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "partnerType": "rmp"
        },
        "expected_status": 400,
        "expected_response": {
            "success": False,
            "error": "Validation Error",
            "details": ["name is required", "mobile is required"]
        },
        "description": "Validates Zod request schema rejects payloads missing mandatory partner fields."
    },
    {
        "id": "NEG-005",
        "title": "Non-existent Partner UUID Lookup",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners/00000000-0000-0000-0000-000000000000",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": None,
        "expected_status": 404,
        "expected_response": {
            "success": False,
            "error": "Not Found",
            "message": "Referral partner record not found"
        },
        "description": "Verifies querying an unmapped UUID returns a standard 404 error response."
    },
    {
        "id": "NEG-006",
        "title": "Duplicate Partner Registration (Duplicate Mobile)",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "name": "Duplicate Clinic Entry",
            "partnerType": "rmp",
            "mobile": "9848012345",
            "village": "Kothapalli"
        },
        "expected_status": 409,
        "expected_response": {
            "success": False,
            "error": "Conflict",
            "message": "Partner with this mobile number already exists in hospital"
        },
        "description": "Verifies tenant-level duplicate mobile phone prevention for referral partners."
    },
    {
        "id": "NEG-007",
        "title": "Invalid Camp Status Transition (Approving Already Closed Camp)",
        "method": "POST",
        "url": f"http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "approvalStep": "manager",
            "decision": "approved"
        },
        "expected_status": 400,
        "expected_response": {
            "success": False,
            "error": "Bad Request",
            "message": "Invalid state transition from closed to approved"
        },
        "description": "Ensures camp lifecycle state machine enforces valid sequential transitions."
    },
    {
        "id": "NEG-008",
        "title": "Invalid File Format for Participant Bulk Upload",
        "method": "POST",
        "url": f"http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/upload-participants",
        "headers": {
            "Content-Type": "multipart/form-data",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "file": "malicious_script.sh (text/plain)"
        },
        "expected_status": 400,
        "expected_response": {
            "success": False,
            "error": "Bad Request",
            "message": "Only Excel spreadsheet (.xlsx, .xls) files are supported"
        },
        "description": "Validates file mime-type and extension inspection on multipart participant imports."
    },
    {
        "id": "NEG-009",
        "title": "Oversized File Upload Rejection (> 10MB)",
        "method": "POST",
        "url": f"http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/photo",
        "headers": {
            "Content-Type": "multipart/form-data",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "file": "huge_photo_15MB.jpg"
        },
        "expected_status": 413,
        "expected_response": {
            "success": False,
            "error": "Payload Too Large",
            "message": "File exceeds maximum upload size of 10MB"
        },
        "description": "Ensures Multer size guard prevents denial-of-service through oversized files."
    },
    {
        "id": "NEG-010",
        "title": "Starting Field Duty Session with Expired / Missing Tracking Consent",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/my-day/start",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "startLat": 17.4385,
            "startLng": 78.3987
        },
        "expected_status": 403,
        "expected_response": {
            "success": False,
            "error": "Consent Required",
            "message": "Active geolocation tracking consent is mandatory before starting duty session"
        },
        "description": "Enforces DPDP statutory compliance requiring explicit active consent before tracking."
    },
    {
        "id": "NEG-011",
        "title": "Starting Duty Session After Explicit Consent Revocation",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/my-day/start",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "startLat": 17.4385,
            "startLng": 78.3987
        },
        "expected_status": 403,
        "expected_response": {
            "success": False,
            "error": "Consent Revoked",
            "message": "User has revoked geolocation consent"
        },
        "description": "Verifies consent revocation immediately blocks subsequent tracking activation."
    },
    {
        "id": "NEG-012",
        "title": "Invalid GPS Inaccuracy (> 100 meters)",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/tracking/points",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "points": [
                {
                    "lat": 17.4385,
                    "lng": 78.3987,
                    "accuracyMeters": 250.0,
                    "speedKmh": 20.0,
                    "recordedAt": "2026-11-28T10:15:00.000Z"
                }
            ]
        },
        "expected_status": 422,
        "expected_response": {
            "success": False,
            "error": "Unprocessable Entity",
            "message": "GPS breadcrumb rejected: accuracy exceeds 100m threshold"
        },
        "description": "Verifies low-accuracy location points are discarded to prevent faulty distance calculation."
    },
    {
        "id": "NEG-013",
        "title": "Impossible Speed Filter (> 120 km/h teleportation check)",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/tracking/points",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "points": [
                {
                    "lat": 17.4385,
                    "lng": 78.3987,
                    "accuracyMeters": 10.0,
                    "speedKmh": 185.0,
                    "recordedAt": "2026-11-28T10:15:00.000Z"
                }
            ]
        },
        "expected_status": 422,
        "expected_response": {
            "success": False,
            "error": "Unprocessable Entity",
            "message": "GPS point rejected: velocity 185 km/h exceeds maximum permissible road speed of 120 km/h"
        },
        "description": "Guards against GPS spoofing and teleportation anomalies."
    },
    {
        "id": "NEG-014",
        "title": "Expired Single-Use Feedback Token",
        "method": "GET",
        "url": f"http://localhost:3000/api/v1/public/hospital/{h_code}/feedback/eyJhbGciOiJIUzI1NiJ9.expired_token_mock.sig",
        "headers": {
            "Content-Type": "application/json",
            "Accept": "application/json"
        },
        "body": None,
        "expected_status": 410,
        "expected_response": {
            "success": False,
            "error": "Gone",
            "message": "Feedback token has expired"
        },
        "description": "Verifies that public feedback links past their validity window return 410 Gone."
    },
    {
        "id": "NEG-015",
        "title": "Reused Single-Use Feedback Token",
        "method": "POST",
        "url": f"http://localhost:3000/api/v1/public/hospital/{h_code}/feedback/eyJhbGciOiJIUzI1NiJ9.already_used_token.sig",
        "headers": {
            "Content-Type": "application/json",
            "Accept": "application/json"
        },
        "body": {
            "ratings": {"cleanliness": 5, "doctor_care": 5},
            "comments": "Submitting a second time"
        },
        "expected_status": 409,
        "expected_response": {
            "success": False,
            "error": "Conflict",
            "message": "This feedback form has already been submitted"
        },
        "description": "Ensures feedback tokens are strictly single-use to prevent duplicate rating manipulation."
    },
    {
        "id": "NEG-016",
        "title": "Invalid Webhook Signature on STOP SMS Webhook",
        "method": "POST",
        "url": f"http://localhost:3000/api/v1/public/hospital/{h_code}/opt-out/webhook",
        "headers": {
            "Content-Type": "application/json",
            "X-Provider-Signature": "invalid_hmac_hash",
            "Accept": "application/json"
        },
        "body": {
            "from": "+919848012345",
            "text": "STOP"
        },
        "expected_status": 401,
        "expected_response": {
            "success": False,
            "error": "Unauthorized",
            "message": "Webhook cryptographic signature mismatch"
        },
        "description": "Verifies HMAC signature verification blocks spoofed opt-out requests from unauthorized sources."
    },
    {
        "id": "NEG-017",
        "title": "Campaign Dispatch Violating Frequency Cap (> 2 per month)",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/dispatch",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": {
            "overrideFrequencyCap": False
        },
        "expected_status": 429,
        "expected_response": {
            "success": False,
            "error": "Too Many Requests",
            "message": "Broadcast blocked: Target audience frequency cap of 2 messages / month exceeded"
        },
        "description": "Enforces user fatigue protection and frequency cap limits."
    },
    {
        "id": "NEG-018",
        "title": "Unauthorized Cross-Tenant Partner Access",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6",
        "headers": {
            "Content-Type": "application/json",
            "Authorization": "Bearer {{accessToken}}",
            "Accept": "application/json"
        },
        "body": None,
        "expected_status": 404,
        "expected_response": {
            "success": False,
            "error": "Not Found",
            "message": "Referral partner record not found in this hospital tenant"
        },
        "description": "Ensures multi-tenant row-level isolation guarantees one hospital cannot inspect another hospital's partner records."
    }
]

print(f"Compiled {len(negative_tests)} distinct negative test cases.")

# 1. Append to docs/MARKETING_POSTMAN_API_TESTING.md
neg_markdown = []
neg_markdown.append("\n# ====================================================================\n")
neg_markdown.append("# NEGATIVE TESTING SUITE (NEG-001 TO NEG-018)\n")
neg_markdown.append("# ====================================================================\n\n")

for nt in negative_tests:
    neg_markdown.append(f"### {nt['id']} – {nt['title']}\n\n")
    neg_markdown.append(f"**Method:** {nt['method']}\n\n")
    neg_markdown.append(f"**Title:**\n\n```text\n{nt['title']}\n```\n\n")
    neg_markdown.append(f"**URL:**\n\n```text\n{nt['url']}\n```\n\n")
    
    headers_str = "\n".join([f"{k}: {v}" for k, v in nt['headers'].items()])
    neg_markdown.append(f"**Headers:**\n\n```text\n{headers_str}\n```\n\n")
    
    if nt['body'] is not None:
        neg_markdown.append(f"**JSON:**\n\n```json\n{json.dumps(nt['body'], indent=2)}\n```\n\n")
    else:
        neg_markdown.append(f"**JSON:**\n\n```text\nNo request body required for {nt['method']} request.\n```\n\n")
        
    neg_markdown.append(f"**Expected Status:** {nt['expected_status']}\n\n")
    neg_markdown.append(f"**Expected Response:**\n\n```json\n{json.dumps(nt['expected_response'], indent=2)}\n```\n\n")
    
    test_script = f"""pm.test("Status code is {nt['expected_status']}", function () {{
    pm.expect(pm.response.code).to.equal({nt['expected_status']});
}});

pm.test("Error structure is returned", function () {{
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
}});
"""
    neg_markdown.append(f"**Postman Tests:**\n\n```javascript\n{test_script}```\n\n---\n\n")

with open('docs/MARKETING_POSTMAN_API_TESTING.md', 'r') as f:
    orig_manual = f.read()

# Update endpoint count in header
new_manual = orig_manual.replace("Total Documented Endpoints:** 56", "Total Documented Endpoints:** 74 (56 Functional + 18 Negative)")
new_manual += "".join(neg_markdown)

with open('docs/MARKETING_POSTMAN_API_TESTING.md', 'w') as f:
    f.write(new_manual)

print("Updated docs/MARKETING_POSTMAN_API_TESTING.md with all 18 negative test cases.")

# 2. Add Negative Test Folder to docs/MARKETING_POSTMAN_COLLECTION.json
with open('docs/MARKETING_POSTMAN_COLLECTION.json', 'r') as f:
    coll = json.load(f)

neg_items = []
for nt in negative_tests:
    headers_list = [{"key": k, "value": v, "type": "text"} for k, v in nt['headers'].items()]
    req_body = {}
    if nt['body'] is not None:
        req_body = {
            "mode": "raw",
            "raw": json.dumps(nt['body'], indent=2),
            "options": {"raw": {"language": "json"}}
        }
        
    test_script = f"""pm.test("Status code is {nt['expected_status']}", function () {{
    pm.expect(pm.response.code).to.equal({nt['expected_status']});
}});
"""
    param_url = nt['url'].replace("http://localhost:3000", "{{baseUrl}}")
    url_parts = param_url.replace("{{baseUrl}}/", "").split("/")
    
    neg_items.append({
        "name": f"{nt['id']} – {nt['title']}",
        "event": [{
            "listen": "test",
            "script": {
                "exec": test_script.strip().split("\n"),
                "type": "text/javascript"
            }
        }],
        "request": {
            "method": nt['method'],
            "header": headers_list,
            "body": req_body,
            "url": {
                "raw": param_url,
                "host": ["{{baseUrl}}"],
                "path": url_parts
            },
            "description": nt['description']
        },
        "response": []
    })

coll['item'].append({
    "name": "Negative Testing Suite (NEG-001 to NEG-018)",
    "item": neg_items
})

with open('docs/MARKETING_POSTMAN_COLLECTION.json', 'w') as f:
    json.dump(coll, f, indent=2)

print("Updated docs/MARKETING_POSTMAN_COLLECTION.json with Negative Testing Suite folder.")
