import headless from '@xterm/headless';

const { Terminal } = headless;

// Cores informadas a quem pergunta (OSC 10/11/12): as mesmas do tema do terminal no navegador.
const PALETTES = {
    dark: { 10: 'd4d4/d4d4/d8d8', 11: '0c0c/0c0c/0f0f', 12: 'ffff/5656/2222' },
    light: { 10: '2727/2727/2a2a', 11: 'fafa/fafa/fafa', 12: 'ffff/5656/2222' },
};
let palette = PALETTES.dark;

/** Tema da interface: CLIs que perguntam a cor de fundo escolhem cores legíveis. */
export function setTerminalTheme(theme) {
    palette = PALETTES[theme] ?? PALETTES.dark;
}

/**
 * Emulador sem tela que acompanha a saída de uma sessão e responde às consultas que os
 * programas fazem ao terminal (posição do cursor, atributos, cores). Responder aqui, e não
 * no navegador, garante uma única resposta, na hora, mesmo sem nenhuma aba aberta; e nada
 * é respondido de novo quando o histórico é reexibido.
 */
export class TerminalResponder {
    constructor(cols, rows, reply) {
        this.term = new Terminal({ cols, rows, scrollback: 0, allowProposedApi: true });
        this.term.onData(reply);
        for (const code of [10, 11, 12]) {
            this.term.parser.registerOscHandler(code, (data) => {
                if (data !== '?') return false;
                reply(`\x1b]${code};rgb:${palette[code]}\x1b\\`);
                return true;
            });
        }
    }

    write(data) {
        this.term.write(data);
    }

    resize(cols, rows) {
        try {
            this.term.resize(cols, rows);
        } catch {}
    }

    dispose() {
        this.term.dispose();
    }
}
