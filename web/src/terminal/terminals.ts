import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal, type ITheme } from "@xterm/xterm";
import { copyText } from "../lib/clipboard";
import { socket } from "../socket";

const DARK_THEME: ITheme = {
  background: "#0c0c0f",
  foreground: "#d4d4d8",
  cursor: "#ff5622",
  cursorAccent: "#0c0c0f",
  selectionBackground: "rgba(255, 86, 34, 0.32)",
  black: "#27272a",
  red: "#f87171",
  green: "#4ade80",
  yellow: "#facc15",
  blue: "#60a5fa",
  magenta: "#c084fc",
  cyan: "#22d3ee",
  white: "#e4e4e7",
  brightBlack: "#71717a",
  brightRed: "#fca5a5",
  brightGreen: "#86efac",
  brightYellow: "#fde047",
  brightBlue: "#93c5fd",
  brightMagenta: "#d8b4fe",
  brightCyan: "#67e8f9",
  brightWhite: "#fafafa",
};

const LIGHT_THEME: ITheme = {
  background: "#fbfbfc",
  foreground: "#27272a",
  cursor: "#ec4512",
  cursorAccent: "#fbfbfc",
  selectionBackground: "rgba(255, 86, 34, 0.22)",
  black: "#27272a",
  red: "#dc2626",
  green: "#15803d",
  yellow: "#a16207",
  blue: "#2563eb",
  magenta: "#9333ea",
  cyan: "#0e7490",
  // "branco" do ANSI precisa continuar legível sobre fundo claro
  white: "#71717a",
  brightBlack: "#52525b",
  brightRed: "#ef4444",
  brightGreen: "#16a34a",
  brightYellow: "#ca8a04",
  brightBlue: "#3b82f6",
  brightMagenta: "#a855f7",
  brightCyan: "#0891b2",
  brightWhite: "#a1a1aa",
};

let currentTheme = DARK_THEME;

const SEARCH_DECORATIONS = {
  matchBackground: "#ff562240",
  matchBorder: "#ff562280",
  matchOverviewRuler: "#ff5622",
  activeMatchBackground: "#ff5622",
  activeMatchColorOverviewRuler: "#ff5622",
};

/**
 * Respostas automáticas do xterm a consultas do programa: posição do cursor, atributos do
 * terminal, cores (OSC), DCS/DECRPM, status e tamanho. Quem responde é o servidor; se o
 * navegador também respondesse, o programa receberia em duplicidade (e de novo a cada vez
 * que o histórico é reexibido), quebrando prompts interativos.
 */
