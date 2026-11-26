import { EventEmitter } from 'events';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import pty from 'node-pty';
import { t } from '../src/i18n.js';
import { ErrorDetector } from './error-detector.js';
import { TerminalResponder } from './responder.js';

const MAX_BUFFER = 1_500_000; // caracteres guardados por sessão para reexibir ao reconectar
const SHELL_RC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shell-rc.sh');

function childEnv() {
    const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' };
    // Variáveis do `npm run` que iniciou o servidor quebram o nvm nos processos filhos.
    for (const key of Object.keys(env)) {
        if (key.startsWith('npm_') || key === 'INIT_CWD') delete env[key];
    }
    return env;
}

function signalGroup(pid, signal) {
    try {
        process.kill(-pid, signal); // o pty é líder do próprio grupo: atinge npm, node e filhos
    } catch {
        try { process.kill(pid, signal); } catch {}
    }
}

class Session {
    constructor(spec) {
        this.cols = 120;
        this.rows = 30;
        this.reset(spec);
    }

    reset(spec) {
        this.spec = spec;
        this.id = spec.id;
        this.kind = spec.kind;
        this.title = spec.title;
        this.cwd = spec.cwd || os.homedir();
        this.meta = spec.meta || {};
        this.status = 'running';
        this.exitCode = null;
        this.startedAt = Date.now();
        this.endedAt = null;
        this.chunks = [];
        this.size = 0;
        this.detector = new ErrorDetector();
        this.pty = null;
        this.responder = null;
        this.stopping = null;
        this.stoppedByUser = false;
    }

    summary() {
        return {
            id: this.id,
            kind: this.kind,
            title: this.title,
            cwd: this.cwd,
            status: this.status,
            exitCode: this.exitCode,
            startedAt: this.startedAt,
            endedAt: this.endedAt,
            errorCount: this.detector.blocks.length,
            stoppedByUser: this.stoppedByUser,
            interactive: !this.spec.virtual,
            meta: this.meta,
        };
    }
}

/**
 * Terminal sessions backed by node-pty. Each session keeps its output so a
 * browser that reconnects (or opens the tab later) sees the full history.
 * Events: 'data' (id, chunk), 'errors' (id, blocks), 'exit' (session), 'closed' (id), 'changed'.
 */
export class SessionManager extends EventEmitter {
    constructor() {
        super();
        this.sessions = new Map();
        this._errorTimers = new Map();
        this._changeTimer = null;
    }

    get(id) {
        return this.sessions.get(id) || null;
    }

    isRunning(id) {
        return this.sessions.get(id)?.status === 'running';
    }

    running(predicate) {
        return [...this.sessions.values()].filter(s => s.status === 'running' && predicate(s));
    }

    list() {
        return [...this.sessions.values()].map(s => s.summary());
    }

    /**
     * Starts a session, reusing the tab of a finished one with the same id.
     * Virtual sessions (server-written logs) keep their history across runs.
     * spec: { id, kind, title, cwd, meta, command, hangup? } | { ..., shell: true } | { ..., virtual: true }
     */
    run(spec) {
        let session = this.sessions.get(spec.id);
        if (session?.status === 'running') return session;

        if (session && spec.virtual) {
            Object.assign(session, { status: 'running', exitCode: null, endedAt: null, title: spec.title });
            this._changed();
            return session;
        }
        if (session) session.reset(spec);
        else session = new Session(spec);
        this.sessions.set(spec.id, session);

        if (!spec.virtual) this._spawn(session);
        this.emit('replay', session.id);
        this._changed();
        return session;
    }

    _spawn(session) {
        const { spec } = session;
        const args = spec.shell ? ['--rcfile', SHELL_RC, '-i'] : ['-c', spec.command];
        try {
            session.pty = pty.spawn('bash', args, {
                name: 'xterm-256color',
                cols: session.cols,
                rows: session.rows,
                cwd: session.cwd,
                env: childEnv(),
            });
        } catch (err) {
            this.log(session.id, `\x1b[31m${t('srv.err.spawnFailed', { error: err.message })}\x1b[0m\n`);
            this._finish(session, 1);
            return;
        }
        const p = session.pty;
        session.responder = new TerminalResponder(session.cols, session.rows, (reply) => {
            if (session.pty === p) p.write(reply);
        });
        p.onData(data => this._append(session, data));
        p.onExit(({ exitCode }) => {
            if (session.pty === p) this._finish(session, exitCode);
        });
    }

