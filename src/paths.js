import os from 'os';
import path from 'path';

const CONFIG_HOME = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');

export const CONFIG_DIR = path.join(CONFIG_HOME, 'devstack-manager');
export const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
export const STACKS_FILE = path.join(CONFIG_DIR, 'stacks.json');
export const LOG_DIR = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'devstack-manager');
