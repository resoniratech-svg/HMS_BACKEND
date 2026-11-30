# HMS Super Admin API – Postman test cases

408 test cases covering every endpoint and rule of the Super Admin spec (sections 3–15) plus the hospital-admin password-request module.
The same cases are in **`HMS-SuperAdmin.postman_collection.json`** (import it into Postman); this page lists the URL, headers and body of each.

**Verified:** the whole collection was run with Newman against this backend on 3 Oct 2026. All checks passed in folders 00–16 and 18 (rate limits off) and in folder 17 (rate limits on).

## Before you run

1. **Server:** `npm run dev` (http://localhost:3000). For a full run, put `DISABLE_RATE_LIMITS=true` in `.env` and restart — otherwise the many logins hit the login limit (10 per 15 min). Set it back to `false` for folder 17.
2. **Import** `HMS-SuperAdmin.postman_collection.json` into Postman.
3. **Collection variables:** set `saPassword` (your super admin password). `saEmail` is `hospitalmgmentsys@gmail.com`; `saMobile` is the super admin's mobile (`9999999999` from the seed). If the super admin still has `mustChangePassword: true`, change the password first.
4. **Upload files:** form-data requests use files from `docs/postman/files/`. In Postman *Settings → General → Working directory*, choose the `docs/postman` folder (or re-select the file in each upload request).
5. **Run** folders 00–14 in order with the Collection Runner. IDs (plan, hospital, invoice, ticket, …) are saved into variables automatically.
6. **Folder 15** needs the temporary passwords from the welcome emails of the `+eng` / `+fin` users (they arrive in the `hospitalmgmentsys@gmail.com` inbox). Paste them into `engTempPassword` and `finTempPassword`.
7. **Folders 17 and 18** last (17 needs rate limits on).

All emails sent during the run go to `hospitalmgmentsys+…@gmail.com` addresses, so they land in your own inbox.
Background jobs (spec 15.1) are not HTTP endpoints; run them with `npm run job -- <name>` or `npm run job -- all`.

**Common headers:** `Authorization: Bearer {{saToken}}` (saved by the login request) and `Content-Type: application/json` for JSON bodies.

## 00 Setup

Run first. Creates unique test data values (tag, mobiles, today).

### 1. Health check (also sets run variables)

**GET** `{{baseUrl}}/health`  
**Expected:** 200


### 2. Swagger docs page

**GET** `{{baseUrl}}/api/docs/`  
**Expected:** 200


### 3. Unknown route → 404

**GET** `{{api}}/does-not-exist`  
**Expected:** 404



## 01 Auth

Spec 3. Set saEmail / saPassword in the collection variables first.

### 4. Login – missing password → 400

**POST** `{{api}}/auth/login`  
**Expected:** 400

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{saEmail}}"
}
```

### 5. Login – invalid email/mobile format → 400

**POST** `{{api}}/auth/login`  
**Expected:** 400

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "not-an-email",
  "password": "x"
}
```

### 6. Login – wrong password → 401 INVALID_CREDENTIALS

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{saEmail}}",
  "password": "Wrong#Pass1"
}
```

### 7. Login – unknown account → 401 (same message)

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "nobody@example.com",
  "password": "Wrong#Pass1"
}
```

### 8. Login – super admin by email ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{saEmail}}",
  "password": "{{saPassword}}",
  "rememberMe": false
}
```
**Saves:** `saToken` ← `data.accessToken`

### 9. Login – super admin by mobile ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{saMobile}}",
  "password": "{{saPassword}}"
}
```
**Saves:** `saToken` ← `data.accessToken`

### 10. Login – remember me (30-day session) ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{saEmail}}",
  "password": "{{saPassword}}",
  "rememberMe": true
}
```
**Saves:** `saToken` ← `data.accessToken`

### 11. Me – no token → 401

**GET** `{{api}}/auth/me`  
**Expected:** 401


### 12. Me – invalid token → 401

**GET** `{{api}}/auth/me`  
**Expected:** 401

**Headers**
```
Authorization: Bearer not-a-real-token
```

### 13. Me ✓ (profile + permissions)

**GET** `{{api}}/auth/me`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Saves:** `saUserId` ← `data.id`

### 14. Update profile – invalid mobile → 400

**PATCH** `{{api}}/auth/me`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "mobile": "12345"
}
```

### 15. Update profile – name ✓

**PATCH** `{{api}}/auth/me`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Super Admin"
}
```

### 16. Refresh token ✓ (uses refresh_token cookie)

**POST** `{{api}}/auth/refresh`  
**Expected:** 200

**Saves:** `saToken` ← `data.accessToken`

### 17. Refresh – invalid cookie → 401

**POST** `{{api}}/auth/refresh`  
**Expected:** 401

**Headers**
```
Cookie: refresh_token=invalid
```

### 18. Change password – weak new password → 400

**POST** `{{api}}/auth/change-password`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "currentPassword": "{{saPassword}}",
  "newPassword": "weakpass",
  "confirmPassword": "weakpass"
}
```

### 19. Change password – confirm does not match → 400

**POST** `{{api}}/auth/change-password`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "currentPassword": "{{saPassword}}",
  "newPassword": "Strong#Pass2026",
  "confirmPassword": "Different#2026"
}
```

### 20. Change password – wrong current password → 400

**POST** `{{api}}/auth/change-password`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "currentPassword": "Wrong#Pass1",
  "newPassword": "Strong#Pass2026",
  "confirmPassword": "Strong#Pass2026"
}
```

### 21. Forgot password – missing field → 400

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 400

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 22. Forgot password – super admin by email ✓ (instant email)

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{saEmail}}"
}
```
> Sends a real temporary password to the super admin inbox. Your current password keeps working.

### 23. Forgot password – by mobile ✓

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{saMobile}}"
}
```

### 24. Forgot password – unknown account → same 200 message

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "nobody@example.com"
}
```


## 02 Integrations & Settings

Spec 11. Never changes the SMTP connection (host/user/password), so your tested Gmail SMTP stays active.

### 25. Get all settings (secrets masked) ✓

**GET** `{{api}}/settings`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 26. Get one card – company ✓

**GET** `{{api}}/settings/company`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 27. Get unknown card → 404

**GET** `{{api}}/settings/nope`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 28. Save company ✓

**PUT** `{{api}}/settings/company`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "company_name": "HMS Platform Pvt Ltd",
  "legal_name": "HMS Platform Private Limited",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "address": "123 Tech Park, Hyderabad",
  "state": "Telangana",
  "email": "{{saEmail}}",
  "phone": "9000000000",
  "bank_details": "HDFC Bank | A/c 00000000000 | IFSC HDFC0000001"
}
```

### 29. Save company – invalid GSTIN → 400

**PUT** `{{api}}/settings/company`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "gstin": "NOTAGSTIN"
}
```

### 30. Save billing ✓

**PUT** `{{api}}/settings/billing`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "invoice_prefix": "INV",
  "gst_percent": 18,
  "payment_terms_days": 7,
  "grace_days": 7,
  "suspend_after_grace": true,
  "reminder_days_before_due": [
    7,
    3,
    1
  ],
  "reminder_days_after_due": [
    1,
    3,
    5
  ]
}
```

### 31. Save billing – GST % not a number → 400

**PUT** `{{api}}/settings/billing`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "gst_percent": "abc"
}
```

### 32. Save billing – lowercase invoice prefix → 400

**PUT** `{{api}}/settings/billing`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "invoice_prefix": "inv"
}
```

### 33. Save security ✓

**PUT** `{{api}}/settings/security`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "temp_password_expiry_minutes": 30,
  "max_failed_logins": 5,
  "lock_minutes": 15,
  "access_token_ttl_minutes": 15,
  "refresh_token_ttl_days": 7,
  "password_min_length": 8,
  "password_require_upper": true,
  "password_require_lower": true,
  "password_require_number": true,
  "password_require_symbol": true
}
```

### 34. Save security – min length below 8 → 400

**PUT** `{{api}}/settings/security`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "password_min_length": 4
}
```

### 35. Save platform ✓

**PUT** `{{api}}/settings/platform`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "portal_base_domain": "yourhms.com",
  "support_email": "{{saEmail}}",
  "support_phone": "9000000001",
  "data_retention_years": 7
}
```

### 36. Save platform – unknown field → 400

**PUT** `{{api}}/settings/platform`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "surprise": true
}
```

### 37. Save SMTP – port 25 → 400

**PUT** `{{api}}/settings/smtp`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "port": 25
}
```

### 38. Save SMTP – from name only ✓ (keeps "tested")

**PUT** `{{api}}/settings/smtp`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "from_name": "HMS Platform"
}
```

### 39. Save SMS ✓

**PUT** `{{api}}/settings/sms`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "provider": "none",
  "sender_id": "HMSSAS",
  "dlt_entity_id": "",
  "enabled": false
}
```

### 40. Save WhatsApp ✓

**PUT** `{{api}}/settings/whatsapp`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "provider": "meta",
  "phone_number_id": "",
  "business_account_id": "",
  "enabled": false
}
```

### 41. Save payment gateway ✓ (test keys + webhook secret)

