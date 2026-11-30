# ACTUAL DATABASE ID REFERENCE & TEST DATA DICTIONARY

This reference catalogs REAL, verified database IDs extracted directly from the application's PostgreSQL database for executable Postman automation.

---

## 1. Verified Organization & Hospital Records
| Entity | ID | Code / Name | Status | Database Table |
|---|---|---|---|---|
| Primary Hospital | `0add58bb-8e09-4373-9f0b-66ad5e34e9e6` | `HEC875C` (Hospital ec875c6c) | Active | `hospitals` |
| Sunrise Hospital | `c0000000-0000-4000-8000-000000000000` | `SUNRISE` (Sunrise Super Speciality) | Active | `hospitals` |
| Sunshine Hospital | `73c070fe-523f-4bae-8d79-90ea7181e2e9` | `HSP0003` (Sunshine City Hospital) | Active | `hospitals` |
| City Care Hospital | `461754bc-f928-4c50-9998-93ee347f7c9b` | `HSP0001` (City Care Multi Speciality) | Trial | `hospitals` |

---

## 2. Verified Active Users & Credentials
| Role | Email | User ID | Hospital ID | Status |
|---|---|---|---|---|
| Super Admin | `hospitalmgmentsys@gmail.com` | `b40ea2db-07ac-4927-a702-3cb08ee22fda` | Global (`null`) | Active |
| Doctor | `dr.outside.1792304227788.690@hms.local` | `0205d378-cf95-4c36-bbc7-a2a7bce236d6` | `0add58bb-8e09-4373-9f0b-66ad5e34e9e6` | Active |
| Nurse | `nurse.primary@hms.local` | `14518995-982e-44e6-9fee-504674ff0d62` | `0add58bb-8e09-4373-9f0b-66ad5e34e9e6` | Active |
| Doctor / Anaesthetist | `anaesthetist.1792826068174@hms.local` | `0347ea9c-d029-4949-a2a4-d30ccec28931` | `0add58bb-8e09-4373-9f0b-66ad5e34e9e6` | Active |

---

## 3. Verified Patients & Medical Records
| Entity | Record ID | Identifier / Number | Name / Description | Hospital ID |
|---|---|---|---|---|
| Patient | `006a6f2c-987e-4478-86fe-cbe1dcbaab54` | `PAT-DIS-LAMA-214926` | Phase 8 LAMA Patient | `0add58bb-8e09-4373-9f0b-66ad5e34e9e6` |
| Patient | `00cca8f0-19d0-4fa9-8506-5ce18f922900` | `P-04228974-63` | Orders and Notes Subject | `0add58bb-8e09-4373-9f0b-66ad5e34e9e6` |
| Encounter | `035f99f9-0e10-4f34-a432-2d66c10f4000` | `ENC-1792224784047` | OPD Consultation Encounter | `0add58bb-8e09-4373-9f0b-66ad5e34e9e6` |
| Bill | `05456b70-8d54-42a8-af17-49e0216730af` | `BILL-2026-0001` | Settle OPD Bill | `73c070fe-523f-4bae-8d79-90ea7181e2e9` |

---

## 4. Operational Assets & Infrastructure
| Entity | Record ID | Code / Tag | Type / Description |
|---|---|---|---|
| Department | `0830d0f5-7a5e-496f-8815-238984d0ff31` | `GEN-MED` | General Medicine Department |
| Bed Location | `05be92f3-fe26-4ad0-b873-423181457528` | `BED-W1-01` | Male Medical Ward Bed 01 |
| Pharmacy Item | `13613d6f-1f19-4466-8f04-64bc3d7fba79` | `MED-PCM-500` | Paracetamol 500mg Tablets |
| SaaS Plan | `044866f8-9519-4a12-89a7-15360ecd4b7d` | `ENTERPRISE-PRO` | Enterprise Multi-Branch Plan |
| Support Ticket | `17fa583b-10c6-4439-9997-ba79f5ccb29d` | `TCK-10024` | Lab Interface Connectivity SLA |
| MOD Shift | `shift11-1111-1111-1111-111111111111` | `SHF-2026-N1` | Night Shift Manager Log |
| External Partner | `0ca77ec5-f7fe-48ec-bb5c-f11333c56cec` | `PRT-REF-01` | Dr. Sharma Diagnostic Referral |

---

## 5. Foreign Key Integrity Mapping
```mermaid
erDiagram
    HOSPITALS ||--o{ USERS : "employs"
    HOSPITALS ||--o{ PATIENTS : "registers"
    PATIENTS ||--o{ ENCOUNTERS : "attends"
    ENCOUNTERS ||--o{ BILLS : "generates"
    ENCOUNTERS ||--o{ CLINICAL_NOTES : "records"
    ENCOUNTERS ||--o{ MEDICATION_ORDERS : "prescribes"
    MEDICATION_ORDERS ||--o{ DISPENSATIONS : "dispenses"
    USERS ||--o{ MOD_SHIFTS : "manages"
```
