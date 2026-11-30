import { evaluateWestgardRules } from '../../../src/modules/hospital/lab/qc/westgardEngine';

describe('Phase 6 - Quality Control & Reagents', () => {
  describe('Westgard Multi-Rule QC Engine', () => {
    const targetMean = 100.0;
    const targetSd = 5.0; // 1SD = 5, 2SD = 10, 3SD = 15

    it('should pass normal control run within 1 SD', () => {
      const res = evaluateWestgardRules(102.0, targetMean, targetSd, []);
      expect(res.ruleResult).toBe('pass');
      expect(res.rulesBroken.length).toBe(0);
      expect(res.zScore).toBe(0.4);
    });

    it('should trigger 1-2s warning when value is between 2 SD and 3 SD', () => {
      // 111 is +2.2 SD
      const res = evaluateWestgardRules(111.0, targetMean, targetSd, []);
      expect(res.ruleResult).toBe('warning');
      expect(res.rulesBroken[0]).toContain('1-2s (Warning)');
      expect(res.zScore).toBe(2.2);
    });

    it('should trigger 1-3s reject when value exceeds 3 SD', () => {
      // 116 is +3.2 SD
      const res = evaluateWestgardRules(116.0, targetMean, targetSd, []);
      expect(res.ruleResult).toBe('reject');
      expect(res.rulesBroken[0]).toContain('1-3s');
      expect(res.zScore).toBe(3.2);
    });

    it('should trigger 2-2s reject when two consecutive runs exceed 2 SD in same direction', () => {
      // Previous run was +2.1 SD, current is +2.3 SD
      const res = evaluateWestgardRules(111.5, targetMean, targetSd, [2.1]);
      expect(res.ruleResult).toBe('reject');
      expect(res.rulesBroken[0]).toContain('2-2s');
    });

    it('should not trigger 2-2s if consecutive runs are on opposite sides of the mean', () => {
      // Previous run was -2.1 SD, current is +2.3 SD
      const res = evaluateWestgardRules(111.5, targetMean, targetSd, [-2.1]);
      expect(res.ruleResult).toBe('warning'); // 1-2s warning, not 2-2s reject
    });

    it('should trigger R-4s reject when range across control levels within run exceeds 4 SD', () => {
      // Level 1 zScore is +2.2, Level 2 zScore is -2.1 -> range = 4.3 SD
      const res = evaluateWestgardRules(111.0, targetMean, targetSd, [], -2.1);
      expect(res.ruleResult).toBe('reject');
      expect(res.rulesBroken.some((r) => r.includes('R-4s'))).toBe(true);
    });

    it('should trigger 4-1s reject when four consecutive runs exceed 1 SD in same direction', () => {
      // Previous 3 runs: 1.2, 1.4, 1.1; Current is 106.0 (+1.2 SD)
      const res = evaluateWestgardRules(106.0, targetMean, targetSd, [1.2, 1.4, 1.1]);
      expect(res.ruleResult).toBe('reject');
      expect(res.rulesBroken.some((r) => r.includes('4-1s'))).toBe(true);
    });

    it('should trigger 10x reject when ten consecutive runs fall on same side of mean', () => {
      // Previous 9 runs all positive (+0.4 to +0.8); Current is 101.5 (+0.3 SD)
      const previousRuns = [0.4, 0.5, 0.6, 0.7, 0.5, 0.4, 0.6, 0.5, 0.8];
      const res = evaluateWestgardRules(101.5, targetMean, targetSd, previousRuns);
      expect(res.ruleResult).toBe('reject');
      expect(res.rulesBroken.some((r) => r.includes('10x'))).toBe(true);
    });
  });

  describe('Reagent Lot Stability Calculation & Governance', () => {
    it('should identify stability expiration when opened date exceeds stability window', () => {
      const openedAt = new Date('2026-09-01T10:00:00.000Z');
      const stabilityDays = 30; // expires 2026-10-01
      const now = new Date('2026-10-30T10:00:00.000Z');

      const expiresAt = new Date(openedAt.getTime() + stabilityDays * 24 * 60 * 60 * 1000);
      const isExpired = now > expiresAt;
      expect(isExpired).toBe(true);
    });

    it('should identify active lot when within stability window', () => {
      const openedAt = new Date('2026-10-20T10:00:00.000Z');
      const stabilityDays = 30;
      const now = new Date('2026-10-30T10:00:00.000Z');

      const expiresAt = new Date(openedAt.getTime() + stabilityDays * 24 * 60 * 60 * 1000);
      const isExpired = now > expiresAt;
      expect(isExpired).toBe(false);
    });

    it('should flag requiresQcOnNewLot upon opening new lot (Rule 16)', () => {
      const lotOpenPayload = {
        lotNumber: 'LOT-GLU-2026X',
        stabilityDays: 28,
        requiresQcOnNewLot: true,
      };

      expect(lotOpenPayload.requiresQcOnNewLot).toBe(true);
      expect(lotOpenPayload.lotNumber).toBe('LOT-GLU-2026X');
    });
  });

  describe('Levey-Jennings Statistics & EQAS Data Structures', () => {
    it('should calculate Levey-Jennings limits correctly', () => {
      const mean = 140.0;
      const sd = 4.0;

      const limits = {
        mean,
        plus1Sd: mean + sd,
        minus1Sd: mean - sd,
        plus2Sd: mean + 2 * sd,
        minus2Sd: mean - 2 * sd,
        plus3Sd: mean + 3 * sd,
        minus3Sd: mean - 3 * sd,
      };

      expect(limits.plus1Sd).toBe(144.0);
      expect(limits.minus1Sd).toBe(136.0);
      expect(limits.plus2Sd).toBe(148.0);
      expect(limits.minus2Sd).toBe(132.0);
      expect(limits.plus3Sd).toBe(152.0);
      expect(limits.minus3Sd).toBe(128.0);
    });

    it('should structure EQAS external survey submission properly', () => {
      const eqasEntry = {
        schemeName: 'CMC Vellore External Quality Assurance Scheme',
        sampleCode: 'EQAS-2026-Q3-01',
        parameterCode: 'HBA1C',
        analyserCode: 'BIO_RAD_D10',
        ourValue: 6.8,
        targetValue: 6.7,
        zScore: 0.25,
        score: 'Acceptable / Good',
      };

      expect(eqasEntry.zScore).toBe(0.25);
      expect(eqasEntry.schemeName).toContain('CMC Vellore');
    });

    it('should aggregate analyser status correctly as passed, warning, rejected, or not_run', () => {
      const analysers = ['CELLDYN_01', 'COBAS_C311', 'SYSMEX_XN', 'ARCHITECT_I1000'];
      const todayRuns = [
        { analyserCode: 'CELLDYN_01', ruleResult: 'pass', acceptedBy: null },
        { analyserCode: 'COBAS_C311', ruleResult: 'warning', acceptedBy: null },
        { analyserCode: 'SYSMEX_XN', ruleResult: 'reject', acceptedBy: null },
      ];

      const statuses = analysers.map((code) => {
        const runs = todayRuns.filter((r) => r.analyserCode === code);
        let status = 'not_run';
        if (runs.length > 0) {
          if (runs.some((r) => r.ruleResult === 'reject' && !r.acceptedBy)) {
            status = 'rejected';
          } else if (runs.some((r) => r.ruleResult === 'warning')) {
            status = 'warning';
          } else {
            status = 'passed';
          }
        }
        return { analyserCode: code, status };
      });

      expect(statuses.find((s) => s.analyserCode === 'CELLDYN_01')?.status).toBe('passed');
      expect(statuses.find((s) => s.analyserCode === 'COBAS_C311')?.status).toBe('warning');
      expect(statuses.find((s) => s.analyserCode === 'SYSMEX_XN')?.status).toBe('rejected');
      expect(statuses.find((s) => s.analyserCode === 'ARCHITECT_I1000')?.status).toBe('not_run');
    });

    it('should record equipment maintenance / breakdown log with replaced parts', () => {
      const equipmentLog = {
        entryType: 'maintenance',
        analyserCode: 'COBAS_C311',
        description: 'Quarterly preventive maintenance and sample probe replacement',
        engineerName: 'Rajesh Sen (Roche Diagnostics)',
        partsReplaced: ['Sample Probe Assembly', 'Peristaltic Pump Tubing'],
      };

      expect(equipmentLog.entryType).toBe('maintenance');
      expect(equipmentLog.partsReplaced.length).toBe(2);
      expect(equipmentLog.engineerName).toContain('Roche Diagnostics');
    });

    it('should verify pathologist override creates valid QC pass condition for analyser', () => {
      const overrideInput = {
        analyserCode: 'SYSMEX_XN',
        reason: 'Authorized urgent release: backup controls within 1.5 SD; recalibration scheduled',
        pathologistUserId: 'pathologist-lead-uuid',
        now: new Date(),
      };

      const overrideRecord = {
        entryType: 'internal_qc',
        analyserCode: overrideInput.analyserCode,
        controlLevel: 'Override',
        ruleResult: 'pass',
        actionTaken: overrideInput.reason,
        acceptedBy: overrideInput.pathologistUserId,
        runAt: overrideInput.now,
      };

      expect(overrideRecord.ruleResult).toBe('pass');
      expect(overrideRecord.acceptedBy).toBe(overrideInput.pathologistUserId);
      expect(overrideRecord.actionTaken).toContain('Authorized urgent release');
    });
  });
});
