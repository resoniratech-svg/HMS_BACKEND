// Labour room over HTTP: partograph alerts (vitals path, meconium, alert / action line), delivery registers the
// baby through reception newborn registration with APGAR on the baby's encounter, postnatal mother / baby checks.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';

describe('Nurse labour room over HTTP', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    await ctx.roster('dutyDoc', 'duty_doctor', []);
  });
  afterAll(async () => ctx.cleanup());

  async function mother() {
    const bed = await ctx.makeBed();
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await prisma.patient.update({ where: { id: patient.id }, data: { gender: 'female', title: 'Mrs' } });
    await ctx.assign('nurseA', [bed.id]);
    return { patient, encounter, bed };
  }
  const entry = (o: Record<string, any> = {}) => ({
    cervixCm: 5,
    fetalHeartRate: 140,
    contractionsFreqPer10Min: 3,
    contractionDurationSec: 40,
    liquor: 'clear',
    ...o,
  });
  const partograph = (encId: string, o: Record<string, any> = {}) => ctx.api.post(`/encounters/${encId}/partograph`, 'nurseA', entry(o));
  async function priorCervix(enc: { id: string; patientId: string }, cm: number, hoursAgo: number) {
    await prisma.observation.create({
      data: {
        hospitalId: ctx.hospitalId, patientId: enc.patientId, encounterId: enc.id, obsType: 'cervix_cm', valueNum: cm, unit: 'cm',
        recordedAt: new Date(Date.now() - hoursAgo * 3600000), recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse',
      },
    });
  }
  const delivery = (o: Record<string, any> = {}) => ({
    deliveryMode: 'normal_vaginal',
    perineum: 'intact',
    bloodLossMl: 250,
    placentaComplete: true,
    oxytocicGiven: true,
    babyGender: 'female',
    birthWeightGrams: 3100,
    apgar1Min: 8,
    apgar5Min: 9,
    ...o,
  });

  describe('partograph', () => {
    test('normal entry: observations stored, no alert', async () => {
      const { encounter } = await mother();
      const res = await partograph(encounter.id);
      expect(res.status).toBe(201);
      expect(res.body.data.alertIds).toEqual([]);
      const types = (await prisma.observation.findMany({ where: { encounterId: encounter.id } })).map((o) => o.obsType).sort();
      expect(types).toEqual(['cervix_cm', 'contractions', 'fetal_hr', 'liquor']);
    });

    test('fetal bradycardia alerts the duty doctor at level 3 via the vitals path', async () => {
      const { encounter } = await mother();
      const res = await partograph(encounter.id, { fetalHeartRate: 95 });
      expect(res.body.data.isFetalDistress).toBe(true);
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: encounter.id, alertType: 'vital_abnormal' } });
      expect(alert.level).toBe(3);
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
    });

    test('maternal systolic above the threshold alerts', async () => {
      const { encounter } = await mother();
      await partograph(encounter.id, { maternalBpSys: 210, maternalBpDia: 120 });
      expect(await prisma.alert.count({ where: { encounterId: encounter.id, alertType: 'vital_abnormal' } })).toBe(1);
    });

    test('meconium-stained liquor raises a fetal distress alert', async () => {
      const { encounter } = await mother();
      await partograph(encounter.id, { liquor: 'meconium_stained' });
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: encounter.id, alertType: 'fetal_distress_alert' } });
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
    });

    test('progress behind the alert line raises a delayed-progress alert (level 2)', async () => {
      const { encounter } = await mother();
      await priorCervix(encounter, 4, 5);
      const res = await partograph(encounter.id, { cervixCm: 6 });
      expect(res.body.data.progress.status).toBe('alert_line');
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: encounter.id, alertType: 'labour_delayed_progress' } });
      expect(alert.level).toBe(2);
    });

    test('past the action line → level 3 action-line alert', async () => {
      const { encounter } = await mother();
      await priorCervix(encounter, 4, 8);
      const res = await partograph(encounter.id, { cervixCm: 5 });
      expect(res.body.data.progress.status).toBe('action_line');
      expect(await prisma.alert.count({ where: { encounterId: encounter.id, alertType: 'labour_action_line_crossed', level: 3 } })).toBe(1);
    });

    test('progress at 1 cm/hour is normal', async () => {
      const { encounter } = await mother();
      await priorCervix(encounter, 4, 2);
      const res = await partograph(encounter.id, { cervixCm: 6.5 });
      expect(res.body.data.progress.status).toBe('normal');
    });

    test('latent phase (below 4 cm) is never delayed', async () => {
      const { encounter } = await mother();
      await priorCervix(encounter, 2, 10);
      const res = await partograph(encounter.id, { cervixCm: 3 });
      expect(res.body.data.progress.status).toBe('latent');
    });

    test('dilatation going backwards → 400', async () => {
      const { encounter } = await mother();
      await priorCervix(encounter, 6, 1);
      expect((await partograph(encounter.id, { cervixCm: 5 })).status).toBe(400);
    });

    test('timeline returns the readings in time order', async () => {
      const { encounter } = await mother();
      await priorCervix(encounter, 4, 1);
      await partograph(encounter.id);
      const res = await ctx.api.get(`/encounters/${encounter.id}/partograph`, 'nurseA');
      const cervix = res.body.data.filter((r: any) => r.obsType === 'cervix_cm').map((r: any) => r.value);
      expect(cervix).toEqual([4, 5]);
    });
  });

  describe('delivery and newborn (C10)', () => {
    test('baby is registered with a counter UHID, linked to the mother, admitted under her', async () => {
      const { patient, encounter, bed } = await mother();
      const res = await ctx.api.post(`/encounters/${encounter.id}/delivery-nursing`, 'nurseA', delivery());
      expect(res.status).toBe(201);
      const baby = await prisma.patient.findUniqueOrThrow({ where: { id: res.body.data.baby.id } });
      expect(baby.patientNo).not.toMatch(/^BABY-/);
      expect(baby.motherPatientId).toBe(patient.id);
      expect(baby.gender).toBe('female');
      const babyEnc = await prisma.encounter.findUniqueOrThrow({ where: { id: res.body.data.babyEncounter.id } });
      expect(babyEnc.parentEncounterId).toBe(encounter.id);
      expect(babyEnc.status).toBe('admitted');
      expect(babyEnc.currentBedId).toBe(bed.id);
    });

    test('APGAR and birth weight are on the baby’s encounter, not the mother’s', async () => {
      const { encounter } = await mother();
      const res = await ctx.api.post(`/encounters/${encounter.id}/delivery-nursing`, 'nurseA', delivery());
      const babyObs = await prisma.observation.findMany({ where: { encounterId: res.body.data.babyEncounter.id } });
      expect(babyObs.filter((o) => o.obsType === 'apgar').map((o) => [o.subType, Number(o.valueNum)]).sort()).toEqual([['1min', 8], ['5min', 9]]);
      expect(Number(babyObs.find((o) => o.obsType === 'weight')!.valueNum)).toBe(3.1);
      expect(await prisma.observation.count({ where: { encounterId: encounter.id, obsType: 'apgar' } })).toBe(0);
    });

    test('the /newborn route records the same delivery', async () => {
      const { encounter } = await mother();
      const res = await ctx.api.post(`/encounters/${encounter.id}/newborn`, 'nurseA', delivery());
      expect(res.status).toBe(201);
      expect(res.body.data.baby.fullName).toMatch(/^Baby of/);
    });

    test('low 5-minute APGAR alerts on the baby’s encounter', async () => {
      const { encounter } = await mother();
      const res = await ctx.api.post(`/encounters/${encounter.id}/delivery-nursing`, 'nurseA', delivery({ apgar1Min: 3, apgar5Min: 5 }));
      const alert = await prisma.alert.findFirstOrThrow({ where: { alertType: 'neonatal_resuscitation_required', encounterId: res.body.data.babyEncounter.id } });
      expect(alert.level).toBe(3);
    });

    test.each([
      ['normal_vaginal', 600, 1],
      ['normal_vaginal', 400, 0],
      ['cesarean', 800, 0],
      ['cesarean', 1200, 1],
    ])('%s with %i ml blood loss → %i PPH alerts', async (mode, ml, count) => {
      const { encounter } = await mother();
      await ctx.api.post(`/encounters/${encounter.id}/delivery-nursing`, 'nurseA', delivery({ deliveryMode: mode, bloodLossMl: ml }));
      expect(await prisma.alert.count({ where: { encounterId: encounter.id, alertType: 'postpartum_haemorrhage' } })).toBe(count);
    });

    test('placenta / oxytocic answers are required', async () => {
      const { encounter } = await mother();
      const body = delivery();
      delete (body as any).placentaComplete;
      expect((await ctx.api.post(`/encounters/${encounter.id}/delivery-nursing`, 'nurseA', body)).status).toBe(400);
    });

    test('delivery on a male patient → 400', async () => {
      const bed = await ctx.makeBed();
      const { encounter } = await ctx.makeEncounter({ bedId: bed.id });
      await ctx.assign('nurseA', [bed.id]);
      expect((await ctx.api.post(`/encounters/${encounter.id}/delivery-nursing`, 'nurseA', delivery())).status).toBe(400);
    });
  });

  describe('postnatal', () => {
    async function withBaby() {
      const m = await mother();
      const res = await ctx.api.post(`/encounters/${m.encounter.id}/delivery-nursing`, 'nurseA', delivery());
      return { ...m, babyEncounterId: res.body.data.babyEncounter.id as string };
    }

    test('mother check stores vitals on her encounter', async () => {
      const { encounter } = await mother();
      const res = await ctx.api.post(`/encounters/${encounter.id}/postnatal`, 'nurseA', { subject: 'mother', bpSys: 118, pulse: 84, fundusFirm: true, lochia: 'normal' });
      expect(res.status).toBe(201);
      expect(res.body.data.concerns).toEqual([]);
      expect(await prisma.observation.count({ where: { encounterId: encounter.id, note: 'Postnatal (mother)' } })).toBe(2);
    });

    test('heavy lochia and a soft uterus alert the duty doctor', async () => {
      const { encounter } = await mother();
      const res = await ctx.api.post(`/encounters/${encounter.id}/postnatal`, 'nurseA', { subject: 'mother', fundusFirm: false, lochia: 'heavy' });
      expect(res.body.data.concerns).toEqual(['lochia heavy', 'uterus not firm']);
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: encounter.id, alertType: 'postnatal_concern' } });
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
    });

    test('baby check on the baby’s encounter: marked jaundice alerts', async () => {
      const { babyEncounterId } = await withBaby();
      const res = await ctx.api.post(`/encounters/${babyEncounterId}/postnatal`, 'nurseA', { subject: 'baby', heartRate: 140, jaundice: 'marked', cord: 'clean_dry' });
      expect(res.status).toBe(201);
      expect(res.body.data.concerns).toEqual(['marked jaundice']);
    });

    test('baby heart rate 140 is not abnormal (adult pulse limit not applied)', async () => {
      const { babyEncounterId } = await withBaby();
      const res = await ctx.api.post(`/encounters/${babyEncounterId}/postnatal`, 'nurseA', { subject: 'baby', heartRate: 140 });
      expect(res.body.data.abnormal).toEqual([]);
    });

    test('baby entry on the mother’s encounter → 400', async () => {
      const { encounter } = await mother();
      expect((await ctx.api.post(`/encounters/${encounter.id}/postnatal`, 'nurseA', { subject: 'baby', heartRate: 130 })).status).toBe(400);
    });

    test('mother entry on the baby’s encounter → 400', async () => {
      const { babyEncounterId } = await withBaby();
      expect((await ctx.api.post(`/encounters/${babyEncounterId}/postnatal`, 'nurseA', { subject: 'mother', pulse: 80 })).status).toBe(400);
    });

    test('an entry with no observation → 400', async () => {
      const { encounter } = await mother();
      expect((await ctx.api.post(`/encounters/${encounter.id}/postnatal`, 'nurseA', { subject: 'mother' })).status).toBe(400);
    });
  });
});
