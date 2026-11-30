# Complete Postman Collection Guide: Hospital IT Department Actions

> **Environment Setup:**  
> - `{{baseUrl}}`: `http://localhost:3000`  
> - `{{token}}`: Bearer JWT token returned by Action 1.1 (IT Login)  
> - **Direct Concrete IDs**: Pre-filled into URLs so no manual variable substitution is needed.  
> - Formatted with individual copyable code blocks matching the reference UI cards.

---

# Module 1: Authentication

### 1.1 Title:

```text
IT Staff Login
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
  "email": "itadmin@citycare.com",
  "password": "Password@123"
}
```

---


# Module 2: Dashboard & Real-Time Telemetry

### 2.1 Title:

```text
Get Aggregated IT Executive Dashboard Metrics
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/dashboard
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
Subscribe to Real-Time IT Event Telemetry Stream (SSE)
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/updates
```

### Headers:
```http
Authorization: Bearer {{token}}
Accept: text/event-stream
```

### JSON Body:
```json
{}
```

---


# Module 3: Hardware Device Management

### 3.1 Title:

```text
List Filtered Hardware Devices
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices?status=working&type=desktop&page=1&limit=20&q=DELL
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
Create and Register New Hardware Asset
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "asset_tag": "ASSET-IT-2026-0100",
  "device_type": "desktop",
  "name": "Dell OptiPlex 7090 Micro",
  "make": "Dell",
  "model": "OptiPlex 7090",
  "serial_no": "SN-DEL-9876543210",
  "status": "working",
  "location_id": "492ab3ee-0ee9-4dc6-82b3-a70d28d43efa",
  "capabilities": {
    "ram": "16GB",
    "storage": "512GB SSD",
    "os": "Ubuntu 24.04 LTS"
  }
}
```

---

### 3.3 Title:

```text
Export All Hardware Devices to Excel Spreadsheet
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/export
```

### Headers:
```http
Authorization: Bearer {{token}}
Accept: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
```

### JSON Body:
```json
{}
```

---

### 3.4 Title:

```text
Download Standard Hardware Import Template (.xlsx)
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/import/template
```

### Headers:
```http
Authorization: Bearer {{token}}
Accept: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
```

### JSON Body:
```json
{}
```

---

### 3.5 Title:

```text
Confirm and Commit Hardware Batch Import
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/import/a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d/confirm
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
List Pending Employee Exit Clearance Hardware Collections
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/exit-collections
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

### 3.7 Title:

```text
Complete Hardware Clearance for Resigning Employee
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/exit-collections/0962b631-d473-4e5f-a1f1-89fd4a1e6d12/complete
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "recoveredDeviceIds": [
    "710b26e0-af79-4a46-a894-77c35776a393"
  ],
  "damageNotes": "Device inspected, power adapter and dock returned in good condition",
  "allAssetsAccountedFor": true
}
```

---

### 3.8 Title:

```text
Get Hardware Device Details by ID
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393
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

### 3.9 Title:

```text
Update Hardware Device Specifications
```

### Method:
`PATCH`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "name": "Dell OptiPlex 7090 - Upgraded RAM",
  "capabilities": {
    "ram": "32GB",
    "storage": "1TB SSD",
    "upgraded": true
  }
}
```

---

### 3.10 Title:

```text
Relocate Hardware Device to New Ward or Location
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/move
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "locationId": "c27c0b32-fdd2-4112-9180-1ea2464334bb",
  "reason": "Reassigned to CT Scanner Suite 1"
}
```

---

### 3.11 Title:

```text
Issue Hardware Device to Staff Member
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/issue
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "employeeId": "0962b631-d473-4e5f-a1f1-89fd4a1e6d12",
  "notes": "Handed over to Nurse In-charge for mobile charting"
}
```

---

### 3.12 Title:

```text
Return Hardware Device to IT Inventory Stock
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/return
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "condition": "Good physical condition, factory reset completed",
  "status": "spare"
}
```

---

### 3.13 Title:

```text
Update Hardware Operational Status
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/status
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "status": "down",
  "reason": "Network card unresponsive; diagnostic tests required",
  "createIncident": false
}
```

---

### 3.14 Title:

```text
Send Hardware Asset to External Vendor for Repair
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/repair
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "vendor": "Dell Certified Enterprise Support",
  "reason": "Motherboard power rail intermittent failure",
  "expectedBack": "2026-12-05",
  "note": "RMA Ticket #DELL-IND-998812"
}
```

---

### 3.15 Title:

```text
Return Hardware Asset from Repair Vendor Back to Stock
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/repair/return
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "status": "working",
  "note": "Motherboard replaced under manufacturer warranty, burn-in tests passed"
}
```

---

### 3.16 Title:

```text
Retire and Decommission Hardware Asset
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/retire
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "End-of-life hardware, obsolete processor incompatible with security compliance standards"
}
```

---

### 3.17 Title:

```text
Get Complete Audit and Maintenance History for Hardware Asset
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/devices/710b26e0-af79-4a46-a894-77c35776a393/history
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


