import { readFileSync } from 'node:fs';
import { createServer } from './http.ts';
try { process.loadEnvFile('.env'); } catch { /* the host sets the variables */ }
const key = process.env.SIGN_SPEAK_API_KEY;
if (!key) { console.error('SIGN_SPEAK_API_KEY is not set'); process.exit(1); }
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const port = Number(process.env.PORT || 8787);
// Set HOST=127.0.0.1 behind a web proxy, so nothing reaches Rook around it.
createServer({ key, env: process.env, version }).listen(port, process.env.HOST || undefined, () => console.log(`Rook ${version} on http://localhost:${port}`));
