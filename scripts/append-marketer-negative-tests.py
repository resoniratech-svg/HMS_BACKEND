import json

with open('marketing_verified_test_data.json', 'r') as f:
    db = json.load(f)

h_id = db['hospital']['id']
h_code = db['hospital']['code']
partner_id = db['partners'][0]['id'] if db['partners'] else "c0000000-0000-4000-8000-000000000921"
corporate_id = db['corporates'][0]['id'] if db['corporates'] else "c0000000-0000-4000-8000-000000000922"

negative_tests = [
    {
        "id": "NEG-MKT-001",
        "action": "Missing Authentication Token on Partner List",
        "module": "Authentication",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners",
        "headers": {"Content-Type": "application/json", "Accept": "application/json"},
        "body": None,
        "expected_status": 401,
        "expected_result": "Rejects request with 401 UNAUTHENTICATED when Authorization Bearer token is omitted."
    },
    {
        "id": "NEG-MKT-002",
        "action": "Invalid / Tampered Bearer JWT",
        "module": "Authentication",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/dashboard",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.tampered.token"},
        "body": None,
        "expected_status": 401,
        "expected_result": "Rejects request with 401 when token signature verification fails."
    },
    {
        "id": "NEG-MKT-003",
        "action": "Expired JWT Token Rejection",
        "module": "Authentication",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{expiredAccessToken}}"},
        "body": None,
        "expected_status": 401,
        "expected_result": "Rejects request with 401 when access token exp claim has elapsed."
    },
    {
        "id": "NEG-MKT-004",
        "action": "Wrong Role (Doctor attempting Marketing Manager Approval)",
        "module": "Access Control",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{doctorAccessToken}}"},
        "body": {"approvalStep": "manager", "decision": "approved"},
        "expected_status": 403,
        "expected_result": "Rejects with 403 FORBIDDEN when non-marketing role accesses marketing route."
    },
    {
        "id": "NEG-MKT-005",
        "action": "Missing Required Fields on Partner Creation",
        "module": "Partner Management",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"partnerType": "rmp"},
        "expected_status": 400,
        "expected_result": "Zod schema validation rejects payload missing mandatory 'name' and 'mobile'."
    },
    {
        "id": "NEG-MKT-006",
        "action": "Invalid Mobile Number Format",
        "module": "Partner Management",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"name": "Invalid Mobile Clinic", "partnerType": "rmp", "mobile": "12345"},
        "expected_status": 400,
        "expected_result": "Rejects mobile number that fails 10-digit Indian mobile regex check."
    },
    {
        "id": "NEG-MKT-007",
        "action": "Invalid Record ID Lookup",
        "module": "Partner Management",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners/00000000-0000-0000-0000-000000000000",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": None,
        "expected_status": 404,
        "expected_result": "Returns 404 NOT_FOUND for non-existent partner UUID."
    },
    {
        "id": "NEG-MKT-008",
        "action": "Duplicate Partner Registration Check",
        "module": "Partner Management",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"name": "Duplicate Clinic Entry", "partnerType": "rmp", "mobile": "9848012345", "village": "Kothapalli"},
        "expected_status": 409,
        "expected_result": "Returns 409 CONFLICT due to duplicate partner mobile number constraint."
    },
    {
        "id": "NEG-MKT-009",
        "action": "Unauthorized Cross-Tenant Partner Access",
        "module": "Tenant Isolation",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/partners/0add58bb-8e09-4373-9f0b-66ad5e34e9e6",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": None,
        "expected_status": 404,
        "expected_result": "Tenant row-level isolation guarantees partner from another hospital cannot be retrieved."
    },
    {
        "id": "NEG-MKT-010",
        "action": "Starting Field Duty Session Without Geolocation Consent",
        "module": "Field Duty",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/my-day/start",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"startLat": 17.4385, "startLng": 78.3987},
        "expected_status": 403,
        "expected_result": "Returns 403 CONSENT_REQUIRED when field executive has not granted active tracking consent."
    },
    {
        "id": "NEG-MKT-011",
        "action": "Starting Duty Session After Explicit Consent Revocation",
        "module": "Field Duty",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/my-day/start",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"startLat": 17.4385, "startLng": 78.3987},
        "expected_status": 403,
        "expected_result": "Rejects session activation when user has explicitly revoked tracking consent."
    },
    {
        "id": "NEG-MKT-012",
        "action": "Live Tracking Access When Entitlement Disabled",
        "module": "Entitlements",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/tracking/live",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": None,
        "expected_status": 403,
        "expected_result": "Returns 403 FEATURE_NOT_IN_PACKAGE when hospital subscription tier excludes live tracking."
    },
    {
        "id": "NEG-MKT-013",
        "action": "Inaccurate GPS Breadcrumb Discard (> 100 meters)",
        "module": "Tracking",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/tracking/points",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"points": [{"lat": 17.4385, "lng": 78.3987, "accuracyMeters": 250.0, "speedKmh": 20.0, "recordedAt": "2026-11-28T10:15:00.000Z"}]},
        "expected_status": 422,
        "expected_result": "Discards location point with accuracy exceeding 100m to preserve distance calculation integrity."
    },
    {
        "id": "NEG-MKT-014",
        "action": "Teleportation Speed Filter (> 120 km/h)",
        "module": "Tracking",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/tracking/points",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"points": [{"lat": 17.4385, "lng": 78.3987, "accuracyMeters": 10.0, "speedKmh": 185.0, "recordedAt": "2026-11-28T10:15:00.000Z"}]},
        "expected_status": 422,
        "expected_result": "Rejects GPS point with velocity > 120 km/h guarding against mock GPS teleportation."
    },
    {
        "id": "NEG-MKT-015",
        "action": "Expired Single-use Feedback Token",
        "module": "Public Feedback",
        "method": "GET",
        "url": f"http://localhost:3000/api/v1/public/hospital/{h_code}/feedback/eyJhbGciOiJIUzI1NiJ9.expired_token_mock.sig",
        "headers": {"Content-Type": "application/json", "Accept": "application/json"},
        "body": None,
        "expected_status": 410,
        "expected_result": "Returns 410 GONE when feedback link has expired."
    },
    {
        "id": "NEG-MKT-016",
        "action": "Reused Single-use Feedback Token",
        "module": "Public Feedback",
        "method": "POST",
        "url": f"http://localhost:3000/api/v1/public/hospital/{h_code}/feedback/eyJhbGciOiJIUzI1NiJ9.already_used_token.sig",
        "headers": {"Content-Type": "application/json", "Accept": "application/json"},
        "body": {"ratings": {"cleanliness": 5}, "comments": "Second attempt"},
        "expected_status": 409,
        "expected_result": "Returns 409 CONFLICT preventing multiple submissions through a single token."
    },
    {
        "id": "NEG-MKT-017",
        "action": "Invalid File Upload Format (Non-Excel participant file)",
        "module": "Health Camps",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/upload-participants",
        "headers": {"Content-Type": "multipart/form-data", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"file": "malicious_script.sh (text/plain)"},
        "expected_status": 400,
        "expected_result": "Multer file filter rejects non-spreadsheet MIME types."
    },
    {
        "id": "NEG-MKT-018",
        "action": "Oversized Photo Upload (> 10MB)",
        "module": "Visits",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/visits/visit-2026-c0000000-0000-4000-8000-000000000001/photo",
        "headers": {"Content-Type": "multipart/form-data", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"file": "oversized_photo_15MB.jpg"},
        "expected_status": 413,
        "expected_result": "Returns 413 PAYLOAD_TOO_LARGE when visit photo exceeds 10MB limit."
    },
    {
        "id": "NEG-MKT-019",
        "action": "Invalid Status Transition (Re-approving Closed Camp)",
        "module": "Health Camps",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/camps/camp-2026-c0000000-0000-4000-8000-000000000001/approval",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"approvalStep": "manager", "decision": "approved"},
        "expected_status": 400,
        "expected_result": "Rejects transition on camp that has already completed and closed."
    },
    {
        "id": "NEG-MKT-020",
        "action": "Invalid Date Filter Range (End date prior to start date)",
        "module": "Reports",
        "method": "GET",
        "url": "http://localhost:3000/api/v1/hospital/marketing/reports/partner-realization?startDate=2026-11-28&endDate=2026-11-01",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": None,
        "expected_status": 400,
        "expected_result": "Zod date validation rejects query where endDate precedes startDate."
    },
    {
        "id": "NEG-MKT-021",
        "action": "Promotional Campaign Frequency Cap Violation (> 2/month)",
        "module": "Campaigns",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/dispatch",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"overrideFrequencyCap": False},
        "expected_status": 429,
        "expected_result": "Enforces monthly frequency cap limit, rejecting dispatch."
    },
    {
        "id": "NEG-MKT-022",
        "action": "Campaign Dispatch During Statutory Quiet Hours (21:00-08:00 IST)",
        "module": "Campaigns",
        "method": "POST",
        "url": "http://localhost:3000/api/v1/hospital/marketing/campaigns/camp-2026-c0000000-0000-4000-8000-000000000001/dispatch",
        "headers": {"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer {{accessToken}}"},
        "body": {"scheduledAt": "2026-11-28T22:30:00.000Z"},
        "expected_status": 422,
        "expected_result": "Rejects campaign dispatch scheduled within TRAI/DPDP quiet hours window."
    }
]

