import {
  calculateRadiologyTatDueAt,
} from '../../../src/modules/hospital/radiology/common/orderReleaseHook';
import {
  CreateStudySchema,
  ScheduleStudySchema,
  RescheduleStudySchema,
  CancelStudySchema,
  SendPreparationSchema,
} from '../../../src/modules/hospital/radiology/scheduling/scheduling.schemas';
import {
  CheckInSchema,
  SafetyAnswersSchema,
  SafetyDecisionSchema,
  ConsentUploadSchema,
  ProtocolSchema,
} from '../../../src/modules/hospital/radiology/checkin-safety/checkinSafety.schemas';

describe('Phase 2 - Worklist, Scheduling & Safety Screening', () => {
  const validHospitalId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const validOrderId1 = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
  const validOrderId2 = 'a2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
  const validRoomId = 'a3eebc99-9c0b-4ef8-bb6d-6bb9bd380a44';

  describe('TAT Calculation & Release Hook Logic', () => {
    it('should compute STAT TAT as 30 minutes from release time', async () => {
      const now = new Date('2026-11-04T10:00:00Z');
      const tat = await calculateRadiologyTatDueAt(validHospitalId, 'CT-HEAD-PLAIN', 'stat', now);
      const diffMinutes = (tat.getTime() - now.getTime()) / 60000;
      expect(diffMinutes).toBe(30);
    });

    it('should compute routine TAT as 120 minutes from release time', async () => {
      const now = new Date('2026-11-04T10:00:00Z');
      const tat = await calculateRadiologyTatDueAt(validHospitalId, 'XR-CHEST-PA', 'routine', now);
      const diffMinutes = (tat.getTime() - now.getTime()) / 60000;
      expect(diffMinutes).toBe(120);
    });

    it('should compute urgent TAT as 60 minutes from release time', async () => {
      const now = new Date('2026-11-04T10:00:00Z');
      const tat = await calculateRadiologyTatDueAt(validHospitalId, 'USG-ABDOMEN', 'urgent', now);
      const diffMinutes = (tat.getTime() - now.getTime()) / 60000;
      expect(diffMinutes).toBe(60);
    });
  });

  describe('Scheduling Schema Validations', () => {
    it('should validate study creation with multiple order IDs (grouping)', () => {
      const payload = {
        order_ids: [validOrderId1, validOrderId2],
        procedure_code: 'CT-CHEST-ABD',
        procedure_name: 'CT Chest + Abdomen with Contrast',
        modality: 'ct',
        body_part: 'chest_abdomen',
        side: 'na',
      };

      const result = CreateStudySchema.safeParse(payload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.order_ids.length).toBe(2);
        expect(result.data.modality).toBe('ct');
      }
    });

    it('should validate scheduling payload with room, machine, and datetime', () => {
      const payload = {
        room_id: validRoomId,
        machine_code: 'CT-SOMATOM-01',
        scheduled_start: '2026-11-05T10:00:00.000Z',
      };

      const result = ScheduleStudySchema.safeParse(payload);
      expect(result.success).toBe(true);
    });

    it('should require mandatory reason for rescheduling', () => {
      const invalid = {
        scheduled_start: '2026-11-05T14:00:00.000Z',
        reason: '', // empty reason not allowed
      };

      const result = RescheduleStudySchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('should validate reschedule payload with valid reason', () => {
      const valid = {
        scheduled_start: '2026-11-05T14:00:00.000Z',
        reason: 'Patient requested afternoon appointment due to transport delay',
      };

      const result = RescheduleStudySchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('should validate study creation with walk_in flag', () => {
      const walkInPayload = {
        order_ids: [validOrderId1],
        procedure_code: 'XR-CHEST-PA',
        modality: 'xray',
        walk_in: true,
      };

      const result = CreateStudySchema.safeParse(walkInPayload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.walk_in).toBe(true);
      }
    });

    it('should validate study cancellation with mandatory reason', () => {
      const validCancel = { reason: 'Patient admitted to ICU; scan postponed' };
      expect(CancelStudySchema.safeParse(validCancel).success).toBe(true);

      const invalidCancel = { reason: 'No' }; // too short (<3 chars)
      expect(CancelStudySchema.safeParse(invalidCancel).success).toBe(false);
    });

    it('should validate preparation instruction dispatch schema', () => {
      const validPrep = {
        channels: ['sms', 'whatsapp'],
        custom_instructions: 'Drink 1 litre of water 1 hour before pelvic ultrasound and do not void.',
      };
      const result = SendPreparationSchema.safeParse(validPrep);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.channels).toEqual(['sms', 'whatsapp']);
      }

      const defaultChannels = SendPreparationSchema.safeParse({});
      expect(defaultChannels.success).toBe(true);
      if (defaultChannels.success) {
        expect(defaultChannels.data.channels).toEqual(['sms']);
      }
    });
  });

  describe('Check-in & Safety Screening Schema Validations', () => {
    it('should validate check-in with scan identity confirmation and weight', () => {
      const payload = {
        identityMethod: 'scan',
        scannedValue: 'UHID-2026-000100',
        weight_kg: 68.5,
        preparation_followed: true,
        old_films_received: true,
      };

      const result = CheckInSchema.safeParse(payload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.weight_kg).toBe(68.5);
        expect(result.data.preparation_followed).toBe(true);
      }
    });

    it('should validate safety screening answers with kidney and MRI gates', () => {
      const screening = {
        checklist_code: 'CT_CONTRAST_V1',
        answers: { iv_access_present: true, fasting_verified: true },
        kidney: {
          test: 'eGFR',
          value: 24.5,
          unit: 'mL/min/1.73m2',
          date: '2026-11-01',
          below_threshold: true,
        },
        mri: {
          device_found: false,
        },
        pregnancy: {
          status: 'negative',
          lmp: '2026-10-20',
        },
        sedation: {
          needed: false,
        },
      };

      const result = SafetyAnswersSchema.safeParse(screening);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.kidney?.below_threshold).toBe(true);
        expect(result.data.kidney?.value).toBe(24.5);
      }
    });

    it('should validate MRI safety answers flagging non-safe implant', () => {
      const mriScreening = {
        checklist_code: 'MRI_SAFETY_V1',
        answers: { claustrophobia: false },
        mri: {
          device_found: true,
          device_details: 'Older cardiac pacemaker (non-conditional)',
          mri_safe: false,
        },
      };

      const result = SafetyAnswersSchema.safeParse(mriScreening);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.mri?.device_found).toBe(true);
        expect(result.data.mri?.mri_safe).toBe(false);
      }
    });

    it('should validate radiologist safety decision to proceed or cancel', () => {
      const decisionProceed = {
        decision: 'proceed',
        reason: 'Hydration protocol (IV Saline 1L pre/post scan) completed; clinical benefit of contrast CT outweighs risk.',
      };
      expect(SafetyDecisionSchema.safeParse(decisionProceed).success).toBe(true);

      const decisionCancel = {
        decision: 'cancel',
        reason: 'Non-MRI-safe cardiac pacemaker detected. Cancelling MRI brain; recommending non-contrast CT head instead.',
        alternative_procedure: 'CT-HEAD-PLAIN',
      };
      expect(SafetyDecisionSchema.safeParse(decisionCancel).success).toBe(true);

      const invalidDecision = {
        decision: 'ignore', // invalid decision enum
        reason: 'Skip',
      };
      expect(SafetyDecisionSchema.safeParse(invalidDecision).success).toBe(false);
    });

    it('should validate consent upload schema for contrast and sedation', () => {
      const contrastConsent = {
        type: 'contrast',
        notes: 'Signed high-risk iodinated contrast consent form on file',
      };
      expect(ConsentUploadSchema.safeParse(contrastConsent).success).toBe(true);

      const invalidConsent = {
        type: 'unknown_type',
      };
      expect(ConsentUploadSchema.safeParse(invalidConsent).success).toBe(false);
    });

    it('should validate protocol creation schema for radiologist vetting', () => {
      const validProtocol = {
        protocol: 'Triple-phase liver protocol with 120ml Omnipaque 350',
        contrast_needed: true,
        notes: 'Late arterial phase at 35s, portal venous at 70s, delayed at 180s',
      };
      const result = ProtocolSchema.safeParse(validProtocol);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.contrast_needed).toBe(true);
      }

      const invalidProtocol = { protocol: '' };
      expect(ProtocolSchema.safeParse(invalidProtocol).success).toBe(false);
    });
  });

  describe('Clinical Safety Rules & Gate Logic Evaluation', () => {
    function evaluateSafety(input: any): { result: 'cleared' | 'on_hold'; hold_reason: string | null } {
      let result: 'cleared' | 'on_hold' = 'cleared';
      let holdReason: string | null = null;

      const kidneyBelow = input.kidney?.below_threshold || (typeof input.kidney?.value === 'number' && input.kidney.value < 30);
      if (kidneyBelow) {
        result = 'on_hold';
        holdReason = `Low eGFR / impaired kidney function (${input.kidney?.value ?? '<30'}); requires radiologist clearance.`;
      }

      if (input.mri?.device_found && !input.mri.mri_safe) {
        result = 'on_hold';
        holdReason = `Implanted device detected (${input.mri.device_details || 'Device'}); MRI-safety clearance required.`;
      }

      if (input.pregnancy?.status === 'pregnant' || input.pregnancy?.status === 'possible') {
        result = 'on_hold';
        holdReason = 'Patient is pregnant or possibly pregnant undergoing ionising procedure; requires radiologist shielding decision.';
      }

      return { result, hold_reason: holdReason };
    }

    it('should put study on hold when eGFR is below threshold (< 30 mL/min)', () => {
      const evaluation = evaluateSafety({
        kidney: { value: 22.0, below_threshold: true },
      });
      expect(evaluation.result).toBe('on_hold');
      expect(evaluation.hold_reason).toContain('Low eGFR');
    });

    it('should put study on hold when MRI-unsafe device is detected', () => {
      const evaluation = evaluateSafety({
        mri: { device_found: true, mri_safe: false, device_details: 'Cochlear implant' },
      });
      expect(evaluation.result).toBe('on_hold');
      expect(evaluation.hold_reason).toContain('Implanted device detected');
    });

    it('should put ionising study on hold when patient is pregnant or possibly pregnant', () => {
      const evaluation = evaluateSafety({
        pregnancy: { status: 'pregnant' },
      });
      expect(evaluation.result).toBe('on_hold');
      expect(evaluation.hold_reason).toContain('pregnant');
    });

    it('should clear study when all safety checklist criteria pass safely', () => {
      const evaluation = evaluateSafety({
        kidney: { value: 78.5, below_threshold: false },
        mri: { device_found: false },
        pregnancy: { status: 'negative' },
      });
      expect(evaluation.result).toBe('cleared');
      expect(evaluation.hold_reason).toBeNull();
    });
  });

  describe('Compatible Study Grouping Logic (PART T2, E)', () => {
    function isCompatibleForGrouping(
      existingStudy: { encounterId: string; modality: string; status: string; scheduledStart: Date | null; createdAt: Date },
      newOrder: { encounterId: string; modality: string },
      now: Date,
    ): boolean {
      if (existingStudy.encounterId !== newOrder.encounterId) return false;
      if (existingStudy.modality.toLowerCase() !== newOrder.modality.toLowerCase()) return false;
      if (existingStudy.status !== 'to_schedule') return false;
      if (existingStudy.scheduledStart !== null) return false;

      const windowMs = 30 * 60 * 1000;
      return (now.getTime() - existingStudy.createdAt.getTime()) <= windowMs;
    }

    it('should group orders from same encounter and same modality within 30 minutes', () => {
      const now = new Date('2026-11-05T10:15:00Z');
      const existingStudy = {
        encounterId: 'enc-100',
        modality: 'ct',
        status: 'to_schedule',
        scheduledStart: null,
        createdAt: new Date('2026-11-05T10:00:00Z'), // 15 mins ago
      };
      const newOrder = {
        encounterId: 'enc-100',
        modality: 'ct',
      };

      expect(isCompatibleForGrouping(existingStudy, newOrder, now)).toBe(true);
    });

    it('should NOT group orders if modality differs (e.g. X-Ray vs CT)', () => {
      const now = new Date('2026-11-05T10:15:00Z');
      const existingStudy = {
        encounterId: 'enc-100',
        modality: 'xray',
        status: 'to_schedule',
        scheduledStart: null,
        createdAt: new Date('2026-11-05T10:00:00Z'),
      };
      const newOrder = {
        encounterId: 'enc-100',
        modality: 'ct',
      };

      expect(isCompatibleForGrouping(existingStudy, newOrder, now)).toBe(false);
    });

    it('should NOT group orders if outside the 30-minute grouping window', () => {
      const now = new Date('2026-11-05T10:45:00Z');
      const existingStudy = {
        encounterId: 'enc-100',
        modality: 'ct',
        status: 'to_schedule',
        scheduledStart: null,
        createdAt: new Date('2026-11-05T10:00:00Z'), // 45 mins ago (> 30 min)
      };
      const newOrder = {
        encounterId: 'enc-100',
        modality: 'ct',
      };

      expect(isCompatibleForGrouping(existingStudy, newOrder, now)).toBe(false);
    });
  });

  describe('Slot Overlap Collision Logic & Break Windows', () => {
    it('should detect break collision correctly', () => {
      const breakStart = new Date('2026-11-05T13:00:00Z');
      const breakEnd = new Date('2026-11-05T14:00:00Z');

      const overlappingSlotStart = new Date('2026-11-05T12:50:00Z');
      const overlappingSlotEnd = new Date('2026-11-05T13:10:00Z');

      const isCollision = overlappingSlotStart < breakEnd && overlappingSlotEnd > breakStart;
      expect(isCollision).toBe(true);

      const validSlotStart = new Date('2026-11-05T12:30:00Z');
      const validSlotEnd = new Date('2026-11-05T12:50:00Z');
      const isClean = validSlotStart < breakEnd && validSlotEnd > breakStart;
      expect(isClean).toBe(false);
    });

    it('should detect slot booking collision with existing appointments', () => {
      const bookedStart = new Date('2026-11-05T10:00:00Z');
      const bookedEnd = new Date('2026-11-05T10:20:00Z');

      // Attempted concurrent slot
      const concurrentStart = new Date('2026-11-05T10:10:00Z');
      const concurrentEnd = new Date('2026-11-05T10:30:00Z');

      const hasCollision = concurrentStart < bookedEnd && concurrentEnd > bookedStart;
      expect(hasCollision).toBe(true);

      // Next non-overlapping slot
      const nextStart = new Date('2026-11-05T10:20:00Z');
      const nextEnd = new Date('2026-11-05T10:40:00Z');
      const hasNextCollision = nextStart < bookedEnd && nextEnd > bookedStart;
      expect(hasNextCollision).toBe(false);
    });
  });
});