**PUT** `{{api}}/settings/payment_gateway`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "provider": "razorpay",
  "key_id": "rzp_test_postman",
  "key_secret": "dummy_secret",
  "webhook_secret": "{{webhookSecret}}",
  "mode": "test",
  "enabled": true
}
```
> Overwrites the Razorpay keys with dummy test values. Skip this if real keys are already saved.

### 42. Save payment gateway – mode "sandbox" → 400

**PUT** `{{api}}/settings/payment_gateway`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "mode": "sandbox"
}
```

### 43. Save ABDM ✓

**PUT** `{{api}}/settings/abdm`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "client_id": "",
  "environment": "sandbox",
  "callback_url": "",
  "enabled": false
}
```

### 44. Save ABDM – bad environment → 400

**PUT** `{{api}}/settings/abdm`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "environment": "staging"
}
```

### 45. Save counters → 400 (not editable)

**PUT** `{{api}}/settings/counters`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospital": 0
}
```

### 46. Save unknown card → 400

**PUT** `{{api}}/settings/nope`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "a": 1
}
```

### 47. Send test email (SMTP) ✓

**POST** `{{api}}/settings/smtp/test`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```
> Sends "HMS SMTP Test" to the logged-in super admin.

### 48. Send test SMS (no provider) → success false

**POST** `{{api}}/settings/sms/test`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 49. Send test WhatsApp (no token) → success false

**POST** `{{api}}/settings/whatsapp/test`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 50. Test payment gateway (dummy key) → success false

**POST** `{{api}}/settings/payment_gateway/test`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```
> Razorpay rejects the dummy key. With real test keys this returns success true.

### 51. Test ABDM (no client ID) → success false

**POST** `{{api}}/settings/abdm/test`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 52. Upload company logo ✓

**POST** `{{api}}/settings/company/logo`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
logo (file): files/logo.png
```

### 53. Upload company logo – PDF → 400

**POST** `{{api}}/settings/company/logo`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
logo (file): files/not-an-image.pdf
```


## 03 Templates

Spec 9.

### 54. List templates ✓

**GET** `{{api}}/templates`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 55. List – filter type=email&status=active ✓

**GET** `{{api}}/templates?type=email&status=active`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 56. Find system template TRIAL_ENDING ✓

**GET** `{{api}}/templates?search=TRIAL_ENDING`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Saves:** `systemTemplateId` ← `data.data.0.id`

### 57. Create email template ✓ (variables taken from body)

**POST** `{{api}}/templates`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "email",
  "code": "PM_EMAIL_{{tag}}",
  "name": "Postman welcome",
  "subject": "Hello {{name}}",
  "body": "<p>Welcome {{name}} from {{city}}</p>"
}
```
**Saves:** `templateId` ← `data.id`
> {{name}} and {{city}} here are template placeholders, not Postman variables (Postman leaves unknown {{…}} as written).

### 58. Create – variable used but not declared → 400

**POST** `{{api}}/templates`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "email",
  "code": "PM_BAD_{{tag}}",
  "name": "Bad",
  "subject": "Hi",
  "body": "<p>{{name}} {{city}}</p>",
  "variables": [
    "name"
  ]
}
```

### 59. Create – email without subject → 400

**POST** `{{api}}/templates`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "email",
  "code": "PM_NOSUBJ_{{tag}}",
  "name": "No subject",
  "body": "<p>x</p>"
}
```

### 60. Create – SMS without DLT ID → 400

**POST** `{{api}}/templates`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "sms",
  "code": "PM_SMS_BAD_{{tag}}",
  "name": "SMS",
  "body": "Hi {{name}}"
}
```

### 61. Create SMS template ✓

**POST** `{{api}}/templates`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "sms",
  "code": "PM_SMS_{{tag}}",
  "name": "Appointment SMS",
  "body": "Dear {{name}}, your appointment is confirmed.",
  "dltTemplateId": "1107161234567890"
}
```
**Saves:** `smsTemplateId` ← `data.id`

### 62. Create WhatsApp template ✓

**POST** `{{api}}/templates`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "whatsapp",
  "code": "PM_WA_{{tag}}",
  "name": "WhatsApp hello",
  "body": "Hello {{name}}",
  "dltTemplateId": "hello_world"
}
```

### 63. Create print template ✓

**POST** `{{api}}/templates`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "print",
  "code": "PM_PRINT_{{tag}}",
  "name": "Receipt layout",
  "body": "<h1>{{hospital_name}}</h1><p>Receipt {{receipt_no}}</p>"
}
```

### 64. Create print – with subject → 400

**POST** `{{api}}/templates`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "print",
  "code": "PM_PRINT_BAD_{{tag}}",
  "name": "Bad",
  "subject": "x",
  "body": "<p>x</p>"
}
```

### 65. Create role – body not JSON → 400

**POST** `{{api}}/templates`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "role",
  "code": "PM_ROLE_BAD_{{tag}}",
  "name": "Bad role",
  "body": "not json"
}
```

### 66. Create role template ✓

**POST** `{{api}}/templates`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "role",
  "code": "PM_ROLE_{{tag}}",
  "name": "Receptionist",
  "body": "{\"registration\":\"full\",\"billing\":\"read\"}"
}
```

### 67. Create – duplicate code → 409

**POST** `{{api}}/templates`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "email",
  "code": "PM_EMAIL_{{tag}}",
  "name": "Dup",
  "subject": "s",
  "body": "b"
}
```

### 68. Create – invalid code characters → 400

**POST** `{{api}}/templates`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "type": "email",
  "code": "bad code!",
  "name": "x",
  "subject": "s",
  "body": "b"
}
```

### 69. Get template ✓

**GET** `{{api}}/templates/{{templateId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 70. Get unknown template → 404

**GET** `{{api}}/templates/00000000-0000-0000-0000-000000000000`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 71. Update template – name ✓

**PATCH** `{{api}}/templates/{{templateId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman welcome (edited)"
}
```

### 72. Update – body uses undeclared variable → 400

**PATCH** `{{api}}/templates/{{templateId}}`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "body": "<p>{{name}} {{unknown_var}}</p>",
  "variables": [
    "name"
  ]
}
```

### 73. Preview with sample values ✓

**POST** `{{api}}/templates/{{templateId}}/preview`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 74. Preview with custom values ✓

**POST** `{{api}}/templates/{{templateId}}/preview`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "sampleValues": {
    "name": "Ravi",
    "city": "Hyderabad"
  }
}
```

### 75. Send test email ✓ (to logged-in user)

**POST** `{{api}}/templates/{{templateId}}/test`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 76. Send test – SMS template → 400

**POST** `{{api}}/templates/{{smsTemplateId}}/test`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 77. Duplicate template ✓

**POST** `{{api}}/templates/{{templateId}}/duplicate`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 78. Deactivate custom template ✓

**PATCH** `{{api}}/templates/{{templateId}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```

### 79. Status – invalid value → 400

**PATCH** `{{api}}/templates/{{templateId}}/status`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "deleted"
}
```

### 80. Deactivate system template → 422

**PATCH** `{{api}}/templates/{{systemTemplateId}}/status`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```

### 81. Edit system template with unknown variable → 400

**PATCH** `{{api}}/templates/{{systemTemplateId}}`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "body": "<p>{{hospital_name}} {{unknown_var}}</p>"
}
```


## 04 Plans & Modules

Spec 6.

### 82. Module catalogue (16) ✓

**GET** `{{api}}/modules`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 83. List plans ✓

**GET** `{{api}}/plans`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 84. List – filter status=active&search=Basic ✓

**GET** `{{api}}/plans?status=active&search=Basic`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 85. Create plan ✓

**POST** `{{api}}/plans`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Plan {{tag}}",
  "code": "PM{{tag}}",
  "description": "Created from Postman",
  "priceMonthly": 1000,
  "priceYearly": 10000,
  "trialDays": 14,
  "modules": [
    "registration",
    "billing",
    "opd",
    "ipd",
    "lab"
  ],
  "maxUsers": 10,
  "maxBeds": 20,
  "maxBranches": 1,
  "storageGb": 5,
  "smsCredits": 100,
  "status": "active"
}
```
**Saves:** `planId` ← `data.id`

### 86. Create second plan ✓ (for plan change)

**POST** `{{api}}/plans`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Plan B {{tag}}",
  "code": "PMB{{tag}}",
  "description": "Created from Postman",
  "priceMonthly": 1000,
  "priceYearly": 10000,
  "trialDays": 14,
  "modules": [
    "registration",
    "billing",
    "pharmacy"
  ],
  "maxUsers": 10,
  "maxBeds": 20,
  "maxBranches": 1,
  "storageGb": 5,
  "smsCredits": 100,
  "status": "active"
}
```
**Saves:** `planId2` ← `data.id`

### 87. Create – without registration/billing → 400

