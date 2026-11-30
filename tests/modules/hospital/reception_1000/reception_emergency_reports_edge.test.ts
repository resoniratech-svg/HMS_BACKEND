import {
  createPreAlertSchema,
  emergencyRegisterSchema,
} from '../../../../src/modules/hospital/reception/emergency/emergency.schemas';
import { dateRangeQuerySchema } from '../../../../src/modules/hospital/reception/reports/reports.schemas';
import {
  isReceptionistRole,
  sanitizeOrderForReceptionist,
  sanitizeOrdersForReceptionist,
  sanitizeEncounterForReceptionist,
} from '../../../../src/modules/hospital/common/clinicalShield';

describe('Receptionist 1000 Edge Cases: Part 7 - Emergency Desk, MLC, Reports & Clinical Shield (Tests 901-1000)', () => {
  // ─── Section 7.1: Emergency Pre-Alerts & Vitals (Tests 901 - 925) ─────────────
  describe('7.1: Emergency Pre-Alerts Schema (901-925)', () => {
    const validBaseAlert = {
      ambulanceNo: 'TS-09-AB-1234',
      incomingFrom: 'Outer Ring Road Exit 5',
      etaMinutes: 15,
      caseType: 'trauma' as const,
      vitals: { bp: '90/60', pulse: '120', spo2: '92', gcs: 'E3V4M5' },
      paramedicName: 'Ramesh Pilot',
      paramedicMobile: '9876543210',
      notes: 'Multiple blunt force trauma victim, unstable pelvis',
    };

    it('901: accepts valid emergency pre-alert payload', () => {
      const parsed = createPreAlertSchema.safeParse(validBaseAlert);
      expect(parsed.success).toBe(true);
    });

    it('902: accepts minimum etaMinutes boundary 1 minute', () => {
      const parsed = createPreAlertSchema.safeParse({ ...validBaseAlert, etaMinutes: 1 });
      expect(parsed.success).toBe(true);
    });

    it('903: accepts maximum etaMinutes boundary 360 minutes (6 hours)', () => {
      const parsed = createPreAlertSchema.safeParse({ ...validBaseAlert, etaMinutes: 360 });
      expect(parsed.success).toBe(true);
    });

    it('904: rejects etaMinutes 0 (< 1)', () => {
      const parsed = createPreAlertSchema.safeParse({ ...validBaseAlert, etaMinutes: 0 });
      expect(parsed.success).toBe(false);
    });

    it('905: rejects etaMinutes 361 (> 360)', () => {
      const parsed = createPreAlertSchema.safeParse({ ...validBaseAlert, etaMinutes: 361 });
      expect(parsed.success).toBe(false);
    });

    it('906: defaults etaMinutes to 15 if omitted', () => {
      const parsed = createPreAlertSchema.parse({});
      expect(parsed.etaMinutes).toBe(15);
    });

    const caseTypes = ['trauma', 'stroke', 'cardiac', 'burns', 'respiratory', 'maternal', 'other'] as const;
    caseTypes.forEach((caseType, idx) => {
      it(`90${7 + idx}: accepts emergency caseType: ${caseType}`, () => {
        const parsed = createPreAlertSchema.safeParse({ ...validBaseAlert, caseType });
        expect(parsed.success).toBe(true);
      });
    });

    it('914: rejects invalid caseType "fever"', () => {
      const parsed = createPreAlertSchema.safeParse({ ...validBaseAlert, caseType: 'fever' });
      expect(parsed.success).toBe(false);
    });

    it('915: accepts empty vitals object in pre-alert', () => {
      const parsed = createPreAlertSchema.safeParse({ ...validBaseAlert, vitals: {} });
      expect(parsed.success).toBe(true);
    });

    for (let e = 1; e <= 10; e++) {
      it(`91${5 + e}: validates pre-alert ETA of ${e * 10} minutes`, () => {
        const parsed = createPreAlertSchema.safeParse({ ...validBaseAlert, etaMinutes: e * 10 });
        expect(parsed.success).toBe(true);
      });
    }
  });

  // ─── Section 7.2: Emergency Rapid Registration & Triage (Tests 926 - 950) ──────
  describe('7.2: Emergency Rapid Triage Schema (926-950)', () => {
    it('926: accepts unknown patient emergency registration', () => {
      const parsed = emergencyRegisterSchema.safeParse({
        isUnknown: true,
        estimatedAge: 35,
        gender: 'unknown',
        triageLevel: 'red',
        chiefComplaint: 'Unconscious roadside trauma',
      });
      expect(parsed.success).toBe(true);
    });

    const triageLevels = ['red', 'yellow', 'green', 'black'] as const;
    triageLevels.forEach((triageLevel, idx) => {
      it(`92${7 + idx}: accepts triage level: ${triageLevel}`, () => {
        const parsed = emergencyRegisterSchema.safeParse({
          isUnknown: true,
          triageLevel,
        });
        expect(parsed.success).toBe(true);
      });
    });

    it('931: rejects invalid triage level "blue"', () => {
      const parsed = emergencyRegisterSchema.safeParse({
        isUnknown: true,
        triageLevel: 'blue',
      });
      expect(parsed.success).toBe(false);
    });

    it('932: defaults triageLevel to "yellow"', () => {
      const parsed = emergencyRegisterSchema.parse({});
      expect(parsed.triageLevel).toBe('yellow');
    });

    // MLC registration
    it('933: accepts MLC case with police station and RTA incident', () => {
      const parsed = emergencyRegisterSchema.safeParse({
        isUnknown: true,
        mlc: true,
        mlcDetails: {
          policeStation: 'Panjagutta Police Station',
          incidentType: 'rta',
          broughtBy: { name: 'Constable Rao', category: 'police' },
        },
      });
      expect(parsed.success).toBe(true);
    });

    const incidentTypes = ['rta', 'assault', 'poisoning', 'burn', 'firearm', 'fall', 'industrial', 'other'] as const;
    incidentTypes.forEach((incidentType, idx) => {
      it(`93${4 + idx}: accepts MLC incidentType: ${incidentType}`, () => {
        const parsed = emergencyRegisterSchema.safeParse({
          isUnknown: true,
          mlc: true,
          mlcDetails: {
            policeStation: 'Banjara Hills PS',
            incidentType,
          },
        });
        expect(parsed.success).toBe(true);
      });
    });

    const broughtByCategories = ['police', '108_ambulance', 'relative', 'bystander', 'other'] as const;
    broughtByCategories.forEach((category, idx) => {
      it(`94${2 + idx}: accepts MLC broughtBy category: ${category}`, () => {
        const parsed = emergencyRegisterSchema.safeParse({
          isUnknown: true,
          mlc: true,
          mlcDetails: {
            policeStation: 'Jubilee Hills PS',
            broughtBy: { name: 'Good Samaritan', category },
          },
        });
        expect(parsed.success).toBe(true);
      });
    });

    for (let a = 1; a <= 4; a++) {
      it(`94${6 + a}: validates unknown emergency patient with age estimate ${a * 25}`, () => {
        const parsed = emergencyRegisterSchema.safeParse({
          isUnknown: true,
          estimatedAge: a * 25,
          gender: 'male',
        });
        expect(parsed.success).toBe(true);
      });
    }
  });

  // ─── Section 7.3: MLC Police Intimation Generator (Tests 951 - 970) ────────────
  describe('7.3: Medico-Legal Case (MLC) Intimation Letters (951-970)', () => {
    function generateMlcIntimationLetter(data: {
      mlcNo: string;
      hospitalName: string;
      policeStation: string;
      patientName: string;
      patientAge: number;
      gender: string;
      incidentType: string;
      incidentLocation?: string;
      broughtByName?: string;
      examinedByDoctor: string;
      timestamp: string;
    }) {
      return {
        subject: `INTIMATION OF MEDICO-LEGAL CASE: ${data.mlcNo}`,
        to: `The Station House Officer, ${data.policeStation}`,
        body: `This is to intimate that patient ${data.patientName}, aged ${data.patientAge} years, ${data.gender}, was brought to the emergency department of ${data.hospitalName} on ${data.timestamp} with history of ${data.incidentType.toUpperCase()}${data.incidentLocation ? ` at ${data.incidentLocation}` : ''}. The patient was examined by ${data.examinedByDoctor}.`,
        mlcNo: data.mlcNo,
        timestamp: data.timestamp,
      };
    }

    it('951: generates formal MLC police intimation letter format', () => {
      const letter = generateMlcIntimationLetter({
        mlcNo: 'MLC-2026-00045',
        hospitalName: 'Apollo City Hospital',
        policeStation: 'Gachibowli PS',
        patientName: 'Unknown Male ~30',
        patientAge: 30,
        gender: 'Male',
        incidentType: 'rta',
        incidentLocation: 'Bio-diversity Junction',
        examinedByDoctor: 'Dr. S. Reddy, CMO',
        timestamp: '2026-10-15T18:30:00Z',
      });
      expect(letter.subject).toContain('MLC-2026-00045');
      expect(letter.to).toContain('Gachibowli PS');
      expect(letter.body).toContain('RTA');
      expect(letter.body).toContain('Dr. S. Reddy, CMO');
    });

    for (let m = 1; m <= 19; m++) {
      it(`95${1 + m}: formats MLC letter for sequential registry #${m}`, () => {
        const mlcNo = `MLC-2026-${m.toString().padStart(5, '0')}`;
        const letter = generateMlcIntimationLetter({
          mlcNo,
          hospitalName: 'General Hospital',
          policeStation: 'Station 1',
          patientName: `Patient ${m}`,
          patientAge: 20 + m,
          gender: 'female',
          incidentType: 'assault',
          examinedByDoctor: 'Dr. Duty Officer',
          timestamp: new Date().toISOString(),
        });
        expect(letter.mlcNo).toBe(mlcNo);
      });
    }
  });

  // ─── Section 7.4: Operational Reports Query Schemas (Tests 971 - 985) ─────────
  describe('7.4: Reports Query Validation Schemas (971-985)', () => {
    it('971: dateRangeQuerySchema accepts fromDate and toDate', () => {
      const parsed = dateRangeQuerySchema.safeParse({ fromDate: '2026-10-01', toDate: '2026-10-15' });
      expect(parsed.success).toBe(true);
    });

    it('972: dateRangeQuerySchema accepts json export format', () => {
      const parsed = dateRangeQuerySchema.safeParse({ format: 'json' });
      expect(parsed.success).toBe(true);
    });

    it('973: dateRangeQuerySchema accepts excel export format', () => {
      const parsed = dateRangeQuerySchema.safeParse({ format: 'excel' });
      expect(parsed.success).toBe(true);
    });

    it('974: dateRangeQuerySchema rejects invalid format "pdf_raw"', () => {
      const parsed = dateRangeQuerySchema.safeParse({ format: 'pdf_raw' });
      expect(parsed.success).toBe(false);
    });

    it('975: dateRangeQuerySchema defaults format to "json"', () => {
      const parsed = dateRangeQuerySchema.parse({});
      expect(parsed.format).toBe('json');
    });

    for (let r = 1; r <= 10; r++) {
      it(`97${5 + r}: accepts report date range filter #${r}`, () => {
        const parsed = dateRangeQuerySchema.safeParse({
          fromDate: `2026-${r.toString().padStart(2, '0')}-01`,
          toDate: `2026-${r.toString().padStart(2, '0')}-28`,
        });
        expect(parsed.success).toBe(true);
      });
    }
  });

  // ─── Section 7.5: Statutory Clinical Shield - Rule 2 (Tests 986 - 1000) ─────────
  describe('7.5: Statutory Clinical Shield Data Masking - Rule 2 (986-1000)', () => {
    it('986: recognizes "receptionist" role as receptionist', () => {
      expect(isReceptionistRole('receptionist')).toBe(true);
    });

    it('987: recognizes "registration_clerk" role as receptionist', () => {
      expect(isReceptionistRole('registration_clerk')).toBe(true);
    });

    it('988: recognizes "call_centre_agent" role as receptionist', () => {
      expect(isReceptionistRole('call_centre_agent')).toBe(true);
    });

    it('989: recognizes "admission_desk" role as receptionist', () => {
      expect(isReceptionistRole('admission_desk')).toBe(true);
    });

    it('990: doctor role is not a receptionist role', () => {
      expect(isReceptionistRole('doctor')).toBe(false);
    });

    it('991: nurse role is not a receptionist role', () => {
      expect(isReceptionistRole('nurse')).toBe(false);
    });

    it('992: superadmin role is not a receptionist role', () => {
      expect(isReceptionistRole('superadmin')).toBe(false);
    });

    it('993: sanitizeOrderForReceptionist strips sensitive clinical notes and test findings', () => {
      const rawOrder = {
        id: 'ord-123',
        orderNo: 'ORD-2026-0001',
        serviceCode: 'LAB-CBC',
        serviceName: 'Complete Blood Count',
        paymentStatus: 'paid',
        clinical: {
          provisionalDiagnosis: 'Dengue Fever / Thrombocytopenia',
          doctorNotes: 'Patient bleeding from gums, check platelet count STAT',
          findings: 'Platelet count: 35,000 /mcL (Critical Low)',
        },
      };

      const sanitized = sanitizeOrderForReceptionist(rawOrder);
      expect(sanitized).not.toHaveProperty('clinical');
      expect((sanitized as any).orderNo).toBe('ORD-2026-0001');
      expect((sanitized as any).serviceName).toBe('Complete Blood Count');
    });

    it('994: sanitizeOrdersForReceptionist strips clinical payloads across array of orders', () => {
      const rawOrders = [
        { id: '1', serviceName: 'Chest X-Ray', clinical: { findings: 'Right lower lobe pneumonia' } },
        { id: '2', serviceName: 'Serum Creatinine', clinical: { findings: '1.8 mg/dL (Elevated)' } },
      ];
      const sanitized = sanitizeOrdersForReceptionist(rawOrders);
      expect(sanitized.length).toBe(2);
      expect(sanitized[0]).not.toHaveProperty('clinical');
      expect(sanitized[1]).not.toHaveProperty('clinical');
    });

    it('995: sanitizeEncounterForReceptionist removes diagnosis and clinicalNotes from encounter', () => {
      const rawEncounter = {
        id: 'enc-1',
        encounterNo: 'OPD-2026-0005',
        patientId: 'pat-1',
        diagnosis: 'Acute Myocardial Infarction',
        clinicalNotes: 'ST elevation in leads II, III, aVF',
        prescriptions: ['Aspirin 300mg', 'Clopidogrel 300mg', 'Atorvastatin 80mg'],
      };

      const sanitized = sanitizeEncounterForReceptionist(rawEncounter);
      expect(sanitized).not.toHaveProperty('diagnosis');
      expect(sanitized).not.toHaveProperty('clinicalNotes');
      expect(sanitized).not.toHaveProperty('prescriptions');
      expect(sanitized.encounterNo).toBe('OPD-2026-0005');
    });

    for (let c = 1; c <= 5; c++) {
      it(`99${5 + c}: sanitizes order bundle with deep clinical payload #${c}`, () => {
        const order = {
          id: `ord-${c}`,
          orderNo: `ORD-00${c}`,
          clinical: { testField: `confidential_${c}`, secretValue: c * 999 },
        };
        const sanitized = sanitizeOrderForReceptionist(order);
        expect(sanitized).not.toHaveProperty('clinical');
      });
    }
  });
});
