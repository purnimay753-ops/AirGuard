// Vercel serverless entry point. All /api/* requests are rewritten here (see vercel.json)
// and handled by the same Express app used in development. The backend is compiled by
// `npm run build` in backend/ before Vercel bundles this function.
const { createApp } = require('../backend/dist/app');

module.exports = createApp();
