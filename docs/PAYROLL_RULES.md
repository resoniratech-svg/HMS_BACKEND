# Indian Statutory Payroll Rules & Mathematical Specifications

A formal technical specification of the statutory compliance engines, wage definitions, mathematical formulas, and hospital configuration settings governing payroll in the Multi-Tenant Hospital Management System (HMS).

All monetary computations within the payroll engine are strictly calculated using `decimal.js` (arbitrary-precision decimal arithmetic) and rounded to the nearest integer (half-up) per Indian banking conventions.

---

## Table of Contents
1. [Salary Components & Wage Definitions](#1-salary-components--wage-definitions)
2. [Employees' Provident Fund (EPF & EPS)](#2-employees-provident-fund-epf--eps)
3. [Employees' State Insurance (ESIC)](#3-employees-state-insurance-esic)
4. [Professional Tax (PT) Slabs](#4-professional-tax-pt-slabs)
5. [Tax Deducted at Source (TDS — Section 192)](#5-tax-deducted-at-source-tds--section-192)
6. [Loss of Pay (LOP) & Attendance Proration](#6-loss-of-pay-lop--attendance-proration)
7. [Gratuity Engine (Payment of Gratuity Act, 1972)](#7-gratuity-engine-payment-of-gratuity-act-1972)
8. [Salary Advances & Recovery Schedules](#8-salary-advances--recovery-schedules)
9. [Full & Final (F&F) Separation Settlement Formula](#9-full--final-ff-separation-settlement-formula)
10. [Hospital Settings Schema (`hospital_settings.hr.payroll`)](#10-hospital-settings-schema-hospital_settingshrpayroll)

---

## 1. Salary Components & Wage Definitions

### 1.1 Standard Components
The hospital payroll structure standardizes into gross earnings and deductions:

$$\text{Gross Earnings} = \text{Basic} + \text{HRA} + \text{Special Allowance} + \text{Medical Allowance} + \text{Shift Allowances} + \text{On-Call Allowances} + \text{Overtime}$$

$$\text{Total Deductions} = \text{PF (Employee)} + \text{ESI (Employee)} + \text{PT} + \text{TDS} + \text{Salary Advance Recovery} + \text{Other Deductions}$$

$$\text{Net Pay} = \text{Gross Earnings} - \text{Total Deductions}$$

### 1.2 Component Definitions
- **Basic Salary:** Fixed core pay, minimum 50% of Total Cost to Company (CTC) per the Code on Wages guidelines.
- **House Rent Allowance (HRA):** Typically 40% (non-metro) or 50% (metro) of Basic.
- **Special / Conveyance / Clinical Allowance:** Balancing component of gross salary.
- **Shift / On-Call Allowances:** Variable earnings computed from published duty roster and attendance records.
- **Overtime Pay:** Calculated for approved extra hours beyond statutory weekly limits.

---

## 2. Employees' Provident Fund (EPF & EPS)

Governed by the **Employees' Provident Funds and Miscellaneous Provisions Act, 1952**.

### 2.1 Statutory Wage Ceiling
- **Statutory Ceiling:** ₹15,000 per month.
- If $\text{PF Wages} (\text{Basic} + \text{DA}) > \text{₹15,000}$, contributions are capped at ₹15,000 unless the employee has opted for voluntary higher contribution under Section 26(6).

### 2.2 Contribution Breakdown

| Account | Name | Contribution Rate | Borne By |
| :--- | :--- | :--- | :--- |
| **A/c No. 1** | EPF (Employee Share) | 12.00% of PF Wages | Employee |
| **A/c No. 1** | EPF (Employer Share) | 3.67% of PF Wages | Employer |
| **A/c No. 10** | EPS (Pension Fund) | 8.33% of PF Wages (Capped at ₹1,250/mo) | Employer |
| **A/c No. 2** | EPF Admin Charges | 0.50% of PF Wages (Min ₹500/mo) | Employer |
| **A/c No. 21** | EDLI (Insurance) | 0.50% of PF Wages (Capped at ₹75/mo) | Employer |

### 2.3 Formula Implementation
```typescript
const pfWage = Decimal.min(basicSalary, statutoryCeiling); // Default ceiling: 15,000
const employeePF = pfWage.times(0.12).round();
const employerEPS = Decimal.min(pfWage.times(0.0833), 1250).round();
const employerEPF = pfWage.times(0.12).minus(employerEPS).round();
const edliCharges = Decimal.min(pfWage.times(0.005), 75).round();
const adminCharges = pfWage.times(0.005).round();
```

---

## 3. Employees' State Insurance (ESIC)

Governed by the **Employees' State Insurance Act, 1948**.

### 3.1 Eligibility Threshold
- Applicable to all hospital employees whose **Gross Monthly Wages** $\le$ **₹21,000** (or ₹25,000 for employees with certified disability).
- If wages exceed ₹21,000 mid-contribution period (April–Sept or Oct–March), deductions continue until the end of that contribution period.

### 3.2 Rates
- **Employee Contribution:** 0.75% of Gross Wages.
- **Employer Contribution:** 3.25% of Gross Wages.

### 3.3 Formula Implementation
```typescript
if (grossEarnings.lessThanOrEqualTo(21000)) {
  const employeeESI = grossEarnings.times(0.0075).round();
  const employerESI = grossEarnings.times(0.0325).round();
} else {
  const employeeESI = new Decimal(0);
  const employerESI = new Decimal(0);
}
```

---

## 4. Professional Tax (PT) Slabs

Professional Tax is a state-level statutory deduction collected under state legislation. The hospital settings specify the state of the operating branch.

### 4.1 Karnataka
- Gross Salary < ₹15,000: **₹0**
- Gross Salary $\ge$ ₹15,000: **₹200 / month**

### 4.2 Maharashtra
- Male:
  - Gross $\le$ ₹7,500: **₹0**
  - Gross ₹7,501 to ₹10,000: **₹175 / month**
  - Gross > ₹10,000: **₹200 / month** (Except February: **₹300**)
- Female:
  - Gross $\le$ ₹25,000: **₹0** (Exempt)
  - Gross > ₹25,000: **₹200 / month** (February: **₹300**)

### 4.3 Telangana & Andhra Pradesh
- Gross $\le$ ₹15,000: **₹0**
- Gross ₹15,001 to ₹20,000: **₹150 / month**
- Gross > ₹20,000: **₹200 / month**

### 4.4 West Bengal
- Gross $\le$ ₹10,000: **₹0**
- Gross ₹10,001 to ₹15,000: **₹110 / month**
- Gross ₹15,001 to ₹25,000: **₹130 / month**
- Gross ₹25,001 to ₹40,000: **₹150 / month**
- Gross > ₹40,000: **₹200 / month**

---

## 5. Tax Deducted at Source (TDS — Section 192)

Under Section 192 of the Income Tax Act, 1961, the hospital is mandated to deduct estimated annual income tax prorated over remaining months in the financial year.

### 5.1 Default New Tax Regime (Section 115BAC)
- **Standard Deduction:** ₹75,000 (FY 2024–25 onwards).
- **Tax Slabs:**

| Annual Taxable Income Slab | Tax Rate |
| :--- | :--- |
| Up to ₹3,00,000 | **Nil** |
| ₹3,00,001 to ₹7,00,000 | **5%** |
| ₹7,00,001 to ₹10,00,000 | **10%** |
| ₹10,00,001 to ₹12,00,000 | **15%** |
| ₹12,00,001 to ₹15,00,000 | **20%** |
| Above ₹15,00,000 | **30%** |

### 5.2 Rebate under Section 87A
- If Annual Taxable Income after standard deduction $\le$ **₹7,00,000**, tax rebate under Section 87A is granted up to ₹25,000, reducing net tax liability to **₹0**.

### 5.3 Health & Education Cess
- A surcharge cess of **4%** is levied on the computed tax liability before dividing by the remaining pay periods.

---

## 6. Loss of Pay (LOP) & Attendance Proration

### 6.1 Daily Rate Calculation
The daily pay rate is calculated dynamically per the month's calendar days ($D_m$):

$$\text{Per Day Rate} = \frac{\text{Monthly Gross Earnings}}{D_m}$$

$$\text{LOP Deduction} = \text{Per Day Rate} \times \text{Unpaid LOP Days}$$

$$\text{Payable Days} = D_m - \text{LOP Days}$$

### 6.2 Half-Day Deductions
- Where an employee is marked half-day due to late arrival or approved half-day leave, LOP days increment by $0.5$.

---

## 7. Gratuity Engine (Payment of Gratuity Act, 1972)

### 7.1 Statutory Eligibility
- Applicable to employees with $\ge$ **5 years** of continuous service at the hospital (except in cases of death or total disablement where the 5-year requirement is waived).

### 7.2 Formula
$$\text{Gratuity} = \frac{15 \times \text{Last Drawn Basic Salary} \times \text{Completed Years of Service}}{26}$$

- Fractions of a year exceeding 6 months count as 1 full year (e.g. 5 years 7 months = 6 years).
- **Statutory Tax-Exempt Ceiling:** ₹20,00,000.

---

## 8. Salary Advances & Recovery Schedules

1. **Eligibility & Approval:** An employee submits a salary advance request, which must be approved by Hospital Admin (`approval_type: 'salary_advance'`).
2. **Disbursement:** Disbursed by Accounts creating a `PaymentOut` record with `payee_type: 'salary_advance'`.
3. **Monthly Recovery:** The approved monthly installment is automatically added to the deductions block during monthly payroll runs until the outstanding principal is zero.

---

## 9. Full & Final (F&F) Separation Settlement Formula

The final separation settlement balances earned compensation against obligations:

$$\text{F\&F Net Payable} = \text{A} - \text{B}$$

Where **Credits (A)** include:
1. Unpaid salary for days worked in the exit month.
2. Encashment of accumulated Earned Leave (EL):
   $$\text{Leave Encashment} = \frac{\text{Basic Salary}}{30} \times \text{Eligible EL Balance}$$
3. Gratuity (if tenure $\ge$ 5 years).
4. Pro-rated statutory bonus (if applicable).

And **Debits (B)** include:
1. Notice period shortfall recovery (if exit occurs prior to mandatory notice date):
   $$\text{Notice Recovery} = \frac{\text{Gross Salary}}{30} \times \text{Shortfall Days}$$
2. Outstanding salary advance / loan principal.
3. Unreturned hospital assets or equipment damage recovery.

---

## 10. Hospital Settings Schema (`hospital_settings.hr.payroll`)

Configured per hospital in the `hospital_settings` table under section `'hr'`:

```json
{
  "payroll": {
    "pf_enabled": true,
    "pf_wage_ceiling": 15000,
    "pf_employee_pct": 12,
    "pf_employer_epf_pct": 3.67,
    "pf_employer_eps_pct": 8.33,
    "esi_enabled": true,
    "esi_gross_ceiling": 21000,
    "esi_employee_pct": 0.75,
    "esi_employer_pct": 3.25,
    "default_pt_state": "karnataka",
    "tds_regime": "new",
    "standard_deduction": 75000,
    "gratuity_min_years": 5,
    "notice_recovery_basis": "gross",
    "payslip_release_on_paid": true
  }
}
```