# Append to docs/MARKETING_ROLE_POSTMAN_TEST_CASES.md
with open('docs/MARKETING_ROLE_POSTMAN_TEST_CASES.md', 'r') as f:
    manual = f.read()

neg_md = []
neg_md.append("\n# ====================================================================\n")
neg_md.append(f"# NEGATIVE TESTING SUITE (NEG-MKT-001 TO NEG-MKT-{len(negative_tests):03d})\n")
neg_md.append("# ====================================================================\n\n")

for nt in negative_tests:
    neg_md.append(f"## {nt['id']} – {nt['action']}\n\n")
    neg_md.append(f"**Role:** Marketer  \n")
    neg_md.append(f"**Module:** {nt['module']}  \n")
    neg_md.append(f"**Action:** {nt['action']}  \n")
    neg_md.append(f"**Method:** {nt['method']}  \n\n")
    
    neg_md.append(f"**URL:**\n\n```text\n{nt['url']}\n```\n\n")
    
    headers_str = "\n".join([f"{k}: {v}" for k, v in nt['headers'].items()])
    neg_md.append(f"**Headers:**\n\n```text\n{headers_str}\n```\n\n")
    
    if nt['body'] is not None:
        neg_md.append(f"**JSON:**\n\n```json\n{json.dumps(nt['body'], indent=2)}\n```\n\n")
    else:
        neg_md.append(f"**JSON:**\n\n```text\nNo request body required for {nt['method']} request.\n```\n\n")
        
    neg_md.append(f"**Expected Status:** {nt['expected_status']}\n\n")
    neg_md.append(f"**Expected Result:** {nt['expected_result']}\n\n")
    
    test_script = f"""pm.test("Status code is {nt['expected_status']}", function () {{
    pm.expect(pm.response.code).to.equal({nt['expected_status']});
}});
pm.test("Error returned", function () {{
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
}});
"""
    neg_md.append(f"**Postman Tests:**\n\n```javascript\n{test_script.strip()}\n```\n\n---\n\n")

