// Creates the test database (if missing) and applies migrations + seed to it.
//   npm run test:db:setup
require('dotenv').config();
const { execSync } = require('child_process');

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error('TEST_DATABASE_URL is not set in .env');
  process.exit(1);
}
if (url === process.env.DATABASE_URL) {
  console.error('TEST_DATABASE_URL must differ from DATABASE_URL');
  process.exit(1);
}

const env = { ...process.env, DATABASE_URL: url };
const run = (cmd) => execSync(cmd, { stdio: 'inherit', env });

// migrate deploy creates the database if it does not exist
run('node node_modules/.bin/prisma migrate deploy');
run('node node_modules/.bin/ts-node prisma/seed.ts');
