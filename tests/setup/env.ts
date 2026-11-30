// Runs before every test file: point Prisma at the separate test database (spec 16 "Use a separate test database")
import dotenv from 'dotenv';

dotenv.config({ quiet: true });
process.env.NODE_ENV = 'test';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) {
  throw new Error('TEST_DATABASE_URL is not set. Add it to .env, then run: npm run test:db:setup');
}
// Tests create, change and delete data. Running them on the main database needs an explicit opt-in.
if (testUrl === process.env.DATABASE_URL && process.env.ALLOW_TESTS_ON_MAIN_DB !== 'true') {
  throw new Error('TEST_DATABASE_URL equals DATABASE_URL. Tests change data; set ALLOW_TESTS_ON_MAIN_DB=true to run them on the main database anyway.');
}
process.env.DATABASE_URL = testUrl;
