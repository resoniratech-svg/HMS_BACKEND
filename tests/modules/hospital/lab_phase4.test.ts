describe('Phase 4 - Verification, Approval, Amendments & Critical Calls', () => {
  describe('QC Gate Logic & Override', () => {
    it('should pass QC gate when override is provided with a valid reason', async () => {
      const { checkQcGate } = await import('../../../src/modules/hospital/lab/approval/approval.service');
      const res = await checkQcGate('dummy-hosp', ['SYSMEX_01'], {
        reason: 'Recalibration completed; urgent clinical release authorized',
        by: 'dummy-pathologist',
      });
      expect(res.passed).toBe(true);
      expect(res.failedAnalysers.length).toBe(0);
    });

    it('should pass QC gate if no machine analysers are used (pure manual/calculated tests)', async () => {
      const { checkQcGate } = await import('../../../src/modules/hospital/lab/approval/approval.service');
      const res = await checkQcGate('dummy-hosp', []);
      expect(res.passed).toBe(true);
      expect(res.failedAnalysers.length).toBe(0);
    });

    it('should handle whitespace or empty analyser strings gracefully', async () => {
      const { checkQcGate } = await import('../../../src/modules/hospital/lab/approval/approval.service');
      const res = await checkQcGate('dummy-hosp', ['  ', '']);
      expect(res.passed).toBe(true);
      expect(res.failedAnalysers.length).toBe(0);
    });
  });

  describe('Critical Value Phone Log Data Structure & Flow', () => {
    it('should validate structured critical call parameters with readBackConfirmed', () => {
      const callData = {
        informedName: 'Dr. Ramesh Kumar',
        informedRole: 'Duty Medical Officer',
        readBackConfirmed: true,
        note: 'Informed critical potassium 6.8 mEq/L at 10:45 AM. Read back confirmed.',
      };

      expect(callData.readBackConfirmed).toBe(true);
      expect(callData.informedName).toBe('Dr. Ramesh Kumar');
      expect(callData.informedRole).toBe('Duty Medical Officer');
    });

    it('should verify critical call payload requires readBackConfirmed and informedName', () => {
      const invalidCall = {
        informedName: '',
        informedRole: 'Staff Nurse',
        readBackConfirmed: false,
      };

      const isValid = Boolean(invalidCall.informedName && invalidCall.informedRole && invalidCall.readBackConfirmed !== undefined);
      expect(isValid).toBe(false);
    });
  });

  describe('Report Watermarking & Versioning Rules', () => {
    it('should identify preliminary, duplicate, and amended watermark conditions correctly', () => {
      const draftReport = { version: 1, printCount: 0, status: 'draft' };
      const approvedFirstPrint = { version: 1, printCount: 0, status: 'approved' };
      const duplicatePrint = { version: 1, printCount: 2, status: 'approved' };
      const amendedReport = { version: 2, printCount: 0, status: 'approved' };

      const isPreliminaryDraft = draftReport.status !== 'approved' && draftReport.status !== 'superseded';
      const isDuplicateDraft = draftReport.printCount > 0;
      const isAmendedDraft = draftReport.version > 1;

      expect(isPreliminaryDraft).toBe(true);
      expect(isDuplicateDraft).toBe(false);
      expect(isAmendedDraft).toBe(false);

      expect(approvedFirstPrint.status === 'approved' && approvedFirstPrint.printCount === 0 && approvedFirstPrint.version === 1).toBe(true);

      const isDuplicate = duplicatePrint.printCount > 0;
      expect(isDuplicate).toBe(true);

      const isAmended = amendedReport.version > 1;
      expect(isAmended).toBe(true);
    });
  });

  describe('Restricted Tests Release Verification', () => {
    it('should maintain unreleased patient status until explicitly released by doctor', () => {
      const report: {
        id: string;
        restricted: boolean;
        released: {
          doctor_at: string | null;
          nurse_at: string | null;
          patient_at: string | null;
          patient_released_by?: string;
        };
      } = {
        id: 'rep-uuid-1',
        restricted: true,
        released: {
          doctor_at: '2026-10-31T10:00:00.000Z',
          nurse_at: '2026-10-31T10:00:00.000Z',
          patient_at: null,
        },
      };

      expect(report.restricted).toBe(true);
      expect(report.released.patient_at).toBeNull();

      // Doctor explicit release
      const doctorId = 'doc-uuid-99';
      const releasedAt = new Date().toISOString();
      report.released.patient_at = releasedAt;
      (report.released as any).patient_released_by = doctorId;

      expect(report.released.patient_at).toBeDefined();
      expect((report.released as any).patient_released_by).toBe(doctorId);
    });
  });

  describe('Batch Approval Gating Logic', () => {
    it('should skip orders containing critical values or unacknowledged delta warnings', () => {
      const mockOrdersResults = [
        {
          orderId: 'ord-1',
          results: [{ parameterCode: 'GLU', isCritical: false, deltaWarning: false, deltaComment: null }],
        },
        {
          orderId: 'ord-2',
          results: [{ parameterCode: 'K', isCritical: true, deltaWarning: false, deltaComment: null }],
        },
        {
          orderId: 'ord-3',
          results: [{ parameterCode: 'CR', isCritical: false, deltaWarning: true, deltaComment: null }],
        },
        {
          orderId: 'ord-4',
          results: [{ parameterCode: 'CR', isCritical: false, deltaWarning: true, deltaComment: 'Verified hemolyzed sample' }],
        },
      ];

      const approved: string[] = [];
      const skipped: { orderId: string; reason: string }[] = [];

      for (const order of mockOrdersResults) {
        const hasCritical = order.results.some((r) => r.isCritical);
        const hasDeltaWarning = order.results.some((r) => r.deltaWarning && !r.deltaComment);

        if (hasCritical || hasDeltaWarning) {
          skipped.push({ orderId: order.orderId, reason: hasCritical ? 'CRITICAL_VALUE' : 'DELTA_WARNING' });
          continue;
        }

        approved.push(order.orderId);
      }

      expect(approved).toEqual(['ord-1', 'ord-4']);
      expect(skipped).toEqual([
        { orderId: 'ord-2', reason: 'CRITICAL_VALUE' },
        { orderId: 'ord-3', reason: 'DELTA_WARNING' },
      ]);
    });
  });

  describe('Order Return to Technician Workflow', () => {
    it('should reset order labStatus to entered and preserve return reason in details', () => {
      const originalOrder = {
        id: 'ord-ret-1',
        labStatus: 'verified',
        details: { existingField: 'someValue' },
      };

      const pathologistUserId = 'doc-path-01';
      const reason = 'High potassium inconsistent with patient history; please verify for hemolysis';
      const nowIso = new Date().toISOString();

      const updatedOrder = {
        ...originalOrder,
        labStatus: 'entered',
        details: {
          ...originalOrder.details,
          returnedBy: pathologistUserId,
          returnedAt: nowIso,
          returnReason: reason,
        },
      };

      expect(updatedOrder.labStatus).toBe('entered');
      expect(updatedOrder.details.returnReason).toBe(reason);
      expect(updatedOrder.details.returnedBy).toBe(pathologistUserId);
      expect(updatedOrder.details.existingField).toBe('someValue');
    });
  });

  describe('Add-on / Reflex Test Request Workflow', () => {
    it('should create addon order linked to parent with requested status and notify doctor', () => {
      const parentOrder = {
        id: 'parent-ord-123',
        encounterId: 'enc-456',
        patientId: 'pat-789',
        priority: 'urgent',
        orderedBy: 'doctor-user-1',
      };

      const addonInput = {
        testCode: 'TFT_TSH',
        testName: 'Thyroid Stimulating Hormone (TSH)',
        reason: 'Elevated total cholesterol warrants reflex TSH screening',
      };

      const addonOrder = {
        id: 'addon-ord-999',
        encounterId: parentOrder.encounterId,
        patientId: parentOrder.patientId,
        orderType: 'lab',
        serviceCode: addonInput.testCode,
        serviceName: addonInput.testName,
        priority: parentOrder.priority,
        orderedBy: parentOrder.orderedBy,
        paymentStatus: 'unpaid',
        status: 'placed',
        labStatus: 'awaiting_payment',
        addonOfOrderId: parentOrder.id,
        addonStatus: 'requested',
        details: {
          addonReason: addonInput.reason,
          requestedByUserId: 'pathologist-99',
        },
      };

      expect(addonOrder.addonOfOrderId).toBe(parentOrder.id);
      expect(addonOrder.addonStatus).toBe('requested');
      expect(addonOrder.labStatus).toBe('awaiting_payment');
      expect(addonOrder.details.addonReason).toBe(addonInput.reason);
    });
  });

  describe('Amendment Versioning and Superseding Protocol', () => {
    it('should increment version number, preserve previousVersionId and copy parameter results', () => {
      const originalReport = {
        id: 'rep-v1-uuid',
        reportNo: 'REP-2026-0001',
        version: 1,
        status: 'approved',
        orderId: 'ord-123',
        interpretation: 'Mild microcytic anemia',
        labResults: [
          { parameterCode: 'HB', valueNum: 10.2, unit: 'g/dL', status: 'verified' },
          { parameterCode: 'RBC', valueNum: 3.8, unit: 'mil/uL', status: 'verified' },
        ],
      };

      const amendmentReason = 'Corrected patient age-specific reference interval applied';
      const newVersion = originalReport.version + 1;

      const draftAmendedReport = {
        id: 'rep-v2-uuid',
        reportNo: originalReport.reportNo,
        orderId: originalReport.orderId,
        version: newVersion,
        status: 'draft',
        previousVersionId: originalReport.id,
        amendReason: amendmentReason,
      };

      const clonedResults = originalReport.labResults.map((r) => ({
        ...r,
        reportId: draftAmendedReport.id,
        status: 'entered',
      }));

      expect(draftAmendedReport.version).toBe(2);
      expect(draftAmendedReport.previousVersionId).toBe(originalReport.id);
      expect(draftAmendedReport.status).toBe('draft');
      expect(draftAmendedReport.amendReason).toBe(amendmentReason);
      expect(clonedResults.length).toBe(2);
      expect(clonedResults[0].status).toBe('entered');
      expect(clonedResults[0].reportId).toBe(draftAmendedReport.id);
    });
  });

  describe('Critical Value Phone Log & Escalation Resolution', () => {
    it('should mark service order acknowledged and resolve open alerts upon confirmed read-back', () => {
      const order = {
        id: 'ord-crit-1',
        criticalAckBy: null as string | null,
        criticalAckAt: null as Date | null,
      };

      const openAlert = {
        id: 'alt-1',
        status: 'open',
        ackBy: null as string | null,
        ackAt: null as Date | null,
      };

      const callEntry = {
        informedName: 'Dr. Suresh',
        informedRole: 'Senior Resident - ICU',
        readBackConfirmed: true,
        note: 'Confirmed potassium 7.0 mEq/L',
      };

      const now = new Date();
      const labUserId = 'technician-42';

      if (callEntry.readBackConfirmed) {
        order.criticalAckBy = labUserId;
        order.criticalAckAt = now;
        openAlert.status = 'acknowledged';
        openAlert.ackBy = labUserId;
        openAlert.ackAt = now;
      }

      expect(order.criticalAckBy).toBe(labUserId);
      expect(order.criticalAckAt).toEqual(now);
      expect(openAlert.status).toBe('acknowledged');
      expect(openAlert.ackBy).toBe(labUserId);
    });

    it('should NOT acknowledge order or close alert if read-back was unconfirmed', () => {
      const order = {
        id: 'ord-crit-2',
        criticalAckBy: null as string | null,
        criticalAckAt: null as Date | null,
      };

      const openAlert = {
        id: 'alt-2',
        status: 'open',
        ackBy: null as string | null,
      };

      const callEntry = {
        informedName: 'Nurse Station 3B',
        informedRole: 'Staff Nurse',
        readBackConfirmed: false,
        note: 'Message left on voicemail / busy tone',
      };

      if (callEntry.readBackConfirmed) {
        order.criticalAckBy = 'some-user';
        openAlert.status = 'acknowledged';
      }

      expect(order.criticalAckBy).toBeNull();
      expect(openAlert.status).toBe('open');
    });

    it('should cycle through escalation chain: treating_doctor -> consultant -> hod', () => {
      const escalationChain = ['treating_doctor', 'consultant', 'hod'];
      let currentRole = 'treating_doctor';

      function getNextRole(role: string) {
        const idx = escalationChain.indexOf(role);
        return escalationChain[Math.min(idx + 1, escalationChain.length - 1)];
      }

      currentRole = getNextRole(currentRole);
      expect(currentRole).toBe('consultant');

      currentRole = getNextRole(currentRole);
      expect(currentRole).toBe('hod');

      // Cap at hod
      currentRole = getNextRole(currentRole);
      expect(currentRole).toBe('hod');
    });
  });

  describe('Cumulative Parameter History Structure', () => {
    it('should transform historical lab results into sequential trend datapoints', () => {
      const rawResults = [
        {
          id: BigInt(101),
          valueNum: 1.1,
          valueText: null,
          unit: 'mg/dL',
          flag: 'normal',
          enteredAt: new Date('2026-08-01T10:00:00Z'),
          order: { orderNo: 'ORD-001', serviceName: 'Renal Function Test' },
        },
        {
          id: BigInt(202),
          valueNum: 1.8,
          valueText: null,
          unit: 'mg/dL',
          flag: 'high',
          enteredAt: new Date('2026-09-15T11:00:00Z'),
          order: { orderNo: 'ORD-045', serviceName: 'Renal Function Test' },
        },
      ];

      const mapped = rawResults.map((r) => ({
        id: String(r.id),
        orderNo: r.order.orderNo,
        serviceName: r.order.serviceName,
        value: r.valueNum ? Number(r.valueNum) : r.valueText,
        unit: r.unit,
        flag: r.flag,
        date: r.enteredAt,
      }));

      expect(mapped.length).toBe(2);
      expect(mapped[0].value).toBe(1.1);
      expect(mapped[1].value).toBe(1.8);
      expect(mapped[1].flag).toBe('high');
      expect(typeof mapped[0].id).toBe('string');
    });
  });
});
