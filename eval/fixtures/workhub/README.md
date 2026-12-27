# workhub-api

Backend for WorkHub: projects, documents and client invoicing for agencies.

    npm install
    npm run migrate
    npm start          # HTTP API
    npm run worker     # exports, webhook deliveries, cleanup

Every workspace request carries `X-Workspace-Id`. Automation uses API keys (`Authorization: Key ...`).
