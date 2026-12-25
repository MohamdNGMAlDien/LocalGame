import { defineConfig } from 'vite';

// Short id of the commit being built (GitHub sets GITHUB_SHA); shown on the start screen so you can tell which version you are running.
const build = (process.env.GITHUB_SHA || 'dev').slice(0, 7);

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(build) },
  base: './', // relative paths: the built game works from any address
  server: { host: true, port: 5173 },
  build: { target: 'es2020' },
});
