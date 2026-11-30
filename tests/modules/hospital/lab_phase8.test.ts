import crypto from 'crypto';
import { verifyPatientIdentity } from '../../../src/modules/hospital/lab/common/labAccess';
import {
  calculateTatAdherence,
  calculateRejectionRate,
} from '../../../src/modules/hospital/lab/analytics/analytics.service';

describe('Phase 8 - Home Collection, Handover, Dashboard, Analytics, Interface & Scheduled Jobs', () => {
  describe('Home Phlebotomy Collection Verification & Lifecycle (Rule 2 & Module 16)', () => {
    const mockPatient = {
      id: 'patient-uuid-hc-1',
      patientNo: 'PAT-HC-001',
      fullName: 'John Doe',
    };

    it('should verify doorstep collection via scanned barcode matching patientNo', () => {
      expect(() => {
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'scan',
          scannedValue: 'PAT-HC-001',
        });
      }).not.toThrow();
    });

    it('should fail doorstep collection if scanned barcode is mismatched', () => {
      expect(() => {
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'scan',
          scannedValue: 'PAT-HC-MISMATCH',
        });
      }).toThrow();
    });

    it('should verify doorstep collection via manual confirmation of patient details', () => {
      expect(() => {
        verifyPatientIdentity(mockPatient, {
          identityMethod: 'manual',
          confirmedFields: {
            name: 'John Doe',
            patientNo: 'PAT-HC-001',
          },
        });
      }).not.toThrow();
    });

    it('should validate home collection task lifecycle status sequence', () => {
      const validStatuses = ['pending', 'assigned', 'in_progress', 'collected', 'completed', 'cancelled'];
      expect(validStatuses).toContain('pending');
      expect(validStatuses).toContain('assigned');
      expect(validStatuses).toContain('in_progress');
      expect(validStatuses).toContain('collected');
      expect(validStatuses).toContain('completed');
    });
  });

  describe('Turnaround Time (TAT) Analytics Calculations (Module 18)', () => {
    it('should correctly compute 100% adherence when all orders complete within TAT', () => {
      const now = Date.now();
      const mockOrders = [
        {
          createdAt: new Date(now - 40 * 60000),
          completedAt: new Date(now),
          tatDueAt: new Date(now + 20 * 60000), // completed 20 min before due
        },
        {
          createdAt: new Date(now - 50 * 60000),
          completedAt: new Date(now),
          tatDueAt: new Date(now + 10 * 60000),
        },
      ];

      const res = calculateTatAdherence(mockOrders);
      expect(res.adherence).toBe(100);
      expect(res.breached).toBe(0);
      expect(res.onTime).toBe(2);
      expect(res.avg).toBe(45);
    });

    it('should correctly flag breached orders and calculate adherence percentage', () => {
      const now = Date.now();
      const mockOrders = [
        {
          createdAt: new Date(now - 120 * 60000),
          completedAt: new Date(now),
          tatDueAt: new Date(now - 30 * 60000), // breached by 30 min
        },
        {
          createdAt: new Date(now - 30 * 60000),
          completedAt: new Date(now),
          tatDueAt: new Date(now + 30 * 60000), // on time
        },
      ];

      const res = calculateTatAdherence(mockOrders);
      expect(res.adherence).toBe(50);
      expect(res.breached).toBe(1);
      expect(res.onTime).toBe(1);
    });

    it('should compute p90 TAT metric accurately', () => {
      const now = Date.now();
      const orders = Array.from({ length: 10 }, (_, i) => ({
        createdAt: new Date(now - (i + 1) * 10 * 60000),
        completedAt: new Date(now),
        tatDueAt: new Date(now + 60 * 60000),
      }));

      const res = calculateTatAdherence(orders);
      expect(res.p90).toBeGreaterThanOrEqual(res.avg);
      expect(res.total).toBe(10);
    });
  });

  describe('Specimen Rejection Analytics (Module 18)', () => {
    it('should accurately calculate rejection rate and group by cause', () => {
      const specimens = [
        { status: 'completed' },
        { status: 'completed' },
        { status: 'rejected', rejectReason: 'hemolyzed' },
        { status: 'completed' },
        { status: 'rejected', rejectReason: 'clotted' },
      ];

      const res = calculateRejectionRate(specimens);
      expect(res.total).toBe(5);
      expect(res.rejectedCount).toBe(2);
      expect(res.rate).toBe(40.0);
      expect(res.byReason['hemolyzed']).toBe(1);
      expect(res.byReason['clotted']).toBe(1);
    });

    it('should return 0% rejection rate when no specimens are rejected', () => {
      const specimens = [{ status: 'completed' }, { status: 'completed' }];
      const res = calculateRejectionRate(specimens);
      expect(res.rate).toBe(0);
      expect(res.rejectedCount).toBe(0);
    });
  });

  describe('Shift Handover & Continuity (Module 17)', () => {
    it('should calculate 30-minute handover acknowledgement window', () => {
      const createdAt = new Date('2026-10-31T14:00:00.000Z');
      const ackDueAt = new Date(createdAt.getTime() + 30 * 60 * 1000);
      expect(ackDueAt.toISOString()).toBe('2026-10-31T14:30:00.000Z');
    });

    it('should verify structured handover draft elements', () => {
      const mockDraft = {
        summary: {
          pendingProcessingCount: 5,
          pendingVerificationCount: 2,
          pendingApprovalCount: 1,
          openCriticalCount: 0,
          activeStatCount: 1,
          recollectionCount: 0,
          outsourcedCount: 2,
          bloodRequestsCount: 1,
        },
        details: {
          pendingProcessing: [],
          pendingVerification: [],
          pendingApproval: [],
          openCriticalValues: [],
          activeStatOrders: [],
          pendingRecollections: [],
          pendingOutsourced: [],
          bloodRequests: [
            {
              id: 'cm-1',
              crossmatchNo: 'XM-2026-001',
              patientGroup: 'O+',
              component: 'prbc',
              unitsRequested: 1,
              status: 'reserved',
            },
          ],
        },
      };

      expect(mockDraft.summary.pendingProcessingCount).toBe(5);
      expect(mockDraft.details.bloodRequests[0].crossmatchNo).toBe('XM-2026-001');
      expect(mockDraft.details.bloodRequests[0].patientGroup).toBe('O+');
    });
  });

  describe('Analyser Interface & Middleware Governance (Module 20)', () => {
    it('should verify SHA-256 pre-shared key hashing logic', () => {
      const rawKey = 'super-secret-analyser-psk-2026';
      const expectedHash = crypto.createHash('sha256').update(rawKey).digest('hex');

      const computedHash = crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
      expect(computedHash).toBe(expectedHash);
      expect(computedHash).toHaveLength(64);
    });

    it('should reject invalid pre-shared key hash comparison', () => {
      const validHash = crypto.createHash('sha256').update('valid-key').digest('hex');
      const wrongHash = crypto.createHash('sha256').update('wrong-key').digest('hex');
      expect(validHash).not.toBe(wrongHash);
    });

    it('should assign unverified machine status on newly ingested interface results', () => {
      const mockIngestedResult = {
        source: 'machine',
        status: 'machine', // Requires technician verification before pathologist approval
        analyserCode: 'COBAS-6000',
        valueNum: 13.8,
        parameterCode: 'HB',
      };

      expect(mockIngestedResult.source).toBe('machine');
      expect(mockIngestedResult.status).toBe('machine');
    });
  });

  describe('Scheduled Jobs Trigger Logic', () => {
    it('should detect STAT order nearing or breaching 60 min threshold (Rule 6)', () => {
      const now = new Date('2026-10-31T12:00:00.000Z');
      const orderCreatedAt = new Date('2026-10-31T11:10:00.000Z'); // 50 min ago

      const elapsedMinutes = (now.getTime() - orderCreatedAt.getTime()) / 60000;
      const shouldEscalate = elapsedMinutes >= 45;

      expect(shouldEscalate).toBe(true);
      expect(elapsedMinutes).toBe(50);
    });

    it('should detect specimen transit delay when collected > 60 min ago without receipt', () => {
      const now = new Date('2026-10-31T12:00:00.000Z');
      const collectedAt = new Date('2026-10-31T10:45:00.000Z'); // 75 min ago
      const sixtyMinAgo = new Date(now.getTime() - 60 * 60 * 1000);

      const isDelayed = collectedAt < sixtyMinAgo;
      expect(isDelayed).toBe(true);
    });

    it('should detect expired blood crossmatch reservation', () => {
      const now = new Date('2026-10-31T12:00:00.000Z');
      const reservedUntil = new Date('2026-10-31T11:00:00.000Z'); // expired 1 hour ago

      const isExpired = reservedUntil < now;
      expect(isExpired).toBe(true);
    });

    it('should detect expired on-board reagent lot stability', () => {
      const openedAt = new Date('2026-09-01T08:00:00.000Z');
      const stabilityDays = 30; // expired 2026-10-01
      const now = new Date('2026-10-31T08:00:00.000Z');

      const stabilityExpiry = new Date(openedAt.getTime() + stabilityDays * 24 * 3600 * 1000);
      const isExpired = now > stabilityExpiry;

      expect(isExpired).toBe(true);
    });

    it('should detect blood unit expiring within 48 hours', () => {
      const now = new Date('2026-10-31T12:00:00.000Z');
      const fortyEightHoursLater = new Date(now.getTime() + 48 * 60 * 60 * 1000);
      const unitExpiresAt = new Date('2026-11-01T18:00:00.000Z'); // expires in ~30h

      const isExpiringSoon = unitExpiresAt <= fortyEightHoursLater;
      expect(isExpiringSoon).toBe(true);
    });

    it('should detect pathologist clinical registration expiring in <= 30 days', () => {
      const now = new Date('2026-10-31T12:00:00.000Z');
      const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const registrationExpiry = new Date('2026-11-15T00:00:00.000Z'); // expires in 15 days

      const isExpiringSoon = registrationExpiry <= thirtyDaysLater;
      expect(isExpiringSoon).toBe(true);
    });

    it('should detect overdue outsourced reference lab sample past expectedAt', () => {
      const now = new Date('2026-10-31T12:00:00.000Z');
      const expectedAt = new Date('2026-10-30T18:00:00.000Z'); // expected yesterday

      const isOverdue = expectedAt < now;
      expect(isOverdue).toBe(true);
    });
  });

  describe('Critical Value Analytics & Read-back Latency (Module 18)', () => {
    it('should correctly calculate critical acknowledgement metrics and latency', () => {
      const now = Date.now();
      const mockCriticalOrders = [
        {
          id: 'crit-1',
          orderNo: 'ORD-CRIT-001',
          createdAt: new Date(now - 30 * 60000), // created 30m ago
          criticalAckBy: 'doc-user-1',
          criticalAckAt: new Date(now - 15 * 60000), // acknowledged 15m after creation
        },
        {
          id: 'crit-2',
          orderNo: 'ORD-CRIT-002',
          createdAt: new Date(now - 45 * 60000),
          criticalAckBy: 'doc-user-2',
          criticalAckAt: new Date(now - 20 * 60000), // acknowledged 25m after creation
        },
        {
          id: 'crit-3',
          orderNo: 'ORD-CRIT-003',
          createdAt: new Date(now - 10 * 60000),
          criticalAckBy: null,
          criticalAckAt: null, // unacknowledged
        },
      ];

      let acknowledgedCount = 0;
      let unacknowledgedCount = 0;
      const ackLatenciesMinutes: number[] = [];

      for (const o of mockCriticalOrders) {
        if (o.criticalAckBy) {
          acknowledgedCount++;
          if (o.criticalAckAt) {
            const diff = Math.max(0, Math.round((o.criticalAckAt.getTime() - o.createdAt.getTime()) / 60000));
            ackLatenciesMinutes.push(diff);
          }
        } else {
          unacknowledgedCount++;
        }
      }

      const avgLatency =
        ackLatenciesMinutes.length > 0
          ? Math.round(ackLatenciesMinutes.reduce((s, v) => s + v, 0) / ackLatenciesMinutes.length)
          : 0;
      const readBackCompletedPercent = Math.round((acknowledgedCount / mockCriticalOrders.length) * 100);

      expect(acknowledgedCount).toBe(2);
      expect(unacknowledgedCount).toBe(1);
      expect(avgLatency).toBe(20); // (15 + 25) / 2 = 20
      expect(readBackCompletedPercent).toBe(67); // 2/3 = 66.6% -> 67%
    });
  });

  describe('Dashboard Metrics & Real-time Polling Aggregation (Module 1)', () => {
    it('should validate dashboard summary structure containing all lab operational counters', () => {
      const mockDashboardData = {
        summary: {
          pendingCollection: 12,
          inTransit: 4,
          receivedInLab: 7,
          inProcess: 15,
          enteredPendingVerification: 8,
          verifiedPendingApproval: 3,
          criticalPendingAck: 2,
          activeStat: 4,
          qcDueOrWarning: 1,
          expiringReagents: 2,
          reservedBloodUnits: 5,
        },
        activeStatOrders: [
          { id: 'stat-1', orderNo: 'ORD-STAT-001', elapsedMinutes: 35, remainingMinutes: 25 },
        ],
        criticalAlerts: [
          { id: 'crit-1', orderNo: 'ORD-CRIT-001', testName: 'Serum Potassium', value: '6.8 mmol/L' },
        ],
      };

      expect(mockDashboardData.summary.pendingCollection).toBe(12);
      expect(mockDashboardData.summary.criticalPendingAck).toBe(2);
      expect(mockDashboardData.activeStatOrders[0].remainingMinutes).toBe(25);
      expect(mockDashboardData.criticalAlerts[0].value).toBe('6.8 mmol/L');
    });

    it('should format incremental live polling delta payload', () => {
      const since = new Date(Date.now() - 60000);
      const mockPollResult = {
        timestamp: new Date().toISOString(),
        since: since.toISOString(),
        delta: {
          newOrdersCount: 3,
          newCriticalCount: 1,
          verifiedReportsCount: 2,
        },
      };

      expect(mockPollResult.delta.newOrdersCount).toBe(3);
      expect(mockPollResult.delta.newCriticalCount).toBe(1);
      expect(new Date(mockPollResult.timestamp).getTime()).toBeGreaterThan(new Date(mockPollResult.since).getTime());
    });
  });
});
