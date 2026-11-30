# MARKETER ROLE: TEST DATA & VERIFIED DATABASE IDS

This reference lists real verified database records in the connected PostgreSQL instance used for testing the Marketer role.

---

## 1. Organization & Tenant Credentials
| Entity | Database ID | Code / Name |
|---|---|---|
| **Hospital** | `c0000000-0000-4000-8000-000000000000` | `SUNRISE` (Sunrise Super Speciality Hospital) |
| **PRO User** | `c0000000-0000-4000-8000-000000000114` | `marketing.exec@sunrisehospital.in` (Sub-role: `pro`) |
| **Manager User** | `c0000000-0000-4000-8000-000000000115` | `marketing.manager@sunrisehospital.in` (Sub-role: `marketing_manager`) |

---

## 2. Verified Active Referral Partners
| Partner Name | Code | Database ID |
|---|---|---|
| Dr. Ramesh Gupta Multispeciality Clinic | `REF-RMP-2026-01` | `0ca77ec5-f7fe-48ec-bb5c-f11333c56cec` |
| Dr. Ramesh Gupta Clinic Test | `REF-RMP-30940` | `0ca77ec5-f7fe-48ec-bb5c-f11333c56cec` |

---

## 3. Verified Corporate Accounts
| Corporate Name | Code | Database ID |
|---|---|---|
| Zenith Infotech Global Solutions Pvt Ltd | `CORP-TECH-2026` | `c0000000-0000-4000-8000-000000000922` |

---

## 4. Clinical Referral Matching Records
| Entity | Database ID | Number |
|---|---|---|
| Patient | `006a6f2c-987e-4478-86fe-cbe1dcbaab54` | `PAT-DIS-LAMA-214926` |
| Encounter | `025ffdaf-9176-4bcc-9a2b-85ed34ae645c` | `ENC-INS-897418` |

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
