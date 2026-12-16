#!/usr/bin/env node

const { spawnSync } = require('node:child_process');
const path = require('node:path');

// Cypress fails to boot when this env var is inherited by Electron.
const nextEnv = { ...process.env };
delete nextEnv.ELECTRON_RUN_AS_NODE;

const cypressPkg = require.resolve('cypress/package.json');
const cypressBin = path.join(path.dirname(cypressPkg), 'bin', 'cypress');
const args = [cypressBin, ...process.argv.slice(2)];

const result = spawnSync(process.execPath, args, {
  stdio: 'inherit',
  env: nextEnv,
});

if (result.error) {
  // eslint-disable-next-line no-console
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
