import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { t } from '../src/i18n.js';
import './messages.js';

export const APP_ID = 'devstack-manager';
export const ROOT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WEB_DIR = path.join(ROOT_DIR, 'web');
const WEB_SOURCES = ['src', 'index.html', 'package.json', 'vite.config.ts', 'tsconfig.json'].map(f => path.join(WEB_DIR, f));

export const port = Number(process.env.DEVSTACK_PORT) || 4747;
export const host = process.env.DEVSTACK_HOST || 'devstack.localhost';
export const devPort = process.env.DEVSTACK_DEV === '1' ? 5173 : null;
export const serverUrl = urlFor(host, port);
// Checagens internas pelo IP: o Node depende do resolvedor do sistema, que nem sempre conhece *.localhost.
const localUrl = urlFor('127.0.0.1', port);

/** Origem http do host:porta; a porta 80 some da URL, como o navegador faz. */
export function urlFor(hostname, portNumber) {
    return new URL(`http://${hostname}:${portNumber}`).origin;
}

export function openBrowser(url) {
    if (process.env.DEVSTACK_NO_OPEN === '1') return;
    try {
        spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    } catch {}
}

const mtime = (file) => {
    try {
        return fs.statSync(file).mtimeMs;
    } catch {
        return 0;
    }
};

/** Maior mtime entre os arquivos (pastas são percorridas recursivamente). */
function newestMtime(files) {
    let newest = 0;
    for (const file of files) {
        const entries = fs.existsSync(file) && fs.statSync(file).isDirectory()
            ? fs.readdirSync(file, { recursive: true }).map(f => path.join(file, f))
            : [file];
        for (const entry of entries) newest = Math.max(newest, mtime(entry));
    }
    return newest;
}

function npm(dir, args) {
    return spawnSync('npm', args, { cwd: dir, stdio: 'inherit' }).status === 0;
}

function fail(key, params) {
    console.error(t(key, params));
    process.exit(1);
}

/**
 * `npm install` quando falta alguma dependência ou o package.json/lockfile mudou depois da
 * última instalação (o npm grava node_modules/.package-lock.json a cada install).
 */
function ensureInstalled(dir) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf-8'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    const installedAt = mtime(path.join(dir, 'node_modules', '.package-lock.json'));
    const missing = deps.some(dep => !fs.existsSync(path.join(dir, 'node_modules', dep, 'package.json')));
    const changed = Math.max(mtime(path.join(dir, 'package.json')), mtime(path.join(dir, 'package-lock.json'))) > installedAt;
    if (!missing && !changed) return;
    console.log(t('srv.cli.installing', { dir }));
    if (!npm(dir, ['install', '--no-audit', '--no-fund'])) fail('srv.cli.installFailed', { dir });
}

// O node-pty é compilado para uma versão do Node: trocar de versão (nvm) exige recompilar.
function ensureNativeModules() {
    const loads = () => spawnSync(process.execPath, ['-e', "require('node-pty')"], { cwd: ROOT_DIR, stdio: 'ignore' }).status === 0;
    if (loads()) return;
    console.log(t('srv.cli.rebuildingNative', { version: process.version }));
    if (!npm(ROOT_DIR, ['rebuild', 'node-pty']) || !loads()) fail('srv.cli.installFailed', { dir: ROOT_DIR });
}

// Primeira execução ou código da interface alterado (git pull): compila antes de subir.
function ensureFrontendBuilt() {
    if (devPort) return;
    ensureInstalled(WEB_DIR);
    if (mtime(path.join(WEB_DIR, 'dist', 'index.html')) >= newestMtime(WEB_SOURCES)) return;
    console.log(t('srv.cli.building'));
    if (!npm(WEB_DIR, ['run', 'build'])) fail('srv.cli.buildFailed');
}

/** Deixa tudo pronto para o servidor subir: dependências, módulo nativo e interface compilada. */
export function prepare() {
    ensureInstalled(ROOT_DIR);
    ensureNativeModules();
    ensureFrontendBuilt();
}

// Servidores iniciados antes do /api/health informar o PID: descobre pelo processo que escuta a porta.
function listeningPid() {
    const lsof = spawnSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf-8' });
    const fromLsof = parseInt(lsof.stdout, 10);
    if (fromLsof) return fromLsof;
    const ss = spawnSync('ss', ['-ltnpH', `sport = :${port}`], { encoding: 'utf-8' });
    return parseInt(ss.stdout?.match(/pid=(\d+)/)?.[1], 10) || null;
}

/** Dados do servidor que responde na porta ({ app, pid }), ou null se não for o DevStack Manager. */
export async function runningServer(url = localUrl) {
    try {
        const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1500) });
        const health = await res.json();
        if (health.app !== APP_ID) return null;
        return { ...health, pid: health.pid ?? listeningPid() };
    } catch {
        return null;
    }
}

export async function alreadyRunning(url = localUrl) {
    return Boolean(await runningServer(url));
}

/** Manda SIGTERM (o servidor encerra os processos que iniciou) e espera a porta liberar. */
export async function stopRunningServer(timeoutMs = 20_000) {
    const health = await runningServer();
    if (!health?.pid) return false;
    try {
        process.kill(health.pid, 'SIGTERM');
    } catch {
        return false;
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (!(await alreadyRunning())) return true;
        await new Promise(resolve => setTimeout(resolve, 300));
    }
    return false;
}
