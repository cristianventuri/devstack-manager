import fs from 'fs/promises';
import path from 'path';
import { scanProjects } from '../src/scanner.js';
import { parseProjects } from '../src/parser.js';
import { detectProjectPort } from '../src/ports.js';

const LOCKFILES = [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['package-lock.json', 'npm']];

async function readText(file) {
    try {
        return (await fs.readFile(file, 'utf-8')).trim();
    } catch {
        return null;
    }
}

async function exists(file) {
    try {
        await fs.access(file);
        return true;
    } catch {
        return false;
    }
}

async function nodeVersion(dir) {
    for (const file of ['.nvmrc', '.node-version']) {
        const value = await readText(path.join(dir, file));
        if (value) return { value: value.split(/\s/)[0], source: file };
    }
    return null;
}

// Lê a branch direto do .git (sem processo git), inclusive em worktrees/submódulos onde .git é um arquivo.
async function gitBranch(dir) {
    let gitDir = path.join(dir, '.git');
    try {
        const stat = await fs.stat(gitDir);
        if (stat.isFile()) {
            const pointer = await readText(gitDir);
            const match = pointer?.match(/^gitdir:\s*(.+)$/m);
            if (!match) return null;
            gitDir = path.resolve(dir, match[1]);
        }
    } catch {
        return null;
    }
    const head = await readText(path.join(gitDir, 'HEAD'));
    if (!head) return { branch: null };
    const ref = head.match(/^ref:\s*refs\/heads\/(.+)$/);
    return { branch: ref ? ref[1] : head.slice(0, 8) };
}

function suggestNodeVersion(enginesNode) {
    const match = String(enginesNode || '').match(/(\d+)/);
    return match ? match[1] : process.versions.node.split('.')[0];
}

async function enrich(proj) {
    const [node, git, hasNodeModules, lock] = await Promise.all([
        nodeVersion(proj.path),
        gitBranch(proj.path),
        exists(path.join(proj.path, 'node_modules')),
        (async () => {
            for (const [file, manager] of LOCKFILES) {
                if (await exists(path.join(proj.path, file))) return manager;
            }
            return null;
        })(),
    ]);
    return {
        name: proj.name,
        path: proj.path,
        source: proj.source,
        hidden: proj.hidden,
        scripts: proj.scripts,
        node,
        enginesNode: proj.engines.node || null,
        suggestedNode: suggestNodeVersion(proj.engines.node),
        packageManager: lock || 'npm',
        hasLockfile: Boolean(lock),
        hasNodeModules,
        git,
        port: detectProjectPort(proj),
    };
}

/**
 * Projetos das pastas monitoradas + avulsos. O nome (pasta) identifica o projeto nas stacks;
 * se dois projetos têm a mesma pasta (ex.: trabalho/api e pessoal/api), o que vem
 * depois na ordem da configuração ganha o nome da pasta pai como prefixo.
 * `source` = pasta monitorada de origem (null para avulsos).
 */
export async function loadProjects({ roots, extraProjects, hidden }) {
    const candidates = [];
    for (const root of roots) {
        for (const pkgPath of await scanProjects(root)) candidates.push({ dir: path.dirname(pkgPath), source: root });
    }
    for (const dir of extraProjects) candidates.push({ dir, source: null });

    const seen = new Set();
    const ordered = candidates.filter(c => !seen.has(c.dir) && seen.add(c.dir));
    const parsed = new Map((await parseProjects(ordered.map(c => path.join(c.dir, 'package.json')))).map(p => [p.path, p]));

    const names = new Set();
    const projects = [];
    for (const { dir, source } of ordered) {
        const proj = parsed.get(dir);
        if (!proj) continue;
        let name = proj.name;
        if (names.has(name)) name = `${path.basename(path.dirname(dir))}/${proj.name}`;
        for (let i = 2; names.has(name); i++) name = `${proj.name}~${i}`;
        names.add(name);
        projects.push({ ...proj, name, source, hidden: hidden.includes(dir) });
    }
    projects.sort((a, b) => a.name.localeCompare(b.name));
    return Promise.all(projects.map(enrich));
}
