// Read only the credentials for this deployment. Never merge a preview with production.
const keys = [
  'UNIVER_DRIVE_ENABLED', 'UNIVER_DRIVE_SERVER_SECRET',
  'UNIVER_DRIVE_SCRIPT_URL', 'UNIVER_ACCESS_CODE_HASH',
];

export function deploymentEnvironment(env) {
  const target = env.VERCEL_ENV;
  if (target === 'production' && (!env.VERCEL_TARGET_ENV || env.VERCEL_TARGET_ENV === 'production')) {
    return Object.fromEntries(keys.map(key => [key, env[key]]));
  }

  const disabled = {isolated: true, UNIVER_DRIVE_ENABLED: 'false'};
  if (target !== 'preview' && target !== 'development') return disabled;
  const test = {};
  for (const key of keys) {
    const value = env['TEST_' + key];
    if (!value || (key !== 'UNIVER_DRIVE_ENABLED' && value.trim() === env[key]?.trim())) return disabled;
    test[key] = value;
  }
  return test.UNIVER_DRIVE_ENABLED === 'true' ? test : disabled;
}
