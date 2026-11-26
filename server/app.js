import crypto from 'crypto';
import { execFile } from 'child_process';
import { EventEmitter } from 'events';
import fsSync from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { LOCALES, setLocale, t } from '../src/i18n.js';
import { buildScriptCommand, NODE_VERSION, nodeSetupScript, shellQuote } from '../src/shell.js';
import { killPortCommand } from '../src/ports.js';
import { browseDirectory, ConfigStore } from './config.js';
import { DockerWatcher, dockerExec } from './docker-watch.js';
import './messages.js';
import { loadProjects } from './projects.js';
import { setTerminalTheme } from './responder.js';
import { SessionManager } from './sessions.js';
import { StackRunner } from './stack-runner.js';
import { StackStore, stackNodeVersion, ValidationError } from './stacks.js';

export class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const SOURCE_DIRS = ['../server', '../src'].map(dir => path.join(path.dirname(fileURLToPath(import.meta.url)), dir));

const dockerGlobalCommand = (action) => ({
    'start-all': `ids=$(docker ps -aq --filter status=exited --filter status=created); if [ -z "$ids" ]; then echo ${shellQuote(t('srv.docker.noneStopped'))}; else docker start $ids >/dev/null && echo ${shellQuote(t('srv.docker.started'))}; fi`,
    'stop-all': `ids=$(docker ps -q); if [ -z "$ids" ]; then echo ${shellQuote(t('srv.docker.noneRunning'))}; else docker stop $ids >/dev/null && echo ${shellQuote(t('srv.docker.stopped'))}; fi`,
    'prune': 'docker container prune -f',
})[action];

/**
 * Application state shared by the HTTP API and the WebSocket hub.
 * Emits 'broadcast' with messages that every connected browser should receive.
 */
export class App extends EventEmitter {
    constructor({ rootDir }) {
        super();
        this.rootDir = rootDir;
        this.startedAt = Date.now();
        this.projects = [];
        this.config = new ConfigStore(rootDir);
        this.sessions = new SessionManager();
        this.docker = new DockerWatcher();
        this.stacks = new StackStore();
        this.runner = new StackRunner(this);
    }

    async init() {
        await Promise.all([this.stacks.load(), this.config.load()]);
        setTerminalTheme(this.config.get().theme);
        await this.refreshProjects();

        this.sessions.on('changed', () => {
            this.broadcast({ type: 'sessions', sessions: this.sessions.list() });
            this.stacksChanged();
        });
        this.sessions.on('exit', (session) => {
            const { action, project } = session.meta;
            if (action === 'pull' || action === 'install') {
                this.refreshProjects();
                const ok = session.exitCode === 0;
                this.toast(ok ? 'success' : 'error', t(`srv.toast.${action}${ok ? 'Done' : 'Failed'}`, { project }));
            }
        });
        this.docker.on('changed', (docker) => {
            this.broadcast({ type: 'docker', docker });
            this.stacksChanged();
        });
        this.docker.start();
        // Pega mudanças feitas fora daqui (checkout de branch, npm install no terminal do VS Code...).
        this._projectsTimer = setInterval(() => this.refreshProjects(), 20000);
    }

    async shutdown() {
        clearInterval(this._projectsTimer);
        this.docker.stop();
        await this.sessions.stopAll();
    }

    broadcast(message) {
        this.emit('broadcast', message);
    }

    toast(level, message) {
        this.broadcast({ type: 'toast', level, message });
    }

    /** O código do servidor mudou depois que ele subiu (git pull, atualização): precisa reiniciar o devstack. */
    isOutdated() {
        return SOURCE_DIRS.some(dir => fsSync.readdirSync(dir)
            .filter(f => f.endsWith('.js'))
            .some(f => fsSync.statSync(path.join(dir, f)).mtimeMs > this.startedAt));
    }

    snapshot() {
        return {
            server: { startedAt: this.startedAt, outdated: this.isOutdated() },
            rootDir: this.baseDir(),
            config: this.config.get(),
            projects: this.projects,
            sessions: this.sessions.list(),
            docker: this.docker.state,
            stacks: this.stacksWithStatus(),
        };
    }

    // ─── Projetos ─────────────────────────────────────────────────────────────

    async refreshProjects() {
        // Um refresh lento (config antiga) não pode sobrescrever o resultado de um mais novo.
        const seq = (this._refreshSeq = (this._refreshSeq ?? 0) + 1);
        const projects = await loadProjects(this.config.get());
        if (seq !== this._refreshSeq) return this.projects;
        if (JSON.stringify(projects) === JSON.stringify(this.projects)) return this.projects;
        this.projects = projects;
        this.broadcast({ type: 'projects', projects });
        return projects;
    }

    /** Pasta usada por terminais livres e comandos sem projeto: a primeira pasta monitorada. */
    baseDir() {
        return this.config.get().roots[0] ?? os.homedir();
    }