**POST** `{{api}}/plans`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "X {{tag}}",
  "code": "PMX{{tag}}",
  "description": "Created from Postman",
  "priceMonthly": 1000,
  "priceYearly": 10000,
  "trialDays": 14,
  "modules": [
    "opd"
  ],
  "maxUsers": 10,
  "maxBeds": 20,
  "maxBranches": 1,
  "storageGb": 5,
  "smsCredits": 100,
  "status": "active"
}
```

### 88. Create – unknown module key → 400

**POST** `{{api}}/plans`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Y {{tag}}",
  "code": "PMY{{tag}}",
  "description": "Created from Postman",
  "priceMonthly": 1000,
  "priceYearly": 10000,
  "trialDays": 14,
  "modules": [
    "registration",
    "billing",
    "labb"
  ],
  "maxUsers": 10,
  "maxBeds": 20,
  "maxBranches": 1,
  "storageGb": 5,
  "smsCredits": 100,
  "status": "active"
}
```

### 89. Create – negative price → 400

**POST** `{{api}}/plans`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Z {{tag}}",
  "code": "PMZ{{tag}}",
  "description": "Created from Postman",
  "priceMonthly": -1,
  "priceYearly": 10000,
  "trialDays": 14,
  "modules": [
    "registration",
    "billing",
    "opd",
    "ipd",
    "lab"
  ],
  "maxUsers": 10,
  "maxBeds": 20,
  "maxBranches": 1,
  "storageGb": 5,
  "smsCredits": 100,
  "status": "active"
}
```

### 90. Create – max branches 0 → 400

**POST** `{{api}}/plans`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "W {{tag}}",
  "code": "PMW{{tag}}",
  "description": "Created from Postman",
  "priceMonthly": 1000,
  "priceYearly": 10000,
  "trialDays": 14,
  "modules": [
    "registration",
    "billing",
    "opd",
    "ipd",
    "lab"
  ],
  "maxUsers": 10,
  "maxBeds": 20,
  "maxBranches": 0,
  "storageGb": 5,
  "smsCredits": 100,
  "status": "active"
}
```

### 91. Create – duplicate code → 409

**POST** `{{api}}/plans`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Another {{tag}}",
  "code": "PM{{tag}}",
  "description": "Created from Postman",
  "priceMonthly": 1000,
  "priceYearly": 10000,
  "trialDays": 14,
  "modules": [
    "registration",
    "billing",
    "opd",
    "ipd",
    "lab"
  ],
  "maxUsers": 10,
  "maxBeds": 20,
  "maxBranches": 1,
  "storageGb": 5,
  "smsCredits": 100,
  "status": "active"
}
```

### 92. Get plan ✓

**GET** `{{api}}/plans/{{planId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 93. Get unknown plan → 404

**GET** `{{api}}/plans/00000000-0000-0000-0000-000000000000`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 94. Update plan price ✓

**PATCH** `{{api}}/plans/{{planId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "priceMonthly": 1200,
  "priceYearly": 12000
}
```

### 95. Update – unknown module → 400

**PATCH** `{{api}}/plans/{{planId}}`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "modules": [
    "registration",
    "billing",
    "xyz"
  ]
}
```

### 96. Duplicate plan ✓ (copy is inactive)

**POST** `{{api}}/plans/{{planId}}/duplicate`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Saves:** `planDupId` ← `data.id`

### 97. Duplicate again ✓ (unique name "(2)")

**POST** `{{api}}/plans/{{planId}}/duplicate`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 98. Deactivate duplicate ✓

**PATCH** `{{api}}/plans/{{planDupId}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```

### 99. Status – invalid value → 400

**PATCH** `{{api}}/plans/{{planId}}/status`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "deleted"
}
```


## 05 Platform Users

Spec 12. New users get a welcome email with a temporary password — they use Gmail "+" addresses, so it lands in your own inbox.

### 100. Create support engineer ✓

**POST** `{{api}}/users`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Engineer",
  "email": "{{mailUser}}+eng{{tagl}}@{{mailDomain}}",
  "mobile": "{{m1}}",
  "role": "support_engineer",
  "status": "active"
}
```
**Saves:** `engUserId` ← `data.id`, `engEmail` ← `data.email` (email values also saved URL-encoded as `…Enc` for query strings)

### 101. Create platform finance ✓

**POST** `{{api}}/users`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Finance",
  "email": "{{mailUser}}+fin{{tagl}}@{{mailDomain}}",
  "mobile": "{{m2}}",
  "role": "platform_finance"
}
```
**Saves:** `finUserId` ← `data.id`, `finEmail` ← `data.email` (email values also saved URL-encoded as `…Enc` for query strings)

### 102. Create – duplicate email → 409

**POST** `{{api}}/users`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Dup",
  "email": "{{engEmail}}",
  "mobile": "{{m7}}",
  "role": "support_engineer"
}
```

### 103. Create – duplicate mobile → 409

**POST** `{{api}}/users`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Dup",
  "email": "{{mailUser}}+dup{{tagl}}@{{mailDomain}}",
  "mobile": "{{m1}}",
  "role": "support_engineer"
}
```

### 104. Create – role hospital_admin not allowed → 400

**POST** `{{api}}/users`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "X",
  "email": "{{mailUser}}+x{{tagl}}@{{mailDomain}}",
  "mobile": "{{m8}}",
  "role": "hospital_admin"
}
```

### 105. Create – invalid mobile → 400

**POST** `{{api}}/users`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "X",
  "email": "{{mailUser}}+y{{tagl}}@{{mailDomain}}",
  "mobile": "12345",
  "role": "support_engineer"
}
```

### 106. List users ✓

**GET** `{{api}}/users`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 107. List – role=support_engineer ✓

**GET** `{{api}}/users?role=support_engineer`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 108. List – status=active ✓

**GET** `{{api}}/users?status=active`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 109. List – status=locked ✓

**GET** `{{api}}/users?status=locked`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 110. List – search by email ✓

**GET** `{{api}}/users?search={{engEmailEnc}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 111. Get user ✓

**GET** `{{api}}/users/{{engUserId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 112. Get unknown user → 404

**GET** `{{api}}/users/00000000-0000-0000-0000-000000000000`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 113. Update name and mobile ✓

**PATCH** `{{api}}/users/{{engUserId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Engineer (edited)"
}
```

### 114. Update – email taken → 409

**PATCH** `{{api}}/users/{{engUserId}}`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "email": "{{finEmail}}"
}
```

### 115. Update – own role → 422

**PATCH** `{{api}}/users/{{saUserId}}`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "role": "platform_finance"
}
```

### 116. Deactivate yourself → 422

**PATCH** `{{api}}/users/{{saUserId}}/status`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```

### 117. Reset password ✓ (emails a temporary password)

**POST** `{{api}}/users/{{engUserId}}/reset-password`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 118. Unlock ✓

**POST** `{{api}}/users/{{engUserId}}/unlock`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 119. Logout all sessions ✓

**POST** `{{api}}/users/{{engUserId}}/logout-all`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 120. Deactivate user ✓

**PATCH** `{{api}}/users/{{finUserId}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```

### 121. Activate user again ✓

**PATCH** `{{api}}/users/{{finUserId}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "active"
}
```

### 122. Status – unknown user → 404

**PATCH** `{{api}}/users/00000000-0000-0000-0000-000000000000/status`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```


## 06 Hospitals

Spec 5. Hospital and admin emails use Gmail "+" addresses so welcome emails reach your own inbox. Hospital A is used for billing and support; hospital B for status changes.

### 123. Check subdomain – available ✓

**GET** `{{api}}/hospitals/check-subdomain?value=pm-a-{{tagl}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 124. Create hospital A (trial) ✓

**POST** `{{api}}/hospitals`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+hospa{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "pm-a-{{tagl}}",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+hadmin{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m4}}"
}
```
**Saves:** `hospitalId` ← `data.id`, `hospitalCode` ← `data.code`
> Emails the first admin a welcome message with a temporary password.

### 125. Check subdomain – taken ✓

**GET** `{{api}}/hospitals/check-subdomain?value=pm-a-{{tagl}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 126. Create – duplicate subdomain → 409

**POST** `{{api}}/hospitals`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+dupsub{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "pm-a-{{tagl}}",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+dupsubadm{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m7}}"
}
```

### 127. Create – not trial and no start date → 400

**POST** `{{api}}/hospitals`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+hospa{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "pm-x-{{tagl}}",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": false,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+hadmin{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m4}}"
}
```

### 128. Create – invalid GSTIN → 400

**POST** `{{api}}/hospitals`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "BAD",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+hospa{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "pm-x-{{tagl}}",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+hadmin{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m4}}"
}
```

### 129. Create – invalid pincode → 400

**POST** `{{api}}/hospitals`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+hospa{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "5000",
  "subdomain": "pm-x-{{tagl}}",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+hadmin{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m4}}"
}
```

### 130. Create – invalid subdomain → 400

**POST** `{{api}}/hospitals`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+hospa{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "Bad_Sub",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+hadmin{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m4}}"
}
```

### 131. Create – admin email already used → 409

**POST** `{{api}}/hospitals`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+dupadm{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "pm-x-{{tagl}}",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{engEmail}}",
  "adminMobile": "{{m7}}"
}
```

### 132. Create – admin mobile already used → 409

**POST** `{{api}}/hospitals`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+dupmob{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "pm-x-{{tagl}}",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+dupmobadm{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m4}}"
}
```

