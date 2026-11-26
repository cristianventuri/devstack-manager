#!/usr/bin/env node

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline/promises';
import { ROOT_DIR, alreadyRunning, openBrowser, prepare, runningServer, serverUrl, stopRunningServer } from './server/launcher.js';
import { APP_NAME } from './server/messages.js';
import { t } from './src/i18n.js';
import { LOG_DIR } from './src/paths.js';

const LOG_FILE = path.join(LOG_DIR, 'devstack.log');
const START_TIMEOUT_MS = 30_000;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function printLogTail(lines = 20) {
    try {
        console.error(fs.readFileSync(LOG_FILE, 'utf-8').trimEnd().split('\n').slice(-lines).join('\n'));
    } catch {}
}

/** Pergunta se o servidor que já está no ar continua rodando ou é parado. Sem terminal interativo, continua. */
async function askKeepRunning(pid) {
    if (!process.stdin.isTTY) return true;
    console.log(t('srv.cli.runningPrompt', { app: APP_NAME, url: serverUrl, pid: pid ?? '?' }));
    console.log(`  1) ${t('srv.cli.choiceContinue')}`);
    console.log(`  2) ${t('srv.cli.choiceStop')}`);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
        return (await rl.question(t('srv.cli.choose'))).trim() !== '2';
    } finally {
        rl.close();
    }
}

async function main() {
    const running = await runningServer();
    if (running) {
        if (await askKeepRunning(running.pid)) {
            console.log(t('srv.cli.alreadyRunning', { app: APP_NAME, url: serverUrl }));
            openBrowser(serverUrl);
            return;
        }
        console.log(t('srv.cli.stopping'));
        if (!(await stopRunningServer())) {
            console.error(t('srv.cli.stopFailed', { pid: running.pid ?? '<PID>' }));
            process.exit(1);
        }
        console.log(t('srv.cli.stopped', { app: APP_NAME }));
        return;
    }

    // Instala e compila aqui, e não no processo de fundo, para o progresso aparecer no terminal.
    prepare();
    console.log(t('srv.cli.starting', { app: APP_NAME }));

    fs.mkdirSync(LOG_DIR, { recursive: true });
    const log = fs.openSync(LOG_FILE, 'w');
    // detached cria uma nova sessão: fechar o terminal não manda SIGHUP para o servidor.
    const child = spawn(process.execPath, [path.join(ROOT_DIR, 'web.js'), ...process.argv.slice(2)], {
        detached: true,
        stdio: ['ignore', log, log],
        env: { ...process.env, FORCE_COLOR: '0', DEVSTACK_PREPARED: '1' },
    });
    child.unref();

    let exited = false;
    child.on('exit', () => { exited = true; });

    const deadline = Date.now() + START_TIMEOUT_MS;
    while (!exited && Date.now() < deadline) {
        if (await alreadyRunning()) {
            console.log(t('srv.cli.background', { app: APP_NAME, url: serverUrl, pid: child.pid, log: LOG_FILE }));
            process.exit(0);
        }
        await sleep(300);
    }

    console.error(t('srv.cli.startFailed', { log: LOG_FILE }));
    printLogTail();
    process.exit(1);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