    /** Idioma e tema escolhidos na interface: avisos e logs saem no mesmo idioma e os programas sabem o tema. */
    async setClientPrefs({ locale, theme }) {
        if (LOCALES.includes(locale)) setLocale(locale);
        if (theme === 'light' || theme === 'dark') setTerminalTheme(theme);
        const current = this.config.get();
        const patch = {};
        if (LOCALES.includes(locale) && locale !== current.locale) patch.locale = locale;
        if ((theme === 'light' || theme === 'dark') && theme !== current.theme) patch.theme = theme;
        if (Object.keys(patch).length) await this.config.update(patch);
    }

    async updateConfig(patch) {
        try {
            const config = await this.config.update(patch);
            this.broadcast({ type: 'config', config });
            await this.refreshProjects();
            return config;
        } catch (err) {
            if (err instanceof ValidationError) throw new HttpError(422, err.message);
            throw err;
        }
    }

    async browse(dir) {
        try {
            return await browseDirectory(dir || this.baseDir());
        } catch (err) {
            if (err instanceof ValidationError) throw new HttpError(422, err.message);
            throw err;
        }
    }

    project(name) {
        const proj = this.projects.find(p => p.name === name);
        if (!proj) throw new HttpError(404, t('srv.err.projectNotFound', { name }));
        return proj;
    }

    /** `nodeVersion`: versão definida na stack, usada quando o projeto não tem .nvmrc/.node-version. */
    runScript(name, script, { nodeVersion = null } = {}) {
        const proj = this.project(name);
        if (!Object.hasOwn(proj.scripts, script)) throw new HttpError(404, t('srv.err.scriptNotFound', { script, name }));
        const session = this.sessions.run({
            id: `script:${name}:${script}`,
            kind: 'script',
            title: `${name} › ${script}`,
            cwd: proj.path,
            command: buildScriptCommand(proj, script, proj.packageManager, nodeVersion),
            meta: { project: name, script },
        });
        return { sessionId: session.id };
    }

    async stopScript(name, script) {
        await this.sessions.stop(`script:${name}:${script}`);
        return { ok: true };
    }

    projectAction(name, action, { nodeVersion = null } = {}) {
        const proj = this.project(name);
        const run = (label, command) => {
            const session = this.sessions.run({
                id: `${action}:${name}`,
                kind: 'action',
                title: `${name} · ${label}`,
                cwd: proj.path,
                command,
                meta: { project: name, action },
            });
            return { sessionId: session.id };
        };

        switch (action) {
            case 'pull':
                return run('git pull', `cd ${shellQuote(proj.path)} || exit 1
echo "Branch: $(git rev-parse --abbrev-ref HEAD)"
git pull`);
            case 'install':
                return run(`${proj.packageManager} install`, `${nodeSetupScript(proj, nodeVersion)}
echo "Node $(node -v)"
${proj.packageManager} install`);
            case 'kill-port':
                if (!proj.port) throw new HttpError(422, t('srv.err.portUnknown', { name }));
                return run(t('srv.title.killPort', { port: proj.port }), killPortCommand(proj.port));
            case 'shell':
                return this.openShell(name);
            default:
                throw new HttpError(404, t('srv.err.unknownAction', { action }));
        }
    }

    openShell(projectName = null) {
        const proj = projectName ? this.project(projectName) : null;
        const session = this.sessions.run({
            id: `shell:${crypto.randomUUID().slice(0, 8)}`,
            kind: 'shell',
            title: `Shell · ${proj ? proj.name : path.basename(this.baseDir())}`,
            cwd: proj ? proj.path : this.baseDir(),
            shell: true,
            hangup: true,
            meta: { project: proj?.name || null },
        });
        return { sessionId: session.id };
    }

    async createNvmrc(name, version) {
        const proj = this.project(name);
        const value = String(version || '').trim();
        if (!NODE_VERSION.test(value)) throw new HttpError(422, t('srv.err.invalidNodeVersion'));
        try {
            await fs.writeFile(path.join(proj.path, '.nvmrc'), `${value}\n`, { flag: 'wx' });
        } catch (err) {
            if (err.code === 'EEXIST') throw new HttpError(409, t('srv.err.nvmrcExists', { name }));
            throw err;
        }
        await this.refreshProjects();
        this.toast('success', t('srv.toast.nvmrcCreated', { name, version: value }));
        return { ok: true };
    }

    // ─── Sessões ──────────────────────────────────────────────────────────────

    session(id) {
        const session = this.sessions.get(id);
        if (!session) throw new HttpError(404, t('srv.err.sessionNotFound'));
        return session;
    }

    async stopSession(id) {
        this.session(id);
        await this.sessions.stop(id);
        return { ok: true };
    }

    async restartSession(id) {
        const session = this.session(id);
        if (session.kind === 'stack') throw new HttpError(422, t('srv.err.restartStackLog'));
        await this.sessions.restart(id);
        return { sessionId: id };
    }

    async closeSession(id) {
        await this.sessions.close(id);
        return { ok: true };
    }

    // ─── Docker ───────────────────────────────────────────────────────────────

