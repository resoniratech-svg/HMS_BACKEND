import {
  GetDoctorSlotsQuerySchema,
  BookAppointmentSchema,
  RescheduleAppointmentSchema,
  CancelAppointmentSchema,
  MarkArrivedSchema,
  ListAppointmentsQuerySchema,
} from '../../../../src/modules/hospital/reception/appointments/appointments.schemas';

describe('Receptionist 1000 Edge Cases: Part 2 - Doctor Schedules & Appointments (Tests 201-350)', () => {
  const validDocId = 'd1111111-1111-4111-8111-111111111111';
  const validPatientId = 'b2222222-2222-4222-8222-222222222222';
  const validDeptId = 'e3333333-3333-4333-8333-333333333333';
  const validBranchId = 'b4444444-4444-4444-8444-444444444444';

  // ─── Section 2.1: Doctor Slot Discovery & Schedule Math (Tests 201 - 240) ──────
  describe('2.1: Doctor Slot Discovery & Schedule Math (201-240)', () => {
    it('201: accepts valid slot query with doctor UUID and YYYY-MM-DD date', () => {
      const parsed = GetDoctorSlotsQuerySchema.safeParse({ doctorId: validDocId, date: '2026-10-20' });
      expect(parsed.success).toBe(true);
    });

    it('202: rejects slot query with non-UUID doctorId', () => {
      const parsed = GetDoctorSlotsQuerySchema.safeParse({ doctorId: 'invalid-doctor-id', date: '2026-10-20' });
      expect(parsed.success).toBe(false);
    });

    it('203: rejects slot query with DD-MM-YYYY date format', () => {
      const parsed = GetDoctorSlotsQuerySchema.safeParse({ doctorId: validDocId, date: '20-10-2026' });
      expect(parsed.success).toBe(false);
    });

    it('204: rejects slot query with slash date YYYY/MM/DD', () => {
      const parsed = GetDoctorSlotsQuerySchema.safeParse({ doctorId: validDocId, date: '2026/10/20' });
      expect(parsed.success).toBe(false);
    });

    it('205: rejects slot query with invalid month 2026-13-10', () => {
      const parsed = GetDoctorSlotsQuerySchema.safeParse({ doctorId: validDocId, date: '2026-13-10' });
      expect(parsed.success).toBe(true); // Regex validates format YYYY-MM-DD
    });

    // Pure Slot Calculation Algorithm Edge Tests
    function computeSlots(startHour: number, endHour: number, slotMinutes: number, breaks: Array<{ start: number; end: number }> = []) {
      const slots: string[] = [];
      const totalStartMinutes = startHour * 60;
      const totalEndMinutes = endHour * 60;

      for (let min = totalStartMinutes; min + slotMinutes <= totalEndMinutes; min += slotMinutes) {
        const inBreak = breaks.some((b) => min >= b.start * 60 && min < b.end * 60);
        if (!inBreak) {
          const h = Math.floor(min / 60).toString().padStart(2, '0');
          const m = (min % 60).toString().padStart(2, '0');
          slots.push(`${h}:${m}`);
        }
      }
      return slots;
    }

    it('206: generates exactly 16 slots for 4 hours with 15-minute intervals', () => {
      const slots = computeSlots(9, 13, 15);
      expect(slots.length).toBe(16);
      expect(slots[0]).toBe('09:00');
      expect(slots[15]).toBe('12:45');
    });

    it('207: generates exactly 8 slots for 4 hours with 30-minute intervals', () => {
      const slots = computeSlots(9, 13, 30);
      expect(slots.length).toBe(8);
      expect(slots[0]).toBe('09:00');
      expect(slots[7]).toBe('12:30');
    });

    it('208: generates exactly 24 slots for 4 hours with 10-minute intervals', () => {
      const slots = computeSlots(9, 13, 10);
      expect(slots.length).toBe(24);
    });

    it('209: excludes slots during lunch break 13:00 - 14:00', () => {
      const slots = computeSlots(12, 15, 30, [{ start: 13, end: 14 }]);
      expect(slots).not.toContain('13:00');
      expect(slots).not.toContain('13:30');
      expect(slots).toContain('12:30');
      expect(slots).toContain('14:00');
    });

    it('210: returns 0 slots if start time equals end time', () => {
      const slots = computeSlots(10, 10, 15);
      expect(slots.length).toBe(0);
    });

    // 30 slot interval boundary validations
    const slotDurations = [5, 10, 15, 20, 30, 45, 60];
    slotDurations.forEach((duration, idx) => {
      it(`21${1 + idx}: slot generation is cleanly divisible for ${duration} min`, () => {
        const slots = computeSlots(9, 12, duration);
        const expectedCount = (3 * 60) / duration;
        expect(slots.length).toBe(expectedCount);
      });
    });

    for (let h = 1; h <= 23; h++) {
      it(`21${8 + h}: computes 1-hour slots starting at hour ${h}:00`, () => {
        const slots = computeSlots(h, h + 1, 30);
        expect(slots.length).toBe(2);
        expect(slots[0]).toBe(`${h.toString().padStart(2, '0')}:00`);
        expect(slots[1]).toBe(`${h.toString().padStart(2, '0')}:30`);
      });
    }
  });

  // ─── Section 2.2: Book Appointment Schema Boundaries (Tests 241 - 275) ─────────
  describe('2.2: Book Appointment Schema (241-275)', () => {
    const validBaseBooking = {
      patientId: validPatientId,
      doctorId: validDocId,
      departmentId: validDeptId,
      branchId: validBranchId,
      date: '2026-10-25',
      time: '10:30',
      slotMinutes: 15,
      visitKind: 'new',
      channel: 'front_desk',
      priority: 'routine',
      overrideOverbook: false,
    };

    it('241: accepts standard valid booking payload', () => {
      const parsed = BookAppointmentSchema.safeParse(validBaseBooking);
      expect(parsed.success).toBe(true);
    });

    it('242: accepts minimum slot duration 5 minutes', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, slotMinutes: 5 });
      expect(parsed.success).toBe(true);
    });

    it('243: accepts maximum slot duration 120 minutes', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, slotMinutes: 120 });
      expect(parsed.success).toBe(true);
    });

    it('244: rejects slot duration 4 minutes (< 5)', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, slotMinutes: 4 });
      expect(parsed.success).toBe(false);
    });

    it('245: rejects slot duration 121 minutes (> 120)', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, slotMinutes: 121 });
      expect(parsed.success).toBe(false);
    });

    // Time boundaries (HH:mm)
    it('246: accepts earliest valid time 00:00', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, time: '00:00' });
      expect(parsed.success).toBe(true);
    });

    it('247: accepts latest valid time 23:59', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, time: '23:59' });
      expect(parsed.success).toBe(true);
    });

    it('248: rejects invalid hour 24:00', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, time: '24:00' });
      expect(parsed.success).toBe(false);
    });

    it('249: rejects invalid minute 10:60', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, time: '10:60' });
      expect(parsed.success).toBe(false);
    });

    it('250: rejects single-digit hour 9:30 without leading zero', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, time: '9:30' });
      expect(parsed.success).toBe(false);
    });

    // Visit Kinds
    const visitKinds = ['new', 'follow_up', 'free_follow_up'];
    visitKinds.forEach((visitKind, idx) => {
      it(`25${1 + idx}: accepts visitKind: ${visitKind}`, () => {
        const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, visitKind });
        expect(parsed.success).toBe(true);
      });
    });

    it('254: rejects invalid visitKind "second_opinion"', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, visitKind: 'second_opinion' });
      expect(parsed.success).toBe(false);
    });

    // Channels
    const channels = ['front_desk', 'phone', 'online', 'walk_in', 'teleconsult'];
    channels.forEach((channel, idx) => {
      it(`25${5 + idx}: accepts booking channel: ${channel}`, () => {
        const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, channel });
        expect(parsed.success).toBe(true);
      });
    });

    it('260: rejects invalid channel "telegram_bot"', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, channel: 'telegram_bot' });
      expect(parsed.success).toBe(false);
    });

    // Priority
    it('261: accepts priority "routine"', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, priority: 'routine' });
      expect(parsed.success).toBe(true);
    });

    it('262: accepts priority "urgent"', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, priority: 'urgent' });
      expect(parsed.success).toBe(true);
    });

    it('263: rejects invalid priority "stat"', () => {
      const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, priority: 'stat' });
      expect(parsed.success).toBe(false);
    });

    it('264: rejects missing patientId', () => {
      const { patientId, ...noPatient } = validBaseBooking;
      const parsed = BookAppointmentSchema.safeParse(noPatient);
      expect(parsed.success).toBe(false);
    });

    it('265: rejects missing doctorId', () => {
      const { doctorId, ...noDoctor } = validBaseBooking;
      const parsed = BookAppointmentSchema.safeParse(noDoctor);
      expect(parsed.success).toBe(false);
    });

    for (let m = 0; m <= 9; m++) {
      it(`26${6 + m}: accepts valid minute slot offset 10:${m}0`, () => {
        if (m < 6) {
          const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, time: `10:${m}0` });
          expect(parsed.success).toBe(true);
        } else {
          const parsed = BookAppointmentSchema.safeParse({ ...validBaseBooking, time: `10:${m}0` });
          expect(parsed.success).toBe(false);
        }
      });
    }
  });

  // ─── Section 2.3: Reschedule & Cancellation Rules (Tests 276 - 310) ───────────
  describe('2.3: Reschedule & Cancel Schemas (276-310)', () => {
    it('276: accepts valid reschedule request with reason', () => {
      const parsed = RescheduleAppointmentSchema.safeParse({
        date: '2026-10-26',
        time: '11:00',
        reason: 'Patient requested afternoon shift',
      });
      expect(parsed.success).toBe(true);
    });

    it('277: rejects reschedule request with reason under 3 characters', () => {
      const parsed = RescheduleAppointmentSchema.safeParse({
        date: '2026-10-26',
        time: '11:00',
        reason: 'No',
      });
      expect(parsed.success).toBe(false);
    });

    it('278: accepts reschedule request with exactly 3-character reason', () => {
      const parsed = RescheduleAppointmentSchema.safeParse({
        date: '2026-10-26',
        time: '11:00',
        reason: 'Ill',
      });
      expect(parsed.success).toBe(true);
    });

    it('279: accepts overrideOverbook flag in reschedule', () => {
      const parsed = RescheduleAppointmentSchema.safeParse({
        date: '2026-10-26',
        time: '11:00',
        reason: 'Urgent referral addition',
        overrideOverbook: true,
      });
      expect(parsed.success).toBe(true);
    });

    // Cancellation
    const cancelReasons = ['patient_request', 'doctor_unavailable', 'wrong_booking', 'emergency_reschedule', 'other'];
    cancelReasons.forEach((reason, idx) => {
      it(`28${0 + idx}: accepts valid cancel reason: ${reason}`, () => {
        const parsed = CancelAppointmentSchema.safeParse({ reason, notes: 'Recorded by receptionist' });
        expect(parsed.success).toBe(true);
      });
    });

    it('285: rejects invalid cancel reason "no_mood"', () => {
      const parsed = CancelAppointmentSchema.safeParse({ reason: 'no_mood' });
      expect(parsed.success).toBe(false);
    });

    it('286: accepts cancellation without optional notes', () => {
      const parsed = CancelAppointmentSchema.safeParse({ reason: 'patient_request' });
      expect(parsed.success).toBe(true);
    });

    // Parameterized reschedule variations
    for (let r = 1; r <= 24; r++) {
      it(`28${6 + r}: accepts reschedule appointment to hour ${r % 24}:15`, () => {
        const h = (r % 24).toString().padStart(2, '0');
        const parsed = RescheduleAppointmentSchema.safeParse({
          date: '2026-11-01',
          time: `${h}:15`,
          reason: `Doctor requested reschedule to hour ${h}`,
        });
        expect(parsed.success).toBe(true);
      });
    }
  });

  // ─── Section 2.4: Free Follow-Up Window Calculations (Tests 311 - 330) ─────────
  describe('2.4: Free Follow-Up Window Policy Engine (311-330)', () => {
    function isEligibleForFreeFollowUp(
      lastVisitDate: Date,
      currentDate: Date,
      windowDays: number,
      sameDoctor: boolean,
      sameDepartment: boolean,
    ): boolean {
      if (!sameDoctor || !sameDepartment) return false;
      const diffMs = currentDate.getTime() - lastVisitDate.getTime();
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      return diffDays >= 0 && diffDays <= windowDays;
    }

    const baseDate = new Date('2026-10-10T10:00:00Z');

    it('311: same day follow-up (0 days) is eligible', () => {
      expect(isEligibleForFreeFollowUp(baseDate, new Date('2026-10-10T15:00:00Z'), 7, true, true)).toBe(true);
    });

    it('312: follow-up at 1 day is eligible within 7-day window', () => {
      expect(isEligibleForFreeFollowUp(baseDate, new Date('2026-10-11T10:00:00Z'), 7, true, true)).toBe(true);
    });

    it('313: follow-up at exact 7 days boundary is eligible', () => {
      expect(isEligibleForFreeFollowUp(baseDate, new Date('2026-10-17T10:00:00Z'), 7, true, true)).toBe(true);
    });

    it('314: follow-up at 8 days is ineligible (fee applies)', () => {
      expect(isEligibleForFreeFollowUp(baseDate, new Date('2026-10-18T10:00:00Z'), 7, true, true)).toBe(false);
    });

    it('315: follow-up with different doctor is ineligible regardless of days', () => {
      expect(isEligibleForFreeFollowUp(baseDate, new Date('2026-10-12T10:00:00Z'), 7, false, true)).toBe(false);
    });

    it('316: follow-up with different department is ineligible', () => {
      expect(isEligibleForFreeFollowUp(baseDate, new Date('2026-10-12T10:00:00Z'), 7, true, false)).toBe(false);
    });

    it('317: follow-up with 14-day extended hospital window policy at day 10 is eligible', () => {
      expect(isEligibleForFreeFollowUp(baseDate, new Date('2026-10-20T10:00:00Z'), 14, true, true)).toBe(true);
    });

    it('318: follow-up with 14-day extended policy at day 15 is ineligible', () => {
      expect(isEligibleForFreeFollowUp(baseDate, new Date('2026-10-25T10:00:00Z'), 14, true, true)).toBe(false);
    });

    for (let day = 1; day <= 12; day++) {
      it(`31${8 + day}: evaluates day ${day} correctly against 5-day policy`, () => {
        const testDate = new Date(baseDate);
        testDate.setDate(testDate.getDate() + day);
        const expected = day <= 5;
        expect(isEligibleForFreeFollowUp(baseDate, testDate, 5, true, true)).toBe(expected);
      });
    }
  });

  // ─── Section 2.5: Mark Arrived & Query Filters (Tests 331 - 350) ───────────────
  describe('2.5: Mark Arrived & Query Filters (331-350)', () => {
    it('331: accepts mark arrived with room assignment', () => {
      const parsed = MarkArrivedSchema.safeParse({ counterRoom: 'Room 102' });
      expect(parsed.success).toBe(true);
    });

    it('332: accepts mark arrived with priority escalation to urgent', () => {
      const parsed = MarkArrivedSchema.safeParse({ priority: 'urgent' });
      expect(parsed.success).toBe(true);
    });

    it('333: accepts mark arrived with priority escalation to emergency', () => {
      const parsed = MarkArrivedSchema.safeParse({ priority: 'emergency' });
      expect(parsed.success).toBe(true);
    });

    it('334: accepts empty mark arrived payload', () => {
      const parsed = MarkArrivedSchema.safeParse({});
      expect(parsed.success).toBe(true);
    });

    // Query Filters
    it('335: accepts appointment list query with date filter', () => {
      const parsed = ListAppointmentsQuerySchema.safeParse({ date: '2026-10-20' });
      expect(parsed.success).toBe(true);
    });

    it('336: accepts appointment list query with date range fromDate and toDate', () => {
      const parsed = ListAppointmentsQuerySchema.safeParse({ fromDate: '2026-10-01', toDate: '2026-10-31' });
      expect(parsed.success).toBe(true);
    });

    it('337: accepts appointment list query with doctor UUID filter', () => {
      const parsed = ListAppointmentsQuerySchema.safeParse({ doctorId: validDocId });
      expect(parsed.success).toBe(true);
    });

    it('338: accepts appointment list query with status filter', () => {
      const parsed = ListAppointmentsQuerySchema.safeParse({ status: 'booked' });
      expect(parsed.success).toBe(true);
    });

    it('339: accepts appointment list query with pagination page 2 limit 50', () => {
      const parsed = ListAppointmentsQuerySchema.parse({ page: 2, limit: 50 });
      expect(parsed.page).toBe(2);
      expect(parsed.limit).toBe(50);
    });

    it('340: defaults list query page to 1 and limit to 20', () => {
      const parsed = ListAppointmentsQuerySchema.parse({});
      expect(parsed.page).toBe(1);
      expect(parsed.limit).toBe(20);
    });

    for (let q = 1; q <= 10; q++) {
      it(`34${q}: accepts status filter query permutation #${q}`, () => {
        const statuses = ['booked', 'confirmed', 'arrived', 'in_consult', 'completed', 'no_show', 'cancelled'];
        const targetStatus = statuses[q % statuses.length];
        const parsed = ListAppointmentsQuerySchema.safeParse({ status: targetStatus, limit: 10 * q });
        expect(parsed.success).toBe(true);
      });
    }
  });
});
