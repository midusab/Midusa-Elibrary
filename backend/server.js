// Compatibility entry point for hosts configured to run `node server.js` instead of `npm start`
require('tsx/cjs');
const serverModule = require('./server.ts');

if (require.main === module && typeof serverModule.startServer === 'function') {
  serverModule.startServer();
}

module.exports = serverModule.default || serverModule;