manual = manual.replace(
    "Total Marketer Test Cases:** 54",
    f"Total Marketer Test Cases:** 76 (54 Functional + {len(negative_tests)} Negative Tests)"
)
manual += "".join(neg_md)

with open('docs/MARKETING_ROLE_POSTMAN_TEST_CASES.md', 'w') as f:
    f.write(manual)

# Append to docs/MARKETING_ROLE_POSTMAN_COLLECTION.json
with open('docs/MARKETING_ROLE_POSTMAN_COLLECTION.json', 'r') as f:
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
    param_url = nt['url'].replace("http://localhost:3000", "{{baseUrl}}")
    url_parts = param_url.replace("{{baseUrl}}/", "").split("/")
    
    test_script = f"""pm.test("Status code is {nt['expected_status']}", function () {{
    pm.expect(pm.response.code).to.equal({nt['expected_status']});
}});
pm.test("Error returned", function () {{
    var json = pm.response.json();
    pm.expect(json.success).to.be.false;
}});
"""
    neg_items.append({
        "name": f"{nt['id']} – {nt['action']}",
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
            "description": nt['expected_result']
        },
        "response": []
    })

coll['item'].append({
    "name": f"Negative Testing Suite (NEG-MKT-001 to NEG-MKT-{len(negative_tests):03d})",
    "item": neg_items
})

with open('docs/MARKETING_ROLE_POSTMAN_COLLECTION.json', 'w') as f:
    json.dump(coll, f, indent=2)

print(f"Appended {len(negative_tests)} negative tests to Markdown and Collection successfully!")
