import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { App } from './app.js';
import { createHttpHandler } from './http.js';
import { urlFor } from './launcher.js';
import { RealtimeHub } from './realtime.js';

const STATIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'dist');
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/**
 * Starts the DevStack Manager server (command `devstack`) bound to 127.0.0.1 only: it runs shell commands,
 * so it must never be reachable from the network.
 * `host` is the name opened in the browser (e.g. devstack.localhost); localhost and 127.0.0.1 are always accepted.
 * `devPort` allows the Vite dev server (npm run dev:web) to talk to the API.
 */
export async function startServer({ rootDir, port, host = 'localhost', devPort = null }) {
    const ports = [port, devPort].filter(Boolean);
    const origins = new Set([host, ...LOCAL_HOSTS].flatMap(h => ports.map(p => urlFor(h, p))));
    const hosts = new Set([...origins].map(origin => new URL(origin).host));
    const isAllowedHost = (requestHost) => hosts.has(requestHost);
    const isAllowedOrigin = (origin) => origins.has(origin);

    const app = new App({ rootDir });
    await app.init();

    const hub = new RealtimeHub(app);
    const server = http.createServer(createHttpHandler({ app, staticDir: STATIC_DIR, isAllowedHost, isAllowedOrigin }));
    server.on('upgrade', (req, socket, head) => {
        const { pathname } = new URL(req.url, 'http://x');
        if (pathname !== '/ws' || !isAllowedHost(req.headers.host) || !isAllowedOrigin(req.headers.origin)) {
            socket.destroy();
            return;
        }
        hub.handleUpgrade(req, socket, head);
    });

    try {
        await new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(port, '127.0.0.1', resolve);
        });
    } catch (err) {
        await app.shutdown();
        throw err;
    }

    return {
        url: urlFor(host, port),
        folders: () => app.config.get().roots,
        async close() {
            hub.close();
            server.close();
            await app.shutdown();
        },
    };
}
