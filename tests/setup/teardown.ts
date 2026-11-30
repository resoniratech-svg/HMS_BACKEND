// After the whole run: set the number counters back to the highest numbers really in use, so
// numbers taken by test records (deleted again) do not leave gaps in the real series
// (important for GST invoice numbering when tests run on the main database).
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

export default async function teardown(): Promise<void> {
  dotenv.config({ quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const maxNum = (values: string[]) => values.reduce((m, v) => Math.max(m, Number(v.replace(/\D/g, '')) || 0), 0);
    const hospital = maxNum((await prisma.hospital.findMany({ select: { code: true } })).map((h) => h.code).filter((c) => /^HSP\d+$/.test(c)));
    const ticket = maxNum((await prisma.supportTicket.findMany({ select: { ticketNo: true } })).map((t) => t.ticketNo).filter((c) => /^TKT\d+$/.test(c)));
    const imp = maxNum((await prisma.dataImport.findMany({ select: { importNo: true } })).map((i) => i.importNo).filter((c) => /^IMP\d+$/.test(c)));
    const invoice: Record<string, number> = {};
    for (const { invoiceNo } of await prisma.invoice.findMany({ select: { invoiceNo: true } })) {
      const m = /\/(\d{4}-\d{2})\/(\d+)$/.exec(invoiceNo);
      if (m) invoice[m[1]] = Math.max(invoice[m[1]] ?? 0, Number(m[2]));
    }
    await prisma.platformSetting.update({ where: { key: 'counters' }, data: { value: { hospital, ticket, import: imp, invoice } } });
  } finally {
    await prisma.$disconnect();
  }
}
