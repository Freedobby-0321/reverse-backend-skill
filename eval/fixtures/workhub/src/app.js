const express = require('express');
const authenticate = require('./middleware/authenticate');
const context = require('./middleware/context');
const errorHandler = require('./middleware/errorHandler');
const requestId = require('./middleware/requestId');
const billingEvents = require('./modules/billing/events');
const internal = require('./modules/internal/routes');
const routes = require('./routes');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(requestId);
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/v1/billing/events', express.raw({ type: '*/*', limit: '256kb' }), billingEvents);
  app.use(express.json({ limit: '1mb' }));
  app.use(authenticate);
  app.use(context);
  app.use('/api/v1', routes);
  app.use((req, res) => res.status(404).json({ error: 'not_found' }));
  app.use(errorHandler);
  return app;
}

function createInternalApp() {
  const app = express();
  app.use(express.json());
  app.use('/internal', internal);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp, createInternalApp };
