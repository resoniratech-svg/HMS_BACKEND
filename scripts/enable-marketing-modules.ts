import { prisma } from '../src/db/prisma';

async function main() {
  const sunrise = await prisma.hospital.findUnique({
    where: { id: 'c0000000-0000-4000-8000-000000000000' }
  });

  if (sunrise) {
    const modules = Array.from(new Set([...(sunrise.enabledModules || []), 'marketing', 'live_tracking']));
    await prisma.hospital.update({
      where: { id: sunrise.id },
      data: { enabledModules: modules }
    });
    console.log('✅ Updated Sunrise hospital enabledModules:', modules);
  }

  // Also ensure Sunshine City Hospital (HSP0003) has marketing enabled
  const sunshine = await prisma.hospital.findFirst({ where: { code: 'HSP0003' } });
  if (sunshine) {
    const modules = Array.from(new Set([...(sunshine.enabledModules || []), 'marketing', 'live_tracking']));
    await prisma.hospital.update({
      where: { id: sunshine.id },
      data: { enabledModules: modules }
    });
    console.log('✅ Updated Sunshine hospital enabledModules:', modules);
  }
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
