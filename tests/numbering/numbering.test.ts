jest.mock('../../src/utils/mailer', () => jest.requireActual('../helpers/mailerMock'));

import { prisma } from '../helpers';
import { allocateNumber, getFinancialYear } from '../../src/utils/numbering';

describe('Number generation (spec 14.2)', () => {
  let savedBilling: unknown;
  beforeAll(async () => {
    savedBilling = (await prisma.platformSetting.findUnique({ where: { key: 'billing' } }))?.value;
  });
  afterAll(async () => {
    await prisma.platformSetting.update({ where: { key: 'billing' }, data: { value: savedBilling as object } });
    await prisma.$disconnect();
  });

  const counters = async () => (await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'counters' } })).value as Record<string, unknown>;

  it('a failed insert rolls the number back, so numbers never skip', async () => {
    const before = Number((await counters()).ticket ?? 0);
    await expect(prisma.$transaction(async (tx) => {
      await allocateNumber(tx, 'ticket');
      throw new Error('insert failed');
    })).rejects.toThrow('insert failed');
    expect(Number((await counters()).ticket ?? 0)).toBe(before);

    const next = await prisma.$transaction((tx) => allocateNumber(tx, 'ticket'));
    expect(next).toBe(`TKT${String(before + 1).padStart(6, '0')}`);
  });

  it('formats every kind and uses the invoice prefix from billing settings, per financial year', async () => {
    await prisma.platformSetting.update({ where: { key: 'billing' }, data: { value: { ...(savedBilling as object), invoice_prefix: 'HMS' } } });
    const [h, i, imp] = await prisma.$transaction(async (tx) => [
      await allocateNumber(tx, 'hospital'), await allocateNumber(tx, 'invoice'), await allocateNumber(tx, 'import'),
    ]);
    expect(h).toMatch(/^HSP\d{4,}$/);
    expect(i).toMatch(new RegExp(`^HMS/${getFinancialYear()}/\\d{4}$`));
    expect(imp).toMatch(/^IMP\d{6}$/);
  });

  it('financial year follows the IST calendar (April–March)', () => {
    expect(getFinancialYear(new Date('2026-03-31T18:29:00Z'))).toBe('2025-26'); // 23:59 IST, 31 March
    expect(getFinancialYear(new Date('2026-03-31T18:31:00Z'))).toBe('2026-27'); // 00:01 IST, 1 April
  });
});