const TERMINAL_REPLY =
  /^(?:\x1b\[\d+;\d+R|\x1b\[[?>=]?[\d;]*c|\x1b\][\s\S]*?(?:\x07|\x1b\\)|\x1bP[\s\S]*?\x1b\\|\x1b\[\??[\d;]*\$y|\x1b\[\d*n|\x1b\[[\d;]*t)+$/;

type Entry = {
  term: Terminal;
  fit: FitAddon;
  search: SearchAddon;
  host: HTMLDivElement;
  opened: boolean;
  size: string;
};

/**
 * Instâncias do xterm vivem fora do React: trocar de aba só move o elemento,
 * sem perder histórico nem re-renderizar milhares de linhas.
 */
const entries = new Map<string, Entry>();
let onSearchShortcut: () => void = () => {};

export function setSearchShortcut(handler: () => void) {
  onSearchShortcut = handler;
}

function handleKey(term: Terminal, event: KeyboardEvent) {
  if (event.type !== "keydown") return true;
  const key = event.key.toLowerCase();
  // Ctrl+C copia quando há seleção (como no VS Code); sem seleção segue como interrupção.
  if (event.ctrlKey && key === "c" && (event.shiftKey || term.hasSelection())) {
    void copyText(term.getSelection());
    term.clearSelection();
    return false;
  }
  if (event.ctrlKey && key === "v") return false; // deixa o navegador disparar o "paste" nativo
  if (event.ctrlKey && event.shiftKey && key === "f") {
    onSearchShortcut();
    return false;
  }
  if (event.ctrlKey && key === "`") return false; // atalho global do painel
  return true;
}

function ensure(id: string, interactive: boolean): Entry {
  const existing = entries.get(id);
  if (existing) return existing;

  const term = new Terminal({
    fontFamily: "'JetBrains Mono Variable', ui-monospace, monospace",
    fontSize: 12.5,
    lineHeight: 1.3,
    cursorBlink: interactive,
    cursorStyle: interactive ? "bar" : "underline",
    disableStdin: !interactive,
    scrollback: 10000,
    allowProposedApi: true,
    theme: currentTheme,
  });
  const fit = new FitAddon();
  const search = new SearchAddon();
  term.loadAddon(fit);
  term.loadAddon(search);
  term.loadAddon(new WebLinksAddon((_event, uri) => window.open(uri, "_blank", "noopener")));
  term.attachCustomKeyEventHandler((event) => handleKey(term, event));
  term.onData((data) => {
    if (!TERMINAL_REPLY.test(data)) socket.send({ type: "input", id, data });
  });

  const host = document.createElement("div");
  host.style.height = "100%";
  const entry: Entry = { term, fit, search, host, opened: false, size: "" };
  entries.set(id, entry);
  socket.send({ type: "subscribe", id });
  return entry;
}

/** Coloca o terminal da sessão dentro de `parent`. Retorna a função que o retira (sem destruir). */
export function attachTerminal(id: string, parent: HTMLElement, interactive: boolean) {
  const entry = ensure(id, interactive);
  parent.appendChild(entry.host);
  if (!entry.opened) {
    entry.term.open(entry.host);
    entry.opened = true;
  }
  fitTerminal(id);
  return () => {
    if (entry.host.parentElement === parent) parent.removeChild(entry.host);
  };
}

export function setTerminalTheme(theme: "dark" | "light") {
  currentTheme = theme === "light" ? LIGHT_THEME : DARK_THEME;
  for (const entry of entries.values()) entry.term.options.theme = currentTheme;
}

export function fitTerminal(id: string) {
  const entry = entries.get(id);
  if (!entry?.opened || !entry.host.isConnected || !entry.host.clientWidth) return;
  try {
    entry.fit.fit();
  } catch {
    return;
  }
  const size = `${entry.term.cols}x${entry.term.rows}`;
  if (size !== entry.size) {
    entry.size = size;
    socket.send({ type: "resize", id, cols: entry.term.cols, rows: entry.term.rows });
  }
}

export function writeTerminal(id: string, data: string) {
  entries.get(id)?.term.write(data);
}

export function replayTerminal(id: string, data: string) {
  const entry = entries.get(id);
  if (!entry) return;
  entry.term.reset();
  entry.term.write(data);
}

/** Após reconectar: o servidor reenvia o histórico de cada terminal inscrito. */
export function resubscribeAll() {
  for (const [id, entry] of entries) {
    entry.size = "";
    socket.send({ type: "subscribe", id });
    fitTerminal(id);
  }
}

export function disposeMissing(ids: Set<string>) {
  for (const [id, entry] of entries) {
    if (ids.has(id)) continue;
    entry.term.dispose();
    entries.delete(id);
    socket.send({ type: "unsubscribe", id });
  }
}

export function focusTerminal(id: string) {
  entries.get(id)?.term.focus();
}

export function clearTerminal(id: string) {
  entries.get(id)?.term.clear();
}

/** Texto visível + histórico, sem códigos de cor, pronto para colar num chat/issue. */
export function terminalText(id: string) {
  const entry = entries.get(id);
  if (!entry) return "";
  const buffer = entry.term.buffer.active;
  const lines: string[] = [];
  for (let i = 0; i < buffer.length; i++) {
    const line = buffer.getLine(i);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  return lines.join("\n").trimEnd();
}

export function selectionText(id: string) {
  return entries.get(id)?.term.getSelection() ?? "";
}

export function searchTerminal(id: string, query: string, direction: "next" | "previous") {
  const entry = entries.get(id);
  if (!entry || !query) return false;
  const options = { caseSensitive: false, decorations: SEARCH_DECORATIONS };
  return direction === "next" ? entry.search.findNext(query, options) : entry.search.findPrevious(query, options);
}

export function clearSearch(id: string) {
  entries.get(id)?.search.clearDecorations();
}
