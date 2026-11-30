jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/db/prisma';
import { API, loginAs, cleanup, uniq, createPlan, randomMobile } from '../helpers';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../src/config/hospitalDefaults';

describe('Phase 5: V2 Templates & hospital_defaults Platform Settings', () => {
  let token: string;
  let superAdminId: string;
  let testHospitalId: string;
  let testPlanId: string;

  const V2_PRINT_CODES = [
    'LAB_BILL', 'RADIOLOGY_BILL', 'PHARMACY_BILL', 'OTC_BILL', 'REFUND_RECEIPT',
    'COUNTER_CASH_LEDGER', 'MAIN_CASH_LEDGER', 'EXPENDITURE_VOUCHER', 'BANK_DEPOSIT_SLIP',
    'RECEPTIONIST_BILLING_REPORT', 'INSPECTION_REPORT', 'STOCK_ENTRY_GRN',
    'SCHEDULE_H1_X_REGISTER', 'FIELD_VISIT_REPORT',
  ];

  const V2_NOTIF_CODES = [
    'LIVE_TRACKING_CONSENT', 'INSPECTION_DUE', 'LICENCE_EXPIRY_REMINDER', 'HOSPITAL_NEAR_LIMIT',
  ];

  const V2_INAPP_CODES = [
    'CASH_LEDGER_OPEN_PENDING', 'CASH_DIFFERENCE', 'EXPENDITURE_APPROVAL_NEEDED',
    'BILL_FLAGGED_BY_ACCOUNTS', 'CASH_HANDOVER_PENDING', 'INSPECTION_ACTION_DUE',
    'INSPECTION_ACTION_OVERDUE', 'LICENCE_EXPIRING', 'STOCK_EXPIRING', 'EXPIRED_STOCK_BLOCKED',
    'USER_LIMIT_REACHED', 'ROLE_CAP_REACHED', 'MODULE_NOT_IN_PACKAGE',
    'TRACKING_STARTED', 'TRACKING_STOPPED',
  ];

  beforeAll(async () => {
    const login = await loginAs('super_admin');
    token = login.token;
    superAdminId = login.user.id;

    const plan = await createPlan();
    testPlanId = plan.id;

    // Ensure platform settings start from factory defaults
    await request(app)
      .post(`${API}/settings/hospital_defaults/reset`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
  });

  afterAll(async () => {
    const toDeleteHospitals = testHospitalId ? [testHospitalId] : [];
    const toDeletePlans = testPlanId ? [testPlanId] : [];
    await cleanup({ hospitalIds: toDeleteHospitals, planIds: toDeletePlans, userIds: [superAdminId] });
    await prisma.$disconnect();
  });

  describe('1. V2 System Templates Catalogue & Seeding', () => {
    it('seeds all 14 new print templates as active system templates', async () => {
      for (const code of V2_PRINT_CODES) {
        const tmpl = await prisma.template.findFirst({ where: { code, hospitalId: null } });
        expect(tmpl).not.toBeNull();
        expect(tmpl?.type).toBe('print');
        expect(tmpl?.isSystem).toBe(true);
        expect(tmpl?.status).toBe('active');
        expect(tmpl?.body).toContain('<!DOCTYPE html>');
      }
    });

    it('seeds PRINT_ aliases for the 14 new print templates', async () => {
      for (const code of V2_PRINT_CODES) {
        const tmpl = await prisma.template.findFirst({ where: { code: `PRINT_${code}`, hospitalId: null } });
        expect(tmpl).not.toBeNull();
        expect(tmpl?.type).toBe('print');
        expect(tmpl?.isSystem).toBe(true);
      }
    });

    it('seeds all 4 new notification templates as active system templates', async () => {
      for (const code of V2_NOTIF_CODES) {
        const tmpl = await prisma.template.findFirst({ where: { code, hospitalId: null } });
        expect(tmpl).not.toBeNull();
        expect(['email', 'sms', 'whatsapp']).toContain(tmpl?.type);
        expect(tmpl?.isSystem).toBe(true);
        expect(tmpl?.status).toBe('active');
      }
    });

    it('seeds all 15 new in-app staff alert templates as active system templates', async () => {
      for (const code of V2_INAPP_CODES) {
        const tmpl = await prisma.template.findFirst({ where: { code, hospitalId: null } });
        expect(tmpl).not.toBeNull();
        expect(tmpl?.type).toBe('in_app');
        expect(tmpl?.isSystem).toBe(true);
        expect(tmpl?.status).toBe('active');
      }
    });

    it('seeds ALERT_ aliases for the 15 new in-app alert templates', async () => {
      for (const code of V2_INAPP_CODES) {
        const tmpl = await prisma.template.findFirst({ where: { code: `ALERT_${code}`, hospitalId: null } });
        expect(tmpl).not.toBeNull();
        expect(tmpl?.type).toBe('in_app');
        expect(tmpl?.isSystem).toBe(true);
      }
    });

    it('protects system templates from deactivation (Rule 7)', async () => {
      const tmpl = await prisma.template.findFirstOrThrow({ where: { code: 'COUNTER_CASH_LEDGER', hospitalId: null } });
      const res = await request(app)
        .patch(`${API}/templates/${tmpl.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'inactive' });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('SYSTEM_TEMPLATE');
    });
  });

  describe('2. Template Previews & Rendering', () => {
    it('successfully renders preview for all 14 new print templates with realistic samples', async () => {
      for (const code of V2_PRINT_CODES) {
        const tmpl = await prisma.template.findFirstOrThrow({ where: { code, hospitalId: null } });
        const res = await request(app)
          .post(`${API}/templates/${tmpl.id}/preview`)
          .set('Authorization', `Bearer ${token}`)
          .send({});

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.body).toContain('<!DOCTYPE html>');
        // Sample variables should be resolved without empty broken brackets
        expect(res.body.data.sampleValues).toBeDefined();
        expect(typeof res.body.data.body).toBe('string');
      }
    });

    it('successfully renders preview for V2 notification templates', async () => {
      for (const code of V2_NOTIF_CODES) {
        const tmpl = await prisma.template.findFirstOrThrow({ where: { code, hospitalId: null } });
        const res = await request(app)
          .post(`${API}/templates/${tmpl.id}/preview`)
          .set('Authorization', `Bearer ${token}`)
          .send({});

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.body).toBeDefined();
        if (tmpl.type === 'email') {
          expect(res.body.data.subject).toBeDefined();
        }
      }
    });

    it('successfully renders preview for V2 in-app alert templates', async () => {
      for (const code of V2_INAPP_CODES) {
        const tmpl = await prisma.template.findFirstOrThrow({ where: { code, hospitalId: null } });
        const res = await request(app)
          .post(`${API}/templates/${tmpl.id}/preview`)
          .set('Authorization', `Bearer ${token}`)
          .send({});

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.body).toBeDefined();
      }
    });
  });

  describe('3. Platform Settings: hospital_defaults (V2 Sections)', () => {
    it('GET /settings/hospital_defaults returns all 5 new V2 sections with factory defaults', async () => {
      const res = await request(app)
        .get(`${API}/settings/hospital_defaults`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const val = res.body.data.value;

      // Existing sections
      expect(val.shifts).toBeDefined();
      expect(val.escalation).toBeDefined();
      expect(val.bed_flow).toBeDefined();
      expect(val.results_gating).toBeDefined();
      expect(val.billing).toBeDefined();
      expect(val.discount_limits_percent).toBeDefined();

      // [V2] New sections
      expect(val.counter_billing).toEqual({
        receptionist_bills: ['opd', 'ipd', 'lab', 'radiology'],
        receptionist_refund_limit: 2000,
        split_payment_allowed: true,
      });

      expect(val.cash_ledger).toEqual({
        opening_float_per_counter: 2000,
        close_required_before_logout: true,
        allowed_difference: 0,
        expenditure_approval_above: 500,
        handover_to_accounts: 'every_shift',
      });

      expect(val.pharmacy).toEqual({
        expiry_alert_days: [90, 60, 30],
        block_expired_sale: true,
        schedule_optional: true,
        otc_without_prescription: ['OTC', 'S'],
        register_required_for: ['H1', 'X'],
      });

      expect(val.inspections).toEqual({
        reminder_days_before: [30, 7, 1],
        overdue_action_alert_to_admin: true,
      });

      expect(val.live_tracking).toEqual({
        only_during_duty: true,
        update_interval_minutes: 2,
        history_days: 90,
        consent_required: true,
      });
    });

    it('PUT /settings/hospital_defaults updates V2 configuration and logs audit event', async () => {
      const patch = {
        counter_billing: {
          receptionist_bills: ['opd', 'ipd', 'lab', 'radiology', 'pharmacy'],
          receptionist_refund_limit: 3000,
          split_payment_allowed: true,
        },
        cash_ledger: {
          opening_float_per_counter: 2500,
          close_required_before_logout: true,
          allowed_difference: 10,
          expenditure_approval_above: 1000,
          handover_to_accounts: 'end_of_day',
        },
        live_tracking: {
          only_during_duty: true,
          update_interval_minutes: 5,
          history_days: 60,
          consent_required: true,
        },
      };

      const res = await request(app)
        .put(`${API}/settings/hospital_defaults`)
        .set('Authorization', `Bearer ${token}`)
        .send(patch);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.value.counter_billing.receptionist_refund_limit).toBe(3000);
      expect(res.body.data.value.cash_ledger.opening_float_per_counter).toBe(2500);
      expect(res.body.data.value.cash_ledger.handover_to_accounts).toBe('end_of_day');
      expect(res.body.data.value.live_tracking.update_interval_minutes).toBe(5);

      // Verify audit log
      const auditLog = await prisma.auditLog.findFirst({
        where: { action: 'settings.update.hospital_defaults', entityId: 'hospital_defaults' },
        orderBy: { createdAt: 'desc' },
      });
      expect(auditLog).not.toBeNull();
      expect(auditLog?.userId).toBe(superAdminId);
    });

    it('PUT /settings/hospital_defaults rejects invalid V2 values', async () => {
      const badPatch = {
        cash_ledger: {
          handover_to_accounts: 'weekly_not_allowed', // invalid enum
        },
      };

      const res = await request(app)
        .put(`${API}/settings/hospital_defaults`)
        .set('Authorization', `Bearer ${token}`)
        .send(badPatch);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('POST /settings/hospital_defaults/reset restores FACTORY_HOSPITAL_DEFAULTS and logs audit', async () => {
      const res = await request(app)
        .post(`${API}/settings/hospital_defaults/reset`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.value).toEqual(FACTORY_HOSPITAL_DEFAULTS);

      // Verify audit
      const resetAudit = await prisma.auditLog.findFirst({
        where: { action: 'settings.reset.hospital_defaults', entityId: 'hospital_defaults' },
        orderBy: { createdAt: 'desc' },
      });
      expect(resetAudit).not.toBeNull();
      expect(resetAudit?.userId).toBe(superAdminId);
    });
  });

  describe('4. Hospital Creation and Defaults Cloning (Rule 8)', () => {
    it('clones V2 hospital_defaults into newly created hospital.config', async () => {
      const tag = uniq();
      const body = {
        name: `Phase5 Hospital ${tag}`,
        legalName: `Phase5 Hospital ${tag} Pvt Ltd`,
        hospitalType: 'clinic',
        email: `phase5.${tag}@hospital.local`,
        phone: randomMobile(),
        addressLine1: 'Road No 10',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500034',
        subdomain: `phase5-${tag}`,
        planId: testPlanId,
        billingCycle: 'monthly',
        startAsTrial: true,
        adminName: 'Admin Phase5',
        adminEmail: `admin.${tag}@phase5.local`,
        adminMobile: randomMobile(),
      };

      const createRes = await request(app)
        .post(`${API}/hospitals`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);

      expect(createRes.status).toBe(201);
      testHospitalId = createRes.body.data.id;

      const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: testHospitalId } });
      const config = hospital.config as Record<string, Record<string, unknown>>;

      // Verify V2 defaults are present in the hospital's cloned config
      expect(config.counter_billing).toEqual(FACTORY_HOSPITAL_DEFAULTS.counter_billing);
      expect(config.cash_ledger).toEqual(FACTORY_HOSPITAL_DEFAULTS.cash_ledger);
      expect(config.pharmacy).toEqual(FACTORY_HOSPITAL_DEFAULTS.pharmacy);
      expect(config.inspections).toEqual(FACTORY_HOSPITAL_DEFAULTS.inspections);
      expect(config.live_tracking).toEqual(FACTORY_HOSPITAL_DEFAULTS.live_tracking);
    });

    it('subsequent changes to platform settings do NOT mutate existing hospital configs (Rule 8)', async () => {
      // Modify platform settings
      await request(app)
        .put(`${API}/settings/hospital_defaults`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          cash_ledger: {
            opening_float_per_counter: 9999,
            close_required_before_logout: true,
            allowed_difference: 0,
            expenditure_approval_above: 500,
            handover_to_accounts: 'every_shift',
          },
        });

      // Hospital's own config must remain intact with 2000
      const hospital = await prisma.hospital.findUniqueOrThrow({ where: { id: testHospitalId } });
      const config = hospital.config as Record<string, Record<string, unknown>>;
      expect(config.cash_ledger.opening_float_per_counter).toBe(2000);

      // Reset platform defaults back to factory
      await request(app)
        .post(`${API}/settings/hospital_defaults/reset`)
        .set('Authorization', `Bearer ${token}`)
        .send({});
    });
  });
});
