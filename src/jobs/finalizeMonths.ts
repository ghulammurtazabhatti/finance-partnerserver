// Every hour, so the 1st of the month comes on time in every user's time zone.
// Finished months are read from the cache, so most runs do very little.
import cron from 'node-cron';

import { finalizeAll } from '../services/savingsService';
import { logger } from '../utils/logger';

export function startFinalizeMonthsJob() {
  cron.schedule('5 * * * *', () => {
    finalizeAll().catch((error: Error) => logger.warn({ err: error.message }, 'month summaries not built'));
  });
}
