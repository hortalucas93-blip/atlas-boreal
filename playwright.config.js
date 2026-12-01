const { defineConfig } = require('@playwright/test');

// Sobe o servidor sozinho antes dos testes e o encerra no fim.
module.exports = defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.js',
  timeout: 60000,
  use: { baseURL: 'http://127.0.0.1:3037', trace: 'retain-on-failure' },
  webServer: {
    command: 'node server.js',
    url: 'http://127.0.0.1:3037',
    reuseExistingServer: true,
    env: { ATLAS_PORT: '3037', ATLAS_BIND: '127.0.0.1' },
  },
});
