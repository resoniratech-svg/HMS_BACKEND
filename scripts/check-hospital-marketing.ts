import { prisma } from '../src/db/prisma';

async function main() {
  const hospitals = await prisma.hospital.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      enabledModules: true,
      plan: {
        select: {
          id: true,
          code: true,
          name: true,
          modules: true
        }
      }
    }
  });
  console.log('Hospitals and enabled modules:');
  for (const h of hospitals) {
    console.log(`- [${h.code}] ${h.id} (${h.name}):`);
    console.log(`  enabledModules:`, h.enabledModules);
    console.log(`  plan modules:`, h.plan?.modules);
  }
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