    async dockerAction(name, action) {
        const container = this.docker.find(name);
        if (!container) throw new HttpError(404, t('srv.err.containerNotFound', { name }));
        const q = shellQuote(name);

        const sessionFor = (suffix, title, command, hangup = false) => {
            const session = this.sessions.run({
                id: `docker-${suffix}:${name}`,
                kind: 'docker',
                title: `${name} · ${title}`,
                command,
                hangup,
                meta: { container: name },
            });
            return { sessionId: session.id };
        };

        switch (action) {
            case 'logs':
                return sessionFor('logs', 'logs', `docker logs -f --tail 500 ${q}`);
            case 'shell':
                return sessionFor('shell', 'shell', `docker exec -it ${q} sh -c 'command -v bash >/dev/null 2>&1 && exec bash || exec sh'`, true);
            case 'start':
            case 'stop':
            case 'restart':
            case 'remove': {
                const result = await dockerExec(action === 'remove' ? ['rm', '-f', name] : [action, name]);
                if (!result.ok) throw new HttpError(500, result.output || t('srv.err.dockerFailed', { action }));
                await this.docker.refresh();
                return { ok: true, docker: this.docker.state };
            }
            default:
                throw new HttpError(404, t('srv.err.unknownAction', { action }));
        }
    }

    dockerGlobal(action) {
        const command = dockerGlobalCommand(action);
        if (!command) throw new HttpError(404, t('srv.err.unknownAction', { action }));
        return new Promise((resolve, reject) => {
            execFile('bash', ['-c', command], { timeout: 180000 }, (err, stdout, stderr) => {
                if (err) {
                    this.docker.refresh();
                    reject(new HttpError(500, (stderr || err.message).trim()));
                    return;
                }
                this.docker.refresh().then(() => resolve({
                    ok: true,
                    message: stdout.trim().split('\n').pop(),
                    docker: this.docker.state,
                }), reject);
            });
        });
    }

    // ─── Stacks ───────────────────────────────────────────────────────────────

    stacksWithStatus() {
        return this.stacks.list().map(stack => ({ ...stack, status: this.runner.status(stack) }));
    }

    stacksChanged() {
        if (this._stacksTimer) return;
        this._stacksTimer = setTimeout(() => {
            this._stacksTimer = null;
            this.broadcast({ type: 'stacks', stacks: this.stacksWithStatus() });
        }, 60);
    }

    stack(id) {
        const stack = this.stacks.get(id);
        if (!stack) throw new HttpError(404, t('srv.err.stackNotFound'));
        return stack;
    }

    async _mutateStacks(fn) {
        try {
            const result = await fn();
            this.stacksChanged();
            return result;
        } catch (err) {
            if (err instanceof ValidationError) throw new HttpError(422, err.message);
            throw err;
        }
    }

    createStack(data) {
        return this._mutateStacks(() => this.stacks.create(data));
    }

    updateStack(id, patch) {
        this.stack(id);
        return this._mutateStacks(() => this.stacks.update(id, patch));
    }

    async deleteStack(id) {
        this.stack(id);
        if (this.runner.busy(id)) throw new HttpError(409, t('srv.err.stackBusy'));
        await this._mutateStacks(() => this.stacks.remove(id));
        this.runner.forget(id);
        await this.sessions.close(`stack:${id}`);
        return { ok: true };
    }

    reorderStacks(ids) {
        return this._mutateStacks(() => this.stacks.reorder(ids));
    }

    importStacks(stacks) {
        return this._mutateStacks(() => this.stacks.import(stacks));
    }

    runCommand(stack, item) {
        const proj = item.project ? this.project(item.project) : null;
        const setup = proj ? nodeSetupScript(proj, stackNodeVersion(stack, proj.name)) : `cd ${shellQuote(this.baseDir())} || exit 1`;
        return this.sessions.run({
            id: `cmd:${stack.id}:${item.id}`,
            kind: 'command',
            title: `${stack.name} · ${item.label}`,
            cwd: proj ? proj.path : this.baseDir(),
            command: `${setup}\n${item.command}`,
            meta: { stackId: stack.id, project: proj?.name || null, command: item.command },
        });
    }

    restartStackItem(id, itemId) {
        this.stack(id);
        return this.runner.restartItem(id, itemId);
    }

    stackAction(id, action, { force = false } = {}) {
        const stack = this.stack(id);
        const fail = (err) => {
            if (err.status) throw new HttpError(err.status, err.message);
            throw err;
        };
        switch (action) {
            case 'start':
                try { this.runner.start(id); } catch (err) { fail(err); }
                return { ok: true };
            case 'stop':
                this.runner.stop(id, { force: force === true }).catch(err => this.toast('error', err.message));
                return { ok: true };
            case 'restart':
                this.runner.restart(id).catch(err => this.toast('error', err.message));
                return { ok: true };
            case 'pull':
            case 'install': {
                const names = [...new Set(stack.items.map(i => (i.type === 'container' ? null : i.project)).filter(Boolean))];
                if (!names.length) throw new HttpError(422, t('srv.err.stackNoProjects'));
                const started = [];
                for (const name of names) {
                    try {
                        this.projectAction(name, action, { nodeVersion: stackNodeVersion(stack, name) });
                        started.push(name);
                    } catch (err) {
                        this.toast('error', err.message);
                    }
                }
                return { ok: true, projects: started };
            }
            default:
                throw new HttpError(404, t('srv.err.unknownAction', { action }));
        }
    }
}