# Module 4: Workstation & Print Mapping

### 4.1 Title:

```text
List All Clinical and Administrative Locations Hierarchy
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/mapping/places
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
Resolve Effective Printers for Location and Print Type
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/mapping/resolve?locationId=492ab3ee-0ee9-4dc6-82b3-a70d28d43efa&printType=discharge_summary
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
Get Configured Print Mappings for Location
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/mapping/492ab3ee-0ee9-4dc6-82b3-a70d28d43efa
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
Update Printer Mappings for Location
```

### Method:
`PUT`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/mapping/492ab3ee-0ee9-4dc6-82b3-a70d28d43efa
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "default_printer_id": "710b26e0-af79-4a46-a894-77c35776a393",
  "backup_printer_id": "710b26e0-af79-4a46-a894-77c35776a393",
  "by_type": {
    "wristband": {
      "device_id": "710b26e0-af79-4a46-a894-77c35776a393",
      "label_size": "25x280mm"
    },
    "discharge_summary": {
      "device_id": "710b26e0-af79-4a46-a894-77c35776a393",
      "paper_size": "A4"
    }
  }
}
```

---

### 4.5 Title:

```text
Dispatch Test Print Job to Verify Hardware Readiness
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/mapping/492ab3ee-0ee9-4dc6-82b3-a70d28d43efa/test-print
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "printType": "discharge_summary"
}
```

---

### 4.6 Title:

```text
Bulk Copy Print Configurations to Target Locations
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/mapping/bulk-copy
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "fromLocationId": "492ab3ee-0ee9-4dc6-82b3-a70d28d43efa",
  "toLocationIds": [
    "c27c0b32-fdd2-4112-9180-1ea2464334bb"
  ]
}
```

---


# Module 5: User Access Support & Threat Watch

### 5.1 Title:

```text
List Staff Users for IT Access Administration
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users?q=doctor&page=1&limit=25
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
Get Comprehensive User Security and Profile Summary
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users/5ed783dd-6c1b-4f56-abcb-001e78429142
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

### 5.3 Title:

```text
Get User Detailed Login History and IP Audits
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users/5ed783dd-6c1b-4f56-abcb-001e78429142/login-history?limit=15&offset=0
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

### 5.4 Title:

```text
Unlock Locked Out User Account
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users/5ed783dd-6c1b-4f56-abcb-001e78429142/unlock
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Doctor verified identity with IT helpdesk via in-person badge verification"
}
```

---

### 5.5 Title:

```text
Administratively Lock User Account
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users/5ed783dd-6c1b-4f56-abcb-001e78429142/lock
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Suspicious login attempts detected from overseas IP address"
}
```

---

### 5.6 Title:

```text
Force Password Reset and Issue Temporary Credentials
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users/5ed783dd-6c1b-4f56-abcb-001e78429142/reset-password
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Official request received following corporate device replacement"
}
```

---

### 5.7 Title:

```text
Kill Switch: Terminate All Active Sessions for Compromised User
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users/5ed783dd-6c1b-4f56-abcb-001e78429142/logout-all
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Security lockdown initiated by IT incident responder"
}
```

---

### 5.8 Title:

```text
Submit User Role or Department Access Request
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users/5ed783dd-6c1b-4f56-abcb-001e78429142/access-request
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "requested_role": "pharmacy_manager",
  "reason": "Assigned as Night Shift Lead Chemist; emergency dispensing overrides required"
}
```

---

### 5.9 Title:

```text
List All Pending and Historical User Access Requests
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/users/access-requests?page=1&limit=20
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

