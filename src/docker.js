import { execFile } from 'child_process';
import { t } from './i18n.js';
import './messages.js';

/**
 * Lists all docker containers (running and stopped).
 * Resolves to { ok: true, containers } or { ok: false, error }.
 */
export function listContainers() {
    return new Promise((resolve) => {
        execFile('docker', ['ps', '-a', '--format', '{{json .}}'], { timeout: 8000 }, (err, stdout, stderr) => {
            if (err) {
                const msg = (stderr || err.message || '').trim().split('\n')[0];
                resolve({ ok: false, error: msg || t('docker.unavailable') });
                return;
            }
            const containers = [];
            for (const line of stdout.split('\n')) {
                if (!line.trim()) continue;
                try {
                    const c = JSON.parse(line);
                    containers.push({
                        id: c.ID,
                        name: c.Names,
                        image: c.Image,
                        state: c.State,   // running | exited | paused | restarting | created | dead
                        status: c.Status, // "Up 2 hours", "Exited (0) 3 days ago"...
                        ports: c.Ports,
                        compose: composeInfo(parseLabels(c.Labels)),
                    });
                } catch {
                    // ignore malformed lines
                }
            }
            // Running first, then alphabetical
            containers.sort((a, b) => {
                const ar = a.state === 'running' ? 0 : 1;
                const br = b.state === 'running' ? 0 : 1;
                return ar - br || a.name.localeCompare(b.name);
            });
            resolve({ ok: true, containers });
        });
    });
}

// `docker ps` joins labels with commas, but values can contain commas too (compose config_files list).
function parseLabels(str) {
    const labels = {};
    let lastKey = null;
    for (const part of (str || '').split(',')) {
        const eq = part.indexOf('=');
        if (eq > 0 && /^[\w.-]+$/.test(part.slice(0, eq))) {
            lastKey = part.slice(0, eq);
            labels[lastKey] = part.slice(eq + 1);
        } else if (lastKey) {
            labels[lastKey] += `,${part}`;
        }
    }
    return labels;
}

function composeInfo(labels) {
    const project = labels['com.docker.compose.project'];
    const service = labels['com.docker.compose.service'];
    if (!project || !service) return null;
    return {
        project,
        service,
        workingDir: labels['com.docker.compose.project.working_dir'] || null,
        configFiles: (labels['com.docker.compose.project.config_files'] || '').split(',').filter(Boolean),
    };
}
