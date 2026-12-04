const { createDefaultPreset } = require("ts-jest");
const tsJestTransformCfg = createDefaultPreset().transform;

// Fuseau fixe : la détection « heures inhabituelles » (lib/ai-mock.ts) et le
// formatage des dates dépendent de l'heure locale → tests déterministes.
process.env.TZ = "UTC";

/** @type {import("jest").Config} **/
module.exports = {
  testEnvironment: "node",
  transform: {
    ...tsJestTransformCfg,
  },
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
  },
  setupFiles: ["<rootDir>/tests/setup-env.ts"],
  // Les tests Playwright (e2e/) tournent avec `npm run test:e2e`, pas Jest
  testPathIgnorePatterns: ["/node_modules/", "/.next/", "<rootDir>/e2e/"],
  collectCoverageFrom: [
    "lib/**/*.ts",
    "app/api/**/route.ts",
    "middleware.ts",
    "!lib/**/*.test.ts",
    "!lib/prisma.ts", // singleton d'instanciation, sans logique
  ],
  coverageReporters: ["text-summary", "text", "lcov", "json-summary"],
  // Seuils globaux : un recul de couverture fait échouer `npm test -- --coverage`
  coverageThreshold: {
    global: {
      statements: 80,
      branches: 70,
      functions: 80,
      lines: 80,
    },
  },
};
