import { WebSocketServer } from 'ws';

/**
 * WebSocket hub: pushes state changes to every browser and streams terminal output
 * only to the clients that subscribed to that terminal.
 *
 * Client -> server: subscribe | unsubscribe | input | resize | prefs (idioma e tema)
 * Server -> client: hello | sessions | projects | docker | stacks | toast | replay | data | errors
 */
export class RealtimeHub {
    constructor(app) {
        this.app = app;
        this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
        this.clients = new Set();
        this.pending = new Map();
        this.flushTimer = null;

        this.wss.on('connection', (ws) => this._onConnection(ws));
        app.on('broadcast', (message) => this.broadcast(message));
        app.sessions.on('data', (id, data) => this._queue(id, data));
        app.sessions.on('replay', (id) => this._replayToSubscribers(id));
        app.sessions.on('errors', (id, errors) => this._sendToSubscribers(id, { type: 'errors', id, errors }));
        app.sessions.on('closed', (id) => this.pending.delete(id));
    }

    handleUpgrade(req, socket, head) {
        this.wss.handleUpgrade(req, socket, head, (ws) => this.wss.emit('connection', ws, req));
    }

    broadcast(message) {
        const raw = JSON.stringify(message);
        for (const client of this.clients) client.ws.send(raw);
    }

    close() {
        for (const client of this.clients) client.ws.terminate();
        this.wss.close();
    }

    _onConnection(ws) {
        const client = { ws, subs: new Set() };
        this.clients.add(client);
        ws.send(JSON.stringify({ type: 'hello', state: this.app.snapshot() }));

        ws.on('message', (raw) => {
            let msg;
            try {
                msg = JSON.parse(raw.toString());
            } catch {
                return;
            }
            const { sessions } = this.app;
            switch (msg.type) {
                case 'subscribe':
                    client.subs.add(msg.id);
                    this._flush(); // evita repetir no replay o que ainda está na fila
                    this._sendReplay(client, msg.id);
                    break;
                case 'unsubscribe':
                    client.subs.delete(msg.id);
                    break;
                case 'input':
                    if (typeof msg.data === 'string') sessions.input(msg.id, msg.data);
                    break;
                case 'resize':
                    sessions.resize(msg.id, msg.cols, msg.rows);
                    break;
                case 'prefs':
                    this.app.setClientPrefs(msg).catch(() => {});
                    break;
            }
        });
        ws.on('close', () => this.clients.delete(client));
        ws.on('error', () => this.clients.delete(client));
    }

    _sendReplay(client, id) {
        const replay = this.app.sessions.replay(id);
        if (replay) client.ws.send(JSON.stringify({ type: 'replay', id, ...replay }));
    }

    _replayToSubscribers(id) {
        this._flush();
        for (const client of this.clients) if (client.subs.has(id)) this._sendReplay(client, id);
    }

    _sendToSubscribers(id, message) {
        const raw = JSON.stringify(message);
        for (const client of this.clients) if (client.subs.has(id)) client.ws.send(raw);
    }

    // Agrupa a saída em janelas curtas: logs intensos viram poucas mensagens grandes.
    _queue(id, data) {
        this.pending.set(id, (this.pending.get(id) || '') + data);
        if (!this.flushTimer) this.flushTimer = setTimeout(() => this._flush(), 10);
    }

    _flush() {
        clearTimeout(this.flushTimer);
        this.flushTimer = null;
        for (const [id, data] of this.pending) this._sendToSubscribers(id, { type: 'data', id, data });
        this.pending.clear();
    }
}
