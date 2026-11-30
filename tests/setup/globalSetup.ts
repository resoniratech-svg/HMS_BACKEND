// Before the whole run: make sure the test database has the shared test hospitals. The doctor and nurse phase
// suites use `hospital.findFirst({ status: 'active' })`, which is only safe on the separate test database.
import dotenv from 'dotenv';
import { execFileSync } from 'child_process';
import path from 'path';

export default async function globalSetup(): Promise<void> {
  dotenv.config({ quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  if (url === process.env.DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL equals DATABASE_URL: the doctor / nurse suites bulk-delete hospital data; use a separate test database');
  }
  const root = path.resolve(__dirname, '../..');
  execFileSync('node', [path.join(root, 'node_modules/.bin/ts-node'), path.join(__dirname, 'ensureTestHospitals.ts')], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
