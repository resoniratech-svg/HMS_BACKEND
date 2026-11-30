import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import path from 'path';
import fs from 'fs';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yamljs';
import { env } from './config/env';
import { logger } from './utils/logger';
import { apiLimiter } from './middleware/rateLimits';
import { errorHandler, notFound } from './middleware/errorHandler';
import { requestContext } from './middleware/requestContext';
import { authenticate, requirePasswordChanged } from './middleware/authenticate';
import { authorize } from './middleware/authorize';

// Ensure BigInt values serialize cleanly in JSON responses
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

// Route imports
import authRoutes from './modules/auth/auth.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';
import hospitalsRoutes from './modules/hospitals/hospitals.routes';
import plansRoutes, { modulesRouter } from './modules/plans/plans.routes';
import billingRoutes from './modules/billing/billing.routes';
import mastersRoutes, { lookupsRouter } from './modules/masters/masters.routes';
import templatesRoutes from './modules/templates/templates.routes';
import roleTemplatesRoutes from './modules/role-templates/role-templates.routes';
import supportRoutes, { hospitalSupportAccessRouter } from './modules/support/support.routes';
import importsRoutes from './modules/imports/imports.routes';
import settingsRoutes from './modules/settings/settings.routes';
import usersRoutes from './modules/users/users.routes';
import auditRoutes from './modules/audit/audit.routes';
import passwordRequestsRoutes from './modules/password-requests/password-requests.routes';
import hospitalAuthRoutes from './modules/hospital/auth/auth.routes';
import hospitalSetupRoutes from './modules/hospital/setup/setup.routes';
import hospitalUsersRoutes from './modules/hospital/users/users.routes';
import hospitalAccessRoutes from './modules/hospital/access/access.routes';
import hospitalPricingRoutes from './modules/hospital/pricing/pricing.routes';
import hospitalTargetsRoutes from './modules/hospital/targets/targets.routes';
import hospitalApprovalsRoutes from './modules/hospital/approvals/approvals.routes';
import hospitalCouponsRoutes from './modules/hospital/coupons/coupons.routes';
import hospitalInspectionsRoutes from './modules/hospital/inspections/inspections.routes';
import hospitalHousekeepingRoutes from './modules/hospital/housekeeping/housekeeping.routes';
import hospitalMrdRoutes from './modules/hospital/mrd/mrd.routes';
import hospitalStoreRoutes from './modules/hospital/store/store.routes';
import hospitalDashboardRoutes from './modules/hospital/dashboard/dashboard.routes';
import hospitalReportsRoutes from './modules/hospital/reports/reports.routes';
import hospitalAuditRoutes from './modules/hospital/audit/audit.routes';
import hospitalSubscriptionRoutes from './modules/hospital/subscription/subscription.routes';
import hospitalNotificationsRoutes from './modules/hospital/notifications/notifications.routes';
import hospitalCoreRoutes from './modules/hospital/core/core.routes';
import hospitalReceptionRoutes from './modules/hospital/reception/reception.routes';
import hospitalClinicalRoutes from './modules/hospital/clinical/clinical.routes';
import hospitalDoctorRoutes from './modules/hospital/doctor/doctor.routes';
import hospitalNurseRoutes from './modules/hospital/nurse/nurse.routes';
import hospitalLabRoutes from './modules/hospital/lab/lab.routes';
import hospitalRadiologyRoutes from './modules/hospital/radiology/radiology.routes';
import hospitalPharmacyRoutes from './modules/hospital/pharmacy/pharmacy.routes';
import hospitalAccountsRoutes from './modules/hospital/accounts/accounts.routes';
import hospitalHrRoutes from './modules/hospital/hr/hr.routes';
import hospitalSelfServiceRoutes from './modules/hospital/hr/self-service/selfService.routes';
import hospitalItRoutes from './modules/hospital/it/it.routes';
import itSelfServiceRoutes from './modules/hospital/it/tickets/selfService.routes';
import hospitalModRoutes from './modules/hospital/mod/mod.routes';
import hospitalMarketingRoutes from './modules/hospital/marketing/marketing.routes';
import publicMarketingRoutes from './modules/hospital/marketing/public/public.routes';

const app = express();

// ─── Security ─────────────────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
  credentials: true,
}));

// ─── Request parsing ──────────────────────────────────────────────────────────
app.use(express.json({
  limit: '1mb',
  // Keep the raw body for the payment webhook's signature check
  verify: (req, _res, buf) => { (req as express.Request).rawBody = buf; },
}));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// ─── Sanitize trailing spaces in URLs ─────────────────────────────────────────
app.use((req, _res, next) => {
  if (req.url) {
    const [pathPart, queryPart] = req.url.split('?');
    const cleanedPath = pathPart.replace(/(?:%20|\s)+$/g, '');
    req.url = queryPart !== undefined ? `${cleanedPath}?${queryPart}` : cleanedPath;
  }
  next();
});

// ─── HTTP logging ─────────────────────────────────────────────────────────────
app.use(requestContext);
app.use(pinoHttp({ logger, genReqId: (req) => (req as express.Request).context?.requestId }));

// ─── Static uploads ───────────────────────────────────────────────────────────
// Only logos are public. Ticket attachments need a logged-in user with Support access;
// import files are never served directly (they can hold patient data).
const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
app.use('/uploads/logos', express.static(path.join(uploadRoot, 'logos')));
app.use(
  '/uploads/tickets',
  authenticate,
  requirePasswordChanged,
  authorize('support', 'read'),
  express.static(path.join(uploadRoot, 'tickets')),
);

