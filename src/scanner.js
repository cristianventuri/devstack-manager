import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const APP_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/**
 * Scans ONLY the direct children of rootDir for package.json files.
 * Does not recurse deeper. Ignores node_modules, hidden directories and the DevStack Manager itself.
 */
export async function scanProjects(rootDir) {
    const projects = [];

    try {
        const entries = await fs.readdir(rootDir, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
            if (path.join(rootDir, entry.name) === APP_DIR) continue;

            const pkgPath = path.join(rootDir, entry.name, 'package.json');
            try {
                await fs.access(pkgPath);
                projects.push(pkgPath);
            } catch {
                // no package.json in this child dir, skip
            }
        }
    } catch {
        // rootDir not readable
    }

    return projects;
}
