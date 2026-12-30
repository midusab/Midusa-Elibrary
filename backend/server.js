// Entry point for production hosts (Render, etc.)
// Prefers precompiled dist/server.js (zero tsx/esbuild RAM overhead); falls back to tsx/cjs if dist is absent.
const fs = require('fs');
const path = require('path');

const compiledServerPath = path.join(__dirname, 'dist', 'server.js');
let serverModule;

if (fs.existsSync(compiledServerPath)) {
  serverModule = require(compiledServerPath);
} else {
  require('tsx/cjs');
  serverModule = require('./server.ts');
}

if (require.main === module && typeof serverModule.startServer === 'function') {
  serverModule.startServer();
}

module.exports = serverModule.default || serverModule;
