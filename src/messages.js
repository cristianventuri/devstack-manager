import { addMessages } from './i18n.js';

addMessages({
    'pt-BR': {
        'docker.unavailable': 'docker indisponível',

        'shell.cannotAccessProject': 'Erro: não foi possível acessar o projeto {name}',
        'shell.nvmUseFailed': 'Aviso: nvm use falhou para .nvmrc',
        'shell.fnmUseFailed': 'Aviso: fnm use falhou para .nvmrc/.node-version',
        'shell.nodeUseFailed': 'Aviso: não foi possível ativar o Node {version} definido na stack (instale com: {manager} install {version})',
        'shell.startingScript': 'Iniciando script {script}...',

        'ports.freeing': 'Liberando porta {port}...',
        'ports.freed': 'Porta {port} liberada.',
        'ports.notFreed': 'Nenhum processo encontrado usando a porta {port} ou falha ao liberar.',
    },
    en: {
        'docker.unavailable': 'docker unavailable',

        'shell.cannotAccessProject': 'Error: could not access project {name}',
        'shell.nvmUseFailed': 'Warning: nvm use failed for .nvmrc',
        'shell.fnmUseFailed': 'Warning: fnm use failed for .nvmrc/.node-version',
        'shell.nodeUseFailed': 'Warning: could not activate Node {version} set in the stack (install it with: {manager} install {version})',
        'shell.startingScript': 'Starting script {script}...',

        'ports.freeing': 'Freeing port {port}...',
        'ports.freed': 'Port {port} freed.',
        'ports.notFreed': 'No process found using port {port}, or it could not be freed.',
    },
    es: {
        'docker.unavailable': 'docker no disponible',

        'shell.cannotAccessProject': 'Error: no se pudo acceder al proyecto {name}',
        'shell.nvmUseFailed': 'Aviso: nvm use falló para .nvmrc',
        'shell.fnmUseFailed': 'Aviso: fnm use falló para .nvmrc/.node-version',
        'shell.nodeUseFailed': 'Aviso: no se pudo activar el Node {version} definido en la stack (instálalo con: {manager} install {version})',
        'shell.startingScript': 'Iniciando script {script}...',

        'ports.freeing': 'Liberando el puerto {port}...',
        'ports.freed': 'Puerto {port} liberado.',
        'ports.notFreed': 'No se encontró ningún proceso usando el puerto {port} o falló al liberarlo.',
    },
});
