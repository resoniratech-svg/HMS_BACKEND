# MARKETING PORTAL: ACTUAL DATABASE ID REFERENCE & TEST DICTIONARY

This document catalogs REAL database entities extracted directly from the application's PostgreSQL database for the Marketing Portal.

---

## 1. Verified Organization & Hospital
| Field | Value | Source Table |
|---|---|---|
| **Hospital ID** | `c0000000-0000-4000-8000-000000000000` | `hospitals` |
| **Hospital Code** | `SUNRISE` | `hospitals` |
| **Hospital Name** | `Sunrise Super Speciality Hospital` | `hospitals` |

---

## 2. Marketing Portal Users
| Sub-role | Email | User ID | Status |
|---|---|---|---|
| Public Relations Officer (PRO) | `marketing.exec@sunrisehospital.in` | `c0000000-0000-4000-8000-000000000114` | Active |
| Marketing Manager | `marketing.manager@sunrisehospital.in` | `c0000000-0000-4000-8000-000000000115` | Active |

---

## 3. Verified Referral Partners
| Partner Name | Code | Partner ID | Type |
|---|---|---|---|
| Dr. Ramesh Gupta Multispeciality Clinic | `REF-RMP-2026-01` | `c0000000-0000-4000-8000-000000000921` | `referral_partner` |
| Dr. Ramesh Gupta Clinic Test | `REF-RMP-30940` | `0ca77ec5-f7fe-48ec-bb5c-f11333c56cec` | `referral_partner` |
| Dr. Ramesh Gupta Clinic Auto | `REF-RMP-A-36197` | `43b7ce11-f4e5-4368-9784-720ca5c8e6a9` | `referral_partner` |

---

## 4. Verified Corporate Accounts
| Corporate Name | Code | Corporate ID | Status |
|---|---|---|---|
| Zenith Infotech Global Solutions Pvt Ltd | `CORP-TECH-2026` | `c0000000-0000-4000-8000-000000000922` | Active |

---

## 5. Related Clinical Test Records
| Entity | Record ID | Identifier |
|---|---|---|
| Patient | `006a6f2c-987e-4478-86fe-cbe1dcbaab54` | `PAT-DIS-LAMA-214926` |
| Encounter | `025ffdaf-9176-4bcc-9a2b-85ed34ae645c` | `ENC-INS-897418` |

---

## 6. Scheduled Background Cron Jobs
| Job Name | Schedule | Purpose |
|---|---|---|
| `duty-session-auto-close` | Daily 22:00 IST | Automatically closes open field duty sessions after 12h |
| `campaign-scheduled-dispatch` | Every 5 mins | Dispatches scheduled promotional SMS/WhatsApp campaigns |
| `quiet-hours-enforcer` | Continuous | Enforces 21:00-08:00 IST quiet hours suppression |
| `commission-period-accrual` | Monthly 1st 00:01 | Calculates monthly referral commission ledgers |
| `testimonial-consent-expiry`| Daily 01:00 IST | Revokes testimonials with expired consent |
