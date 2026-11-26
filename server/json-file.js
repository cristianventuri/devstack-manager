import fs from 'fs/promises';
import path from 'path';

const queues = new Map();

/**
 * Grava JSON de forma atômica (tmp + rename). Gravações no mesmo arquivo entram numa fila:
 * duas em paralelo disputariam o mesmo tmp e podiam deixar o arquivo corrompido.
 */
export function writeJsonFile(file, data) {
    const write = async () => {
        await fs.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(data, null, 2));
        await fs.rename(tmp, file);
    };
    const next = (queues.get(file) ?? Promise.resolve()).catch(() => {}).then(write);
    queues.set(file, next);
    return next;
}
