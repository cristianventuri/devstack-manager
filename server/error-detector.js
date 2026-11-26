const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

const ERROR_PATTERNS = [
    /\bnpm ERR!/,
    /\berror TS\d+/i,
    /\bERROR\b/,                                   // Nest, Angular/esbuild, webpack "ERROR in"
    /\[error\]/i,                                  // sbt / Play
    /^\s*(?:error|fatal)\b\s*(?:\[[^\]]*\])?\s*[:!]/i,
    /\b[A-Z]\w*(?:Error|Exception)\b(?:\s*\[[^\]]+\])?:/, // TypeError:, PrismaClientKnownRequestError:
    /\bUnhandled\w*Rejection\b/,
    /\bE(?:ADDRINUSE|CONNREFUSED|ACCES)\b/,
    /^\s*FAIL\s/,                                  // jest
];
const FALSE_POSITIVES = /\b0 errors?\b|\bno errors?\b|\berrors?:\s*0\b|\bwithout errors?\b/i;
// Lines that belong to the error above them: stack frames, indented details, code frames, carets.
const CONTINUATION = /^\s+\S|^\s*at\s|^\s*\^+\s*$|^\s*\d+\s*[|│]/;

const MAX_BLOCKS = 200;
const MAX_BLOCK_LINES = 60;
const CONTEXT_LINES = 6;

export function stripAnsi(text) {
    return text.replace(ANSI, '');
}

function isErrorLine(line) {
    return !FALSE_POSITIVES.test(line) && ERROR_PATTERNS.some(re => re.test(line));
}

// Groups repeated errors (same message, different timestamps/ids).
function signature(line) {
    return line.replace(/\d+/g, '#').trim();
}

/**
 * Turns a terminal output stream into error blocks: the error line, the lines
 * that continue it (stack trace, code frame) and a few lines of context before it.
 */
export class ErrorDetector {
    constructor() {
        this.blocks = [];
        this.partial = '';
        this.recent = [];
        this.current = null;
        this.pendingBlanks = 0;
        this.seq = 0;
    }

    /** Returns true when the block list changed. */
    push(chunk) {
        const text = this.partial + stripAnsi(chunk);
        const lines = text.split('\n');
        this.partial = lines.pop();
        // Progress bars rewrite the same line with \r; only the last version matters.
        if (this.partial.length > 4000) this.partial = this.partial.slice(-4000);

        let changed = false;
        for (let line of lines) {
            line = line.replace(/\r$/, '');
            const cr = line.lastIndexOf('\r');
            if (cr >= 0) line = line.slice(cr + 1);
            if (this._consume(line)) changed = true;
            this.recent.push(line);
            if (this.recent.length > CONTEXT_LINES) this.recent.shift();
        }
        return changed;
    }

    _consume(line) {
        if (isErrorLine(line)) {
            const sig = signature(line);
            const last = this.blocks[this.blocks.length - 1];
            if (last && last.signature === sig) {
                last.count += 1;
                last.lastAt = Date.now();
                last.lines = [line];
                this.current = last;
            } else {
                this.current = {
                    id: ++this.seq,
                    signature: sig,
                    at: Date.now(),
                    lastAt: Date.now(),
                    count: 1,
                    context: this.recent.filter(l => l.trim()),
                    lines: [line],
                };
                this.blocks.push(this.current);
                if (this.blocks.length > MAX_BLOCKS) this.blocks.shift();
            }
            this.pendingBlanks = 0;
            return true;
        }

        if (!this.current) return false;
        if (!line.trim()) {
            if (++this.pendingBlanks > 2) this.current = null;
            return false;
        }
        if (CONTINUATION.test(line) && this.current.lines.length < MAX_BLOCK_LINES) {
            for (; this.pendingBlanks > 0; this.pendingBlanks--) this.current.lines.push('');
            this.current.lines.push(line);
            return true;
        }
        this.current = null;
        this.pendingBlanks = 0;
        return false;
    }

    list() {
        return this.blocks.map(({ signature, ...block }) => block);
    }

    clear() {
        this.blocks = [];
        this.current = null;
    }
}