    _finish(session, exitCode) {
        session.status = 'exited';
        session.exitCode = exitCode;
        session.endedAt = Date.now();
        session.pty = null;
        session.responder?.dispose();
        session.responder = null;
        this.emit('exit', session);
        this._changed();
    }

    _append(session, data) {
        session.responder?.write(data);
        session.chunks.push(data);
        session.size += data.length;
        while (session.size > MAX_BUFFER && session.chunks.length > 1) {
            session.size -= session.chunks.shift().length;
        }
        this.emit('data', session.id, data);
        if (session.detector.push(data)) this._scheduleErrors(session);
    }

    _scheduleErrors(session) {
        if (this._errorTimers.has(session.id)) return;
        this._errorTimers.set(session.id, setTimeout(() => {
            this._errorTimers.delete(session.id);
            this.emit('errors', session.id, session.detector.list());
            this._changed();
        }, 250));
    }

    _changed() {
        if (this._changeTimer) return;
        this._changeTimer = setTimeout(() => {
            this._changeTimer = null;
            this.emit('changed');
        }, 40);
    }

    /** Writes server-side text (stack progress, command output) into a session. */
    log(id, text) {
        const session = this.sessions.get(id);
        if (session) this._append(session, text.replace(/\r?\n/g, '\r\n'));
    }

    /** Marks a virtual session as finished. */
    end(id, exitCode = 0) {
        const session = this.sessions.get(id);
        if (session?.status === 'running' && !session.pty) this._finish(session, exitCode);
    }

    replay(id) {
        const session = this.sessions.get(id);
        return session ? { data: session.chunks.join(''), errors: session.detector.list() } : null;
    }

    input(id, data) {
        this.sessions.get(id)?.pty?.write(data);
    }

    resize(id, cols, rows) {
        const session = this.sessions.get(id);
        if (!session || !Number.isInteger(cols) || !Number.isInteger(rows)) return;
        session.cols = Math.max(20, Math.min(cols, 500));
        session.rows = Math.max(5, Math.min(rows, 200));
        try { session.pty?.resize(session.cols, session.rows); } catch {}
        session.responder?.resize(session.cols, session.rows);
    }

    clearErrors(id) {
        const session = this.sessions.get(id);
        if (!session) return;
        session.detector.clear();
        this.emit('errors', id, []);
        this._changed();
    }

    /** Ctrl+C first (lets npm/nest/angular shut down cleanly), then escalates to the whole process group. */
    stop(id) {
        const session = this.sessions.get(id);
        if (!session || session.status !== 'running') return Promise.resolve();
        session.stoppedByUser = true;
        if (!session.pty) {
            this.end(id, 130);
            return Promise.resolve();
        }
        if (session.stopping) return session.stopping;

        const { pid } = session.pty;
        session.stopping = new Promise(resolve => {
            const timers = [
                setTimeout(() => { signalGroup(pid, 'SIGTERM'); signalGroup(pid, 'SIGHUP'); }, 4000),
                setTimeout(() => signalGroup(pid, 'SIGKILL'), 8000),
            ];
            const onExit = (s) => {
                if (s !== session) return;
                this.off('exit', onExit);
                timers.forEach(clearTimeout);
                resolve();
            };
            this.on('exit', onExit);
            // Shell interativo ignora Ctrl+C; o SIGHUP fecha o shell e os jobs dele.
            if (session.spec.hangup) signalGroup(pid, 'SIGHUP');
            else session.pty.write('\x03');
        });
        return session.stopping;
    }

    async restart(id) {
        const session = this.sessions.get(id);
        if (!session) return null;
        await this.stop(id);
        return this.run(session.spec);
    }

    async close(id) {
        if (!this.sessions.has(id)) return;
        await this.stop(id);
        this.sessions.delete(id);
        this.emit('closed', id);
        this._changed();
    }

    /** Used on server shutdown: give processes a moment to exit, then kill what is left. */
    async stopAll(graceMs = 3000) {
        const running = [...this.sessions.values()].filter(s => s.pty);
        for (const s of running) s.pty.write('\x03');
        const deadline = Date.now() + graceMs;
        while (Date.now() < deadline && running.some(s => s.pty)) {
            await new Promise(r => setTimeout(r, 100));
        }
        for (const s of running) if (s.pty) signalGroup(s.pty.pid, 'SIGKILL');
    }
}