### 133. Create – inactive plan → 400

**POST** `{{api}}/hospitals`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital A {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+inact{{tagl}}@{{mailDomain}}",
  "phone": "{{m3}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "pm-x-{{tagl}}",
  "planId": "{{planDupId}}",
  "billingCycle": "monthly",
  "startAsTrial": true,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+inactadm{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m7}}"
}
```

### 134. Create hospital B (paid start) ✓

**POST** `{{api}}/hospitals`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Postman Hospital B {{tag}}",
  "legalName": "Postman Hospital A Pvt Ltd",
  "hospitalType": "multi_speciality",
  "registrationNo": "REG-{{tag}}",
  "gstin": "36AABCH1234A1ZP",
  "pan": "AABCH1234A",
  "email": "{{mailUser}}+hospb{{tagl}}@{{mailDomain}}",
  "phone": "{{m5}}",
  "addressLine1": "12 MG Road",
  "addressLine2": "Near Metro",
  "city": "Hyderabad",
  "district": "Hyderabad",
  "state": "Telangana",
  "pincode": "500001",
  "subdomain": "pm-b-{{tagl}}",
  "planId": "{{planId}}",
  "billingCycle": "monthly",
  "startAsTrial": false,
  "trialDays": 14,
  "adminName": "Dr Postman Admin",
  "adminEmail": "{{mailUser}}+hbadmin{{tagl}}@{{mailDomain}}",
  "adminMobile": "{{m6}}",
  "subscriptionStartDate": "{{today}}"
}
```
**Saves:** `hospital2Id` ← `data.id`, `hospital2Code` ← `data.code`

### 135. List hospitals ✓ (with admin email)

**GET** `{{api}}/hospitals`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 136. List – status=trial ✓

**GET** `{{api}}/hospitals?status=trial`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 137. List – search by code ✓

**GET** `{{api}}/hospitals?search={{hospitalCode}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 138. List – plan, state, city, date range ✓

**GET** `{{api}}/hospitals?planId={{planId}}&state=Telangana&city=Hyderabad&dateFrom={{today}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 139. Get hospital A ✓ (usage vs limits)

**GET** `{{api}}/hospitals/{{hospitalId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 140. Get unknown hospital → 404

**GET** `{{api}}/hospitals/00000000-0000-0000-0000-000000000000`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 141. Edit hospital A ✓

**PATCH** `{{api}}/hospitals/{{hospitalId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "phone": "{{m3}}",
  "addressLine2": "Opposite Park",
  "district": "Hyderabad"
}
```

### 142. Edit – invalid pincode → 400

**PATCH** `{{api}}/hospitals/{{hospitalId}}`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "pincode": "12"
}
```

### 143. Upload logo ✓

**POST** `{{api}}/hospitals/{{hospitalId}}/logo`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
logo (file): files/logo.png
```

### 144. Upload logo – PDF → 400

**POST** `{{api}}/hospitals/{{hospitalId}}/logo`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
logo (file): files/not-an-image.pdf
```

### 145. Change plan + overrides ✓

**PATCH** `{{api}}/hospitals/{{hospitalId}}/plan`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "planId": "{{planId2}}",
  "billingCycle": "yearly",
  "overrides": {
    "maxUsers": 50,
    "maxBeds": 40,
    "maxBranches": 2,
    "storageGb": 10,
    "smsCredits": 500
  }
}
```

### 146. Change plan – unknown plan → 400

**PATCH** `{{api}}/hospitals/{{hospitalId}}/plan`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "planId": "00000000-0000-0000-0000-000000000000",
  "billingCycle": "monthly"
}
```

### 147. Change plan back to plan A ✓

**PATCH** `{{api}}/hospitals/{{hospitalId}}/plan`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "planId": "{{planId}}",
  "billingCycle": "monthly"
}
```

### 148. Save modules ✓

**PATCH** `{{api}}/hospitals/{{hospitalId}}/modules`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "enabledModules": [
    "registration",
    "billing",
    "opd",
    "lab",
    "radiology"
  ]
}
```

### 149. Save modules – unknown key → 400

**PATCH** `{{api}}/hospitals/{{hospitalId}}/modules`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "enabledModules": [
    "registration",
    "xyz"
  ]
}
```

### 150. Reset modules to plan ✓

**PATCH** `{{api}}/hospitals/{{hospitalId}}/modules`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "resetToPlan": true
}
```

### 151. List hospital admins ✓

**GET** `{{api}}/hospitals/{{hospitalId}}/admins`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Saves:** `hospitalAdminId` ← `data.0.id`, `hospitalAdminEmail` ← `data.0.email` (email values also saved URL-encoded as `…Enc` for query strings)

### 152. Add another admin ✓

**POST** `{{api}}/hospitals/{{hospitalId}}/admins`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Second Admin",
  "email": "{{mailUser}}+hadmin2{{tagl}}@{{mailDomain}}",
  "mobile": "{{m7}}"
}
```
**Saves:** `hospitalAdmin2Id` ← `data.id`, `hospitalAdmin2Email` ← `data.email` (email values also saved URL-encoded as `…Enc` for query strings)

### 153. Add admin – duplicate mobile → 409

**POST** `{{api}}/hospitals/{{hospitalId}}/admins`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Dup",
  "email": "{{mailUser}}+hadmin3{{tagl}}@{{mailDomain}}",
  "mobile": "{{m7}}"
}
```

### 154. Deactivate second admin ✓

**PATCH** `{{api}}/hospitals/{{hospitalId}}/admins/{{hospitalAdmin2Id}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```

### 155. Deactivate last active admin → 422

**PATCH** `{{api}}/hospitals/{{hospitalId}}/admins/{{hospitalAdminId}}/status`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```

### 156. Activate second admin again ✓

**PATCH** `{{api}}/hospitals/{{hospitalId}}/admins/{{hospitalAdmin2Id}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "active"
}
```

### 157. Resend admin login ✓ (new temporary password email)

**POST** `{{api}}/hospitals/{{hospitalId}}/admins/{{hospitalAdmin2Id}}/resend-login`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 158. Resend login – unknown admin → 404

**POST** `{{api}}/hospitals/{{hospitalId}}/admins/00000000-0000-0000-0000-000000000000/resend-login`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 159. Suspend B – no reason → 400

**PATCH** `{{api}}/hospitals/{{hospital2Id}}/status`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "suspended"
}
```

### 160. Suspend B ✓

**PATCH** `{{api}}/hospitals/{{hospital2Id}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "suspended",
  "reason": "Testing suspension"
}
```

### 161. Terminate B – wrong code → 400

**PATCH** `{{api}}/hospitals/{{hospital2Id}}/status`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "terminated",
  "reason": "Closed",
  "confirmCode": "WRONG"
}
```

### 162. Reactivate B ✓

**PATCH** `{{api}}/hospitals/{{hospital2Id}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "reactivated"
}
```

### 163. Terminate active B directly → 422

**PATCH** `{{api}}/hospitals/{{hospital2Id}}/status`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "terminated",
  "reason": "Closed",
  "confirmCode": "{{hospital2Code}}"
}
```

### 164. Suspend B again ✓

**PATCH** `{{api}}/hospitals/{{hospital2Id}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "suspended",
  "reason": "Before termination"
}
```

### 165. Terminate B ✓

**PATCH** `{{api}}/hospitals/{{hospital2Id}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "terminated",
  "reason": "Contract ended",
  "confirmCode": "{{hospital2Code}}"
}
```

### 166. Change terminated B → 422

**PATCH** `{{api}}/hospitals/{{hospital2Id}}/status`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "reactivated"
}
```

### 167. Export hospitals (Excel) ✓

**GET** `{{api}}/hospitals/export?status=trial`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```


## 07 Subscription Billing

Spec 7. Uses hospital A. Emails (invoice, reminder, receipt) go to hospital A's "+" address.

### 168. Create draft invoice – all defaults ✓

**POST** `{{api}}/invoices`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospitalId": "{{hospitalId}}"
}
```
**Saves:** `invoiceId` ← `data.id`

### 169. Create – discount without reason → 400

**POST** `{{api}}/invoices`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospitalId": "{{hospitalId}}",
  "amount": 1000,
  "discount": 100
}
```

### 170. Create – discount larger than amount → 400

**POST** `{{api}}/invoices`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospitalId": "{{hospitalId}}",
  "amount": 100,
  "discount": 500,
  "discountReason": "x"
}
```

### 171. Create – period to before from → 400

**POST** `{{api}}/invoices`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospitalId": "{{hospitalId}}",
  "periodFrom": "2026-12-01",
  "periodTo": "2026-11-01"
}
```

### 172. Create – terminated hospital → 409

**POST** `{{api}}/invoices`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospitalId": "{{hospital2Id}}"
}
```

### 173. Create – unknown hospital → 404

**POST** `{{api}}/invoices`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospitalId": "00000000-0000-0000-0000-000000000000"
}
```

### 174. Save and issue (amount, discount, GST, dates) ✓

