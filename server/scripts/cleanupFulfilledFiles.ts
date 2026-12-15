import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const hoursArg = Number(process.argv[2] ?? process.env.KOPIQO_CLEANUP_HOURS ?? 24);
const olderThanHours = Number.isFinite(hoursArg) && hoursArg >= 0 ? hoursArg : 24;

// Run against compiled dist-server or tsx via server/db
import { cleanupFulfilledOrderFilesInDb, getPersistenceInfo } from '../../server/db.js';

const info = getPersistenceInfo();
const result = await cleanupFulfilledOrderFilesInDb({
  olderThanHours,
  includeRejected: true,
});

console.log(
  `[Kopiqo Cleanup] Mode: ${info.mode} | Retention >= ${olderThanHours}h | Cleaned Orders: ${result.cleanedOrders} | Deleted Files: ${result.deletedFiles} | Freed Bytes: ${result.freedBytes}`
);
