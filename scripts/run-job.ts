/**
 * Run a background job by hand (spec 16: "admin-only script to run each job manually").
 * Needs server access and the .env database credentials, so only platform admins can use it.
 *
 *   npm run job -- invoice-overdue
 *   npm run job -- all
 */
import { JOBS, runJob } from '../src/jobs';
import { prisma } from '../src/db/prisma';

async function main(): Promise<void> {
  const name = process.argv[2];
  if (!name) {
    console.log(`Usage: npm run job -- <name|all>\nJobs: ${Object.keys(JOBS).join(', ')}`);
    process.exitCode = 1;
    return;
  }
  const names = name === 'all' ? Object.keys(JOBS) : [name];
  for (const n of names) {
    const result = await runJob(n);
    console.log(`${n}:`, JSON.stringify(result));
  }
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
