# Machine Interface Keys & Cryptographic Rotation Protocol

## 1. Overview & Purpose

Clinical diagnostic devices and operations hardware—such as Laboratory Analysers (HL7 / ASTM bridges), Radiology PACS archive gateways (DICOM routers), and HR Biometric Attendance terminals—communicate with the hospital backend using HTTP/HTTPS APIs. Because these devices run automated background batch ingestion and real-time telemetry, standard user-interactive sessions (passwords with OTP / MFA) cannot be used.

The **HMS Interface Key Protocol** provides zero-trust machine authentication designed with the following security invariants:
1. **Never Stored in Plaintext:** Keys are stored exclusively as cryptographic SHA-256 hashes (`key_hash`).
2. **One-Time Plaintext Reveal:** Plaintext keys are returned exactly once upon initial generation or rotation. The backend cannot decrypt or reconstruct them later.
3. **Zero-Downtime Reconfiguration (24-Hour Overlap Window):** When an interface key is rotated, the previous key remains valid for 24 hours (`previous_valid_until`). Field technicians can update physical device bridges without dropping incoming lab samples or attendance swipes.
4. **IP Network Whitelisting:** Keys can be locked to trusted local subnets or device IP addresses (`allowed_ips` in CIDR notation, e.g. `192.168.1.0/24`, `10.0.5.21`).
5. **Timing-Attack Resistance:** String comparisons are executed using constant-time cryptographic primitives (`crypto.timingSafeEqual`).

---

## 2. Storage Schema (`hospital_settings`)

Interface keys are stored inside the multi-tenant `hospital_settings` table under dedicated sections for each interface:
- `'lab_interfaces'`: Laboratory analysers (hematology, biochemistry, immunoassay).
- `'pacs'`: Radiology Picture Archiving and Communication Systems (CT, MRI, X-Ray).
- `'hr'`: Biometric fingerprint and facial recognition attendance terminals.

Each key entry stores the following metadata:
```json
{
  "key_hash": "a591a6d40bf420404a011733cfb7b190d62c65bf0bcda32b57b277d9ad9f146e",
  "key_last4": "9b12",
  "created_at": "2026-11-18T08:30:00.000Z",
  "previous_key_hash": "5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8",
  "previous_valid_until": "2026-11-19T08:30:00.000Z",
  "allowed_ips": ["192.168.10.50", "192.168.10.51", "10.1.0.0/16"],
  "rotated_by": "85a78c20-67ee-4df2-9778-ad0a58043ab5",
  "rotated_at": "2026-11-18T08:30:00.000Z"
}
```

---

## 3. Cryptographic Lifecycle

### Step 1: Key Generation & Hashing
When an interface key is created or rotated by an `it_admin`:
1. A cryptographically secure random token is generated:
   ```ts
   const plainKey = `hms_ifk_${crypto.randomBytes(32).toString('hex')}`;
   ```
2. The SHA-256 hash is computed:
   ```ts
   const keyHash = crypto.createHash('sha256').update(plainKey).digest('hex');
   ```
3. The last 4 characters are extracted for administrative audit display:
   ```ts
   const keyLast4 = plainKey.slice(-4);
   ```

### Step 2: Graceful 24-Hour Overlap Window
If a key already existed for the interface:
1. The current `key_hash` is copied to `previous_key_hash`.
2. `previous_valid_until` is set to `Date.now() + 24 * 60 * 60 * 1000` (24 hours).
3. The new `key_hash` is saved as the primary key.
4. An audit log event (`interface_key.rotate`) records the technician UUID, interface type, and timestamp.
5. The API response returns the plaintext key and last 4 digits:
   ```json
   {
     "success": true,
     "data": {
       "interface": "lab_interfaces",
       "plainKey": "hms_ifk_e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
       "keyLast4": "b855",
       "createdAt": "2026-11-18T08:30:00.000Z",
       "previousValidUntil": "2026-11-19T08:30:00.000Z",
       "allowedIps": ["192.168.1.0/24"]
     }
   }
   ```

### Step 3: Authentication & Verification (`verifyInterfaceKey`)
When an interface device transmits an HTTP payload, it passes the key via the `X-Interface-Key` header or `Authorization: Bearer <key>`.
The core verification service (`verifyInterfaceKey` in `src/modules/hospital/core/interface-keys.core.ts`) executes:

1. **IP Network Verification:**
   If `allowed_ips` is populated, the client IP address (`req.ip` or forward headers) is verified against the allowed CIDR subnets. If not matched, verification immediately fails with `IP_NOT_ALLOWED`.

2. **Incoming Key Hash Computation:**
   The incoming candidate key is hashed with SHA-256:
   ```ts
   const candidateHash = crypto.createHash('sha256').update(candidateKey).digest('hex');
   ```

3. **Constant-Time Primary Key Match:**
   ```ts
   const primaryMatch = crypto.timingSafeEqual(
     Buffer.from(candidateHash, 'hex'),
     Buffer.from(setting.key_hash, 'hex'),
   );
   if (primaryMatch) {
     return { valid: true, isPreviousKey: false };
   }
   ```

4. **Previous Key Overlap Match:**
   If the primary match fails, the service checks whether an unexpired previous key exists:
   ```ts
   if (
     setting.previous_key_hash &&
     setting.previous_valid_until &&
     new Date() <= new Date(setting.previous_valid_until)
   ) {
     const previousMatch = crypto.timingSafeEqual(
       Buffer.from(candidateHash, 'hex'),
       Buffer.from(setting.previous_key_hash, 'hex'),
     );
     if (previousMatch) {
       return { valid: true, isPreviousKey: true, previousValidUntil: setting.previous_valid_until };
     }
   }
   ```

5. **Rejection:**
   If both matches fail or the previous key has expired, verification returns `{ valid: false, reason: 'INVALID_OR_EXPIRED_KEY' }` and rejects the request with HTTP 401.

---

## 4. API Endpoints

| Endpoint | Method | Role | Description |
|---|---|---|---|
| `/api/v1/hospital/it/integrations/keys` | `GET` | `it_admin` | Lists configured interfaces, key creation timestamps, last 4 digits, previous key expiry, and allowed IP subnets. Plaintext keys are never returned. |
| `/api/v1/hospital/it/integrations/keys/rotate` | `POST` | `it_admin` | Rotates interface key with 24-hour overlap. Returns plain key exactly once. |
| `/api/v1/hospital/it/integrations/keys/allowed-ips` | `PUT` | `it_admin` | Updates allowed CIDR IP whitelist for an interface key without regenerating the token. |
| `/api/v1/hospital/it/integrations/keys/revoke-previous` | `POST` | `it_admin` | Immediately revokes the 24h previous key grace period in the event of hardware compromise or decommissioning. |
