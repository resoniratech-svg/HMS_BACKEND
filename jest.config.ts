import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: '<rootDir>/tests/setup/prisma-environment.js',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }] },
  setupFiles: ['<rootDir>/tests/setup/env.ts'],
  globalSetup: '<rootDir>/tests/setup/globalSetup.ts',
  setupFilesAfterEnv: ['<rootDir>/tests/setup/noRealEmail.ts'],
  globalTeardown: '<rootDir>/tests/setup/teardown.ts',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov'],
  clearMocks: true,
  testTimeout: 30000,
  // reception_flow_inch_by_inch is stale (calls removed endpoints); its failing steps throw after supertest has
  // started a server, which stays open. Exit when the run ends instead of hanging; failures are still reported.
  forceExit: true,
};

export default config;
