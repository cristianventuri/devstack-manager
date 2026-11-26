import { execFile, spawn } from 'child_process';
import { EventEmitter } from 'events';
import fs from 'fs';
import { listContainers } from '../src/docker.js';

const WATCHED_EVENTS = ['create', 'start', 'restart', 'die', 'stop', 'kill', 'destroy', 'pause', 'unpause', 'rename', 'health_status'];

export function dockerExec(args, { timeout = 120000 } = {}) {
    return new Promise((resolve) => {
        execFile('docker', args, { timeout, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
            const output = `${stdout}${stderr}`.trim();
            resolve({ ok: !err, output: output || (err ? err.message : '') });
        });
    });
}

/** Base args of `docker compose` for a container created by compose, or null when its files are gone. */
export function composeArgs(compose) {
    if (!compose?.configFiles?.length || !compose.configFiles.every(f => fs.existsSync(f))) return null;
    const args = ['compose', '-p', compose.project];
    if (compose.workingDir) args.push('--project-directory', compose.workingDir);
    for (const file of compose.configFiles) args.push('-f', file);
    return args;
}

/**
 * Keeps the container list fresh by listening to `docker events` (instant updates)
 * with a slow safety poll in case the event stream dies.
 */
export class DockerWatcher extends EventEmitter {
    constructor() {
        super();
        this.state = { ok: true, error: null, loaded: false, containers: [] };
        this._stopped = false;
    }

    start() {
        this.refresh();
        this._watchEvents();
        this._safetyTimer = setInterval(() => this.refresh(), 30000);
    }

    stop() {
        this._stopped = true;
        clearInterval(this._safetyTimer);
        clearTimeout(this._debounce);
        this._events?.kill();
    }

    async refresh() {
        if (this._refreshPromise) {
            this._again = true;
            return this._refreshPromise;
        }

        this._refreshPromise = (async () => {
            do {
                this._again = false;
                const result = await listContainers();
                const next = {
                    ok: result.ok,
                    error: result.ok ? null : result.error,
                    loaded: true,
                    containers: result.ok ? result.containers : [],
                };
                if (JSON.stringify(next) !== JSON.stringify(this.state)) {
                    this.state = next;
                    this.emit('changed', next);
                }
            } while (this._again);
        })();
        try {
            await this._refreshPromise;
        } finally {
            this._refreshPromise = null;
        }
    }

    find(name) {
        return this.state.containers.find(c => c.name === name) || null;
    }

    /** Container of a stack item; compose items match by service so a recreated container is still found. */
    findForItem(item) {
        if (item.compose) {
            const byService = this.state.containers.find(c =>
                c.compose?.project === item.compose.project && c.compose?.service === item.compose.service);
            if (byService) return byService;
        }
        return this.find(item.name);
    }

    _watchEvents() {
        const args = ['events', '--format', '{{json .}}', '--filter', 'type=container'];
        for (const event of WATCHED_EVENTS) args.push('--filter', `event=${event}`);
        const proc = spawn('docker', args, { stdio: ['ignore', 'pipe', 'ignore'] });
        proc.stdout.on('data', () => {
            clearTimeout(this._debounce);
            this._debounce = setTimeout(() => this.refresh(), 300);
        });
        proc.on('error', () => {}); // docker ausente: o poll de segurança mostra o erro
        proc.on('close', () => {
            if (this._events === proc) this._events = null;
            if (!this._stopped) setTimeout(() => this._watchEvents(), 5000);
        });
        this._events = proc;
    }
}
