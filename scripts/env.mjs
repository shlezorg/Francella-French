// Tiny .env reader (no dependency). Values already in process.env win.
import { existsSync, readFileSync } from 'node:fs';

export function loadEnv(file = '.env') {
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
      if (!(m[1] in process.env)) process.env[m[1]] = value;
    }
  }
  return process.env;
}
