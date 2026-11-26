import { t } from './i18n.js';
import './messages.js';

export function shellQuote(str) {
    return `'${String(str).replace(/'/g, `'\\''`)}'`;
}

/** Versões aceitas pelo nvm/fnm: 20, v22.11.0, lts/iron, node. */
export const NODE_VERSION = /^(?:v?\d+(?:\.\d+){0,2}|lts\/[\w*-]+|node)$/;

/**
 * Loads nvm/fnm, enters the project folder and switches to the Node version
 * declared in .nvmrc/.node-version (when present). Without those files,
 * `fallbackVersion` (the one set for the project in a stack) is used instead.
 */
export function nodeSetupScript(proj, fallbackVersion = null) {
    const q = shellQuote;
    const fallback = fallbackVersion
        ? `
elif command -v nvm >/dev/null 2>&1; then
  nvm use ${q(fallbackVersion)} || echo ${q(t('shell.nodeUseFailed', { version: fallbackVersion, manager: 'nvm' }))};
elif command -v fnm >/dev/null 2>&1; then
  fnm use ${q(fallbackVersion)} || echo ${q(t('shell.nodeUseFailed', { version: fallbackVersion, manager: 'fnm' }))};`
        : '';
    return `[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" 2>/dev/null;
if command -v fnm >/dev/null 2>&1; then eval "$(fnm env)" 2>/dev/null || true; fi
cd ${q(proj.path)} || { echo ${q(t('shell.cannotAccessProject', { name: proj.name }))}; exit 1; }
if [ -f .nvmrc ] || [ -f .node-version ]; then
  if command -v nvm >/dev/null 2>&1 && [ -f .nvmrc ]; then
    nvm use || echo ${q(t('shell.nvmUseFailed'))};
  elif command -v fnm >/dev/null 2>&1; then
    fnm use || echo ${q(t('shell.fnmUseFailed'))};
  fi${fallback}
fi`;
}

export function buildScriptCommand(proj, scriptName, runner = 'npm', nodeVersion = null) {
    return `${nodeSetupScript(proj, nodeVersion)}
echo ${shellQuote(t('shell.startingScript', { script: scriptName }))}
${runner} run ${shellQuote(scriptName)}`;
}
