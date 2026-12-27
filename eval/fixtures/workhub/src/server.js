const config = require('./config');
const { createApp, createInternalApp } = require('./app');
require('./subscribers');

createApp().listen(config.port, () => console.log(`api listening on ${config.port}`));
createInternalApp().listen(config.internalPort, '127.0.0.1');