### 5.10 Title:

```text
Get IT Threat Watch and Security Anomaly Telemetry
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/security-watch?window=60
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


# Module 6: Integration Health, Keys & Telemetry

### 6.1 Title:

```text
Get Hospital Integration Health Diagnostics Overview
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/health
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
List External Integration API Keys and Webhook Registries
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/keys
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

### 6.3 Title:

```text
Rotate API Key with 24-Hour Overlap Window
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/keys/lab_interfaces/rotate
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "overlap_minutes": 1440
}
```

---

### 6.4 Title:

```text
Immediately Revoke Secondary Grace-Period API Key
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/keys/lab_interfaces/revoke-secondary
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

### 6.5 Title:

```text
Update Integration Whitelisted IP CIDR Ranges
```

### Method:
`PUT`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/keys/lab_interfaces/allowed-ips
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "allowed_ips": [
    "10.20.30.0/24",
    "192.168.100.50/32",
    "203.0.113.15/32"
  ]
}
```

---

### 6.6 Title:

```text
Get Live Integration Event Log Stream
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/events?status=failure&page=1&limit=25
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
Get Payload and Error Trace for Specific Integration Event
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/events/f7e6d5c4-b3a2-4190-8765-fedcba098765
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

### 6.8 Title:

```text
Replay and Resend Failed Integration Payload
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/events/f7e6d5c4-b3a2-4190-8765-fedcba098765/retry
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

### 6.9 Title:

```text
Escalate Repeated Integration Failure to Platform Support Ticket
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/integrations/lab_interfaces/platform-ticket
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "subject": "ABDM Health ID gateway recurring 504 Gateway Timeout",
  "description": "Persistent gateway timeout on OTP verification during night shift operations",
  "priority": "high"
}
```

---


# Module 7: IT Tickets & Helpdesk Queue

### 7.1 Title:

```text
Create Internal Helpdesk Ticket by IT Staff
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "category": "computer",
  "title": "ICU Ventilator Central Monitor Display Glitch",
  "description": "Screen 3 on bed 4 flickering intermittently during telemetry updates",
  "priority": "urgent",
  "locationId": "492ab3ee-0ee9-4dc6-82b3-a70d28d43efa",
  "deviceId": "710b26e0-af79-4a46-a894-77c35776a393"
}
```

---

### 7.2 Title:

```text
List IT Tickets Queue with Priority and SLA Filters
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets?status=pending&priority=urgent&page=1&limit=20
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

### 7.3 Title:

```text
Get Ticket Full Details, Thread History, and Audit Trail
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc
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

### 7.4 Title:

```text
Update Ticket Metadata (Priority, Category, Description)
```

### Method:
`PATCH`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "priority": "high",
  "category": "computer",
  "description": "Cable reseated; monitoring for 15 minutes before closing"
}
```

---

### 7.5 Title:

```text
Assign IT Ticket to Designated Field Engineer
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/assign
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "userId": "ab9d0ac0-4393-4041-b17d-37a3a636ef52"
}
```

---

### 7.6 Title:

```text
Post Internal Progress Note or Public Comment on Ticket
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/comment
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "text": "Display port connector replaced; signal stable.",
  "visibleToRaiser": true
}
```

---

### 7.7 Title:

```text
Update IT Ticket Lifecycle Status
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/status
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "status": "in_progress",
  "note": "Technician arrived on-site at ICU Ward"
}
```

---

### 7.8 Title:

```text
Associate Hardware Device Asset with Existing Ticket
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/link-device
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "deviceId": "710b26e0-af79-4a46-a894-77c35776a393",
  "markDown": false
}
```

---

### 7.9 Title:

```text
Escalate Ticket to Cloud Platform Tier-3 Support
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/escalate-platform
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "summary": "Database deadlock constraint in message broker queue",
  "description": "Persistent database timeout requiring platform engineer patch",
  "priority": "high"
}
```

---

### 7.10 Title:

```text
Resolve IT Ticket with Formal Root Cause Summary
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/resolve
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "resolution": "Loose HDMI cable seated and secured with bracket; telemetry display verified operational."
}
```

---

### 7.11 Title:

```text
Formally Close Resolved Ticket and Archive
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/close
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

