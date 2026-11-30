import {
  DraftFormFSchema,
  PatientDeclarationSchema,
  DoctorDeclarationSchema,
  PcpndtRegisterQuerySchema,
} from '../../../src/modules/hospital/radiology/obstetric/obstetric.schemas';
import { ObstetricService } from '../../../src/modules/hospital/radiology/obstetric/obstetric.service';
import { prisma } from '../../../src/db/prisma';
import * as numbering from '../../../src/modules/hospital/common/numbering';
import * as radiologyAccess from '../../../src/modules/hospital/radiology/common/radiologyAccess';

describe('Phase 5 - Obstetric Ultrasound & PC-PNDT Compliance', () => {
  const validHospitalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validUserId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const validPatientId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
  const validStudyId = 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66';
  const validFormId = '88888888-9999-4aaa-8bbb-cccccccccccc';

  beforeEach(() => {
    jest.spyOn(numbering, 'getNextSequenceNumber').mockImplementation(async (_h, key) => `${String(key).toUpperCase()}-2026/0001`);
    jest.spyOn(radiologyAccess, 'verifyPcpndtAuthorization').mockImplementation(async () => {});
  });

  describe('1. Form F & PC-PNDT Schemas', () => {
    it('should validate DraftFormFSchema with living children and obstetric indication', () => {
      const valid = {
        spouse_name: 'Rajesh Sharma',
        address: 'H.No 12, Gandhi Nagar, Hyderabad, Telangana',
        mobile: '9876543210',
        gravida: 2,
        para: 1,
        living_children: [
          { sex: 'female', age: 3 },
        ],
        lmp: '2026-06-15',
        gestational_age_weeks: 20,
        gestational_age_days: 3,
        indication: 'Targeted imaging for fetal anomaly (TIFFA)',
        invasive_procedure: 'none',
        referring_doctor_name: 'Dr. Sunita (Obstetrician)',
      };
      const result = DraftFormFSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should reject DraftFormFSchema with invalid gestational age (> 45 weeks)', () => {
      const invalid = {
        spouse_name: 'Rajesh Sharma',
        address: 'Gandhi Nagar',
        mobile: '9876543210',
        gravida: 1,
        gestational_age_weeks: 52, // invalid
        indication: 'Routine scan',
      };
      const result = DraftFormFSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate PatientDeclarationSchema with statutory consent text', () => {
      const valid = {
        consent_text: 'I declare that I do not want to know the sex of my child and have not been determined or communicated the sex in any manner.',
        signature_type: 'digital',
      };
      const result = PatientDeclarationSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate DoctorDeclarationSchema with registration number', () => {
      const valid = {
        declaration_text: 'I declare that in conducting the ultrasonography, I have neither detected nor disclosed the sex of the foetus.',
        registration_no: 'MCI-TS-45678',
      };
      const result = DoctorDeclarationSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate PcpndtRegisterQuerySchema with YYYY-MM format', () => {
      const valid = { month: '2026-11', format: 'pdf' };
      const result = PcpndtRegisterQuerySchema.safeParse(valid);
      expect(result.success).toBe(true);

      const invalid = { month: '11-2026' }; // wrong format
      expect(PcpndtRegisterQuerySchema.safeParse(invalid).success).toBe(false);
    });
  });

  describe('2. Form F Lifecycle & Compliance Gates', () => {
    it('should reject Form F draft if indication contains foetal sex terms', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        machineCode: 'USG-VOLUSON-E10',
      } as any);

      await expect(
        ObstetricService.draftFormF(validHospitalId, validStudyId, validUserId, {
          spouse_name: 'Rajesh',
          address: 'Road No 10, Banjara Hills',
          mobile: '9876543210',
          gravida: 1,
          para: 0,
          gestational_age_weeks: 18,
          indication: 'Ultrasound to check if foetal sex is male',
          invasive_procedure: 'none',
          living_children: [],
        })
      ).rejects.toThrow('strictly prohibited');
    });

    it('should draft Form F with sequential register number', async () => {
      jest.spyOn(prisma.imagingStudy, 'findFirst').mockResolvedValueOnce({
        id: validStudyId,
        hospitalId: validHospitalId,
        patientId: validPatientId,
        machineCode: 'USG-VOLUSON-E10',
      } as any);

      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce(null);

      (jest.spyOn(prisma.obstetricForm, 'create') as any).mockResolvedValueOnce({
        id: validFormId,
        registerNo: 'PCPNDT_REGISTER-2026/0001',
        status: 'draft',
      } as any);

      const form = await ObstetricService.draftFormF(validHospitalId, validStudyId, validUserId, {
        spouse_name: 'Rajesh Sharma',
        address: 'Plot 45, Jubilee Hills, Hyderabad',
        mobile: '9876543210',
        gravida: 2,
        para: 1,
        gestational_age_weeks: 19,
        indication: 'Fetal anatomy survey and nuchal translucency check',
        invasive_procedure: 'none',
        living_children: [{ sex: 'female', age: 2 }],
      });

      expect(form.registerNo).toContain('2026/0001');
      expect(form.status).toBe('draft');
    });

    it('should record Patient Declaration (Section D)', async () => {
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: validFormId,
        hospitalId: validHospitalId,
        doctorDeclaration: null,
        status: 'draft',
      } as any);

      (jest.spyOn(prisma.obstetricForm, 'update') as any).mockResolvedValueOnce({
        id: validFormId,
        status: 'draft',
        patientDeclaration: { signed_at: new Date().toISOString() },
      } as any);

      const updated = await ObstetricService.signPatientDeclaration(
        validHospitalId,
        validStudyId,
        validUserId,
        {
          consent_text: 'I declare that I do not want to know the sex of my child.',
          signature_type: 'digital',
        }
      );

      expect(updated.patientDeclaration).toBeDefined();
    });

    it('should reject Doctor Declaration if radiologist credential is expired', async () => {
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: validFormId,
        hospitalId: validHospitalId,
        machineCode: 'USG-VOLUSON-E10',
        patientDeclaration: { signed_at: new Date().toISOString() },
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-12345',
            registration_expiry: '2021-01-01', // Expired
          },
        },
      } as any);

      await expect(
        ObstetricService.signDoctorDeclaration(validHospitalId, validStudyId, validUserId, {
          declaration_text: 'I have neither detected nor disclosed the sex of the foetus.',
          registration_no: 'MCI-12345',
        })
      ).rejects.toThrow('Valid statutory medical council registration');
    });

    it('should complete Form F when Doctor Declaration is signed and patient declaration exists', async () => {
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: validFormId,
        hospitalId: validHospitalId,
        machineCode: 'USG-VOLUSON-E10',
        patientDeclaration: { signed_at: new Date().toISOString() },
        doctorDeclaration: null,
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-TS-99887',
            registration_expiry: '2028-12-31',
          },
        },
      } as any);

      (jest.spyOn(prisma.obstetricForm, 'update') as any).mockResolvedValueOnce({
        id: validFormId,
        status: 'completed',
        completedAt: new Date(),
      } as any);

      const completed = await ObstetricService.signDoctorDeclaration(
        validHospitalId,
        validStudyId,
        validUserId,
        {
          declaration_text: 'I declare that in conducting ultrasonography I have neither detected nor disclosed foetal sex.',
          registration_no: 'MCI-TS-99887',
        }
      );

      expect(completed.status).toBe('completed');
    });
  });

  describe('3. PDF Generation & Monthly Register Export', () => {
    it('should generate official Form F PDF document', async () => {
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: validFormId,
        hospitalId: validHospitalId,
        registerNo: 'PCPNDT-2026/0001',
        machineCode: 'USG-VOLUSON-01',
        createdAt: new Date('2026-11-04T10:00:00Z'),
        formData: {
          spouse_name: 'Rajesh Sharma',
          address: 'Road No 12, Banjara Hills',
          mobile: '9876543210',
          gravida: 2,
          para: 1,
          living_children: [{ sex: 'female', age: 3 }],
          gestational_age_weeks: 18,
          indication: 'TIFFA Scan',
        },
        patientDeclaration: {
          consent_text: 'I do not want to know the sex of my unborn child.',
          signed_at: '2026-11-04T10:15:00Z',
        },
        doctorDeclaration: {
          declaration_text: 'I have neither detected nor disclosed the sex of the foetus.',
          registration_no: 'MCI-TS-12345',
          signed_at: '2026-11-04T10:30:00Z',
        },
        patient: {
          fullName: 'Pooja Sharma',
          dob: new Date('1996-04-12'),
          mobile: '9876543210',
        },
        study: {
          accessionNo: 'ACC-USG-001',
          procedureName: 'Obstetric Ultrasound (TIFFA)',
        },
        hospital: {
          name: 'City Care Hospital & Diagnostic Imaging Centre',
        },
      } as any);

      const pdfBuffer = await ObstetricService.generateFormFPdf(validHospitalId, validStudyId);
      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(500);
      expect(pdfBuffer.subarray(0, 4).toString()).toBe('%PDF');
    });

    it('should return statutory PC-PNDT monthly register records', async () => {
      jest.spyOn(prisma.obstetricForm, 'findMany').mockResolvedValueOnce([
        {
          id: validFormId,
          registerNo: 'PCPNDT-2026/0001',
          machineCode: 'USG-VOLUSON-01',
          createdAt: new Date('2026-11-04T10:00:00Z'),
          status: 'completed',
          formData: {
            spouse_name: 'Rajesh Sharma',
            address: 'Hyderabad',
            mobile: '9876543210',
            gravida: 2,
            para: 1,
            gestational_age_weeks: 18,
            indication: 'TIFFA',
          },
          patientDeclaration: { signed_at: '2026-11-04T10:15:00Z' },
          doctorDeclaration: {
            signed_at: '2026-11-04T10:30:00Z',
            registration_no: 'MCI-12345',
            doctor_name: 'Dr. Suresh',
          },
          patient: {
            patientNo: 'PAT-001',
            fullName: 'Pooja Sharma',
            dob: new Date('1996-04-12'),
            mobile: '9876543210',
          },
          study: { accessionNo: 'ACC-001' },
          completedUser: { name: 'Dr. Suresh' },
        } as any,
      ]);

      const records = await ObstetricService.getPcpndtRegister(validHospitalId, {
        month: '2026-11',
        format: 'json',
      });

      expect(records.length).toBe(1);
      expect(records[0].register_no).toBe('PCPNDT-2026/0001');
      expect(records[0].patient_name).toBe('Pooja Sharma');
      expect(records[0].status).toBe('completed');
    });

    it('should export monthly PC-PNDT register as landscape PDF', async () => {
      jest.spyOn(prisma.obstetricForm, 'findMany').mockResolvedValueOnce([
        {
          id: validFormId,
          registerNo: 'PCPNDT-2026/0001',
          machineCode: 'USG-01',
          createdAt: new Date('2026-11-04T10:00:00Z'),
          status: 'completed',
          formData: {
            spouse_name: 'Rajesh',
            address: 'Hyderabad',
            mobile: '9876543210',
            gravida: 1,
            gestational_age_weeks: 20,
            indication: 'TIFFA',
          },
          patientDeclaration: { signed_at: '2026-11-04' },
          doctorDeclaration: { signed_at: '2026-11-04', registration_no: 'MCI-123', doctor_name: 'Dr. X' },
          patient: { patientNo: 'PAT-1', fullName: 'Pooja', dob: null, mobile: '9876543210' },
          study: { accessionNo: 'ACC-1' },
          completedUser: { name: 'Dr. X' },
        } as any,
      ]);

      jest.spyOn(prisma.hospital, 'findUnique').mockResolvedValueOnce({
        id: validHospitalId,
        name: 'Apex Super Specialty Hospital',
      } as any);

      const pdfBuffer = await ObstetricService.exportPcpndtRegisterPdf(validHospitalId, {
        month: '2026-11',
        format: 'pdf',
      });

      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.length).toBeGreaterThan(500);
      expect(pdfBuffer.subarray(0, 4).toString()).toBe('%PDF');
    });

    it('should export monthly PC-PNDT register as CSV with statutory headers', async () => {
      jest.spyOn(prisma.obstetricForm, 'findMany').mockResolvedValueOnce([
        {
          id: validFormId,
          registerNo: 'PCPNDT-2026/0001',
          machineCode: 'USG-01',
          createdAt: new Date('2026-11-04T10:00:00Z'),
          status: 'completed',
          formData: {
            spouse_name: 'Rajesh Sharma',
            address: 'Hyderabad, Telangana',
            mobile: '9876543210',
            gravida: 2,
            para: 1,
            living_children: [{ sex: 'female', age: 3 }],
            gestational_age_weeks: 18,
            indication: 'Targeted imaging for fetal anomaly',
          },
          patientDeclaration: { signed_at: '2026-11-04T10:15:00Z' },
          doctorDeclaration: {
            signed_at: '2026-11-04T10:30:00Z',
            registration_no: 'MCI-12345',
            doctor_name: 'Dr. Suresh Radiologist',
          },
          patient: {
            patientNo: 'PAT-001',
            fullName: 'Pooja Sharma',
            dob: new Date('1996-04-12'),
            mobile: '9876543210',
          },
          study: { accessionNo: 'ACC-001' },
          completedUser: { name: 'Dr. Suresh Radiologist' },
        } as any,
      ]);

      const csv = await ObstetricService.exportPcpndtRegisterCsv(validHospitalId, {
        month: '2026-11',
        format: 'csv',
      });

      expect(typeof csv).toBe('string');
      expect(csv).toContain('Sr No,Register No,Date,Time,Patient Name');
      expect(csv).toContain('PCPNDT-2026/0001');
      expect(csv).toContain('Pooja Sharma');
      expect(csv).toContain('female(3)');
      expect(csv).toContain('Targeted imaging for fetal anomaly');
      expect(csv).toContain('YES'); // patient & doctor declared
    });

    it('should reject patient declaration if consent text contains prohibited foetal sex terms', async () => {
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: validFormId,
        hospitalId: validHospitalId,
        status: 'draft',
      } as any);

      await expect(
        ObstetricService.signPatientDeclaration(validHospitalId, validStudyId, validUserId, {
          consent_text: 'I know that foetal sex is female and I consent',
          signature_type: 'digital',
        })
      ).rejects.toThrow('strictly prohibited');
    });

    it('should reject doctor declaration if declaration text contains prohibited foetal sex terms', async () => {
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: validFormId,
        hospitalId: validHospitalId,
        status: 'draft',
      } as any);

      await expect(
        ObstetricService.signDoctorDeclaration(validHospitalId, validStudyId, validUserId, {
          declaration_text: 'I declare that the fetus appears to be a boy',
          registration_no: 'MCI-12345',
        })
      ).rejects.toThrow('strictly prohibited');
    });

    it('should reject doctor declaration if doctor is not PC-PNDT authorized', async () => {
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: validFormId,
        hospitalId: validHospitalId,
        machineCode: 'USG-VOLUSON-E10',
      } as any);

      jest.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: validUserId,
        profile: {
          clinical: {
            registration_no: 'MCI-12345',
            registration_expiry: '2028-12-31',
          },
        },
      } as any);

      jest.spyOn(radiologyAccess, 'verifyPcpndtAuthorization').mockRejectedValueOnce(
        Object.assign(new Error('Radiologist is not authorised under hospital PC-PNDT registration'), {
          status: 403,
          code: 'PCPNDT_NOT_AUTHORISED',
        })
      );

      await expect(
        ObstetricService.signDoctorDeclaration(validHospitalId, validStudyId, validUserId, {
          declaration_text: 'I declare that I have neither detected nor disclosed foetal sex',
          registration_no: 'MCI-12345',
        })
      ).rejects.toThrow('Radiologist is not authorised');
    });

    it('should retrieve Form F using form ID as well as study ID', async () => {
      jest.spyOn(prisma.obstetricForm, 'findFirst').mockResolvedValueOnce({
        id: validFormId,
        studyId: validStudyId,
        hospitalId: validHospitalId,
        registerNo: 'PCPNDT-2026/0001',
        patient: { fullName: 'Pooja Sharma' },
        study: { accessionNo: 'ACC-001' },
      } as any);

      const form = await ObstetricService.getFormF(validHospitalId, validFormId);
      expect(form.id).toBe(validFormId);
      expect(form.registerNo).toBe('PCPNDT-2026/0001');
    });
  });
});
