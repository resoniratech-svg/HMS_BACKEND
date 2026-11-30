import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './hiring.controller';
import * as schemas from './hiring.schemas';

const router = Router();

// 1. Create Job Opening
router.post(
  '/openings',
  hrAuthorize(['hr_executive']),
  validate(schemas.CreateJobOpeningSchema),
  controller.createJobOpeningHandler,
);

// 2. List Job Openings
router.get(
  '/openings',
  hrAuthorize(['hr_executive', 'roster_manager']),
  validateQuery(schemas.QueryJobOpeningsSchema),
  controller.listJobOpeningsHandler,
);

// 3. Get Job Opening by ID
router.get(
  '/openings/:id',
  hrAuthorize(['hr_executive', 'roster_manager']),
  controller.getJobOpeningByIdHandler,
);

// 4. Update Job Opening
router.patch(
  '/openings/:id',
  hrAuthorize(['hr_executive']),
  validate(schemas.UpdateJobOpeningSchema),
  controller.updateJobOpeningHandler,
);

// 5. Add / Register Candidate
router.post(
  '/candidates',
  hrAuthorize(['hr_executive']),
  validate(schemas.CreateCandidateSchema),
  controller.createCandidateHandler,
);

// 6. List Candidates
router.get(
  '/candidates',
  hrAuthorize(['hr_executive']),
  validateQuery(schemas.QueryCandidatesSchema),
  controller.listCandidatesHandler,
);

// 7. Get Candidate by ID
router.get(
  '/candidates/:id',
  hrAuthorize(['hr_executive']),
  controller.getCandidateByIdHandler,
);

// 8. Update Candidate Pipeline Stage (supports PUT as per OpenAPI and POST)
router.put(
  '/candidates/:id/stage',
  hrAuthorize(['hr_executive']),
  validate(schemas.UpdateCandidateStageSchema),
  controller.updateCandidateStageHandler,
);
router.post(
  '/candidates/:id/stage',
  hrAuthorize(['hr_executive']),
  validate(schemas.UpdateCandidateStageSchema),
  controller.updateCandidateStageHandler,
);

// 9. Schedule Interview
router.post(
  '/candidates/:id/schedule-interview',
  hrAuthorize(['hr_executive']),
  validate(schemas.ScheduleInterviewSchema),
  controller.scheduleInterviewHandler,
);

// 9b. Submit Interview Feedback & Recommendation
router.post(
  '/candidates/:id/interview-feedback',
  hrAuthorize(['hr_executive']),
  validate(schemas.SubmitInterviewFeedbackSchema),
  controller.submitInterviewFeedbackHandler,
);

// 10. Make Job Offer
router.post(
  '/candidates/:id/offer',
  hrAuthorize(['hr_executive']),
  validate(schemas.MakeOfferSchema),
  controller.makeOfferHandler,
);

// 11. Download Offer Letter PDF (with aliases)
router.get(
  '/candidates/:id/offer-letter',
  hrAuthorize(['hr_executive']),
  controller.getOfferLetterPdfHandler,
);
router.get(
  '/candidates/:id/offer',
  hrAuthorize(['hr_executive']),
  controller.getOfferLetterPdfHandler,
);
router.get(
  '/candidates/:id/offer-pdf',
  hrAuthorize(['hr_executive']),
  controller.getOfferLetterPdfHandler,
);

// 11b. Download Appointment Letter PDF
router.get(
  '/candidates/:id/appointment-letter',
  hrAuthorize(['hr_executive']),
  controller.getAppointmentLetterPdfHandler,
);

// 12. Onboard Candidate to Employee (supports both /candidates/:id/onboard and /candidates/onboard)
router.post(
  '/candidates/:id/onboard',
  hrAuthorize(['hr_executive']),
  validate(schemas.OnboardCandidateSchema),
  controller.onboardCandidateHandler,
);
router.post(
  '/candidates/onboard',
  hrAuthorize(['hr_executive']),
  validate(schemas.OnboardCandidateSchema),
  controller.onboardCandidateHandler,
);

export default router;
