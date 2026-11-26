import fs from 'fs';
import path from 'path';
import { t } from '../src/i18n.js';
import { HttpError } from './app.js';
import { APP_ID } from './launcher.js';

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
};

const MAX_BODY = 1024 * 1024;

function compile(pattern) {
    const keys = [];
    const source = pattern.replace(/:(\w+)/g, (_, key) => {
        keys.push(key);
        return '([^/]+)';
    });
    return { regex: new RegExp(`^${source}$`), keys };
}

function routes(app) {
    const p = (ctx) => ctx.params;
    return [
        ['GET', '/api/health', () => ({ app: APP_ID, pid: process.pid })],
        ['GET', '/api/state', () => app.snapshot()],
        ['GET', '/api/fs/dirs', (c) => app.browse(c.query.path)],
        ['PUT', '/api/config', (c) => app.updateConfig(c.body)],
        ['POST', '/api/projects/refresh', () => app.refreshProjects().then(() => ({ ok: true }))],
        ['POST', '/api/projects/:name/scripts/:script/start', (c) => app.runScript(p(c).name, p(c).script)],
        ['POST', '/api/projects/:name/scripts/:script/stop', (c) => app.stopScript(p(c).name, p(c).script)],
        ['POST', '/api/projects/:name/actions/:action', (c) => app.projectAction(p(c).name, p(c).action)],
        ['POST', '/api/projects/:name/nvmrc', (c) => app.createNvmrc(p(c).name, c.body.version)],
        ['POST', '/api/sessions/shell', (c) => app.openShell(c.body.project || null)],
        ['POST', '/api/sessions/:id/stop', (c) => app.stopSession(p(c).id)],
        ['POST', '/api/sessions/:id/restart', (c) => app.restartSession(p(c).id)],
        ['POST', '/api/sessions/:id/clear-errors', (c) => { app.sessions.clearErrors(p(c).id); return { ok: true }; }],
        ['DELETE', '/api/sessions/:id', (c) => app.closeSession(p(c).id)],
        ['POST', '/api/docker/refresh', () => app.docker.refresh().then(() => ({ ok: true, docker: app.docker.state }))],
        ['POST', '/api/docker/all/:action', (c) => app.dockerGlobal(p(c).action)],
        ['POST', '/api/docker/containers/:name/:action', (c) => app.dockerAction(p(c).name, p(c).action)],
        ['POST', '/api/stacks', (c) => app.createStack(c.body)],
        ['POST', '/api/stacks/import', (c) => app.importStacks(c.body.stacks)],
        ['PUT', '/api/stacks/order', (c) => app.reorderStacks(c.body.ids)],
        ['PUT', '/api/stacks/:id', (c) => app.updateStack(p(c).id, c.body)],
        ['DELETE', '/api/stacks/:id', (c) => app.deleteStack(p(c).id)],
        ['POST', '/api/stacks/:id/items/:itemId/restart', (c) => app.restartStackItem(p(c).id, p(c).itemId)],
        ['POST', '/api/stacks/:id/:action', (c) => app.stackAction(p(c).id, p(c).action, c.body)],
    ].map(([method, pattern, handler]) => ({ method, handler, ...compile(pattern) }));
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY) {
                reject(new HttpError(413, t('srv.err.bodyTooLarge')));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (!chunks.length) return resolve({});
            try {
                const body = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
                resolve(body && typeof body === 'object' && !Array.isArray(body) ? body : {});
            } catch {
                reject(new HttpError(400, t('srv.err.invalidJson')));
            }
        });
        req.on('error', reject);
    });
}

function send(res, status, body, headers = {}) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
}

function serveStatic(req, res, staticDir) {
    const indexFile = path.join(staticDir, 'index.html');
    if (!fs.existsSync(indexFile)) {
        res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<h1>${t('srv.notBuilt.title')}</h1><p>${t('srv.notBuilt.hint')}</p>`);
        return;
    }
    let urlPath;
    try {
        urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
        send(res, 400, { error: t('srv.err.routeNotFound') });
        return;
    }
    let file = path.normalize(path.join(staticDir, urlPath));
    if (!file.startsWith(staticDir + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        file = indexFile; // rotas do SPA
    }
    const immutable = file.includes(`${path.sep}assets${path.sep}`);
    res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
}

/**
 * Executes shell commands on behalf of the browser, so every request is checked:
 * Host (blocks DNS rebinding) and, for state-changing calls, Origin + JSON content type
 * (blocks other sites from posting to localhost).
 */
export function createHttpHandler({ app, staticDir, isAllowedHost, isAllowedOrigin }) {
    const table = routes(app);

    return async (req, res) => {
        if (!isAllowedHost(req.headers.host)) {
            send(res, 403, { error: t('srv.err.hostNotAllowed') });
            return;
        }
        const { pathname, searchParams } = new URL(req.url, 'http://x');
        if (!pathname.startsWith('/api/')) {
            if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, staticDir);
            else send(res, 405, { error: t('srv.err.methodNotAllowed') });
            return;
        }

        try {
            if (req.method !== 'GET') {
                if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) throw new HttpError(403, t('srv.err.originNotAllowed'));
                if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, t('srv.err.useJson'));
            }
            for (const route of table) {
                if (route.method !== req.method) continue;
                const match = route.regex.exec(pathname);
                if (!match) continue;
                const params = Object.fromEntries(route.keys.map((key, i) => [key, decodeURIComponent(match[i + 1])]));
                const body = req.method === 'GET' ? {} : await readBody(req);
                const query = Object.fromEntries(searchParams);
                send(res, 200, (await route.handler({ params, body, query })) ?? { ok: true });
                return;
            }
            throw new HttpError(404, t('srv.err.routeNotFound'));
        } catch (err) {
            const status = err.status || 500;
            if (status >= 500) console.error(err);
            send(res, status, { error: err.message || t('srv.err.internal') });
        }
    };
}
