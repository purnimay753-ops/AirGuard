// Creates .env from .env.example with fresh random secrets (safe to share the project without secrets).
//   node scripts/create-env.mjs
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) {
  console.log('.env already exists; nothing changed. Delete it first if you want a new one.');
  process.exit(0);
}
const secret = (bytes) => randomBytes(bytes).toString('base64url');
const dbPassword = secret(18);
const env = readFileSync('.env.example', 'utf8')
  .replaceAll('change_me_local_dev_only', dbPassword)
  .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret(48)}`)
  .replace(/^ML_SERVICE_TOKEN=.*$/m, `ML_SERVICE_TOKEN=${secret(32)}`)
  .replace(/^CRON_SECRET=.*$/m, `CRON_SECRET=${secret(32)}`);
writeFileSync('.env', env);
console.log('Created .env with random secrets. Database user "airguard", password stored in .env.');
