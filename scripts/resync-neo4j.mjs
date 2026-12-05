import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const parsed = {};
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    parsed[trimmed.slice(0, eq).trim()] = val;
  }
  return parsed;
}

const localEnv = loadEnvFile(resolve(process.cwd(), '.env.local'));
const baseUrl = (process.env.PULSO_URL || localEnv.PULSO_URL || 'http://localhost:3000').replace(/\/$/, '');
const secret =
  process.env.WEBHOOK_SECRET ||
  process.env.CRON_SECRET ||
  localEnv.WEBHOOK_SECRET ||
  localEnv.CRON_SECRET;

if (!secret) {
  console.error('Missing WEBHOOK_SECRET or CRON_SECRET in environment / .env.local');
  process.exit(1);
}

const [modeArg = 'full', targetArg] = process.argv.slice(2);
const payload = targetArg ? { mode: modeArg, target: targetArg } : { mode: modeArg };

console.log(`Triggering ${baseUrl}/api/sync with mode="${modeArg}"${targetArg ? ` target="${targetArg}"` : ''}...`);

const response = await fetch(`${baseUrl}/api/sync`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${secret}`,
  },
  body: JSON.stringify(payload),
});

const result = await response.json().catch(() => ({}));
console.log(`HTTP ${response.status}:`, JSON.stringify(result, null, 2));

if (!response.ok || !result.ok) {
  process.exit(1);
}