**POST** `{{api}}/invoices`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospitalId": "{{hospitalId}}",
  "billingCycle": "monthly",
  "periodFrom": "{{today}}",
  "amount": 1000,
  "amountReason": "Launch price",
  "discount": 100,
  "discountReason": "Loyalty",
  "gstPercent": 18,
  "dueDate": "{{futureDate}}",
  "notes": "Thank you",
  "isDraft": false
}
```
**Saves:** `invoice2Id` ← `data.id`, `invoice2Total` ← `data.total`

### 175. List invoices ✓

**GET** `{{api}}/invoices`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 176. List – status, hospital, search, due date range ✓

**GET** `{{api}}/invoices?status=issued&hospitalId={{hospitalId}}&search=INV&dueDateFrom={{today}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 177. Get invoice ✓

**GET** `{{api}}/invoices/{{invoiceId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 178. Get unknown invoice → 404

**GET** `{{api}}/invoices/00000000-0000-0000-0000-000000000000`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 179. Edit draft ✓

**PATCH** `{{api}}/invoices/{{invoiceId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "notes": "Edited from Postman",
  "discount": 50,
  "discountReason": "Goodwill"
}
```

### 180. Email a draft → 409

**POST** `{{api}}/invoices/{{invoiceId}}/email`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 181. Reminder for a draft → 409

**POST** `{{api}}/invoices/{{invoiceId}}/reminder`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 182. Issue draft ✓

**POST** `{{api}}/invoices/{{invoiceId}}/issue`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 183. Issue again → 422

**POST** `{{api}}/invoices/{{invoiceId}}/issue`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 184. Download PDF ✓

**GET** `{{api}}/invoices/{{invoiceId}}/pdf`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 185. Email invoice ✓

**POST** `{{api}}/invoices/{{invoiceId}}/email`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 186. Send reminder ✓

**POST** `{{api}}/invoices/{{invoiceId}}/reminder`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 187. Payment – amount not equal to total → 400

**POST** `{{api}}/invoices/{{invoice2Id}}/payment`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "paymentDate": "{{today}}",
  "amount": 1,
  "mode": "upi",
  "referenceNo": "UTR123"
}
```

### 188. Payment – UPI without reference → 400

**POST** `{{api}}/invoices/{{invoice2Id}}/payment`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "paymentDate": "{{today}}",
  "amount": {{invoice2Total}},
  "mode": "upi"
}
```

### 189. Payment – future date → 400

**POST** `{{api}}/invoices/{{invoice2Id}}/payment`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "paymentDate": "{{futureDate}}",
  "amount": {{invoice2Total}},
  "mode": "upi",
  "referenceNo": "UTR123"
}
```

### 190. Payment – invalid mode → 400

**POST** `{{api}}/invoices/{{invoice2Id}}/payment`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "paymentDate": "{{today}}",
  "amount": {{invoice2Total}},
  "mode": "bitcoin",
  "referenceNo": "X"
}
```

### 191. Record payment ✓ (hospital A becomes active)

**POST** `{{api}}/invoices/{{invoice2Id}}/payment`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "paymentDate": "{{today}}",
  "amount": {{invoice2Total}},
  "mode": "upi",
  "referenceNo": "UTR{{tag}}",
  "remarks": "Paid via UPI"
}
```

### 192. Hospital A is now active ✓

**GET** `{{api}}/hospitals/{{hospitalId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 193. Record payment again → 422

**POST** `{{api}}/invoices/{{invoice2Id}}/payment`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "paymentDate": "{{today}}",
  "amount": {{invoice2Total}},
  "mode": "cash"
}
```

### 194. Edit a paid invoice → 422

**PATCH** `{{api}}/invoices/{{invoice2Id}}`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "notes": "x"
}
```

### 195. Cancel a paid invoice → 422

**POST** `{{api}}/invoices/{{invoice2Id}}/cancel`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "x"
}
```

### 196. Create draft to cancel ✓

**POST** `{{api}}/invoices`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "hospitalId": "{{hospitalId}}",
  "notes": "To be cancelled"
}
```
**Saves:** `invoice3Id` ← `data.id`

### 197. Cancel – no reason → 400

**POST** `{{api}}/invoices/{{invoice3Id}}/cancel`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 198. Cancel draft ✓ (keeps its number)

**POST** `{{api}}/invoices/{{invoice3Id}}/cancel`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "Raised by mistake"
}
```

### 199. Cancel again → 422

**POST** `{{api}}/invoices/{{invoice3Id}}/cancel`  
**Expected:** 422

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "again"
}
```

### 200. Generate renewal invoices ✓

**POST** `{{api}}/invoices/generate-renewals`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "daysAhead": 30
}
```

### 201. Generate renewals – daysAhead 0 → 400

**POST** `{{api}}/invoices/generate-renewals`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "daysAhead": 0
}
```

### 202. Export invoices (Excel) ✓

**GET** `{{api}}/invoices/export?hospitalId={{hospitalId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 203. Payment webhook – bad signature → 401

**POST** `{{api}}/payments/webhook`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
X-Razorpay-Signature: deadbeef
```
**Body (raw JSON)**
```json
{
  "event": "payment.captured",
  "payload": {}
}
```

### 204. Payment webhook – valid signature ✓

**POST** `{{api}}/payments/webhook`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
X-Razorpay-Signature: {{webhookSig}}
```
**Body (raw JSON)**
```json
{
  "event": "order.paid",
  "payload": {
    "order": {
      "entity": {
        "id": "order_postman_{{tag}}"
      }
    },
    "payment": {
      "entity": {
        "id": "pay_postman_{{tag}}"
      }
    }
  }
}
```
> Signed with webhookSecret (saved on the payment gateway card in folder 02). No invoice has this order ID, so nothing changes; the 200 proves the signature check.


## 08 Global Masters

Spec 8.

### 205. Create diagnosis ✓

**POST** `{{api}}/masters/diagnosis`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-DX-{{tag}}",
  "name": "Typhoid fever",
  "data": {
    "category": "Infectious",
    "chapter": "I"
  },
  "status": "active"
}
```
**Saves:** `diagnosisId` ← `data.id`

### 206. Create drug ✓

**POST** `{{api}}/masters/drug`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-DRUG-{{tag}}",
  "name": "Ibuprofen",
  "data": {
    "brand_names": [
      "Brufen"
    ],
    "strength": "400 mg",
    "dosage_form": "Tablet",
    "route": "Oral",
    "schedule": "H",
    "hsn_code": "3004",
    "gst_percent": 12
  },
  "status": "active"
}
```
**Saves:** `drugId` ← `data.id`

### 207. Create lab_test ✓

**POST** `{{api}}/masters/lab_test`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-LAB-{{tag}}",
  "name": "Fasting blood sugar",
  "data": {
    "department": "biochemistry",
    "sample_type": "Serum",
    "container": "Grey top",
    "unit": "mg/dL",
    "normal_range_text": "70-110",
    "method": "GOD-POD"
  },
  "status": "active"
}
```
**Saves:** `lab_testId` ← `data.id`

### 208. Create radiology ✓

**POST** `{{api}}/masters/radiology`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-RAD-{{tag}}",
  "name": "CT Head plain",
  "data": {
    "modality": "CT",
    "body_part": "Head",
    "contrast_required": "no",
    "preparation_instructions": "Remove metal objects"
  },
  "status": "active"
}
```
**Saves:** `radiologyId` ← `data.id`

### 209. Create speciality ✓

**POST** `{{api}}/masters/speciality`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-SP-{{tag}}",
  "name": "Cardiology",
  "data": {
    "description": "Heart care"
  },
  "status": "active"
}
```
**Saves:** `specialityId` ← `data.id`

### 210. Create department ✓

**POST** `{{api}}/masters/department`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-DEP-{{tag}}",
  "name": "Emergency",
  "data": {
    "type": "clinical"
  },
  "status": "active"
}
```
**Saves:** `departmentId` ← `data.id`

### 211. List diagnosis ✓

**GET** `{{api}}/masters/diagnosis`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 212. List drug ✓

**GET** `{{api}}/masters/drug`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 213. List lab_test ✓

**GET** `{{api}}/masters/lab_test`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 214. List radiology ✓

**GET** `{{api}}/masters/radiology`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 215. List speciality ✓

**GET** `{{api}}/masters/speciality`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 216. List department ✓

**GET** `{{api}}/masters/department`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 217. List drug – filter schedule=H&status=active ✓

**GET** `{{api}}/masters/drug?schedule=H&status=active&search=PM-DRUG-{{tag}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 218. List radiology – filter modality=CT ✓

**GET** `{{api}}/masters/radiology?modality=CT`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 219. List lab_test – filter department ✓

**GET** `{{api}}/masters/lab_test?department=biochemistry`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 220. List diagnosis – filter category ✓

**GET** `{{api}}/masters/diagnosis?category=Infectious`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 221. List department – filter type=clinical ✓

**GET** `{{api}}/masters/department?type=clinical`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 222. Unknown master type → 400

**GET** `{{api}}/masters/vehicles`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 223. Create – invalid schedule → 400

**POST** `{{api}}/masters/drug`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-BAD-{{tag}}",
  "name": "Bad",
  "data": {
    "schedule": "ZZ"
  }
}
```

