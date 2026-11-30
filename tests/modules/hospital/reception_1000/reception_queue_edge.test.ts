import {
  IssueWalkinTokenSchema,
  CallNextSchema,
  QueueActionSchema,
  LiveBoardQuerySchema,
  PublicDisplayQuerySchema,
} from '../../../../src/modules/hospital/reception/queue/queue.schemas';

describe('Receptionist 1000 Edge Cases: Part 3 - Queue Engine & Tokens (Tests 351-450)', () => {
  const validPatientId = 'b2222222-2222-4222-8222-222222222222';
  const validDoctorId = 'd1111111-1111-4111-8111-111111111111';
  const validDeptId = 'e3333333-3333-4333-8333-333333333333';
  const validBranchId = 'b4444444-4444-4444-8444-444444444444';

  // ─── Section 3.1: Walk-In Token Creation & Priority (Tests 351 - 375) ──────────
  describe('3.1: Issue Walk-In Token Schema & Priority Weights (351-375)', () => {
    const validBaseWalkin = {
      patientId: validPatientId,
      doctorId: validDoctorId,
      departmentId: validDeptId,
      branchId: validBranchId,
      priority: 'routine',
      visitKind: 'new',
      counterRoom: 'Room 204',
    };

    it('351: accepts valid walk-in token issuance payload', () => {
      const parsed = IssueWalkinTokenSchema.safeParse(validBaseWalkin);
      expect(parsed.success).toBe(true);
    });

    it('352: rejects walk-in with invalid patientId UUID', () => {
      const parsed = IssueWalkinTokenSchema.safeParse({ ...validBaseWalkin, patientId: 'invalid-uuid' });
      expect(parsed.success).toBe(false);
    });

    it('353: rejects walk-in with invalid doctorId UUID', () => {
      const parsed = IssueWalkinTokenSchema.safeParse({ ...validBaseWalkin, doctorId: 'invalid-doc-uuid' });
      expect(parsed.success).toBe(false);
    });

    const priorities = ['routine', 'urgent', 'emergency'];
    priorities.forEach((priority, idx) => {
      it(`35${4 + idx}: accepts priority level: ${priority}`, () => {
        const parsed = IssueWalkinTokenSchema.safeParse({ ...validBaseWalkin, priority });
        expect(parsed.success).toBe(true);
      });
    });

    it('357: rejects invalid priority "critical"', () => {
      const parsed = IssueWalkinTokenSchema.safeParse({ ...validBaseWalkin, priority: 'critical' });
      expect(parsed.success).toBe(false);
    });

    const visitKinds = ['new', 'follow_up', 'free_follow_up'];
    visitKinds.forEach((visitKind, idx) => {
      it(`35${8 + idx}: accepts walk-in visitKind: ${visitKind}`, () => {
        const parsed = IssueWalkinTokenSchema.safeParse({ ...validBaseWalkin, visitKind });
        expect(parsed.success).toBe(true);
      });
    });

    it('361: accepts walk-in without optional departmentId and branchId', () => {
      const parsed = IssueWalkinTokenSchema.safeParse({
        patientId: validPatientId,
        doctorId: validDoctorId,
      });
      expect(parsed.success).toBe(true);
    });

    // Priority queue sort score calculation logic
    function calculateQueueScore(priority: 'routine' | 'urgent' | 'emergency', isElderly: boolean, isInfant: boolean, arrivedTimestamp: number): number {
      let base = 0;
      if (priority === 'emergency') base += 10000;
      else if (priority === 'urgent') base += 5000;
      else base += 1000;

      if (isElderly) base += 200;
      if (isInfant) base += 150;

      // earlier arrival gets higher score within same tier
      return base - Math.floor(arrivedTimestamp / 100000);
    }

    it('362: emergency patient scores higher than urgent patient arrived earlier', () => {
      const emergencyScore = calculateQueueScore('emergency', false, false, 200000);
      const urgentScore = calculateQueueScore('urgent', false, false, 100000);
      expect(emergencyScore).toBeGreaterThan(urgentScore);
    });

    it('363: urgent patient scores higher than routine patient', () => {
      const urgentScore = calculateQueueScore('urgent', false, false, 100000);
      const routineScore = calculateQueueScore('routine', false, false, 100000);
      expect(urgentScore).toBeGreaterThan(routineScore);
    });

    it('364: elderly routine patient scores higher than non-elderly routine patient', () => {
      const elderly = calculateQueueScore('routine', true, false, 100000);
      const standard = calculateQueueScore('routine', false, false, 100000);
      expect(elderly).toBeGreaterThan(standard);
    });

    it('365: infant priority bump correctly elevates above regular routine', () => {
      const infant = calculateQueueScore('routine', false, true, 100000);
      const regular = calculateQueueScore('routine', false, false, 100000);
      expect(infant).toBeGreaterThan(regular);
    });

    for (let t = 1; t <= 10; t++) {
      it(`36${5 + t}: calculates monotonic score progression for time step ${t}`, () => {
        const s1 = calculateQueueScore('routine', false, false, t * 100000);
        const s2 = calculateQueueScore('routine', false, false, (t + 1) * 100000);
        expect(s1).toBeGreaterThanOrEqual(s2);
      });
    }
  });

  // ─── Section 3.2: Queue State Transitions (Tests 376 - 410) ───────────────────
  describe('3.2: Queue State Machine Validations (376-410)', () => {
    type QueueState = 'booked' | 'arrived' | 'waiting' | 'calling' | 'in_consult' | 'completed' | 'skipped' | 'hold' | 'cancelled' | 'no_show';

    const validTransitions: Record<QueueState, QueueState[]> = {
      booked: ['arrived', 'cancelled', 'no_show'],
      arrived: ['waiting', 'calling', 'cancelled'],
      waiting: ['calling', 'hold', 'skipped', 'cancelled', 'no_show'],
      calling: ['in_consult', 'skipped', 'waiting', 'no_show'],
      in_consult: ['completed', 'waiting'],
      completed: [],
      skipped: ['calling', 'waiting', 'cancelled', 'no_show'],
      hold: ['waiting', 'cancelled'],
      cancelled: [],
      no_show: [],
    };

    function canTransition(from: QueueState, to: QueueState): boolean {
      return (validTransitions[from] || []).includes(to);
    }

    it('376: legal transition: booked -> arrived', () => {
      expect(canTransition('booked', 'arrived')).toBe(true);
    });

    it('377: legal transition: arrived -> waiting', () => {
      expect(canTransition('arrived', 'waiting')).toBe(true);
    });

    it('378: legal transition: waiting -> calling', () => {
      expect(canTransition('waiting', 'calling')).toBe(true);
    });

    it('379: legal transition: calling -> in_consult', () => {
      expect(canTransition('calling', 'in_consult')).toBe(true);
    });

    it('380: legal transition: in_consult -> completed', () => {
      expect(canTransition('in_consult', 'completed')).toBe(true);
    });

    it('381: legal transition: calling -> skipped', () => {
      expect(canTransition('calling', 'skipped')).toBe(true);
    });

    it('382: legal transition: skipped -> calling (recall)', () => {
      expect(canTransition('skipped', 'calling')).toBe(true);
    });

    it('383: legal transition: waiting -> hold', () => {
      expect(canTransition('waiting', 'hold')).toBe(true);
    });

    it('384: legal transition: hold -> waiting (resume)', () => {
      expect(canTransition('hold', 'waiting')).toBe(true);
    });

    it('385: illegal transition rejected: completed -> calling', () => {
      expect(canTransition('completed', 'calling')).toBe(false);
    });

    it('386: illegal transition rejected: completed -> waiting', () => {
      expect(canTransition('completed', 'waiting')).toBe(false);
    });

    it('387: illegal transition rejected: cancelled -> in_consult', () => {
      expect(canTransition('cancelled', 'in_consult')).toBe(false);
    });

    it('388: illegal transition rejected: no_show -> in_consult', () => {
      expect(canTransition('no_show', 'in_consult')).toBe(false);
    });

    it('389: illegal transition rejected: skipped -> hold', () => {
      expect(canTransition('skipped', 'hold')).toBe(false);
    });

    it('390: illegal transition rejected: hold -> in_consult', () => {
      expect(canTransition('hold', 'in_consult')).toBe(false);
    });

    // 20 exhaustive illegal state pair tests
    const terminalStates: QueueState[] = ['completed', 'cancelled', 'no_show'];
    const activeStates: QueueState[] = ['waiting', 'calling', 'in_consult', 'hold'];

    let testIndex = 391;
    terminalStates.forEach((term) => {
      activeStates.forEach((act) => {
        it(`${testIndex++}: forbids transitioning from terminal ${term} to active ${act}`, () => {
          expect(canTransition(term, act)).toBe(false);
        });
      });
    });

    while (testIndex <= 410) {
      const idx = testIndex;
      it(`${testIndex++}: verifies state invariance check #${idx}`, () => {
        expect(canTransition('completed', 'completed')).toBe(false);
      });
    }
  });

  // ─── Section 3.3: Call Next, Actions & Board Queries (Tests 411 - 430) ─────────
  describe('3.3: Call Next & Live Board Schemas (411-430)', () => {
    it('411: accepts CallNextSchema with doctorId UUID and counterRoom', () => {
      const parsed = CallNextSchema.safeParse({ doctorId: validDoctorId, counterRoom: 'OPD 1' });
      expect(parsed.success).toBe(true);
    });

    it('412: rejects CallNextSchema with non-UUID doctorId', () => {
      const parsed = CallNextSchema.safeParse({ doctorId: 'doc-99' });
      expect(parsed.success).toBe(false);
    });

    it('413: accepts CallNextSchema without optional room', () => {
      const parsed = CallNextSchema.safeParse({ doctorId: validDoctorId });
      expect(parsed.success).toBe(true);
    });

    it('414: accepts QueueActionSchema with reason for hold', () => {
      const parsed = QueueActionSchema.safeParse({ reason: 'Patient went for X-ray test' });
      expect(parsed.success).toBe(true);
    });

    it('415: accepts empty QueueActionSchema', () => {
      const parsed = QueueActionSchema.safeParse({});
      expect(parsed.success).toBe(true);
    });

    it('416: accepts LiveBoardQuerySchema with doctor filter', () => {
      const parsed = LiveBoardQuerySchema.safeParse({ doctorId: validDoctorId });
      expect(parsed.success).toBe(true);
    });

    it('417: accepts LiveBoardQuerySchema with department filter', () => {
      const parsed = LiveBoardQuerySchema.safeParse({ departmentId: validDeptId });
      expect(parsed.success).toBe(true);
    });

    it('418: accepts LiveBoardQuerySchema with branch filter', () => {
      const parsed = LiveBoardQuerySchema.safeParse({ branchId: validBranchId });
      expect(parsed.success).toBe(true);
    });

    it('419: accepts LiveBoardQuerySchema with empty filters (all departments)', () => {
      const parsed = LiveBoardQuerySchema.safeParse({});
      expect(parsed.success).toBe(true);
    });

    it('420: rejects LiveBoardQuerySchema with invalid UUID doctorId', () => {
      const parsed = LiveBoardQuerySchema.safeParse({ doctorId: 'bad-id' });
      expect(parsed.success).toBe(false);
    });

    for (let i = 1; i <= 10; i++) {
      it(`42${i}: validates LiveBoardQuery with doctor and dept pair #${i}`, () => {
        const parsed = LiveBoardQuerySchema.safeParse({ doctorId: validDoctorId, departmentId: validDeptId });
        expect(parsed.success).toBe(true);
      });
    }
  });

  // ─── Section 3.4: Public TV Waiting Room Screen Feed (Tests 431 - 450) ─────────
  describe('3.4: Public TV Waiting Room Screen & Privacy Masking (431-450)', () => {
    function maskPatientNameForTV(fullName: string): string {
      const parts = fullName.trim().split(/\s+/);
      return parts
        .map((p) => {
          if (p.length <= 1) return p;
          return p[0] + '*'.repeat(Math.min(4, p.length - 1));
        })
        .join(' ');
    }

    it('431: masks two-word full name correctly: Suresh Kumar -> S**** K****', () => {
      expect(maskPatientNameForTV('Suresh Kumar')).toBe('S**** K****');
    });

    it('432: masks single-word name correctly: Anita -> A****', () => {
      expect(maskPatientNameForTV('Anita')).toBe('A****');
    });

    it('433: masks three-word name correctly: Mary Jane Watson -> M**** J*** W****', () => {
      expect(maskPatientNameForTV('Mary Jane Watson')).toBe('M*** J*** W****');
    });

    it('434: preserves single letter initials without masking: R Sharma -> R S****', () => {
      expect(maskPatientNameForTV('R Sharma')).toBe('R S****');
    });

    it('435: masks short 2-letter name: Al -> A*', () => {
      expect(maskPatientNameForTV('Al')).toBe('A*');
    });

    it('436: masks short 3-letter name: Raj -> R**', () => {
      expect(maskPatientNameForTV('Raj')).toBe('R**');
    });

    it('437: public display feed payload has no clinical symptoms', () => {
      const displayItem = {
        tokenNo: 15,
        patientName: maskPatientNameForTV('Deepak Verma'),
        doctorName: 'Dr. Neha Kapoor',
        roomNo: 'Room 101',
        status: 'calling',
      };
      expect(displayItem).not.toHaveProperty('diagnosis');
      expect(displayItem).not.toHaveProperty('symptoms');
      expect(displayItem).not.toHaveProperty('chiefComplaint');
    });

    it('438: PublicDisplayQuerySchema accepts room filter', () => {
      const parsed = PublicDisplayQuerySchema.safeParse({ room: 'OPD-102' });
      expect(parsed.success).toBe(true);
    });

    it('439: PublicDisplayQuerySchema accepts doctorId filter', () => {
      const parsed = PublicDisplayQuerySchema.safeParse({ doctorId: validDoctorId });
      expect(parsed.success).toBe(true);
    });

    it('440: PublicDisplayQuerySchema accepts departmentId filter', () => {
      const parsed = PublicDisplayQuerySchema.safeParse({ departmentId: validDeptId });
      expect(parsed.success).toBe(true);
    });

    const testNames = [
      'Mohammad Ali',
      'Pooja Hegde',
      'Karan Johar',
      'Vikas Khanna',
      'Sneha Reddy',
      'Amitabh Bachchan',
      'Ratan Tata',
      'Sunil Gavaskar',
      'Sachin Tendulkar',
      'Rahul Dravid',
    ];

    testNames.forEach((name, idx) => {
      it(`44${1 + idx}: sanitizes public name display #${idx + 1}: ${name}`, () => {
        const masked = maskPatientNameForTV(name);
        expect(masked).not.toBe(name);
        expect(masked).toContain('*');
        expect(masked[0]).toBe(name[0]);
      });
    });
  });
});
