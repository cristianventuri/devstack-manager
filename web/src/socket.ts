import type { ServerMessage } from "./api/types";

type Handlers = { onMessage: (msg: ServerMessage) => void; onStatus: (connected: boolean) => void };

/** WebSocket com reconexão automática. A cada (re)conexão o servidor manda um "hello" com o estado completo. */
class Socket {
  private ws: WebSocket | null = null;
  private handlers: Handlers | null = null;
  private retry = 0;

  connect(handlers: Handlers) {
    this.handlers = handlers;
    this.open();
  }

  send(message: object) {
    // Fora do ar a mensagem é descartada: no "hello" seguinte os terminais se inscrevem de novo.
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private open() {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.handlers?.onStatus(true);
    };
    ws.onmessage = (event) => this.handlers?.onMessage(JSON.parse(event.data));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.handlers?.onStatus(false);
      setTimeout(() => this.open(), Math.min(5000, 400 * 2 ** this.retry++));
    };
  }
}

export const socket = new Socket();
