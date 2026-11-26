import fs from 'fs';
import { CONFIG_FILE } from './paths.js';

export const LOCALES = ['pt-BR', 'en', 'es'];

const catalogs = Object.fromEntries(LOCALES.map(locale => [locale, {}]));

/** Idioma escolhido na interface web (salvo nas configurações); sem isso, o do sistema (LANG). */
function detectLocale() {
    try {
        const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')).locale;
        if (LOCALES.includes(saved)) return saved;
    } catch {}
    const lang = (process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '').toLowerCase();
    if (lang.startsWith('es')) return 'es';
    if (lang.startsWith('en')) return 'en';
    return 'pt-BR';
}

let current = detectLocale();

/** Registra mensagens no formato { 'pt-BR': { chave: texto }, en: {...}, es: {...} }. */
export function addMessages(messages) {
    for (const locale of LOCALES) Object.assign(catalogs[locale], messages[locale]);
}

export function setLocale(locale) {
    if (LOCALES.includes(locale)) current = locale;
}

export function getLocale() {
    return current;
}

/** Texto traduzido; `{nome}` no texto é trocado por params.nome. Cai para pt-BR e depois para a própria chave. */
export function t(key, params = {}) {
    const template = catalogs[current][key] ?? catalogs['pt-BR'][key] ?? key;
    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
}
