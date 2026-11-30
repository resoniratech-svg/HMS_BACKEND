// Node test environment that closes the test file's Prisma client after all of its hooks have run.
// Each test file gets its own globalThis, so src/db/prisma builds a new client (and connection pool) per file;
// without this, a full --runInBand run exhausts Postgres max_connections ("too many clients already").
const { TestEnvironment } = require('jest-environment-node');

class PrismaEnvironment extends TestEnvironment {
  async teardown() {
    const client = this.global.prisma; // set by src/db/prisma outside production
    if (client && typeof client.$disconnect === 'function') {
      await client.$disconnect().catch(() => {});
    }
    await super.teardown();
  }
}

module.exports = PrismaEnvironment;
