import { prisma } from '../src/db/prisma';
import app from '../src/app';
import * as fs from 'fs';

interface RouteInfo {
  method: string;
  path: string;
  middlewares: string[];
}

function getRoutesFromApp(): RouteInfo[] {
  const routes: RouteInfo[] = [];

  function processMiddleware(middleware: any, prefix: string) {
    if (middleware.route) {
      const path = prefix + (middleware.route.path === '/' ? '' : middleware.route.path);
      const methods = Object.keys(middleware.route.methods).map(m => m.toUpperCase());
      const mwNames = (middleware.route.stack || []).map((s: any) => s.name || 'anonymous');
      for (const method of methods) {
        routes.push({
          method,
          path,
          middlewares: mwNames
        });
      }
    } else if (middleware.name === 'router' && middleware.handle?.stack) {
      let routerPrefix = prefix;
      if (middleware.regexp) {
        let regexStr = middleware.regexp.source;
        // Strip common Express regex prefixes/suffixes
        // Express 4/5 regex: ^\/?(?=\/|$), ^\/api\/v1\/?(?=\/|$)
        regexStr = regexStr
          .replace('^\\/', '/')
          .replace('^', '')
          .replace('\\/?(?=\\/|$)', '')
          .replace('(?=\\/|$)', '')
          .replace('\\/?$', '')
          .replace(/\\\//g, '/');
        
        if (regexStr && regexStr !== '/' && regexStr !== '/?') {
          if (!regexStr.startsWith('/')) regexStr = '/' + regexStr;
          routerPrefix = prefix + regexStr;
        }
      }
      for (const subMw of middleware.handle.stack) {
        processMiddleware(subMw, routerPrefix);
      }
    }
  }

  const router = (app as any)._router;
  if (router && router.stack) {
    for (const mw of router.stack) {
      processMiddleware(mw, '');
    }
  }

  return routes;
}

async function collectDbSampleIds() {
  const superadmin = await prisma.user.findFirst({
    where: { role: 'super_admin' },
    select: { id: true, email: true, role: true }
  });

  const hospital = await prisma.hospital.findFirst({
    where: { status: 'active' },
    select: { id: true, name: true, code: true }
  });

  const hospitalId = hospital?.id;

  const users = await prisma.user.findMany({
    where: { hospitalId },
    take: 30,
    select: { id: true, email: true, role: true, departmentId: true }
  });

  const departments = await prisma.department.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, name: true, code: true }
  });

  const roles = await prisma.role.findMany({
    where: { hospitalId },
    take: 20,
    select: { id: true, name: true }
  });

  const patients = await prisma.patient.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, patientNo: true, fullName: true, mobile: true }
  });

  const patientId = patients[0]?.id;

  const encounters = await prisma.encounter.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, patientId: true, encounterNo: true, encounterType: true, status: true, doctorUserId: true }
  });

  const bills = await prisma.bill.findMany({
    where: { hospitalId },
    take: 5,
    select: { id: true, patientId: true, encounterId: true, billNumber: true, totalAmount: true, status: true }
  });

  const locations = await prisma.location.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, name: true, type: true }
  });

  const plans = await prisma.plan.findMany({
    take: 5,
    select: { id: true, name: true, code: true }
  });

  const templates = await prisma.template.findMany({
    take: 5,
    select: { id: true, name: true, code: true, type: true }
  });

  const items = await prisma.item.findMany({
    where: { hospitalId },
    take: 10,
    select: { id: true, name: true, code: true, type: true }
  });

  return {
    superadmin,
    hospital,
    users,
    departments,
    roles,
    patients,
    encounters,
    bills,
    locations,
    plans,
    templates,
    items
  };
}

async function main() {
  const routes = getRoutesFromApp();
  console.log(`Discovered ${routes.length} express route handlers.`);

  const sampleIds = await collectDbSampleIds();

  fs.writeFileSync('extracted_routes.json', JSON.stringify(routes, null, 2));
  fs.writeFileSync('extracted_db_ids.json', JSON.stringify(sampleIds, null, 2));

  console.log('Successfully saved extracted_routes.json and extracted_db_ids.json');
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
