import fs from 'fs/promises';
import path from 'path';
import { t } from '../src/i18n.js';
import { CONFIG_FILE } from '../src/paths.js';
import { writeJsonFile } from './json-file.js';
import { ValidationError } from './stacks.js';

async function isDirectory(dir) {
    try {
        return (await fs.stat(dir)).isDirectory();
    } catch {
        return false;
    }
}

async function hasPackageJson(dir) {
    try {
        await fs.access(path.join(dir, 'package.json'));
        return true;
    } catch {
        return false;
    }
}

const unique = (list) => [...new Set(list)];

/**
 * Onde procurar projetos: pastas monitoradas (filhos diretos com package.json),
 * projetos avulsos (uma pasta específica) e projetos ocultos da listagem.
 * Sem arquivo salvo, monitora só a pasta padrão (a pasta pai do devstack-manager).
 */
export class ConfigStore {
    constructor(defaultRoot, file = CONFIG_FILE) {
        this.file = file;
        this.config = { roots: [defaultRoot], extraProjects: [], hidden: [], locale: null, theme: 'dark' };
    }

    async load() {
        try {
            const data = JSON.parse(await fs.readFile(this.file, 'utf-8'));
            this.config = {
                roots: Array.isArray(data.roots) ? unique(data.roots.filter(r => typeof r === 'string')) : this.config.roots,
                extraProjects: Array.isArray(data.extraProjects) ? unique(data.extraProjects.filter(p => typeof p === 'string')) : [],
                hidden: Array.isArray(data.hidden) ? unique(data.hidden.filter(p => typeof p === 'string')) : [],
                locale: typeof data.locale === 'string' ? data.locale : null,
                theme: data.theme === 'light' ? 'light' : 'dark',
            };
        } catch (err) {
            if (err.code !== 'ENOENT') console.warn(t('srv.err.readFile', { file: this.file, error: err.message }));
        }
    }

    get() {
        return this.config;
    }

    async update(patch) {
        const next = { ...this.config };
        if (patch.roots !== undefined) {
            if (!Array.isArray(patch.roots)) throw new ValidationError(t('srv.err.invalidRoots'));
            next.roots = unique(patch.roots.map(r => path.resolve(String(r))));
            for (const dir of next.roots) {
                if (!this.config.roots.includes(dir) && !(await isDirectory(dir))) throw new ValidationError(t('srv.err.folderNotFound', { dir }));
            }
        }
        if (patch.extraProjects !== undefined) {
            if (!Array.isArray(patch.extraProjects)) throw new ValidationError(t('srv.err.invalidProjects'));
            next.extraProjects = unique(patch.extraProjects.map(p => path.resolve(String(p))));
            for (const dir of next.extraProjects) {
                if (!this.config.extraProjects.includes(dir) && !(await hasPackageJson(dir))) throw new ValidationError(t('srv.err.noPackageJson', { dir }));
            }
        }
        if (patch.hidden !== undefined) {
            if (!Array.isArray(patch.hidden)) throw new ValidationError(t('srv.err.invalidHidden'));
            next.hidden = unique(patch.hidden.map(String));
        }
        if (typeof patch.locale === 'string') next.locale = patch.locale;
        if (patch.theme === 'light' || patch.theme === 'dark') next.theme = patch.theme;
        this.config = next;
        await writeJsonFile(this.file, { version: 1, ...next });
        return next;
    }
}

/** Subpastas de `dir` para o seletor de pastas da tela de configuração. */
export async function browseDirectory(dir) {
    const target = path.resolve(dir);
    let entries;
    try {
        entries = await fs.readdir(target, { withFileTypes: true });
    } catch {
        throw new ValidationError(t('srv.err.cannotOpen', { dir: target }));
    }
    const dirs = entries
        .filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
        .map(e => e.name)
        .sort((a, b) => a.localeCompare(b))
        .slice(0, 500);
    const parent = path.dirname(target);
    return {
        path: target,
        parent: parent !== target ? parent : null,
        isProject: await hasPackageJson(target),
        dirs: await Promise.all(dirs.map(async name => {
            const full = path.join(target, name);
            return { name, path: full, isProject: await hasPackageJson(full) };
        })),
    };
}
