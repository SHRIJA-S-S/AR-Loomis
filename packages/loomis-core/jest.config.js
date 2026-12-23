/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: { types: ['jest', 'node'] } }],
  },
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/**/__tests__/**',
    '!src/fixtures/**'
  ],
  coverageThreshold: {
    './src/geometry.ts': {
      lines: 90,
      statements: 90,
      functions: 90
    },
    './src/steps.ts': {
      lines: 90,
      statements: 90,
      functions: 90
    }
  }
};
