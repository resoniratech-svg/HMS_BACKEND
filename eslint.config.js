// ESLint 9+ flat config (replaces .eslintrc.js)
const tsPlugin = require('@typescript-eslint/eslint-plugin');

module.exports = [
  { ignores: ['dist/', 'dist-test/', 'node_modules/', 'coverage/', 'uploads/'] },
  ...tsPlugin.configs['flat/recommended'],
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'off',
      'no-console': 'warn',
    },
  },
  {
    // Plain CommonJS files (this config, setup scripts)
    files: ['**/*.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // CLI scripts print to the console on purpose
    files: ['scripts/**', 'src/scripts/**', 'prisma/seed.ts'],
    rules: { 'no-console': 'off' },
  },
];
