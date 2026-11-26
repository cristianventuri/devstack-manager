import crypto from 'crypto';
import fs from 'fs/promises';
import { t } from '../src/i18n.js';
import { STACKS_FILE } from '../src/paths.js';
import { NODE_VERSION } from '../src/shell.js';
import { writeJsonFile } from './json-file.js';

export class ValidationError extends Error {}

const newId = () => crypto.randomUUID().slice(0, 8);

/** `field`: chave da mensagem com o nome do campo (srv.field.*) ou o nome técnico. */
function text(value, field, max) {
    const label = field.startsWith('srv.') ? t(field) : field;
    if (typeof value !== 'string' || !value.trim()) throw new ValidationError(t('srv.err.fieldRequired', { field: label }));
    if (value.length > max) throw new ValidationError(t('srv.err.fieldTooLong', { field: label, max }));
    return value.trim();
}

function normalizeWaitFor(waitFor) {
    if (!waitFor || !waitFor.type || waitFor.type === 'none') return null;
    const timeoutSec = Math.min(Math.max(parseInt(waitFor.timeoutSec, 10) || 120, 5), 1800);
    if (waitFor.type === 'port') {
        const port = parseInt(waitFor.port, 10);
        if (!(port > 0 && port < 65536)) throw new ValidationError(t('srv.err.invalidPort'));
        return { type: 'port', port, timeoutSec };
    }
    if (waitFor.type === 'log') return { type: 'log', text: text(waitFor.text, 'srv.field.logText', 200), timeoutSec };
    throw new ValidationError(t('srv.err.unknownWait', { type: waitFor.type }));
}

function normalizeCompose(compose) {
    if (!compose) return null;
    return {
        project: text(compose.project, 'compose.project', 200),
        service: text(compose.service, 'compose.service', 200),
        workingDir: typeof compose.workingDir === 'string' ? compose.workingDir : null,
        configFiles: Array.isArray(compose.configFiles) ? compose.configFiles.filter(f => typeof f === 'string') : [],
    };
}

/** Versão do Node do projeto na stack; vazio = Node padrão da máquina. */
function normalizeNodeVersion(value) {
    const version = typeof value === 'string' ? value.trim() : '';
    if (!version) return null;
    if (!NODE_VERSION.test(version)) throw new ValidationError(t('srv.err.invalidNodeVersion'));
    return version;
}

/** Versão definida para o projeto nesta stack (no primeiro item de script dele que tiver uma). */
export function stackNodeVersion(stack, project) {
    return stack.items.find(i => i.type === 'script' && i.project === project && i.nodeVersion)?.nodeVersion ?? null;
}

function normalizeItem(item) {
    if (!item || typeof item !== 'object') throw new ValidationError(t('srv.err.unknownItem', { type: typeof item }));
    const id = typeof item?.id === 'string' && /^[\w-]{1,40}$/.test(item.id) ? item.id : newId();
    const waitFor = normalizeWaitFor(item.waitFor);
    switch (item?.type) {
        case 'script':
            return {
                id,
                type: 'script',
                project: text(item.project, 'srv.field.project', 200),
                script: text(item.script, 'srv.field.script', 200),
                nodeVersion: normalizeNodeVersion(item.nodeVersion),
                waitFor,
            };
        case 'container':
            return { id, type: 'container', name: text(item.name, 'srv.field.container', 200), compose: normalizeCompose(item.compose), waitFor };
        case 'command':
            return {
                id,
                type: 'command',
                label: text(item.label, 'srv.field.name', 60),
                project: typeof item.project === 'string' && item.project ? item.project : null,
                command: text(item.command, 'srv.field.command', 2000),
                waitFor,
            };
        default:
            throw new ValidationError(t('srv.err.unknownItem', { type: item?.type }));
    }
}

function normalizeStack(stack, { keepId = true } = {}) {
    if (!stack || typeof stack !== 'object') throw new ValidationError(t('srv.err.noStackList'));
    const color = typeof stack.color === 'string' && /^#[0-9a-f]{6}$/i.test(stack.color) ? stack.color : '#ff5622';
    return {
        id: keepId && typeof stack.id === 'string' && /^[\w-]{1,40}$/.test(stack.id) ? stack.id : newId(),
        name: text(stack.name, 'srv.field.name', 60),
        color,
        items: (Array.isArray(stack.items) ? stack.items : []).map(normalizeItem),
    };
}

/** Stacks persisted in ~/.config/devstack-manager/stacks.json (survives reinstalling the tool). */
export class StackStore {
    constructor(file = STACKS_FILE) {
        this.file = file;
        this.stacks = [];
    }

    async load() {
        try {
            const data = JSON.parse(await fs.readFile(this.file, 'utf-8'));
            this.stacks = [];
            for (const stack of data.stacks || []) {
                try {
                    this.stacks.push(normalizeStack(stack));
                } catch (err) {
                    console.warn(t('srv.warn.stackIgnored', { file: this.file, error: err.message }));
                }
            }
        } catch (err) {
            if (err.code !== 'ENOENT') console.warn(t('srv.err.readFile', { file: this.file, error: err.message }));
            this.stacks = [];
        }
    }

    save() {
        return writeJsonFile(this.file, { version: 1, stacks: this.stacks });
    }

    list() {
        return this.stacks;
    }

    get(id) {
        return this.stacks.find(s => s.id === id) || null;
    }

    async create(data) {
        const stack = normalizeStack({ ...data, id: undefined }, { keepId: false });
        this.stacks.push(stack);
        await this.save();
        return stack;
    }

    async update(id, patch) {
        const index = this.stacks.findIndex(s => s.id === id);
        if (index < 0) return null;
        const stack = normalizeStack({ ...this.stacks[index], ...patch, id });
        this.stacks[index] = stack;
        await this.save();
        return stack;
    }

    async remove(id) {
        const before = this.stacks.length;
        this.stacks = this.stacks.filter(s => s.id !== id);
        if (this.stacks.length !== before) await this.save();
        return this.stacks.length !== before;
    }

    /** Nova ordem das stacks; ids desconhecidos são ignorados e stacks não citadas vão para o fim. */
    async reorder(ids) {
        if (!Array.isArray(ids)) throw new ValidationError(t('srv.err.invalidStackOrder'));
        const position = new Map(ids.map((id, index) => [id, index]));
        const rank = new Map(this.stacks.map((stack, index) => [stack.id, position.get(stack.id) ?? ids.length + index]));
        this.stacks = [...this.stacks].sort((a, b) => rank.get(a.id) - rank.get(b.id));
        await this.save();
        return this.stacks;
    }

    /** Imported stacks always get new ids so they never overwrite existing ones. */
    async import(stacks) {
        if (!Array.isArray(stacks)) throw new ValidationError(t('srv.err.noStackList'));
        const imported = stacks.map(s => normalizeStack(s, { keepId: false }));
        this.stacks.push(...imported);
        await this.save();
        return imported;
    }
}
