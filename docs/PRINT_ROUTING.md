# Universal Print Routing Architecture (Hospital-Wide)

## 1. Architectural Philosophy

In this multi-tenant SaaS Hospital Management System (HMS), **the backend server does not communicate directly with physical hardware printer drivers, USB endpoints, or raw CUPS/LPD socket ports**.

Hospital printers exist behind local firewalls, on VLANs, or connected via USB to client desktop workstations. Direct server-to-hardware printing introduces severe vulnerabilities, network routing headaches, driver incompatibilities, and single points of failure.

Instead, the system enforces a **decoupled, two-tier physical printing architecture**:

$$\begin{CD}
\text{Staff Action} @>>> \text{Portal Print API} @>>> \text{resolvePrinter(placeId, type)} \\
@. @. @VV \\
\text{Workstation / Agent} @<<< \text{JSON \{ document, printer: \{ name, size, method \} \}} @<<< \text{Routing Engine}
\end{CD}$$

1. **Backend Responsibility:**
   - Evaluates the current physical location (`locationId`) of the staff member or counter.
   - Evaluates the document classification (`printType`: wristband, sample label, receipt, bill, prescription, report, gate pass, etc.).
   - Dynamically resolves the active, operational printer from the hardware inventory (`devices`) based on status, backup rules, and capability constraints.
   - Generates the rendered document stream (PDF binary, PDF URL, or barcode label raw command stream).
   - Returns the document paired with the resolved printer metadata (`device_id`, OS queue `name`, `paper_size`, `label_size`, and print `method`).

2. **Client-Tier Responsibility:**
   - **Local Print Agent Mode (`method: 'agent'`):** When the hospital deploys the lightweight local desktop print agent on staff computers, the agent intercepts the print payload and silently dispatches it to the named OS print queue (e.g. `REC_RECEIPT_PRN_01` or `ICU_WRISTBAND_ZEBRA`) matching the configured paper/label format.
   - **Browser Print Fallback Mode (`method: 'browser'`):** If no agent is present, or if no dedicated printer is reachable/working, the frontend displays the document in an in-browser preview with standard `window.print()` capability.

---

## 2. Dynamic Resolution Algorithm (Rule C1, Rule G4)

When any portal requests a printer resolution via `resolvePrinter(hospitalId, locationId, printType)`, the engine executes the following strict resolution pipeline:

```text
               +----------------------------------------+
               | Incoming: (hospitalId, placeId, type)  |
               +----------------------------------------+
                                   |
                                   v
             [ Place has explicit by_type[type] mapping? ]
                    /                           \
                  YES                            NO
                  /                                \
    +-------------------------------+               |
    | Is mapped printer 'working'?  |               |
    +-------------------------------+               |
         /                     \                    |
       YES                      NO                  |
       /                         \                  |
[ Select Mapped ]      +-------------------------+  |
                       | Place has backup_printer?|<-+
                       +-------------------------+
                                    |
                        [ Is backup 'working'? ]
                               /          \
                             YES           NO
                             /              \
                     [ Select Backup ]  +--------------------------+
                                        | Place has default_printer|
                                        +--------------------------+
                                                     |
                                        [ Is default 'working' AND ]
                                        [ capable of format size?  ]
                                                /          \
                                              YES           NO
                                              /              \
                                      [ Select Default ]  [ Fallback: Browser ]
```

### 2.1 The 4 Resolution Steps
1. **Specific Type Mapping:**
   Inspects `hospital_settings.it.print_routing.places[locationId].by_type[printType]`. If assigned to a device, queries `devices` table. If status is `'working'`, that printer is selected.
2. **Backup Printer Diversion:**
   If the mapped printer is in status `'down'` or `'in_repair'` (or unmapped for that type), the engine diverts to `backup_printer_id` configured for that place, provided the backup device status is `'working'`.
3. **Default Printer Fallback with Capability Check:**
   If the backup printer is unassigned or down, the engine evaluates `default_printer_id` for that place.
   * **Capability Verification:** For specialized formats (`wristband` and `sample_label`), the default printer must possess the matching device type (`wristband_printer`, `label_printer`) or have explicit capability declarations in `devices.capabilities.supported_types`. An ordinary A4 laser printer will not be selected for wristbands.
4. **Browser Fallback:**
   If no printer in the chain is available and capable, the engine returns:
   ```json
   {
     "method": "browser",
     "printer": null
   }
   ```

---

## 3. Standard Document Print Response Schema

Every portal's print endpoint follows this standardized structure:

```json
{
  "success": true,
  "data": {
    "document": {
      "format": "pdf",
      "url": "/api/v1/hospital/reception/bills/b-99120/pdf",
      "title": "Patient Bill - BILL-009120"
    },
    "routing": {
      "method": "agent",
      "printer": {
        "deviceId": "c1a11111-0000-0000-0000-000000000005",
        "name": "REC_RECEIPT_PRN_01",
        "deviceType": "receipt_printer",
        "paperSize": "roll_80mm",
        "labelSize": null,
        "method": "agent"
      }
    }
  }
}
```

---

## 4. Per-Portal Print Types & Mapping Reference

| Portal | Document / Print Action | Recommended `printType` | Expected Paper / Label Size | Fallback Strategy |
|---|---|---|---|---|
| **Reception / Billing** | OP Consultation Slip | `receipt` | `roll_80mm` or `A5` | Backup receipt printer $\rightarrow$ Default laser |
| **Reception / Billing** | IPD Advance / Final Bill | `bill` | `A4` | Default laser $\rightarrow$ Browser |
| **Admission Desk** | Patient Wristband | `wristband` | `thermal_band` (`1x11_in`) | Backup wristband printer only (Never A4) |
| **Admission Desk** | Admission Forms | `admission_forms` | `A4` | Default laser |
| **Admission Desk / OT** | Informed Consent Form | `consent` | `A4` | Default laser |
| **Nurse Station** | Medication MAR Chart | `generic` | `A4` | Default laser |
| **Nurse Station** | Sample Collection Label | `sample_label` | `label_roll` (`50x25_mm`) | Backup label printer only |
| **Doctor Portal** | OP Prescription | `prescription` | `A4` or `A5` | Default room laser $\rightarrow$ Browser |
| **Doctor Portal** | Discharge Summary | `discharge_summary` | `A4` | Default department laser |
| **Laboratory** | Vacutainer Sample Barcode | `sample_label` | `50x25_mm` | Backup bench label printer |
| **Laboratory** | Diagnostic Test Report | `lab_report` | `A4` | Default lab laser |
| **Radiology** | Imaging Study Report | `radiology_report`| `A4` | Default radiology laser |
| **Pharmacy** | Dispensation Invoice / Bill | `receipt` or `bill` | `roll_80mm` or `A4` | Counter receipt printer |
| **Accounts / Billing** | Patient Financial Ledger | `ledger` | `A4` | Main accounts laser |
| **Accounts** | Payout Voucher / Cheque | `voucher` | `A4` or `cheque_leaf` | Main accounts laser |
| **HR Portal** | Staff Payslip | `payslip` | `A4` | HR laser |
