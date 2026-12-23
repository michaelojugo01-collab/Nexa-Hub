/**
 * Test-only code that never goes into a release build against the real API (audit S-08): the
 * pretend servers, their people and passwords, the sample files, Dev settings and the pretend
 * checkout. Mock builds (EXPO_PUBLIC_USE_MOCKS=true) and development keep everything.
 * `scripts/check-release-bundle.mjs` builds the release bundle and fails if any of it is found.
 */
const STUBS = [
  [/^@nexa\/mocks$/, require.resolve('./src/mocks/release/mocks.ts')],
  [/^@\/mocks\/content-files$/, require.resolve('./src/mocks/release/content-files.ts')],
  [/^@\/lib\/api\/module-modes$/, require.resolve('./src/mocks/release/module-modes.ts')],
  [/^@\/features\/dev\//, require.resolve('./src/mocks/release/screens.ts')],
  [
    /^@\/features\/checkout\/MockCheckoutScreen$/,
    require.resolve('./src/mocks/release/screens.ts'),
  ],
];

/** The stub's path for a module name, or null to resolve it as usual. */
function releaseStub(moduleName, { dev, useMocks }) {
  if (dev || useMocks) return null;
  const hit = STUBS.find(([name]) => name.test(moduleName));
  return hit ? hit[1] : null;
}

module.exports = { releaseStub };