// ─── API rate limit ───────────────────────────────────────────────────────────
app.use('/api', apiLimiter);

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', env: env.NODE_ENV }));

// ─── API v1 superadmin routes ─────────────────────────────────────────────────
const BASE = '/api/v1/superadmin';

app.use(`${BASE}/auth`, authRoutes);
app.use(`${BASE}/dashboard`, dashboardRoutes);
app.use(`${BASE}/hospitals`, hospitalsRoutes);
app.use(`${BASE}/modules`, modulesRouter);
app.use(`${BASE}/plans`, plansRoutes);
app.use(`${BASE}`, billingRoutes);            // billing has /invoices and /payments sub-paths
app.use(`${BASE}/masters`, mastersRoutes);
app.use(`${BASE}/lookups`, lookupsRouter);
app.use(`${BASE}/templates`, templatesRoutes);
app.use(`${BASE}/role-templates`, roleTemplatesRoutes);
app.use(`${BASE}/tickets`, supportRoutes);
app.use(`${BASE}/support/tickets`, supportRoutes);
app.use(`${BASE}/imports`, importsRoutes);
app.use(`${BASE}/settings`, settingsRoutes);
app.use(`${BASE}/users`, usersRoutes);
app.use(`${BASE}/audit-logs`, auditRoutes);
app.use(`${BASE}/password-requests`, passwordRequestsRoutes);

// ─── Hospital Admin Portal Routes (base /api/v1/hospital) ───────────────────
const HOSPITAL_BASE = '/api/v1/hospital';
app.use(`${HOSPITAL_BASE}/auth`, hospitalAuthRoutes);
app.use(`${HOSPITAL_BASE}/support-access`, hospitalSupportAccessRouter);
app.get(`${HOSPITAL_BASE}/reception/queue/public-display`, async (req, res, next) => {
  const { getPublicDisplay } = await import('./modules/hospital/reception/queue/queue.controller');
  getPublicDisplay(req, res, next);
});
app.use(`${HOSPITAL_BASE}/radiology`, hospitalRadiologyRoutes);
app.use(HOSPITAL_BASE, hospitalSetupRoutes);
app.use(HOSPITAL_BASE, hospitalUsersRoutes);
app.use(HOSPITAL_BASE, hospitalAccessRoutes);
app.use(HOSPITAL_BASE, hospitalPricingRoutes);
app.use(HOSPITAL_BASE, hospitalTargetsRoutes);
app.use(HOSPITAL_BASE, hospitalApprovalsRoutes);
app.use(HOSPITAL_BASE, hospitalCouponsRoutes);
app.use(HOSPITAL_BASE, hospitalInspectionsRoutes);
app.use(HOSPITAL_BASE, hospitalHousekeepingRoutes);
app.use(HOSPITAL_BASE, hospitalMrdRoutes);
app.use(`${HOSPITAL_BASE}/store`, hospitalStoreRoutes);
app.use(HOSPITAL_BASE, hospitalDashboardRoutes);
app.use(HOSPITAL_BASE, hospitalReportsRoutes);
app.use(HOSPITAL_BASE, hospitalAuditRoutes);
app.use(HOSPITAL_BASE, hospitalSubscriptionRoutes);
app.use(HOSPITAL_BASE, hospitalNotificationsRoutes);
app.use(`${HOSPITAL_BASE}/core`, hospitalCoreRoutes);
app.use(`${HOSPITAL_BASE}/reception`, hospitalReceptionRoutes);
app.use(`${HOSPITAL_BASE}/clinical`, hospitalClinicalRoutes);
app.use(`${HOSPITAL_BASE}/doctor`, hospitalDoctorRoutes);
app.use(`${HOSPITAL_BASE}/nurse`, hospitalNurseRoutes);
app.use(`${HOSPITAL_BASE}/lab`, hospitalLabRoutes);
app.use(`${HOSPITAL_BASE}/pharmacy`, hospitalPharmacyRoutes);
app.use(`${HOSPITAL_BASE}/accounts`, hospitalAccountsRoutes);
app.use(`${HOSPITAL_BASE}/hr`, hospitalHrRoutes);
app.use(`${HOSPITAL_BASE}/me/hr`, hospitalSelfServiceRoutes);
app.use(`${HOSPITAL_BASE}/me/it`, itSelfServiceRoutes);
app.use(`${HOSPITAL_BASE}/it`, hospitalItRoutes);
app.use(`${HOSPITAL_BASE}/mod`, hospitalModRoutes);
app.use(`${HOSPITAL_BASE}/marketing`, hospitalMarketingRoutes);

// ─── Public Marketing Routes (feedback & opt-out signed endpoints) ────────────
app.use(['/api/v1/public/hospital/:hospitalCode', '/public/hospital/:hospitalCode'], publicMarketingRoutes);

// ─── Swagger docs ─────────────────────────────────────────────────────────────
const openApiPath = path.join(process.cwd(), 'docs', 'openapi.yaml');
if (env.NODE_ENV !== 'production' && fs.existsSync(openApiPath)) {
  const swaggerDoc = YAML.load(openApiPath);
  app.get('/docs/openapi.yaml', (_req, res) => res.sendFile(openApiPath));
  app.get('/docs/openapi.json', (_req, res) => res.json(swaggerDoc));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc));
  app.use('/swagger', swaggerUi.serve, swaggerUi.setup(swaggerDoc));
}

// ─── Error handlers ───────────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

export default app;
