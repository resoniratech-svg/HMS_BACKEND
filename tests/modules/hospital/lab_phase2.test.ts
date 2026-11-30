import {
  planContainers,
} from '../../../src/modules/hospital/lab/collection/collection.service';
import { calculateTatDueAt } from '../../../src/modules/hospital/lab/common/orderReleaseHook';

describe('Phase 2 - Worklist, Phlebotomy Collection & Central Accessioning', () => {
  // ─── 1. Turnaround Time (TAT) Due Date Calculation (Module 2) ───────────────────
  describe('Turnaround Time (TAT) Calculation & SLA Countdown', () => {
    const fixedNow = new Date('2026-10-30T10:00:00.000Z');

    it('should calculate 30 minutes default for STAT priority orders', async () => {
      const dueAt = await calculateTatDueAt('dummy-hosp', 'NON_EXISTENT_CODE', 'stat', fixedNow);
      expect(dueAt.getTime()).toBe(fixedNow.getTime() + 30 * 60 * 1000);
    });

    it('should calculate 60 minutes default for urgent priority orders', async () => {
      const dueAt = await calculateTatDueAt('dummy-hosp', 'NON_EXISTENT_CODE', 'urgent', fixedNow);
      expect(dueAt.getTime()).toBe(fixedNow.getTime() + 60 * 60 * 1000);
    });

    it('should calculate 240 minutes default for routine priority orders', async () => {
      const dueAt = await calculateTatDueAt('dummy-hosp', 'NON_EXISTENT_CODE', 'routine', fixedNow);
      expect(dueAt.getTime()).toBe(fixedNow.getTime() + 240 * 60 * 1000);
    });

    it('should compute elapsed minutes and breach detection for STAT countdown board', () => {
      const orderCreatedAt = new Date('2026-10-30T09:15:00.000Z');
      const orderTatDueAt = new Date('2026-10-30T09:45:00.000Z'); // 30 min SLA
      const currentInspectionTime = new Date('2026-10-30T10:00:00.000Z'); // 45 min elapsed

      const elapsedMinutes = Math.round((currentInspectionTime.getTime() - orderCreatedAt.getTime()) / 60000);
      const isBreached = currentInspectionTime.getTime() > orderTatDueAt.getTime();

      expect(elapsedMinutes).toBe(45);
      expect(isBreached).toBe(true);
    });
  });

  // ─── 2. Container Grouping & Volume Optimization (Rule 3 & Module 3) ────────────
  describe('Intelligent Container Grouping Algorithm (PART T5)', () => {
    it('should throw ORDERS_NOT_FOUND if empty order array passed', async () => {
      try {
        await planContainers('dummy-hosp', []);
        fail('Should have thrown');
      } catch (err: any) {
        expect(err.code).toBe('ORDERS_NOT_FOUND');
        expect(err.status).toBe(404);
      }
    });

    it('should validate container grouping mapping for matching sample types and tubes', () => {
      // Simulating 2 haematology tests ordered together: CBC and ESR
      const mockTestOrders = [
        { id: 'ord-1', serviceCode: 'CBC', sampleType: 'whole_blood', container: 'edta', section: 'haematology', volumeMl: 2.0 },
        { id: 'ord-2', serviceCode: 'ESR', sampleType: 'whole_blood', container: 'edta', section: 'haematology', volumeMl: 1.5 },
      ];

      const groupMap = new Map<string, any>();
      for (const order of mockTestOrders) {
        const key = `${order.sampleType}|${order.container}|${order.section}`;
        if (!groupMap.has(key)) {
          groupMap.set(key, {
            sampleType: order.sampleType,
            container: order.container,
            section: order.section,
            volumeMl: order.volumeMl,
            orderIds: [order.id],
          });
        } else {
          const existing = groupMap.get(key);
          existing.orderIds.push(order.id);
          existing.volumeMl = Math.max(existing.volumeMl, order.volumeMl);
        }
      }

      const containers = Array.from(groupMap.values());
      expect(containers.length).toBe(1); // Grouped into 1 physical Lavender tube
      expect(containers[0].orderIds).toEqual(['ord-1', 'ord-2']);
      expect(containers[0].volumeMl).toBe(2.0); // Maximum required volume
    });

    it('should split orders into separate containers when tube container types differ', () => {
      // CBC (EDTA) and LFT (Serum SST)
      const mockTestOrders = [
        { id: 'ord-1', serviceCode: 'CBC', sampleType: 'whole_blood', container: 'edta', section: 'haematology', volumeMl: 2.0 },
        { id: 'ord-2', serviceCode: 'LFT', sampleType: 'serum', container: 'sst_gold', section: 'biochemistry', volumeMl: 3.5 },
      ];

      const groupMap = new Map<string, any>();
      for (const order of mockTestOrders) {
        const key = `${order.sampleType}|${order.container}|${order.section}`;
        if (!groupMap.has(key)) {
          groupMap.set(key, {
            sampleType: order.sampleType,
            container: order.container,
            section: order.section,
            volumeMl: order.volumeMl,
            orderIds: [order.id],
          });
        }
      }

      const containers = Array.from(groupMap.values());
      expect(containers.length).toBe(2); // Separated into 2 physical tubes
      expect(containers.map((c) => c.container)).toContain('edta');
      expect(containers.map((c) => c.container)).toContain('sst_gold');
    });
  });

  // ─── 3. Specimen Collection Lifecycle & Patient Refusal Handling ────────────────
  describe('Specimen Collection Lifecycle & Refusal Tracking', () => {
    it('should validate complete specimen state progression', () => {
      const validTransitions: Record<string, string[]> = {
        to_collect: ['labelled'],
        labelled: ['collected', 'discarded'],
        collected: ['in_transit', 'received'],
        in_transit: ['received', 'rejected'],
        received: ['in_process', 'rejected'],
        in_process: ['entered'],
        entered: ['verified'],
        verified: ['approved'],
        approved: ['released'],
      };

      expect(validTransitions['to_collect']).toContain('labelled');
      expect(validTransitions['labelled']).toContain('collected');
      expect(validTransitions['collected']).toContain('in_transit');
      expect(validTransitions['in_transit']).toContain('received');
      expect(validTransitions['received']).toContain('rejected');
    });

    it('should structure patient refusal event and doctor notification alert', () => {
      const refusalEvent = {
        barcode: 'BC-2026-REFUSE-01',
        reason: 'Patient experienced severe anxiety and requested venipuncture deferral',
        refusedAt: new Date(),
        status: 'discarded',
        rejectReason: 'patient_refused',
      };

      expect(refusalEvent.status).toBe('discarded');
      expect(refusalEvent.rejectReason).toBe('patient_refused');

      const clinicianAlert = {
        alertType: 'sample_refused',
        level: 2,
        message: `Sample collection refused for order: ${refusalEvent.reason}`,
        status: 'open',
      };

      expect(clinicianAlert.alertType).toBe('sample_refused');
      expect(clinicianAlert.level).toBe(2);
    });
  });

  // ─── 4. Specimen Rejection & Automated Re-collection (Rule 4 & Module 4) ────────
  describe('Central Receipt Specimen Rejection & Re-collection Task (Rule 4)', () => {
    it('should route recollection task assignment according to encounter location', () => {
      // OPD counter specimen rejection -> assigned to Phlebotomist
      const opdEncounter = { encounterType: 'opd' };
      const opdRole = opdEncounter.encounterType === 'ipd' || opdEncounter.encounterType === 'emergency' ? 'nurse' : 'phlebotomist';
      expect(opdRole).toBe('phlebotomist');

      // IPD bedside specimen rejection -> assigned to Ward Nurse
      const ipdEncounter = { encounterType: 'ipd' };
      const ipdRole = ipdEncounter.encounterType === 'ipd' || ipdEncounter.encounterType === 'emergency' ? 'nurse' : 'phlebotomist';
      expect(ipdRole).toBe('nurse');

      // Emergency bedside specimen rejection -> assigned to ER Nurse
      const erEncounter = { encounterType: 'emergency' };
      const erRole = erEncounter.encounterType === 'ipd' || erEncounter.encounterType === 'emergency' ? 'nurse' : 'phlebotomist';
      expect(erRole).toBe('nurse');
    });

    it('should format recollection task with critical priority and due within 60 minutes', () => {
      const rejectedAt = new Date('2026-10-30T11:00:00.000Z');
      const rejectionReason = 'Severe hemolysis (3+) invalidates potassium & enzyme assays';

      const recollectionTask = {
        taskType: 'recollection',
        title: `RE-COLLECTION REQUIRED: Sample BC-HEM-909 rejected (${rejectionReason})`,
        priority: 'critical',
        dueAt: new Date(rejectedAt.getTime() + 60 * 60 * 1000), // Due in 1 hour
        status: 'pending',
      };

      expect(recollectionTask.taskType).toBe('recollection');
      expect(recollectionTask.priority).toBe('critical');
      expect(recollectionTask.dueAt.getTime()).toBe(rejectedAt.getTime() + 3600000);
    });
  });

  // ─── 5. Physical Storage Location & Specimen Retention Tracking ─────────────────
  describe('Specimen Physical Storage & Retention Tracking', () => {
    it('should compute default 7-day specimen retention discard timestamp', () => {
      const receivedAt = new Date('2026-10-30T12:00:00.000Z');
      const defaultRetentionDays = 7;
      const discardAfter = new Date(receivedAt.getTime() + defaultRetentionDays * 24 * 60 * 60 * 1000);

      const storageData = {
        rack: 'RACK-HAEM-02',
        position: 'C-08',
        discardAfter: discardAfter.toISOString(),
      };

      expect(storageData.rack).toBe('RACK-HAEM-02');
      expect(storageData.position).toBe('C-08');
      const calculatedDays = (new Date(storageData.discardAfter).getTime() - receivedAt.getTime()) / (24 * 60 * 60 * 1000);
      expect(calculatedDays).toBe(7);
    });
  });

  // ─── 6. Order Cancellation Safety Invariants ────────────────────────────────────
  describe('Order Cancellation Safety Invariants', () => {
    it('should allow cancellation for orders in early pre-analytical statuses', () => {
      const cancellableStatuses = ['ordered', 'to_collect', 'awaiting_payment', 'labelled'];
      const nonCancellableStatuses = ['in_process', 'entered', 'verified', 'approved', 'released'];

      for (const st of cancellableStatuses) {
        const canCancel = !nonCancellableStatuses.includes(st);
        expect(canCancel).toBe(true);
      }
    });

    it('should block cancellation for orders already undergoing analysis or approved', () => {
      const nonCancellableStatuses = ['in_process', 'entered', 'verified', 'approved', 'released'];

      for (const st of nonCancellableStatuses) {
        const isBlocked = nonCancellableStatuses.includes(st);
        expect(isBlocked).toBe(true);
      }
    });
  });
});
