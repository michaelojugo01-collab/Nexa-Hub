import app from '../../app.json';

/**
 * Audit S-05: an over-the-air update may only reach builds with the same native code. The
 * `sdkVersion` policy let an update that needs a new native library reach older installs.
 */
it('S-05: updates are matched on the native code', () => {
  expect(app.expo.runtimeVersion).toEqual({ policy: 'fingerprint' });
});
