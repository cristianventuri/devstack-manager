#!/usr/bin/env node

import path from 'path';
import { ROOT_DIR, alreadyRunning, devPort, host, openBrowser, port, prepare, serverUrl } from './server/launcher.js';
import { APP_NAME } from './server/messages.js';
import { t } from './src/i18n.js';

// Só a pasta sugerida na primeira execução; depois valem as pastas das Configurações.
const rootDir = path.resolve(process.argv[2] || path.dirname(ROOT_DIR));

async function main() {
    // O comando devstack já preparou tudo antes de subir este processo em segundo plano.
    if (process.env.DEVSTACK_PREPARED !== '1') prepare();
    // Import dinâmico: o servidor depende de pacotes que o prepare() pode ter acabado de instalar.
    const { startServer } = await import('./server/index.js');

    let server;
    try {
        server = await startServer({ rootDir, port, host, devPort });
    } catch (err) {
        if (err.code !== 'EADDRINUSE') throw err;
        if (await alreadyRunning()) {
            console.log(t('srv.cli.alreadyRunning', { app: APP_NAME, url: serverUrl }));
            openBrowser(serverUrl);
            return;
        }
        console.error(t('srv.cli.portInUse', { port }));
        process.exit(1);
    }

    console.log(t('srv.cli.folders', { folders: server.folders().join(', ') }));
    console.log(t('srv.cli.running', { app: APP_NAME, url: server.url }));
    if (!devPort) openBrowser(server.url);

    let closing = false;
    const shutdown = async () => {
        if (closing) process.exit(1); // segundo Ctrl+C: sai na hora
        closing = true;
        console.log(`\n${t('srv.cli.stopping')}`);
        await server.close();
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    process.on('SIGHUP', shutdown);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
