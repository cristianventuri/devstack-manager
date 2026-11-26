import i18n, { applyLocale, type Locale } from "./i18n";
import { socket } from "./socket";
import { setState } from "./store";
import { setTerminalTheme } from "./terminal/terminals";

export type Theme = "dark" | "light" | "system";
export const THEMES: Theme[] = ["dark", "light", "system"];
// Lido também pelo script do index.html, antes da primeira pintura (evita piscar no tema errado).
const THEME_KEY = "devstack_theme";

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

export function storedTheme(): Theme {
  try {
    const value = localStorage.getItem(THEME_KEY) as Theme | null;
    return value && THEMES.includes(value) ? value : "dark";
  } catch {
    return "dark";
  }
}

export function resolveTheme(theme: Theme): "dark" | "light" {
  return theme === "system" ? (systemDark.matches ? "dark" : "light") : theme;
}

/** Idioma e tema efetivos vão para o servidor: avisos/logs no mesmo idioma e o tema informado aos programas. */
export function sendPrefsToServer() {
  socket.send({ type: "prefs", locale: i18n.language, theme: resolveTheme(storedTheme()) });
}

function paint(theme: Theme) {
  const resolved = resolveTheme(theme);
  document.documentElement.classList.toggle("dark", resolved === "dark");
  setTerminalTheme(resolved);
}

export function applyTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // localStorage indisponível: vale só nesta sessão.
  }
  setState({ theme });
  paint(theme);
  sendPrefsToServer();
}

export async function changeLocale(locale: Locale) {
  await applyLocale(locale);
  sendPrefsToServer();
}

/** Aplica o tema salvo e acompanha o sistema quando o tema é "system". */
export function initAppearance() {
  paint(storedTheme());
  systemDark.addEventListener("change", () => {
    if (storedTheme() === "system") {
      paint("system");
      sendPrefsToServer();
    }
  });
}
