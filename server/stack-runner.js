import { spawn } from 'child_process';
import net from 'net';
import { composeArgs, dockerExec } from './docker-watch.js';
import { getLocale, t } from '../src/i18n.js';
import { stripAnsi } from './error-detector.js';
import { APP_NAME } from './messages.js';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const C = { dim: '\x1b[2m', green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m', bold: '\x1b[1m', reset: '\x1b[0m' };

class Cancelled extends Error {
    constructor() { super('cancelado'); }
}

function connects(host, port) {
    return new Promise((resolve) => {
        const socket = net.connect({ host, port });
        let settled = false;
        const done = (ok) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            socket.destroy();
            resolve(ok);
        };
        // O docker-proxy aceita a conexão mesmo com o app ainda subindo e a derruba em seguida:
        // só conta como pronto se a conexão continuar aberta (ou o servidor responder algo).
        let timer = setTimeout(() => done(false), 2000);
        socket.on('connect', () => {
            clearTimeout(timer);
            timer = setTimeout(() => done(true), 400);
        });
        socket.on('data', () => done(true));
        socket.on('error', () => done(false));
        socket.on('close', () => done(false));
    });
}

async function probePort(port) {
    return (await connects('127.0.0.1', port)) || (await connects('::1', port));
}

export function itemLabel(item) {
    if (item.type === 'script') return `${item.project} › ${item.script}`;
    if (item.type === 'container') return item.compose ? `${item.compose.service} (docker)` : `${item.name} (docker)`;
    return item.label;
}

/**
 * Identidade de um item entre stacks. Script vale pelo projeto: o mesmo projeto
 * nunca roda duas vezes, mesmo que cada stack aponte para um script diferente.
 */
export function itemKey(item) {
    if (item.type === 'script') return `project:${item.project}`;
    if (item.type === 'container') return item.compose ? `compose:${item.compose.project}/${item.compose.service}` : `container:${item.name}`;
    return `command:${item.project || ''}:${item.command}`;
}

/**
 * Starts a stack item by item (respecting each item's "wait for") and stops its
 * processes and containers. Items shared with another active stack are never started
 * twice and are kept running when only one of the stacks is stopped.
 * Progress goes to a read-only "stack:<id>" terminal.
 */
export class StackRunner {
    constructor(app) {
        this.app = app;
        this.ops = new Map();      // stackId -> { phase, current, aborted, child, done }
        this.errors = new Map();   // stackId -> { itemId, message }
        this.active = new Set();   // stacks iniciadas e ainda não paradas: são elas que "seguram" itens compartilhados
        this.inflight = new Map(); // itemKey -> promise do docker start/compose up em andamento
        this.owners = new Map();   // sessionId / itemKey -> { stackId, name } da stack que iniciou
        this.restarting = new Set(); // "<stackId>:<itemId>" reiniciados individualmente agora
        app.sessions.on('exit', (session) => this.owners.delete(session.id));
    }

    busy(stackId) {
        return this.ops.has(stackId);
    }

    forget(stackId) {
        this.active.delete(stackId);
        this.errors.delete(stackId);
    }

    _ownedByOtherStack(key, stackId) {
        const owner = this.owners.get(key);
        return Boolean(owner && owner.stackId !== stackId);
    }

    /**
     * Sessões que representam o item agora: a do próprio script ou, se outra stack subiu o mesmo
     * projeto com outro script (ex.: start:dev x start:debug), essa. Scripts do mesmo projeto que
     * estão nesta stack (ex.: start:debug + start:hook) e os iniciados à mão não contam.
     */
    _itemSessions(stack, item) {
        const { sessions } = this.app;
        if (item.type === 'script') {
            const exact = `script:${item.project}:${item.script}`;
            if (sessions.isRunning(exact)) return [sessions.get(exact)];
            const ownScripts = new Set(stack.items.filter(i => i.type === 'script' && i.project === item.project).map(i => i.script));
            return sessions.running(s => s.kind === 'script' && s.meta.project === item.project
                && !ownScripts.has(s.meta.script) && this._ownedByOtherStack(s.id, stack.id));
        }
        if (item.type === 'command') {
            const own = `cmd:${stack.id}:${item.id}`;
            if (sessions.isRunning(own)) return [sessions.get(own)];
            if (!item.waitFor) return []; // pontual: cada stack roda o seu
            return sessions.running(s => s.kind === 'command' && s.meta.command === item.command && (s.meta.project || null) === item.project);
        }
        return [];
    }

    /** Outras stacks ativas usando este processo (o mesmo script, ou o mesmo projeto via outro script). */
    _sessionHolders(stack, sessionId) {
        return this.app.stacks.list().filter(other =>
            other.id !== stack.id && this.active.has(other.id)
            && other.items.some(i => i.type !== 'container' && this._itemSessions(other, i).some(s => s.id === sessionId)));
    }

    /** Outras stacks ativas que também usam este container. */
    _holders(stack, item) {
        const key = itemKey(item);
        return this.app.stacks.list().filter(other =>
            other.id !== stack.id && this.active.has(other.id) && other.items.some(i => itemKey(i) === key));
    }

    _ownerNote(key) {
        const owner = this.owners.get(key);
        return owner ? ` ${C.dim}${t('srv.stack.startedBy', { name: owner.name })}` : '';
    }

    status(stack) {
        const op = this.ops.get(stack.id);
        const error = this.errors.get(stack.id) || null;
        const items = {};
        const via = {};
        const shared = {};
        let running = 0;
        let total = 0;
        let failed = false;
        let restarting = false;

        for (const item of stack.items) {
            let state = this._itemState(stack, item, via);
            if (op?.current === item.id && op.phase === 'starting') state = op.waiting ? 'waiting' : 'starting';
            if (error?.itemId === item.id && !op) state = 'error';
            if (this.restarting.has(`${stack.id}:${item.id}`)) {
                state = 'starting';
                restarting = true;
            }
            items[item.id] = state;

            const key = itemKey(item);
            const others = this.app.stacks.list().filter(o => o.id !== stack.id && o.items.some(i => itemKey(i) === key));
            if (others.length) shared[item.id] = others.map(o => o.id);

            // Comandos sem "aguardar" são pontuais (ex.: prisma generate) e não contam como serviço rodando.
            if (item.type !== 'command' || item.waitFor) {
                total++;
                if (state === 'running') running++;
            }
            if (state === 'error') failed = true;
        }

        // Ativa sem nada no ar (tudo caiu ou foi parado à mão) deixa de segurar itens de outras stacks.
        // Reiniciar um item derruba o processo por um instante: não conta como "tudo caiu".
        if (!op && !restarting && running === 0 && this.active.has(stack.id)) this.active.delete(stack.id);

        let state;
        if (op) state = op.phase;
        else if (failed) state = 'error';
        else if (total > 0 && running === total) state = 'running';
        else if (running > 0) state = 'partial';
        else state = 'stopped';

        return {
            state,
            active: this.active.has(stack.id),
            running,
            total,
            items,
            via,
            shared,
            error: error?.message || null,
            current: op?.current || null,
        };
    }

    _itemState(stack, item, via) {
        if (item.type === 'container') {
            const container = this.app.docker.findForItem(item);
            if (!container) return 'missing';
            if (container.state === 'running') return 'running';
            if (container.state === 'restarting') return 'starting';
            return 'stopped';
        }
        const live = this._itemSessions(stack, item);
        if (live.length) {
            if (item.type === 'script' && live[0].meta.script !== item.script) via[item.id] = live[0].meta.script;
            return 'running';
        }
        const ownId = item.type === 'script' ? `script:${item.project}:${item.script}` : `cmd:${stack.id}:${item.id}`;
        const session = this.app.sessions.get(ownId);
        if (!session) return item.type === 'command' ? 'idle' : 'stopped';
        if (session.exitCode !== 0 && !session.stoppedByUser) return 'error';
        return item.type === 'command' && !item.waitFor ? 'done' : 'stopped';
    }

    _openLog(stack, title) {
        const id = `stack:${stack.id}`;
        const { sessions } = this.app;
        const hasHistory = Boolean(sessions.get(id));
        sessions.run({ id, kind: 'stack', title: `Stack · ${stack.name}`, virtual: true, meta: { stackId: stack.id } });
        const log = (line = '') => sessions.log(id, `${line}${C.reset}\n`);
        if (hasHistory) log(`\n${C.dim}${'─'.repeat(60)}`);
        log(`${C.bold}${title}${C.reset} ${C.dim}${new Date().toLocaleTimeString(getLocale())}`);
        return { id, log };
    }

    start(stackId) {
        const stack = this.app.stacks.get(stackId);
        if (!stack) throw Object.assign(new Error(t('srv.err.stackNotFound')), { status: 404 });
        if (this.ops.has(stackId)) throw Object.assign(new Error(t('srv.err.stackStartingOrStopping')), { status: 409 });
        if (!stack.items.length) throw Object.assign(new Error(t('srv.err.stackEmpty')), { status: 422 });

        const op = { phase: 'starting', current: null, waiting: false, aborted: false, child: null };
        this.ops.set(stackId, op);
        this.errors.delete(stackId);
        this.active.add(stackId);
        op.done = this._runStart(stack, op);
        this.app.stacksChanged();
        return op.done;
    }

    async _runStart(stack, op) {
        const { id: logId, log } = this._openLog(stack, t('srv.stack.starting', { name: stack.name }));
        const t0 = Date.now();
        let ok = false;
        try {
            for (const item of stack.items) {
                if (op.aborted) throw new Cancelled();
                op.current = item.id;
                op.waiting = false;
                this.app.stacksChanged();
                const started = Date.now();
                log();
                log(`${C.cyan}▶ ${itemLabel(item)}`);
                await this._startItem(stack, item, op, log);
                log(`${C.green}  ✔ ${t('srv.stack.ready')} ${C.dim}(${((Date.now() - started) / 1000).toFixed(1)}s)`);
            }
            ok = true;
            log();
            log(`${C.green}${C.bold}${t('srv.stack.up', { name: stack.name, secs: ((Date.now() - t0) / 1000).toFixed(1) })}`);
            this.app.toast('success', t('srv.toast.stackStarted', { name: stack.name }));
        } catch (err) {
            if (err instanceof Cancelled) {
                log(`${C.yellow}${t('srv.stack.cancelled')}`);
            } else {
                this.errors.set(stack.id, { itemId: op.current, message: err.message });
                log(`${C.red}  ✖ ${err.message}`);
                log();
                log(`${C.red}${C.bold}${t('srv.stack.haltedAtItem')}`);
                this.app.toast('error', `Stack ${stack.name}: ${err.message}`);
            }
        } finally {
            if (this.ops.get(stack.id) === op) this.ops.delete(stack.id);
            this.app.sessions.end(logId, ok ? 0 : 1);
            this.app.stacksChanged();
        }
    }

    async _startItem(stack, item, op, log) {
        if (item.type === 'container') return this._startContainer(stack, item, op, log);
        if (item.type === 'script') return this._startScript(stack, item, op, log);
        return this._startCommand(stack, item, op, log);
    }

    async _startScript(stack, item, op, log) {
        const { app } = this;
        const proj = app.project(item.project);
        const running = this._itemSessions(stack, item);
        let sessionId;

        if (running.length) {
            sessionId = running[0].id;
            if (running[0].meta.script === item.script) {
                log(`${C.dim}  ${t('srv.stack.alreadyRunning')}${this._ownerNote(sessionId)}`);
            } else {
                log(`${C.yellow}  ${t('srv.stack.projectUpWithOtherScript', { project: item.project, script: running[0].meta.script })}${this._ownerNote(sessionId)}`);
                log(`${C.yellow}  ${t('srv.stack.notStartedDuplicate', { script: item.script })}`);
            }
        } else if (proj.port && !app.sessions.running(s => s.kind === 'script' && s.meta.project === item.project).length && await probePort(proj.port)) {
            // Porta ocupada sem nenhum processo do projeto no DevStack Manager: provavelmente rodando no VS Code ou em outro terminal.
            log(`${C.yellow}  ${t('srv.stack.portInUseExternal', { port: proj.port, app: APP_NAME })}`);
            if (item.waitFor?.type === 'log') log(`${C.dim}  ${t('srv.stack.skipLogWait')}`);
            return;
        } else {
            sessionId = app.runScript(item.project, item.script, { nodeVersion: item.nodeVersion }).sessionId;
            this.owners.set(sessionId, { stackId: stack.id, name: stack.name });
        }

        if (item.waitFor) await this._wait(item, op, log, { sessionId });
    }

    async _startCommand(stack, item, op, log) {
        const { app } = this;
        // Comando de longa duração (com "aguardar") igual ao de outra stack: reaproveita o que já roda.
        const running = item.waitFor ? this._itemSessions(stack, item) : [];
        if (running.length) {
            log(`${C.dim}  ${t('srv.stack.alreadyRunning')}${this._ownerNote(running[0].id)}`);
            await this._wait(item, op, log, { sessionId: running[0].id });
            return;
        }

        const sessionId = app.runCommand(stack, item).id;
        this.owners.set(sessionId, { stackId: stack.id, name: stack.name });
        if (item.waitFor) {
            await this._wait(item, op, log, { sessionId });
            return;
        }
        log(`${C.dim}  ${t('srv.stack.waitingCommand')}`);
        const exitCode = await this._waitExit(sessionId, op);
        if (exitCode !== 0) throw new Error(t('srv.err.commandExit', { label: item.label, code: exitCode }));
    }

    async _startContainer(stack, item, op, log) {
        const { app } = this;
        const key = itemKey(item);

        // Duas stacks subindo o mesmo container ao mesmo tempo: a segunda espera a primeira.
        const pending = this.inflight.get(key);
        if (pending) {
            log(`${C.dim}  ${t('srv.stack.containerInflight')}`);
            await pending.catch(() => {});
            await app.docker.refresh();
        }

        const container = app.docker.findForItem(item);
        if (container?.state === 'running') {
            log(`${C.dim}  ${t('srv.stack.alreadyRunning')}${this._ownerNote(key)}`);
        } else {
            const compose = composeArgs(item.compose);
            const run = compose
                ? this._exec([...compose, 'up', '-d', item.compose.service], op, log)
                : this._exec(['start', container?.name || item.name], op, log);
            this.inflight.set(key, run);
            try {
                await run;
            } finally {
                if (this.inflight.get(key) === run) this.inflight.delete(key);
            }
            this.owners.set(key, { stackId: stack.id, name: stack.name });
            await app.docker.refresh();
        }

        if (item.waitFor) {
            const name = app.docker.findForItem(item)?.name || item.name;
            await this._wait(item, op, log, { container: name });
        }
    }

    _exec(args, op, log) {
        log(`${C.dim}  $ docker ${args.join(' ')}`);
        return new Promise((resolve, reject) => {
            const child = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] });
            op.child = child;
            const forward = (data) => log(`${C.dim}  ${data.toString().trimEnd().replace(/\n/g, '\n  ')}`);
            child.stdout.on('data', forward);
            child.stderr.on('data', forward);
            child.on('error', (err) => reject(new Error(t('srv.err.dockerUnavailable', { error: err.message }))));
            child.on('close', (code) => {
                op.child = null;
                if (op.aborted) reject(new Cancelled());
                else if (code === 0) resolve();
                else reject(new Error(t('srv.err.dockerCommandFailed', { command: args.includes('up') ? 'compose up' : args[0], code })));
            });
        });
    }

    async _wait(item, op, log, { sessionId = null, container = null }) {
        const { waitFor } = item;
        const deadline = Date.now() + waitFor.timeoutSec * 1000;
        op.waiting = true;
        this.app.stacksChanged();
        log(`${C.yellow}  ${waitFor.type === 'port'
            ? t('srv.stack.waitingPort', { port: waitFor.port, timeout: waitFor.timeoutSec })
            : t('srv.stack.waitingLog', { text: waitFor.text, timeout: waitFor.timeoutSec })}`);

        if (waitFor.type === 'port') {
            for (;;) {
                if (op.aborted) throw new Cancelled();
                if (await probePort(waitFor.port)) break;
                if (sessionId && !this.app.sessions.isRunning(sessionId)) throw new Error(t('srv.err.exitedBeforePort', { item: itemLabel(item), port: waitFor.port }));
                if (Date.now() > deadline) throw new Error(t('srv.err.timeoutPort', { port: waitFor.port }));
                await sleep(1000);
            }
        } else if (sessionId) {
            await this._waitSessionText(sessionId, waitFor.text, deadline, op, item);
        } else {
            await this._waitContainerText(container, waitFor.text, deadline, op);
        }
        op.waiting = false;
    }

    /** Procura no log inteiro da execução atual (o item pode ter subido antes, por outra stack) e depois no que chegar. */
    _waitSessionText(sessionId, needle, deadline, op, item) {
        const { sessions } = this.app;
        const target = needle.toLowerCase();
        return new Promise((resolve, reject) => {
            if (stripAnsi(sessions.replay(sessionId)?.data || '').toLowerCase().includes(target)) return resolve();
            let tail = '';
            const cleanup = () => {
                sessions.off('data', onData);
                clearInterval(timer);
            };
            const onData = (id, data) => {
                if (id !== sessionId) return;
                tail = (tail + stripAnsi(data).toLowerCase()).slice(-4000);
                if (tail.includes(target)) {
                    cleanup();
                    resolve();
                }
            };
            const timer = setInterval(() => {
                if (op.aborted) { cleanup(); reject(new Cancelled()); }
                else if (!sessions.isRunning(sessionId)) { cleanup(); reject(new Error(t('srv.err.exitedBeforeText', { item: itemLabel(item), text: needle }))); }
                else if (Date.now() > deadline) { cleanup(); reject(new Error(t('srv.err.timeoutLog', { text: needle }))); }
            }, 500);
            sessions.on('data', onData);
        });
    }

    /** Lê o log desde o último start do container (vale tanto para quem acabou de subir quanto para quem já estava no ar). */
    async _waitContainerText(container, needle, deadline, op) {
        const inspect = await dockerExec(['inspect', '-f', '{{.State.StartedAt}}', container]);
        const since = inspect.ok && inspect.output ? inspect.output : String(Math.floor(Date.now() / 1000) - 1);
        const target = needle.toLowerCase();
        return new Promise((resolve, reject) => {
            const child = spawn('docker', ['logs', '-f', '--since', since, container], { stdio: ['ignore', 'pipe', 'pipe'] });
            let tail = '';
            let finished = false;
            const finish = (err) => {
                if (finished) return;
                finished = true;
                clearInterval(timer);
                child.kill();
                err ? reject(err) : resolve();
            };
            const onData = (data) => {
                tail = (tail + stripAnsi(data.toString()).toLowerCase()).slice(-4000);
                if (tail.includes(target)) finish();
            };
            child.stdout.on('data', onData);
            child.stderr.on('data', onData);
            child.on('error', (err) => finish(err));
            // `docker logs -f` termina quando o container para: não adianta esperar até o timeout.
            child.on('close', () => finish(new Error(t('srv.err.containerExitedBeforeLog', { text: needle }))));
            const timer = setInterval(() => {
                if (op.aborted) finish(new Cancelled());
                else if (Date.now() > deadline) finish(new Error(t('srv.err.timeoutContainerLog', { text: needle })));
            }, 500);
        });
    }

    _waitExit(sessionId, op) {
        const { sessions } = this.app;
        return new Promise((resolve, reject) => {
            const check = () => {
                const session = sessions.get(sessionId);
                if (op.aborted) { clearInterval(timer); reject(new Cancelled()); }
                else if (!session || session.status !== 'running') { clearInterval(timer); resolve(session?.exitCode ?? 1); }
            };
            const timer = setInterval(check, 300);
        });
    }

    /**
     * Stops the stack's processes and containers, cancelling a start in progress.
     * Items also used by another active stack stay up, unless `force` is set.
     */
    async stop(stackId, { force = false } = {}) {
        const stack = this.app.stacks.get(stackId);
        if (!stack) throw Object.assign(new Error(t('srv.err.stackNotFound')), { status: 404 });
        const current = this.ops.get(stackId);
        if (current?.phase === 'stopping') return current.done;

        const op = { phase: 'stopping', current: null, aborted: false };
        this.ops.set(stackId, op);
        this.errors.delete(stackId);
        this.active.delete(stackId);
        this.app.stacksChanged();
        op.done = this._runStop(stack, op, current, force);
        return op.done;
    }

    async _runStop(stack, op, startOp, force) {
        const { app } = this;
        if (startOp) {
            startOp.aborted = true;
            startOp.child?.kill();
            await startOp.done;
        }
        const { id: logId, log } = this._openLog(stack, `${t('srv.stack.stopping', { name: stack.name })}${force ? t('srv.stack.stoppingForce') : ''}`);
        const kept = [];
        const keep = (label, holders) => {
            kept.push(label);
            log(`${C.yellow}${t('srv.stack.kept', { label })} ${C.dim}${t('srv.stack.inUseBy', { stacks: holders.map(h => h.name).join(', ') })}`);
        };

        try {
            const items = [...stack.items].reverse();
            const sessionIds = new Set();
            for (const item of items.filter(i => i.type !== 'container')) {
                for (const session of this._itemSessions(stack, item)) {
                    const holders = force ? [] : this._sessionHolders(stack, session.id);
                    if (holders.length) keep(session.title, holders);
                    else sessionIds.add(session.id);
                }
            }
            if (sessionIds.size) {
                log(`${C.cyan}${t('srv.stack.stoppingProcesses', { count: sessionIds.size })}`);
                await Promise.all([...sessionIds].map(id => app.sessions.stop(id)));
                log(`${C.green}  ${t('srv.stack.processesStopped')}`);
            }

            for (const item of items.filter(i => i.type === 'container')) {
                const container = app.docker.findForItem(item);
                if (container?.state !== 'running') continue;
                const holders = force ? [] : this._holders(stack, item);
                if (holders.length) {
                    keep(itemLabel(item), holders);
                    continue;
                }
                log(`${C.cyan}■ docker stop ${container.name}`);
                await this._exec(['stop', container.name], { aborted: false }, log).catch(err => log(`${C.red}  ✖ ${err.message}`));
                this.owners.delete(itemKey(item));
            }
            app.docker.refresh();
            log();
            log(`${C.green}${C.bold}${t('srv.stack.stopped', { name: stack.name })}${kept.length ? t('srv.stack.keptCount', { count: kept.length }) : ''}`);
            app.toast('info', kept.length
                ? t('srv.toast.stackStoppedKept', { name: stack.name, items: kept.join(', ') })
                : t('srv.toast.stackStopped', { name: stack.name }));
        } finally {
            if (this.ops.get(stack.id) === op) this.ops.delete(stack.id);
            app.sessions.end(logId, 0);
            app.stacksChanged();
        }
    }

    async restart(stackId) {
        await this.stop(stackId);
        return this.start(stackId);
    }

    /**
     * Restarts a single item without touching the rest of the stack: the process that represents
     * it (even if another stack started it) or the container. A stopped/failed item is started again.
     * Returns the item's session id (scripts and commands).
     */
    async restartItem(stackId, itemId) {
        const stack = this.app.stacks.get(stackId);
        if (!stack) throw Object.assign(new Error(t('srv.err.stackNotFound')), { status: 404 });
        const item = stack.items.find(i => i.id === itemId);
        if (!item) throw Object.assign(new Error(t('srv.err.stackItemNotFound')), { status: 404 });
        if (this.ops.has(stackId)) throw Object.assign(new Error(t('srv.err.stackStartingOrStopping')), { status: 409 });

        const key = `${stackId}:${itemId}`;
        if (this.restarting.has(key)) return { ok: true };
        this.restarting.add(key);
        if (this.errors.get(stackId)?.itemId === itemId) this.errors.delete(stackId);
        this.app.stacksChanged();
        try {
            if (item.type === 'container') {
                await this._restartContainer(item);
                return { ok: true };
            }
            return { sessionId: await this._restartSession(stack, item) };
        } finally {
            this.restarting.delete(key);
            this.app.stacksChanged();
        }
    }

    async _restartSession(stack, item) {
        const { app } = this;
        const [live] = this._itemSessions(stack, item);
        if (live) {
            // O 'exit' do processo apaga o dono; a stack que o iniciou continua sendo a dona.
            const owner = this.owners.get(live.id);
            await app.sessions.restart(live.id);
            if (owner) this.owners.set(live.id, owner);
            return live.id;
        }
        const sessionId = item.type === 'script'
            ? app.runScript(item.project, item.script, { nodeVersion: item.nodeVersion }).sessionId
            : app.runCommand(stack, item).id;
        this.owners.set(sessionId, { stackId: stack.id, name: stack.name });
        return sessionId;
    }

    async _restartContainer(item) {
        const { docker } = this.app;
        const container = docker.findForItem(item);
        const compose = composeArgs(item.compose);
        const args = container?.state === 'running'
            ? ['restart', container.name]
            : compose ? [...compose, 'up', '-d', item.compose.service] : ['start', container?.name || item.name];
        const result = await dockerExec(args);
        await docker.refresh();
        if (!result.ok) throw Object.assign(new Error(result.output || t('srv.err.dockerFailed', { action: args[0] })), { status: 500 });
    }
}
