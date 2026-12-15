/**
 * Strips `GIT_*` from every test: an inherited `GIT_DIR` overrides `spawnSync`'s `cwd`, so a
 * test's git would act on the real repository.
 */
for (const name of Object.keys(process.env)) {
  if (name.startsWith('GIT_')) delete process.env[name];
}
