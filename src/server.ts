import { app } from './app';
import { connectDb } from './config/db';
import { env } from './config/env';
import { logger } from './utils/logger';

app.listen(env.PORT, () => {
  logger.info(`Server running on http://localhost:${env.PORT}`);
});

// The server starts even if MongoDB is down, so /api/health still works.
connectDb().catch((err) => {
  logger.warn({ err: err.message }, 'MongoDB not connected. Start MongoDB or check MONGODB_URI.');
});