### 224. Create – duplicate code → 409

**POST** `{{api}}/masters/drug`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-DRUG-{{tag}}",
  "name": "Dup"
}
```

### 225. Create – missing name → 400

**POST** `{{api}}/masters/drug`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-NONAME-{{tag}}"
}
```

### 226. Create – unknown field is dropped ✓

**POST** `{{api}}/masters/speciality`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-SP2-{{tag}}",
  "name": "Neurology",
  "data": {
    "description": "Brain",
    "junk": "x"
  }
}
```

### 227. Edit drug ✓

**PATCH** `{{api}}/masters/drug/{{drugId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "Ibuprofen (edited)",
  "data": {
    "strength": "200 mg"
  }
}
```

### 228. Edit – same code as an item of another type ✓ (allowed)

**PATCH** `{{api}}/masters/radiology/{{radiologyId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-DRUG-{{tag}}"
}
```
> Codes are unique within a type only.

### 229. Edit – code used in same type → 409

**PATCH** `{{api}}/masters/speciality/{{specialityId}}`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "code": "PM-SP2-{{tag}}"
}
```

### 230. Edit – invalid modality → 400

**PATCH** `{{api}}/masters/radiology/{{radiologyId}}`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "data": {
    "modality": "PET"
  }
}
```

### 231. Edit unknown item → 404

**PATCH** `{{api}}/masters/drug/00000000-0000-0000-0000-000000000000`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "name": "x"
}
```

### 232. Deactivate drug ✓

**PATCH** `{{api}}/masters/drug/{{drugId}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "inactive"
}
```

### 233. Activate drug ✓

**PATCH** `{{api}}/masters/drug/{{drugId}}/status`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "active"
}
```

### 234. Download diagnosis import template ✓

**GET** `{{api}}/masters/diagnosis/template`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 235. Download drug import template ✓

**GET** `{{api}}/masters/drug/template`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 236. Download lab_test import template ✓

**GET** `{{api}}/masters/lab_test/template`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 237. Download radiology import template ✓

**GET** `{{api}}/masters/radiology/template`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 238. Download speciality import template ✓

**GET** `{{api}}/masters/speciality/template`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 239. Download department import template ✓

**GET** `{{api}}/masters/department/template`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 240. Import drugs – validate ✓ (2 valid, 3 errors)

**POST** `{{api}}/masters/drug/import`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
file (file): files/masters-drug-import.xlsx
```
**Saves:** `mastersCacheKey` ← `data.cacheKey`

### 241. Import – confirm with rows from the client → 400

**POST** `{{api}}/masters/drug/import/confirm`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "rows": [
    {
      "code": "FORGED",
      "name": "Forged"
    }
  ]
}
```

### 242. Import – confirm ✓

**POST** `{{api}}/masters/drug/import/confirm`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "cacheKey": "{{mastersCacheKey}}"
}
```

### 243. Import – confirm same key again → 400

**POST** `{{api}}/masters/drug/import/confirm`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "cacheKey": "{{mastersCacheKey}}"
}
```

### 244. Import – not an .xlsx → 400

**POST** `{{api}}/masters/drug/import`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
file (file): files/attachment.txt
```

### 245. Export diagnosis (Excel) ✓

**GET** `{{api}}/masters/diagnosis/export`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 246. Export drug (Excel) ✓

**GET** `{{api}}/masters/drug/export`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 247. Export lab_test (Excel) ✓

**GET** `{{api}}/masters/lab_test/export`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 248. Export radiology (Excel) ✓

**GET** `{{api}}/masters/radiology/export`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 249. Export speciality (Excel) ✓

**GET** `{{api}}/masters/speciality/export`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 250. Export department (Excel) ✓

**GET** `{{api}}/masters/department/export`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```


## 09 Support – Tickets

Spec 10.1–10.2. Ticket emails go to hospital A's "+" address.

### 251. Create ticket with attachment ✓

**POST** `{{api}}/tickets`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
subject (text): Admin cannot log in
description (text): Locked out since morning
category (text): login
priority (text): high
raisedByName (text): Front desk
raisedByContact (text): {{m3}}
attachments (file): files/attachment.txt
```
**Saves:** `ticketId` ← `data.id`

### 252. Create – missing subject → 400

**POST** `{{api}}/tickets`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
description (text): Locked out since morning
category (text): login
priority (text): high
raisedByName (text): Front desk
raisedByContact (text): {{m3}}
attachments (file): files/attachment.txt
```

### 253. Create – invalid priority → 400

**POST** `{{api}}/tickets`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
subject (text): Admin cannot log in
description (text): Locked out since morning
category (text): login
priority (text): urgent
raisedByName (text): Front desk
raisedByContact (text): {{m3}}
attachments (file): files/attachment.txt
```

### 254. Create – unknown hospital → 404

**POST** `{{api}}/tickets`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): 00000000-0000-0000-0000-000000000000
subject (text): Admin cannot log in
description (text): Locked out since morning
category (text): login
priority (text): high
raisedByName (text): Front desk
raisedByContact (text): {{m3}}
```

### 255. Create with an .xlsx attachment ✓

**POST** `{{api}}/tickets`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
subject (text): Admin cannot log in
description (text): Locked out since morning
category (text): login
priority (text): high
raisedByName (text): Front desk
raisedByContact (text): {{m3}}
attachments (file): files/masters-drug-import.xlsx
```

### 256. Create – attachment with a fake extension → 400

**POST** `{{api}}/tickets`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
subject (text): Admin cannot log in
description (text): Locked out since morning
category (text): login
priority (text): high
raisedByName (text): Front desk
raisedByContact (text): {{m3}}
attachments (file): files/not-an-image.pdf [Content-Type image/png]
```
> File named .pdf but sent as image/png: type and extension must match.

### 257. List tickets ✓

**GET** `{{api}}/tickets`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 258. List – status, priority, hospital, search ✓

**GET** `{{api}}/tickets?status=open&priority=high&hospitalId={{hospitalId}}&search=log`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 259. List – SLA breached ✓

**GET** `{{api}}/tickets?slaBreached=true`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 260. List – assigned to, date range ✓

**GET** `{{api}}/tickets?assignedTo={{engUserId}}&dateFrom={{today}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 261. Get ticket ✓ (conversation + SLA)

**GET** `{{api}}/tickets/{{ticketId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 262. Get unknown ticket → 404

**GET** `{{api}}/tickets/00000000-0000-0000-0000-000000000000`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 263. Reply to hospital ✓ (emails TICKET_UPDATE)

**POST** `{{api}}/tickets/{{ticketId}}/messages`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "kind": "reply",
  "text": "We are checking your account."
}
```

### 264. Add internal note ✓ (not emailed)

**POST** `{{api}}/tickets/{{ticketId}}/messages`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "kind": "internal",
  "text": "Looks like a lockout."
}
```

### 265. Message – invalid kind → 400

**POST** `{{api}}/tickets/{{ticketId}}/messages`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "kind": "sms",
  "text": "x"
}
```

### 266. Assign to support engineer ✓

**PATCH** `{{api}}/tickets/{{ticketId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "assignedTo": "{{engUserId}}"
}
```

### 267. Assign to finance user → 400

**PATCH** `{{api}}/tickets/{{ticketId}}`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "assignedTo": "{{finUserId}}"
}
```

### 268. Change priority (SLA recalculated) ✓

**PATCH** `{{api}}/tickets/{{ticketId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "priority": "critical"
}
```

### 269. Change status to in_progress ✓ (emails TICKET_UPDATE)

**PATCH** `{{api}}/tickets/{{ticketId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "in_progress"
}
```

### 270. Change status – invalid → 400

**PATCH** `{{api}}/tickets/{{ticketId}}`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "done"
}
```

### 271. Request support access ✓

**POST** `{{api}}/tickets/{{ticketId}}/access-request`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "Check user settings",
  "hours": 2
}
```

### 272. Request access again → 409

**POST** `{{api}}/tickets/{{ticketId}}/access-request`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "Again",
  "hours": 1
}
```

### 273. Request access – 9 hours → 400

**POST** `{{api}}/tickets/{{ticketId}}/access-request`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "Too long",
  "hours": 9
}
```

### 274. Revoke pending request ✓

**POST** `{{api}}/tickets/{{ticketId}}/access-revoke`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 275. Revoke again → 409

**POST** `{{api}}/tickets/{{ticketId}}/access-revoke`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 276. Request support access again ✓ (for folder 12)

**POST** `{{api}}/tickets/{{ticketId}}/access-request`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "Need to inspect settings",
  "hours": 1
}
```


## 10 Support – Data Import

Spec 10.3. Uses hospital A.

### 277. Download patients template ✓

**GET** `{{api}}/imports/template/patients`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 278. Download staff template ✓

**GET** `{{api}}/imports/template/staff`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 279. Download price_list template ✓

**GET** `{{api}}/imports/template/price_list`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 280. Download drug_stock template ✓