### 7.12 Title:

```text
Reopen Previously Resolved Ticket
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/reopen
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Screen began flickering again 2 hours post-resolution"
}
```

---

### 7.13 Title:

```text
Cancel False Alarm or Invalid Ticket
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/cancel
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "User error; power strip was switched off"
}
```

---


# Module 8: Staff Self-Service Tickets (Any Hospital Staff)

### 8.1 Title:

```text
Raise Support Ticket as Hospital Staff Member
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/me/it/tickets
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "category": "printer",
  "title": "Barcode Label Printer Offline in Pharmacy Dispense Station",
  "description": "Cannot print medication prescription labels; red error LED flashing",
  "locationId": "492ab3ee-0ee9-4dc6-82b3-a70d28d43efa"
}
```

---

### 8.2 Title:

```text
List Staff User's Own Raised Support Tickets
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/me/it/tickets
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

### 8.3 Title:

```text
Get Details and Activity Stream of Own Ticket
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/me/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc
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

### 8.4 Title:

```text
Reply to IT Engineer from Staff Member Ticket View
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/me/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/comment
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "text": "We reloaded the ribbon roll as suggested but the warning light persists."
}
```

---

### 8.5 Title:

```text
Accept IT Resolution and Close Own Ticket as Satisfied
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/me/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/confirm-resolved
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

### 8.6 Title:

```text
Cancel Own Ticket as Staff Member
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/me/it/tickets/8a7b6c5d-4e3f-4210-9876-123456789abc/cancel
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "Resolved on our own by clearing stuck paper sheet"
}
```

---


# Module 9: Downtime & Outage Lifecycle

### 9.1 Title:

```text
Get Current Active Outage or Maintenance Broadcast Status
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/active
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
Schedule Future Planned Maintenance Window
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/schedule
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "maintenance",
  "scheduledStart": "2026-11-25T01:00:00.000Z",
  "expectedEnd": "2026-11-25T04:00:00.000Z",
  "description": "Hospital Core Switch Firmware Upgrade & Database Vacuum. Switch to offline paper requisition forms."
}
```

---

### 9.3 Title:

```text
Declare Emergency Unplanned System Outage
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/declare
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "reason": "network",
  "description": "Storage Area Network (SAN) Volume Degradation. Failover initiated; paper charting mandatory."
}
```

---

### 9.4 Title:

```text
Verify Freshness of Pre-Downtime Ward Census Printouts
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/printouts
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

### 9.5 Title:

```text
Record Shift Readiness Checklist for Downtime Operations
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/readiness-check
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "items": {
    "paper_forms_printed": true,
    "emergency_power_verified": true,
    "offline_kits_distributed": true
  }
}
```

---

### 9.6 Title:

```text
List Historical Downtime and Outage Events
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime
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

### 9.7 Title:

```text
Get Specific Downtime Event Timeline and Incident Details
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/b1c2d3e4-f5a6-47b8-9012-3456789abcde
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

### 9.8 Title:

```text
Generate and Download Post-Downtime Executive Incident PDF Summary
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/b1c2d3e4-f5a6-47b8-9012-3456789abcde/summary
```

### Headers:
```http
Authorization: Bearer {{token}}
Accept: application/pdf
```

### JSON Body:
```json
{}
```

---

### 9.9 Title:

