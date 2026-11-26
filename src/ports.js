import fs from 'fs';
import path from 'path';
import { t } from './i18n.js';
import './messages.js';
import { shellQuote } from './shell.js';

const CONFIG_FILES = ['vite', 'next', 'nuxt', 'vue', 'webpack'].flatMap(name => [`${name}.config.js`, `${name}.config.ts`]);

/**
 * Best-effort detection of the port a project listens on: .env files, then
 * package.json scripts, then common dev server config files.
 */
export function detectProjectPort(proj) {
    const envFiles = ['.env', '.env.local', '.env.development', '.env.production'];
    for (const file of envFiles) {
        const envPath = path.join(proj.path, file);
        if (fs.existsSync(envPath)) {
            try {
                const content = fs.readFileSync(envPath, 'utf-8');
                const match = content.match(/^PORT\s*=\s*(\d{2,5})\s*$/m);
                if (match) return parseInt(match[1], 10);
            } catch {}
        }
    }

    for (const script of Object.values(proj.scripts)) {
        const match = script.match(/(?:--port|-p)\s*=?\s*(\d{2,5})|PORT\s*=\s*(\d{2,5})/);
        if (match) return parseInt(match[1] || match[2], 10);
    }

    for (const file of CONFIG_FILES) {
        const configPath = path.join(proj.path, file);
        if (fs.existsSync(configPath)) {
            try {
                const content = fs.readFileSync(configPath, 'utf-8');
                const match = content.match(/port\s*:\s*(\d{2,5})/);
                if (match) return parseInt(match[1], 10);
            } catch {}
        }
    }

    return null;
}

export function killPortCommand(port) {
    return `echo ${shellQuote(t('ports.freeing', { port }))}
if command -v fuser >/dev/null 2>&1; then
  fuser -k ${port}/tcp 2>/dev/null
else
  lsof -ti :${port} | xargs -r kill -9 2>/dev/null
fi
status=$?
if [ $status -eq 0 ]; then
  echo ${shellQuote(t('ports.freed', { port }))}
else
  echo ${shellQuote(t('ports.notFreed', { port }))}
fi`;
}