**GET** `{{api}}/imports/template/drug_stock`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 281. Download template – unknown type → 400

**GET** `{{api}}/imports/template/vehicles`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 282. Upload patients – validate ✓ (2 valid, 3 failed)

**POST** `{{api}}/imports`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
importType (text): patients
file (file): files/import-patients.xlsx
```
**Saves:** `importId` ← `data.importId`

### 283. Upload – no file → 400

**POST** `{{api}}/imports`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
importType (text): patients
```

### 284. Upload – invalid import type → 400

**POST** `{{api}}/imports`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
importType (text): vehicles
file (file): files/import-patients.xlsx
```

### 285. Upload – not an .xlsx → 400

**POST** `{{api}}/imports`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
importType (text): patients
file (file): files/attachment.txt
```

### 286. List imports ✓

**GET** `{{api}}/imports`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 287. List – hospital, type, status ✓

**GET** `{{api}}/imports?hospitalId={{hospitalId}}&importType=patients&status=validated`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 288. Download error file ✓

**GET** `{{api}}/imports/{{importId}}/errors`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 289. Confirm import ✓ (runs in background)

**POST** `{{api}}/imports/{{importId}}/confirm`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 290. Confirm again → 409

**POST** `{{api}}/imports/{{importId}}/confirm`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 291. Upload price list ✓ (to cancel)

**POST** `{{api}}/imports`  
**Expected:** 201

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Body (form-data)**
```
hospitalId (text): {{hospitalId}}
importType (text): price_list
file (file): files/import-price-list.xlsx
```
**Saves:** `import2Id` ← `data.importId`

### 292. Cancel import ✓

**POST** `{{api}}/imports/{{import2Id}}/cancel`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 293. Confirm a cancelled import → 409

**POST** `{{api}}/imports/{{import2Id}}/confirm`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 294. Cancel again → 409

**POST** `{{api}}/imports/{{import2Id}}/cancel`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 295. Import status is completed ✓

**GET** `{{api}}/imports?hospitalId={{hospitalId}}&status=completed`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
> Run a few seconds after "Confirm import".


## 11 Password Requests (hospital admin)

Owner addition: hospital admin forgot-password needs super admin approval.

### 296. Hospital admin – forgot password ✓ (creates a request)

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{hospitalAdminEmail}}"
}
```

### 297. Dashboard shows pending requests ✓

**GET** `{{api}}/dashboard`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 298. List pending requests ✓

**GET** `{{api}}/password-requests?status=pending&search={{hospitalAdminEmailEnc}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Saves:** `pwRequestId` ← `data.data.0.id`

### 299. List – filter by hospital ✓

**GET** `{{api}}/password-requests?hospitalId={{hospitalId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 300. Get request ✓

**GET** `{{api}}/password-requests/{{pwRequestId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 301. Get unknown request → 404

**GET** `{{api}}/password-requests/00000000-0000-0000-0000-000000000000`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 302. Approve ✓ (temporary password returned once + emailed)

**POST** `{{api}}/password-requests/{{pwRequestId}}/approve`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Saves:** `hospitalAdminTemp` ← `data.tempPassword`

### 303. Approve again → 409

**POST** `{{api}}/password-requests/{{pwRequestId}}/approve`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 304. Hospital admin – login with temporary password ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{hospitalAdminEmail}}",
  "password": "{{hospitalAdminTemp}}"
}
```
**Saves:** `haToken` ← `data.accessToken`

### 305. Hospital admin – other endpoints blocked → 403 PASSWORD_CHANGE_REQUIRED

**GET** `{{api}}/dashboard`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{haToken}}
```

### 306. Hospital admin – change password ✓

**POST** `{{api}}/auth/change-password`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{haToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "currentPassword": "{{hospitalAdminTemp}}",
  "newPassword": "Admin#{{tag}}2026",
  "confirmPassword": "Admin#{{tag}}2026"
}
```

### 307. Hospital admin – login with new password ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{hospitalAdminEmail}}",
  "password": "Admin#{{tag}}2026"
}
```
**Saves:** `haToken` ← `data.accessToken`

### 308. Hospital admin – Super Admin API → 403

**GET** `{{api}}/plans`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{haToken}}
```

### 309. Second admin – forgot password ✓

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{hospitalAdmin2Email}}"
}
```

### 310. Find second request ✓

**GET** `{{api}}/password-requests?status=pending&search={{hospitalAdmin2EmailEnc}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Saves:** `pwRequest2Id` ← `data.data.0.id`

### 311. Reject – no reason → 400

**POST** `{{api}}/password-requests/{{pwRequest2Id}}/reject`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 312. Reject ✓ (admin is emailed the reason)

**POST** `{{api}}/password-requests/{{pwRequest2Id}}/reject`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "Please call support from your registered number"
}
```

### 313. Reject again → 409

**POST** `{{api}}/password-requests/{{pwRequest2Id}}/reject`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "reason": "again"
}
```

### 314. List rejected ✓

**GET** `{{api}}/password-requests?status=rejected`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 315. List – invalid status → 400

**GET** `{{api}}/password-requests?status=done`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```


## 12 Hospital-side Support Access Decision

Spec 10.4 hospital endpoint. Uses the hospital admin token from folder 11 and the ticket from folder 09.

### 316. Decision with super admin token → 403

**POST** `{{baseUrl}}/api/v1/hospital/support-access/{{ticketId}}/decision`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "decision": "approve"
}
```

### 317. Decision – invalid value → 400

**POST** `{{baseUrl}}/api/v1/hospital/support-access/{{ticketId}}/decision`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{haToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "decision": "maybe"
}
```

### 318. Hospital admin approves access ✓