```text
Start Planned Maintenance Window Ahead of Schedule
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/b1c2d3e4-f5a6-47b8-9012-3456789abcde/start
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

### 9.10 Title:

```text
Append Live Update Note to Outage Incident Timeline
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/b1c2d3e4-f5a6-47b8-9012-3456789abcde/note
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "text": "Secondary storage controller synced successfully; running database integrity checks"
}
```

---

### 9.11 Title:

```text
End System Outage and Open Clinical Back-Entry Window
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/b1c2d3e4-f5a6-47b8-9012-3456789abcde/end
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "backEntryHours": 2,
  "note": "Systems online. 2-hour back-entry window opened for clinical wards to key in paper transactions."
}
```

---

### 9.12 Title:

```text
Close Back-Entry Window and Finalize Root-Cause Incident
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/b1c2d3e4-f5a6-47b8-9012-3456789abcde/close-backentry
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "createIncident": true,
  "incidentSummary": "Firmware timeout on disk array controller A"
}
```

---

### 9.13 Title:

```text
Cancel Previously Scheduled Maintenance Window
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/downtime/b1c2d3e4-f5a6-47b8-9012-3456789abcde/cancel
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


# Module 10: Shift Handover Custody

### 10.1 Title:

```text
Auto-Populate Draft Shift Handover from Live System State
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/handover/draft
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
Submit Outgoing IT Shift Handover
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/handover
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "shiftName": "Evening IT Shift",
  "notes": "Evening shift ran smoothly with no major network outages. All spare hardware accounted for.",
  "watchItems": [
    "Monitor PACS sync overnight",
    "Collect clearance laptop from Dr. Roy tomorrow 9 AM"
  ]
}
```

---

### 10.3 Title:

```text
List Historical IT Shift Handover Records
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/handover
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

### 10.4 Title:

```text
Get Shift Handover Details and Inventory Check Breakdown
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/handover/c2d3e4f5-a6b7-48c9-0123-456789abcdef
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

### 10.5 Title:

```text
Incoming IT Technician Custody Acknowledgment (Anti-Self Guard)
```

### Method:
`POST`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/handover/c2d3e4f5-a6b7-48c9-0123-456789abcdef/acknowledge
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "note": "Physical verification of IT spare room and server racks completed. Server keys received."
}
```

---


# Module 11: Operational Reports

### 11.1 Title:

```text
Generate Helpdesk Tickets Resolution and SLA Compliance Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/reports/tickets?from=2026-11-01&to=2026-11-20&format=json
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
Generate Hardware Assets Inventory Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/reports/devices?format=json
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
Generate Workstation and Printer Mapping Audit Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/reports/printers?format=json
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
Generate External Integrations Uptime and Latency Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/reports/integration-uptime?format=json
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
Generate SMS and WhatsApp Outbound Message Delivery Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/reports/message-delivery?from=2026-11-01&to=2026-11-20&format=json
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
Generate User Login Activity and Account Lock Support Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/reports/login-support?format=json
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
Generate Complete Downtime and MTTR History Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/reports/downtime?format=json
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

### 11.8 Title:

```text
Generate Staff Issued Hardware Assets Custody Report
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/reports/assets-issued?format=json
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


# Module 12: System Settings & Policies

### 12.1 Title:

```text
Get Configured Hospital IT System Settings and Alert Thresholds
```

### Method:
`GET`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/settings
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
Update IT Settings, SLA Alert Windows and Auto-Archive Policies
```

### Method:
`PUT`

### URL:
```text
{{baseUrl}}/api/v1/hospital/it/settings
```

### Headers:
```http
Authorization: Bearer {{token}}
Content-Type: application/json
```

### JSON Body:
```json
{
  "auto_close_days": 14,
  "integration_event_retention_days": 30,
  "downtime": {
    "back_entry_hours": 24,
    "banner_text": "Hospital IT Infrastructure Upgrade",
    "printout_max_age_min": 60
  },
  "ticket_targets": {
    "urgent": {
      "response_min": 15,
      "resolve_min": 60
    },
    "high": {
      "response_min": 30,
      "resolve_min": 120
    },
    "normal": {
      "response_min": 60,
      "resolve_min": 480
    },
    "low": {
      "response_min": 120,
      "resolve_min": 1440
    }
  }
}
```

---

