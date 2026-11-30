import { isReceptionistRole, sanitizeOrderForReceptionist, sanitizeOrdersForReceptionist, sanitizeEncounterForReceptionist } from '../../../src/modules/hospital/common/clinicalShield';
import { prisma } from '../../../src/db/prisma';

describe('Receptionist Portal Phase 1: Core Skeleton & Clinical Shield', () => {
  describe('Clinical Shield (Rule 2)', () => {
    it('identifies receptionist and sub-roles accurately', () => {
      expect(isReceptionistRole('receptionist')).toBe(true);
      expect(isReceptionistRole(null, 'registration_clerk')).toBe(true);
      expect(isReceptionistRole(null, 'call_centre_agent')).toBe(true);
      expect(isReceptionistRole(null, 'admission_desk')).toBe(true);
      expect(isReceptionistRole('doctor')).toBe(false);
      expect(isReceptionistRole('nurse')).toBe(false);
      expect(isReceptionistRole('hospital_admin')).toBe(false);
    });

    it('strips clinical fields from a service order for receptionist view', () => {
      const fullOrder = {
        id: 'ord-123',
        orderNo: 'ORD-2026-000001',
        orderType: 'lab',
        serviceCode: 'CBC',
        serviceName: 'Complete Blood Count',
        priority: 'routine',
        paymentStatus: 'unpaid',
        status: 'placed',
        clinical: {
          indication: 'Fever of unknown origin with suspected dengue',
          provisional_diagnosis: 'Acute febrile illness',
          findings: 'Platelet count dropping',
        },
        chargeId: 'chg-123',
      };

      const sanitized = sanitizeOrderForReceptionist(fullOrder);

      expect((sanitized as any).clinical).toBeUndefined();
      expect(sanitized.id).toBe('ord-123');
      expect(sanitized.orderNo).toBe('ORD-2026-000001');
      expect(sanitized.serviceName).toBe('Complete Blood Count');
      expect(sanitized.paymentStatus).toBe('unpaid');
    });

    it('sanitizes a list of orders for receptionist worklist', () => {
      const orders = [
        {
          id: 'ord-1',
          serviceName: 'Chest X-Ray',
          clinical: { diagnosis: 'Pneumonia suspected' },
        },
        {
          id: 'ord-2',
          serviceName: 'Serum Creatinine',
          clinical: { notes: 'Pre-op clearance' },
        },
      ];

      const sanitizedList = sanitizeOrdersForReceptionist(orders);

      expect(sanitizedList).toHaveLength(2);
      expect((sanitizedList[0] as any).clinical).toBeUndefined();
      expect((sanitizedList[1] as any).clinical).toBeUndefined();
      expect(sanitizedList[0].serviceName).toBe('Chest X-Ray');
      expect(sanitizedList[1].serviceName).toBe('Serum Creatinine');
    });

    it('sanitizes encounter object to ensure clinical notes/diagnoses are omitted', () => {
      const encounter = {
        id: 'enc-1',
        encounterNo: 'OPD-2026-000001',
        encounterType: 'opd',
        status: 'open',
        clinicalNotes: 'Patient presents with severe migraine',
        diagnosis: 'Migraine without aura',
        prescriptions: [{ medicine: 'Paracetamol' }],
      };

      const sanitized = sanitizeEncounterForReceptionist(encounter);

      expect((sanitized as any).clinicalNotes).toBeUndefined();
      expect((sanitized as any).diagnosis).toBeUndefined();
      expect((sanitized as any).prescriptions).toBeUndefined();
      expect(sanitized.encounterNo).toBe('OPD-2026-000001');
      expect(sanitized.status).toBe('open');
    });
  });

  describe('Database Models (Strict 9 Tables in PART R9)', () => {
    it('verifies all 9 core models exist in Prisma Client', () => {
      expect(prisma.patient).toBeDefined();
      expect(prisma.encounter).toBeDefined();
      expect(prisma.encounterLocation).toBeDefined();
      expect(prisma.serviceOrder).toBeDefined();
      expect(prisma.charge).toBeDefined();
      expect(prisma.bill).toBeDefined();
      expect(prisma.payment).toBeDefined();
      expect(prisma.cashLedger).toBeDefined();
      expect(prisma.cashLedgerEntry).toBeDefined();
    });
  });
});