**POST** `{{baseUrl}}/api/v1/hospital/support-access/{{ticketId}}/decision`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{haToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "decision": "approve",
  "remarks": "OK for 1 hour"
}
```

### 319. Decide again → 409

**POST** `{{baseUrl}}/api/v1/hospital/support-access/{{ticketId}}/decision`  
**Expected:** 409

**Headers**
```
Authorization: Bearer {{haToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "decision": "reject"
}
```

### 320. Unknown ticket → 404

**POST** `{{baseUrl}}/api/v1/hospital/support-access/00000000-0000-0000-0000-000000000000/decision`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{haToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "decision": "approve"
}
```

### 321. Super admin revokes access early ✓

**POST** `{{api}}/tickets/{{ticketId}}/access-revoke`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 322. Resolve ticket ✓

**PATCH** `{{api}}/tickets/{{ticketId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "resolved"
}
```

### 323. Close ticket ✓

**PATCH** `{{api}}/tickets/{{ticketId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "status": "closed"
}
```


## 13 Dashboard

Spec 4.

### 324. Dashboard ✓ (cards, charts, lists)

**GET** `{{api}}/dashboard`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 325. Dashboard – no token → 401

**GET** `{{api}}/dashboard`  
**Expected:** 401



## 14 Audit Log

Spec 13.

### 326. List audit log ✓ (last 7 days)

**GET** `{{api}}/audit-logs`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```
**Saves:** `auditId` ← `data.data.0.id`

### 327. List – module, action ✓

**GET** `{{api}}/audit-logs?module=hospitals&action=hospital`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 328. List – user, hospital ✓

**GET** `{{api}}/audit-logs?userId={{saUserId}}&hospitalId={{hospitalId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 329. List – date range ✓

**GET** `{{api}}/audit-logs?dateFrom={{today}}&dateTo={{today}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 330. List – IP ✓

**GET** `{{api}}/audit-logs?ip=::1`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 331. List – invalid date → 400

**GET** `{{api}}/audit-logs?dateFrom=notadate`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 332. Get entry ✓ (old and new values)

**GET** `{{api}}/audit-logs/{{auditId}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 333. Get unknown entry → 404

**GET** `{{api}}/audit-logs/999999999`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 334. Get non-numeric id → 404

**GET** `{{api}}/audit-logs/abc`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 335. Export CSV ✓

**GET** `{{api}}/audit-logs/export?dateFrom={{today}}`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 336. Delete entry → 404 (read-only)

**DELETE** `{{api}}/audit-logs/{{auditId}}`  
**Expected:** 404

**Headers**
```
Authorization: Bearer {{saToken}}
```


## 15 Roles & Permissions (needs passwords from your inbox)

Spec 15.3. Open the welcome emails for the "+eng" and "+fin" users created in folder 05 and paste each temporary password into engTempPassword / finTempPassword. Then run this folder.

### 337. Eng – login with temporary password ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{engEmail}}",
  "password": "{{engTempPassword}}"
}
```
**Saves:** `engToken` ← `data.accessToken`

### 338. Eng – change password ✓

**POST** `{{api}}/auth/change-password`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{engToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "currentPassword": "{{engTempPassword}}",
  "newPassword": "Eng#{{tag}}2026",
  "confirmPassword": "Eng#{{tag}}2026"
}
```

### 339. Eng – login with new password ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{engEmail}}",
  "password": "Eng#{{tag}}2026"
}
```
**Saves:** `engToken` ← `data.accessToken`

### 340. Fin – login with temporary password ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "{{finTempPassword}}"
}
```
**Saves:** `finToken` ← `data.accessToken`

### 341. Fin – change password ✓

**POST** `{{api}}/auth/change-password`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{finToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "currentPassword": "{{finTempPassword}}",
  "newPassword": "Fin#{{tag}}2026",
  "confirmPassword": "Fin#{{tag}}2026"
}
```

### 342. Fin – login with new password ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "Fin#{{tag}}2026"
}
```
**Saves:** `finToken` ← `data.accessToken`

### 343. Support engineer – GET /dashboard → 200 allowed

**GET** `{{api}}/dashboard`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 344. Support engineer – GET /hospitals → 200 allowed

**GET** `{{api}}/hospitals`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 345. Support engineer – POST /hospitals → 403 denied

**POST** `{{api}}/hospitals`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 346. Support engineer – GET /plans → 403 denied

**GET** `{{api}}/plans`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 347. Support engineer – GET /modules → 200 allowed

**GET** `{{api}}/modules`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 348. Support engineer – GET /invoices → 403 denied

**GET** `{{api}}/invoices`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 349. Support engineer – GET /masters/drug → 200 allowed

**GET** `{{api}}/masters/drug`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 350. Support engineer – POST /masters/drug → 403 denied

**POST** `{{api}}/masters/drug`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 351. Support engineer – GET /templates → 200 allowed

**GET** `{{api}}/templates`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 352. Support engineer – POST /templates → 403 denied

**POST** `{{api}}/templates`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 353. Support engineer – GET /tickets → 200 allowed

**GET** `{{api}}/tickets`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 354. Support engineer – POST /tickets → 400 allowed (allowed; empty body fails validation)

**POST** `{{api}}/tickets`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{engToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 355. Support engineer – GET /imports → 200 allowed

**GET** `{{api}}/imports`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 356. Support engineer – GET /settings → 403 denied

**GET** `{{api}}/settings`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 357. Support engineer – GET /users → 403 denied

**GET** `{{api}}/users`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 358. Support engineer – GET /audit-logs → 403 denied

**GET** `{{api}}/audit-logs`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 359. Support engineer – GET /password-requests → 403 denied

**GET** `{{api}}/password-requests`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{engToken}}
```

### 360. Finance – GET /dashboard → 200 allowed

**GET** `{{api}}/dashboard`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 361. Finance – GET /hospitals → 200 allowed

**GET** `{{api}}/hospitals`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 362. Finance – POST /hospitals → 403 denied

**POST** `{{api}}/hospitals`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 363. Finance – GET /plans → 200 allowed

**GET** `{{api}}/plans`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 364. Finance – POST /plans → 403 denied

**POST** `{{api}}/plans`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 365. Finance – GET /modules → 200 allowed

**GET** `{{api}}/modules`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 366. Finance – GET /invoices → 200 allowed

**GET** `{{api}}/invoices`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 367. Finance – POST /invoices → 400 allowed (allowed; empty body fails validation)

**POST** `{{api}}/invoices`  
**Expected:** 400

**Headers**
```
Authorization: Bearer {{finToken}}
Content-Type: application/json
```
**Body (raw JSON)**
```json
{}
```

### 368. Finance – GET /masters/drug → 403 denied

**GET** `{{api}}/masters/drug`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 369. Finance – GET /templates → 403 denied

**GET** `{{api}}/templates`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 370. Finance – GET /tickets → 403 denied

**GET** `{{api}}/tickets`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 371. Finance – GET /imports → 403 denied

**GET** `{{api}}/imports`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 372. Finance – GET /settings → 403 denied

**GET** `{{api}}/settings`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 373. Finance – GET /users → 403 denied

**GET** `{{api}}/users`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 374. Finance – GET /audit-logs → 403 denied

**GET** `{{api}}/audit-logs`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 375. Finance – GET /password-requests → 403 denied

**GET** `{{api}}/password-requests`  
**Expected:** 403

**Headers**
```
Authorization: Bearer {{finToken}}
```

### 376. Lockout – wrong password attempt 1/5 → 401 INVALID_CREDENTIALS

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "Wrong#Pass1"
}
```

### 377. Lockout – wrong password attempt 2/5 → 401 INVALID_CREDENTIALS

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "Wrong#Pass1"
}
```

### 378. Lockout – wrong password attempt 3/5 → 401 INVALID_CREDENTIALS

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "Wrong#Pass1"
}
```

### 379. Lockout – wrong password attempt 4/5 → 401 INVALID_CREDENTIALS

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "Wrong#Pass1"
}
```

### 380. Lockout – wrong password attempt 5/5 → 401 ACCOUNT_LOCKED

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "Wrong#Pass1"
}
```

### 381. Lockout – correct password while locked → 401 ACCOUNT_LOCKED

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "Fin#{{tag}}2026"
}
```

### 382. Super admin unlocks ✓

**POST** `{{api}}/users/{{finUserId}}/unlock`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 383. Login after unlock ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{finEmail}}",
  "password": "Fin#{{tag}}2026"
}
```


## 16 Security

Spec 15.4.

### 384. Malformed JSON → 400

**POST** `{{api}}/auth/login`  
**Expected:** 400

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{"emailOrMobile": "x", "password": 
```

### 385. Body over 1 MB → 413

**POST** `{{api}}/auth/login`  
**Expected:** 413

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{bigText}}",
  "password": "x"
}
```

### 386. Security headers present (helmet) ✓

**GET** `{{baseUrl}}/health`  
**Expected:** 200


### 387. Import files are not public → 404

**GET** `{{baseUrl}}/uploads/imports/anything.xlsx`  
**Expected:** 404


### 388. Ticket attachments need login → 401

**GET** `{{baseUrl}}/uploads/tickets/anything.txt`  
**Expected:** 401



## 17 Rate limits (run last, with DISABLE_RATE_LIMITS=false)

Spec 15.4. Set DISABLE_RATE_LIMITS=false in .env and restart the server. These block your IP for login (15 min) and forgot password (1 hour).

### 389. Per-account login limit – attempt 1/6 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-account@example.com",
  "password": "Wrong#Pass1"
}
```

### 390. Per-account login limit – attempt 2/6 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-account@example.com",
  "password": "Wrong#Pass1"
}
```

### 391. Per-account login limit – attempt 3/6 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-account@example.com",
  "password": "Wrong#Pass1"
}
```

### 392. Per-account login limit – attempt 4/6 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-account@example.com",
  "password": "Wrong#Pass1"
}
```

### 393. Per-account login limit – attempt 5/6 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-account@example.com",
  "password": "Wrong#Pass1"
}
```

### 394. Per-account login limit – attempt 6/6 → 429

**POST** `{{api}}/auth/login`  
**Expected:** 429

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-account@example.com",
  "password": "Wrong#Pass1"
}
```
> 5 per 15 minutes per account.

### 395. Per-IP login limit – attempt 1/5 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-ip1@example.com",
  "password": "Wrong#Pass1"
}
```

### 396. Per-IP login limit – attempt 2/5 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-ip2@example.com",
  "password": "Wrong#Pass1"
}
```

### 397. Per-IP login limit – attempt 3/5 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-ip3@example.com",
  "password": "Wrong#Pass1"
}
```

### 398. Per-IP login limit – attempt 4/5 → 401

**POST** `{{api}}/auth/login`  
**Expected:** 401

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-ip4@example.com",
  "password": "Wrong#Pass1"
}
```

### 399. Per-IP login limit – attempt 5/5 → 429

**POST** `{{api}}/auth/login`  
**Expected:** 429

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-ip5@example.com",
  "password": "Wrong#Pass1"
}
```
> 10 per 15 minutes per IP: the 6 attempts above plus these make the 11th request.

### 400. Forgot password limit – attempt 1/4 → 200

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-forgot@example.com"
}
```

### 401. Forgot password limit – attempt 2/4 → 200

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-forgot@example.com"
}
```

### 402. Forgot password limit – attempt 3/4 → 200

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-forgot@example.com"
}
```

### 403. Forgot password limit – attempt 4/4 → 429

**POST** `{{api}}/auth/forgot-password`  
**Expected:** 429

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "ratelimit-forgot@example.com"
}
```
> 3 per hour per IP and per account.


## 18 Logout (run last)

Spec 3.4.

### 404. Logout ✓ (revokes current session)

**POST** `{{api}}/auth/logout`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 405. Refresh after logout → 401

**POST** `{{api}}/auth/refresh`  
**Expected:** 401


### 406. Login again ✓

**POST** `{{api}}/auth/login`  
**Expected:** 200

**Headers**
```
Content-Type: application/json
```
**Body (raw JSON)**
```json
{
  "emailOrMobile": "{{saEmail}}",
  "password": "{{saPassword}}"
}
```
**Saves:** `saToken` ← `data.accessToken`

### 407. Logout from all devices ✓

**POST** `{{api}}/auth/logout-all`  
**Expected:** 200

**Headers**
```
Authorization: Bearer {{saToken}}
```

### 408. Refresh after logout-all → 401

**POST** `{{api}}/auth/refresh`  
**Expected:** 401


