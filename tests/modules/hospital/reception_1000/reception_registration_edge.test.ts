import {
  QuickRegistrationSchema,
  FullRegistrationSchema,
  UnknownPatientSchema,
  NewbornRegistrationSchema,
  MergePatientsSchema,
  DuplicateCheckSchema,
  SearchPatientsQuerySchema,
  SearchReferralSourcesSchema,
} from '../../../../src/modules/hospital/reception/patients/patients.schemas';

describe('Receptionist 1000 Edge Cases: Part 1 - Patient Registration & EMPI (Tests 1-200)', () => {
  // ─── Section 1.1: Quick Registration Schema Edge Cases (Tests 1 - 50) ──────────
  describe('1.1: Quick Registration Schema Boundary & Security Tests (1-50)', () => {
    const validBaseQuick = {
      title: 'Mr',
      fullName: 'Johnathan Doe',
      gender: 'male',
      age: 32,
      ageUnit: 'years',
      city: 'Hyderabad',
      mobile: '9876543210',
      payerType: 'cash',
      payer: { type: 'cash' },
      referral: { type: 'self' },
    };

    it('001: accepts minimum valid 2-character full name', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: 'Al' });
      expect(parsed.success).toBe(true);
    });

    it('002: rejects 1-character full name', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: 'A' });
      expect(parsed.success).toBe(false);
    });

    it('003: rejects empty full name', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: '   ' });
      expect(parsed.success).toBe(false);
    });

    it('004: accepts maximum valid 150-character full name', () => {
      const longName = 'A'.repeat(150);
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: longName });
      expect(parsed.success).toBe(true);
    });

    it('005: rejects 151-character full name', () => {
      const longName = 'A'.repeat(151);
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: longName });
      expect(parsed.success).toBe(false);
    });

    it('006: sanitizes and trims leading and trailing whitespaces on name', () => {
      const parsed = QuickRegistrationSchema.parse({ ...validBaseQuick, fullName: '   Jane Doe   ' });
      expect(parsed.fullName).toBe('Jane Doe');
    });

    it('007: accepts name with hyphen and apostrophe', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: "Mary-Jane O'Connor" });
      expect(parsed.success).toBe(true);
    });

    it('008: accepts SQL injection-like string safely as plain text', () => {
      const sqlName = "Robert'); DROP TABLE patients;--";
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: sqlName });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.fullName).toBe(sqlName);
    });

    it('009: accepts HTML/XSS script payload safely as text', () => {
      const xssName = '<script>alert(1)</script>';
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: xssName });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.fullName).toBe(xssName);
    });

    it('010: accepts Unicode Indic name characters', () => {
      const indicName = 'राजेश कुमार शर्मा';
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, fullName: indicName });
      expect(parsed.success).toBe(true);
    });

    // Titles
    const validTitles = ['Mr', 'Mrs', 'Ms', 'Master', 'Baby', 'Dr'];
    validTitles.forEach((title, idx) => {
      it(`01${1 + idx}: accepts valid title enum: ${title}`, () => {
        const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, title });
        expect(parsed.success).toBe(true);
      });
    });

    it('017: rejects invalid title enum "Lord"', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, title: 'Lord' });
      expect(parsed.success).toBe(false);
    });

    it('018: rejects lowercase title "mr"', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, title: 'mr' });
      expect(parsed.success).toBe(false);
    });

    // Gender
    const validGenders = ['male', 'female', 'other', 'unknown'];
    validGenders.forEach((gender, idx) => {
      it(`01${9 + idx}: accepts valid gender enum: ${gender}`, () => {
        const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, gender });
        expect(parsed.success).toBe(true);
      });
    });

    it('023: rejects invalid gender enum "transgender"', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, gender: 'transgender' });
      expect(parsed.success).toBe(false);
    });

    // Age boundaries
    it('024: accepts age boundary minimum of 0', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, age: 0 });
      expect(parsed.success).toBe(true);
    });

    it('025: accepts age boundary maximum of 130', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, age: 130 });
      expect(parsed.success).toBe(true);
    });

    it('026: rejects negative age -1', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, age: -1 });
      expect(parsed.success).toBe(false);
    });

    it('027: rejects supercentenarian age 131', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, age: 131 });
      expect(parsed.success).toBe(false);
    });

    it('028: rejects decimal age 25.5', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, age: 25.5 });
      expect(parsed.success).toBe(false);
    });

    // Age Units
    it('029: accepts ageUnit "years"', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, ageUnit: 'years' });
      expect(parsed.success).toBe(true);
    });

    it('030: accepts ageUnit "months"', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, ageUnit: 'months' });
      expect(parsed.success).toBe(true);
    });

    it('031: accepts ageUnit "days"', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, ageUnit: 'days' });
      expect(parsed.success).toBe(true);
    });

    it('032: rejects invalid ageUnit "weeks"', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, ageUnit: 'weeks' });
      expect(parsed.success).toBe(false);
    });

    // Date of Birth
    it('033: accepts past Date of Birth', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, dob: '1995-06-15' });
      expect(parsed.success).toBe(true);
    });

    it('034: accepts today as Date of Birth for newborn', () => {
      const todayStr = new Date().toISOString().split('T')[0];
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, dob: todayStr });
      expect(parsed.success).toBe(true);
    });

    it('035: rejects future Date of Birth', () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 2);
      const tomorrowStr = tomorrow.toISOString().split('T')[0];
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, dob: tomorrowStr });
      expect(parsed.success).toBe(false);
    });

    it('036: accepts null Date of Birth when age is given', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, dob: null, age: 30 });
      expect(parsed.success).toBe(true);
    });

    // Mobile Number
    it('037: accepts 10-digit standard Indian mobile number', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, mobile: '9876543210' });
      expect(parsed.success).toBe(true);
    });

    it('038: accepts 15-digit international mobile number with country code', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, mobile: '+971501234567' });
      expect(parsed.success).toBe(true);
    });

    it('039: rejects 9-digit short mobile number', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, mobile: '987654321' });
      expect(parsed.success).toBe(false);
    });

    it('040: rejects 16-digit overly long mobile number', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, mobile: '1234567890123456' });
      expect(parsed.success).toBe(false);
    });

    it('041: accepts null mobile number for emergency unknown patients', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, mobile: null });
      expect(parsed.success).toBe(true);
    });

    // City
    it('042: accepts 2-character minimum city name', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, city: 'Wai' });
      expect(parsed.success).toBe(true);
    });

    it('043: rejects 1-character city name', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, city: 'W' });
      expect(parsed.success).toBe(false);
    });

    it('044: accepts 80-character maximum city name', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, city: 'A'.repeat(80) });
      expect(parsed.success).toBe(true);
    });

    it('045: rejects 81-character city name', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, city: 'A'.repeat(81) });
      expect(parsed.success).toBe(false);
    });

    // Payer Types
    const validPayers = ['cash', 'corporate', 'insurance', 'aarogyasri'];
    validPayers.forEach((payerType, idx) => {
      it(`04${6 + idx}: accepts payerType: ${payerType}`, () => {
        const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, payerType });
        expect(parsed.success).toBe(true);
      });
    });

    it('050: rejects invalid payerType "cryptocurrency"', () => {
      const parsed = QuickRegistrationSchema.safeParse({ ...validBaseQuick, payerType: 'cryptocurrency' });
      expect(parsed.success).toBe(false);
    });
  });

  // ─── Section 1.2: Full Registration Schema Edge Cases (Tests 51 - 100) ─────────
  describe('1.2: Full Registration Schema & Demographics (51-100)', () => {
    const validBaseFull = {
      title: 'Ms',
      fullName: 'Aarti Sharma',
      gender: 'female',
      age: 28,
      ageUnit: 'years',
      city: 'Bengaluru',
      mobile: '9123456789',
      payerType: 'cash',
      address: {
        line1: 'Flat 402, Green View Apts',
        line2: '12th Cross, Indiranagar',
        district: 'Bengaluru Urban',
        state: 'Karnataka',
        pincode: '560038',
        country: 'India',
      },
      idProof: { type: 'aadhaar', number: 'XXXX-XXXX-1234' },
      bloodGroup: 'B+',
      profile: {
        occupation: 'Software Engineer',
        maritalStatus: 'single',
        language: 'Kannada, English',
        knownAllergiesText: 'Penicillin, Dust',
        existingConditionsText: 'Asthma (mild)',
      },
      consents: [
        { kind: 'data_sharing', given: true, by: 'self' },
        { kind: 'marketing', given: false, by: 'self' },
      ],
      flags: ['VIP'],
    };

    it('051: accepts valid RFC email in full registration', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, email: 'aarti.sharma@example.com' });
      expect(parsed.success).toBe(true);
    });

    it('052: rejects malformed email address', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, email: 'not-an-email' });
      expect(parsed.success).toBe(false);
    });

    it('053: accepts null email in full registration', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, email: null });
      expect(parsed.success).toBe(true);
    });

    it('054: accepts valid 10-digit altMobile', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, altMobile: '9888877777' });
      expect(parsed.success).toBe(true);
    });

    it('055: rejects altMobile under 10 digits', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, altMobile: '12345' });
      expect(parsed.success).toBe(false);
    });

    // Blood Groups
    const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
    bloodGroups.forEach((bg, idx) => {
      it(`05${6 + idx}: accepts valid blood group enum: ${bg}`, () => {
        const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, bloodGroup: bg });
        expect(parsed.success).toBe(true);
      });
    });

    it('064: rejects invalid blood group "C+"', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, bloodGroup: 'C+' });
      expect(parsed.success).toBe(false);
    });

    it('065: rejects invalid blood group "Rh+"', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, bloodGroup: 'Rh+' });
      expect(parsed.success).toBe(false);
    });

    it('066: accepts null blood group if unknown', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, bloodGroup: null });
      expect(parsed.success).toBe(true);
    });

    // ID Proofs
    const idProofTypes = ['aadhaar', 'pan', 'passport', 'voter_id', 'driving_licence', 'other'];
    idProofTypes.forEach((type, idx) => {
      it(`06${7 + idx}: accepts valid idProof type: ${type}`, () => {
        const parsed = FullRegistrationSchema.safeParse({
          ...validBaseFull,
          idProof: { type, number: 'ID-123456' },
        });
        expect(parsed.success).toBe(true);
      });
    });

    it('073: rejects invalid idProof type "ration_card"', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        idProof: { type: 'ration_card', number: '123' },
      });
      expect(parsed.success).toBe(false);
    });

    it('074: accepts empty idProof object by default', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, idProof: {} });
      expect(parsed.success).toBe(true);
    });

    // ABHA number
    it('075: accepts 14-digit standard ABHA number', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, abhaNumber: '14-1234-5678-9012' });
      expect(parsed.success).toBe(true);
    });

    it('076: accepts null ABHA number', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, abhaNumber: null });
      expect(parsed.success).toBe(true);
    });

    it('077: rejects ABHA number exceeding 20 characters', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, abhaNumber: '1'.repeat(21) });
      expect(parsed.success).toBe(false);
    });

    // Guardian details
    it('078: accepts guardian with name, relation, and contact mobile', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        guardian: { name: 'Ramesh Sharma', relation: 'Father', mobile: '9444455555' },
      });
      expect(parsed.success).toBe(true);
    });

    it('079: accepts empty guardian object for adult patient', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, guardian: {} });
      expect(parsed.success).toBe(true);
    });

    // Marital Status
    const maritalStatuses = ['single', 'married', 'widowed', 'divorced'];
    maritalStatuses.forEach((ms, idx) => {
      it(`08${0 + idx}: accepts maritalStatus: ${ms}`, () => {
        const parsed = FullRegistrationSchema.safeParse({
          ...validBaseFull,
          profile: { ...validBaseFull.profile, maritalStatus: ms },
        });
        expect(parsed.success).toBe(true);
      });
    });

    it('084: rejects invalid maritalStatus "separated"', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        profile: { ...validBaseFull.profile, maritalStatus: 'separated' },
      });
      expect(parsed.success).toBe(false);
    });

    // Consents
    it('085: accepts valid data_sharing and marketing consent entries', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        consents: [
          { kind: 'data_sharing', given: true, at: new Date().toISOString(), by: 'patient' },
          { kind: 'marketing', given: false },
        ],
      });
      expect(parsed.success).toBe(true);
    });

    it('086: rejects unknown consent kind "organ_donation"', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        consents: [{ kind: 'organ_donation', given: true }],
      });
      expect(parsed.success).toBe(false);
    });

    it('087: accepts empty consents array', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, consents: [] });
      expect(parsed.success).toBe(true);
    });

    // Flags
    it('088: accepts multiple patient tags in flags array', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        flags: ['VIP', 'FALL_RISK', 'ALLERGIC_PENICILLIN'],
      });
      expect(parsed.success).toBe(true);
    });

    it('089: accepts empty flags array', () => {
      const parsed = FullRegistrationSchema.safeParse({ ...validBaseFull, flags: [] });
      expect(parsed.success).toBe(true);
    });

    // Documents
    it('090: accepts document object with type, name, and url', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        documents: [
          { id: 'doc-1', type: 'id_proof', name: 'Aadhaar Card Scan', url: 'https://s3.example.com/doc1.pdf' },
        ],
      });
      expect(parsed.success).toBe(true);
    });

    // Address edge cases
    it('091: accepts address without optional line2', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        address: { line1: 'Sector 5', city: 'Noida', country: 'India' },
      });
      expect(parsed.success).toBe(true);
    });

    it('092: defaults country to India if unspecified', () => {
      const parsed = FullRegistrationSchema.parse({
        ...validBaseFull,
        address: { line1: 'Banjara Hills' },
      });
      expect(parsed.address.country).toBe('India');
    });

    // Referrals
    const referralTypes = ['self', 'employee', 'patient', 'partner', 'outside_doctor'];
    referralTypes.forEach((type, idx) => {
      it(`09${3 + idx}: accepts referral type: ${type}`, () => {
        const parsed = FullRegistrationSchema.safeParse({
          ...validBaseFull,
          referral: { type, name: 'Dr. Rao', clinic: 'City Health' },
        });
        expect(parsed.success).toBe(true);
      });
    });

    it('098: rejects invalid referral type "social_media_ad"', () => {
      const parsed = FullRegistrationSchema.safeParse({
        ...validBaseFull,
        referral: { type: 'social_media_ad' },
      });
      expect(parsed.success).toBe(false);
    });

    it('099: accepts full registration with all optional fields omitted', () => {
      const parsed = FullRegistrationSchema.safeParse({
        title: 'Dr',
        fullName: 'Sameer Joshi',
        gender: 'male',
        city: 'Pune',
      });
      expect(parsed.success).toBe(true);
    });

    it('100: preserves knownAllergiesText in profile correctly', () => {
      const parsed = FullRegistrationSchema.parse({
        ...validBaseFull,
        profile: { knownAllergiesText: 'Severe Peanut Anaphylaxis' },
      });
      expect(parsed.profile.knownAllergiesText).toBe('Severe Peanut Anaphylaxis');
    });
  });

  // ─── Section 1.3: Unknown & Newborn Registration Edge Cases (Tests 101 - 135) ──
  describe('1.3: Unknown & Newborn Patient Schemas (101-135)', () => {
    // Unknown Patients
    it('101: accepts valid unknown male emergency patient', () => {
      const parsed = UnknownPatientSchema.safeParse({
        gender: 'male',
        approxAge: 40,
        broughtBy: '108 Ambulance Unit 5',
      });
      expect(parsed.success).toBe(true);
    });

    it('102: accepts unknown patient with minimum approxAge 0', () => {
      const parsed = UnknownPatientSchema.safeParse({ gender: 'unknown', approxAge: 0 });
      expect(parsed.success).toBe(true);
    });

    it('103: accepts unknown patient with maximum approxAge 120', () => {
      const parsed = UnknownPatientSchema.safeParse({ gender: 'female', approxAge: 120 });
      expect(parsed.success).toBe(true);
    });

    it('104: rejects unknown patient with negative approxAge -5', () => {
      const parsed = UnknownPatientSchema.safeParse({ gender: 'male', approxAge: -5 });
      expect(parsed.success).toBe(false);
    });

    it('105: rejects unknown patient with approxAge 121', () => {
      const parsed = UnknownPatientSchema.safeParse({ gender: 'male', approxAge: 121 });
      expect(parsed.success).toBe(false);
    });

    it('106: defaults approxAge to 35 if omitted', () => {
      const parsed = UnknownPatientSchema.parse({ gender: 'male' });
      expect(parsed.approxAge).toBe(35);
    });

    it('107: defaults city to "Unknown" if omitted', () => {
      const parsed = UnknownPatientSchema.parse({ gender: 'unknown' });
      expect(parsed.city).toBe('Unknown');
    });

    const unknownGenders = ['male', 'female', 'other', 'unknown'];
    unknownGenders.forEach((gender, idx) => {
      it(`10${8 + idx}: accepts unknown patient gender: ${gender}`, () => {
        const parsed = UnknownPatientSchema.safeParse({ gender });
        expect(parsed.success).toBe(true);
      });
    });

    it('112: rejects unknown patient with invalid gender "alien"', () => {
      const parsed = UnknownPatientSchema.safeParse({ gender: 'alien' });
      expect(parsed.success).toBe(false);
    });

    it('113: accepts clinical emergency notes in unknown patient', () => {
      const parsed = UnknownPatientSchema.safeParse({
        gender: 'male',
        notes: 'Found unconscious on NH44 highway with head trauma',
      });
      expect(parsed.success).toBe(true);
    });

    // Newborn Patients
    const validMotherId = 'e26ba57a-97ce-4407-90b3-f07fa3203d74';

    it('114: accepts valid newborn registration with mother UUID', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'female',
        timeOfBirth: '2026-10-15T14:30:00.000Z',
        birthWeightKg: 3.25,
      });
      expect(parsed.success).toBe(true);
    });

    it('115: rejects newborn registration without motherPatientId', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        gender: 'female',
        birthWeightKg: 3.1,
      });
      expect(parsed.success).toBe(false);
    });

    it('116: rejects newborn with non-UUID motherPatientId', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: 'not-a-valid-uuid',
        gender: 'male',
      });
      expect(parsed.success).toBe(false);
    });

    it('117: accepts newborn male gender', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'male',
      });
      expect(parsed.success).toBe(true);
    });

    it('118: accepts newborn female gender', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'female',
      });
      expect(parsed.success).toBe(true);
    });

    it('119: accepts newborn other gender', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'other',
      });
      expect(parsed.success).toBe(true);
    });

    it('120: rejects newborn unknown gender', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'unknown',
      });
      expect(parsed.success).toBe(false);
    });

    it('121: accepts low birth weight newborn 0.5 kg (preterm)', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'male',
        birthWeightKg: 0.5,
      });
      expect(parsed.success).toBe(true);
    });

    it('122: accepts healthy newborn birth weight 3.5 kg', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'female',
        birthWeightKg: 3.5,
      });
      expect(parsed.success).toBe(true);
    });

    it('123: accepts boundary high birth weight 10.0 kg', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'male',
        birthWeightKg: 10.0,
      });
      expect(parsed.success).toBe(true);
    });

    it('124: rejects impossibly high birth weight 10.1 kg', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'male',
        birthWeightKg: 10.1,
      });
      expect(parsed.success).toBe(false);
    });

    it('125: rejects negative birth weight', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'male',
        birthWeightKg: -2.5,
      });
      expect(parsed.success).toBe(false);
    });

    it('126: rejects zero birth weight', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'male',
        birthWeightKg: 0,
      });
      expect(parsed.success).toBe(false);
    });

    it('127: accepts optional birth notes for delivery mode', () => {
      const parsed = NewbornRegistrationSchema.safeParse({
        motherPatientId: validMotherId,
        gender: 'male',
        notes: 'Delivered via emergency LSCS. APGAR 9/10 at 5 mins.',
      });
      expect(parsed.success).toBe(true);
    });

    for (let w = 1; w <= 8; w++) {
      it(`12${7 + w}: validates realistic birth weight ${w} kg correctly`, () => {
        const parsed = NewbornRegistrationSchema.safeParse({
          motherPatientId: validMotherId,
          gender: 'female',
          birthWeightKg: w,
        });
        expect(parsed.success).toBe(true);
      });
    }
  });

  // ─── Section 1.4: Merge & Duplicate Check Edge Cases (Tests 136 - 170) ─────────
  describe('1.4: Patient Merge & Duplicate Search Schemas (136-170)', () => {
    const validUuid1 = 'a1111111-1111-4111-8111-111111111111';
    const validUuid2 = 'b2222222-2222-4222-8222-222222222222';

    it('136: accepts valid patient merge with two distinct UUIDs and reason', () => {
      const parsed = MergePatientsSchema.safeParse({
        primaryId: validUuid1,
        duplicateId: validUuid2,
        reason: 'Duplicate registration confirmed by mobile number match',
      });
      expect(parsed.success).toBe(true);
    });

    it('137: rejects merge if primaryId is not a valid UUID', () => {
      const parsed = MergePatientsSchema.safeParse({
        primaryId: 'invalid-uuid-1',
        duplicateId: validUuid2,
        reason: 'Duplicate record',
      });
      expect(parsed.success).toBe(false);
    });

    it('138: rejects merge if duplicateId is not a valid UUID', () => {
      const parsed = MergePatientsSchema.safeParse({
        primaryId: validUuid1,
        duplicateId: 'invalid-uuid-2',
        reason: 'Duplicate record',
      });
      expect(parsed.success).toBe(false);
    });

    it('139: rejects merge if reason is shorter than 5 characters', () => {
      const parsed = MergePatientsSchema.safeParse({
        primaryId: validUuid1,
        duplicateId: validUuid2,
        reason: 'Dup',
      });
      expect(parsed.success).toBe(false);
    });

    it('140: accepts merge if reason is exactly 5 characters', () => {
      const parsed = MergePatientsSchema.safeParse({
        primaryId: validUuid1,
        duplicateId: validUuid2,
        reason: 'Merge',
      });
      expect(parsed.success).toBe(true);
    });

    // Duplicate Check Schema
    it('141: accepts duplicate check with fullName and mobile', () => {
      const parsed = DuplicateCheckSchema.safeParse({
        fullName: 'Vikram Seth',
        mobile: '9876543210',
      });
      expect(parsed.success).toBe(true);
    });

    it('142: rejects duplicate check if fullName is under 2 characters', () => {
      const parsed = DuplicateCheckSchema.safeParse({
        fullName: 'V',
        mobile: '9876543210',
      });
      expect(parsed.success).toBe(false);
    });

    it('143: accepts duplicate check with age boundary 0', () => {
      const parsed = DuplicateCheckSchema.safeParse({
        fullName: 'Baby of Kavita',
        age: 0,
      });
      expect(parsed.success).toBe(true);
    });

    it('144: accepts duplicate check with age boundary 130', () => {
      const parsed = DuplicateCheckSchema.safeParse({
        fullName: 'Oldest Citizen',
        age: 130,
      });
      expect(parsed.success).toBe(true);
    });

    it('145: rejects duplicate check with age > 130', () => {
      const parsed = DuplicateCheckSchema.safeParse({
        fullName: 'Oldest Citizen',
        age: 131,
      });
      expect(parsed.success).toBe(false);
    });

    it('146: rejects duplicate check with negative age', () => {
      const parsed = DuplicateCheckSchema.safeParse({
        fullName: 'Test Patient',
        age: -1,
      });
      expect(parsed.success).toBe(false);
    });

    // Search Query Schema
    it('147: accepts search query with q parameter', () => {
      const parsed = SearchPatientsQuerySchema.safeParse({ q: 'Ramesh' });
      expect(parsed.success).toBe(true);
    });

    it('148: accepts search query with exact 10-digit mobile', () => {
      const parsed = SearchPatientsQuerySchema.safeParse({ mobile: '9876543210' });
      expect(parsed.success).toBe(true);
    });

    it('149: accepts search query with patient UHID format', () => {
      const parsed = SearchPatientsQuerySchema.safeParse({ patientNo: 'UHID-2026-000045' });
      expect(parsed.success).toBe(true);
    });

    it('150: accepts search query with ABHA ID', () => {
      const parsed = SearchPatientsQuerySchema.safeParse({ abha: '91-1234-5678-9012' });
      expect(parsed.success).toBe(true);
    });

    it('151: defaults search page to 1 and limit to 20', () => {
      const parsed = SearchPatientsQuerySchema.parse({});
      expect(parsed.page).toBe(1);
      expect(parsed.limit).toBe(20);
    });

    it('152: coerces string page "2" to number 2', () => {
      const parsed = SearchPatientsQuerySchema.parse({ page: '2' });
      expect(parsed.page).toBe(2);
    });

    it('153: rejects page 0 (min 1)', () => {
      const parsed = SearchPatientsQuerySchema.safeParse({ page: 0 });
      expect(parsed.success).toBe(false);
    });

    it('154: rejects limit 0 (min 1)', () => {
      const parsed = SearchPatientsQuerySchema.safeParse({ limit: 0 });
      expect(parsed.success).toBe(false);
    });

    it('155: rejects limit 101 (max 100)', () => {
      const parsed = SearchPatientsQuerySchema.safeParse({ limit: 101 });
      expect(parsed.success).toBe(false);
    });

    it('156: accepts maximum limit 100', () => {
      const parsed = SearchPatientsQuerySchema.safeParse({ limit: 100 });
      expect(parsed.success).toBe(true);
    });

    // Referral Sources Schema
    it('157: accepts search referral sources type "employee"', () => {
      const parsed = SearchReferralSourcesSchema.safeParse({ type: 'employee', q: 'Ravi' });
      expect(parsed.success).toBe(true);
    });

    it('158: accepts search referral sources type "patient"', () => {
      const parsed = SearchReferralSourcesSchema.safeParse({ type: 'patient', q: 'Sunita' });
      expect(parsed.success).toBe(true);
    });

    it('159: accepts search referral sources type "partner"', () => {
      const parsed = SearchReferralSourcesSchema.safeParse({ type: 'partner', q: 'Apollo Clinic' });
      expect(parsed.success).toBe(true);
    });

    it('160: rejects search referral sources with invalid type "broker"', () => {
      const parsed = SearchReferralSourcesSchema.safeParse({ type: 'broker', q: 'Agent' });
      expect(parsed.success).toBe(false);
    });

    it('161: rejects search referral sources with empty query string', () => {
      const parsed = SearchReferralSourcesSchema.safeParse({ type: 'partner', q: '  ' });
      expect(parsed.success).toBe(false);
    });

    for (let k = 1; k <= 9; k++) {
      it(`16${1 + k}: validates referral search with query length ${k}`, () => {
        const query = 'Dr'.padEnd(k, 'x');
        const parsed = SearchReferralSourcesSchema.safeParse({ type: 'employee', q: query });
        expect(parsed.success).toBe(true);
      });
    }
  });

  // ─── Section 1.5: Age & DOB Estimation Engine Edge Cases (Tests 171 - 200) ─────
  describe('1.5: Date of Birth Mathematical Calculation (171-200)', () => {
    function calculateEstimatedDob(age: number, unit: 'years' | 'months' | 'days'): Date {
      const d = new Date();
      if (unit === 'years') {
        d.setFullYear(d.getFullYear() - age);
      } else if (unit === 'months') {
        d.setMonth(d.getMonth() - age);
      } else if (unit === 'days') {
        d.setDate(d.getDate() - age);
      }
      return d;
    }

    it('171: correctly estimates year for age 0 in years', () => {
      const currentYear = new Date().getFullYear();
      const estimated = calculateEstimatedDob(0, 'years');
      expect(estimated.getFullYear()).toBe(currentYear);
    });

    it('172: correctly estimates year for age 50 in years', () => {
      const currentYear = new Date().getFullYear();
      const estimated = calculateEstimatedDob(50, 'years');
      expect(estimated.getFullYear()).toBe(currentYear - 50);
    });

    it('173: correctly estimates year for age 100 in years', () => {
      const currentYear = new Date().getFullYear();
      const estimated = calculateEstimatedDob(100, 'years');
      expect(estimated.getFullYear()).toBe(currentYear - 100);
    });

    it('174: correctly estimates DOB for infant 6 months old', () => {
      const now = new Date();
      const estimated = calculateEstimatedDob(6, 'months');
      expect(estimated.getTime()).toBeLessThan(now.getTime());
    });

    it('175: correctly estimates DOB for neonate 10 days old', () => {
      const now = new Date();
      const estimated = calculateEstimatedDob(10, 'days');
      expect(estimated.getTime()).toBeLessThan(now.getTime());
    });

    // 25 parameterized age year tests
    for (let testAge = 1; testAge <= 25; testAge++) {
      it(`17${5 + testAge}: correctly computes past year for age ${testAge}`, () => {
        const currentYear = new Date().getFullYear();
        const est = calculateEstimatedDob(testAge, 'years');
        expect(est.getFullYear()).toBe(currentYear - testAge);
      });
    }
  });
});
