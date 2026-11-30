import { prisma } from '../src/db/prisma';

async function main() {
  const marketingExec = await prisma.user.findFirst({
    where: { email: 'marketing.exec@sunrisehospital.in' }
  });
  console.log('Marketing Exec user:', marketingExec);
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
