import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import es from "./locales/es.json";
import ptBR from "./locales/pt-BR.json";

export type Locale = "pt-BR" | "en" | "es";
export const LOCALES: Locale[] = ["pt-BR", "en", "es"];
const STORAGE_KEY = "devstack_locale";

/** Última escolha neste navegador; sem escolha, o idioma do navegador. */
function detectLocale(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) as Locale | null;
    if (stored && LOCALES.includes(stored)) return stored;
  } catch {
    // localStorage indisponível
  }
  for (const language of navigator.languages ?? [navigator.language]) {
    const base = language.toLowerCase().split("-")[0];
    if (base === "pt") return "pt-BR";
    if (base === "en" || base === "es") return base;
  }
  return "pt-BR";
}

i18n.use(initReactI18next).init({
  resources: { "pt-BR": { translation: ptBR }, en: { translation: en }, es: { translation: es } },
  lng: detectLocale(),
  fallbackLng: "pt-BR",
  interpolation: { escapeValue: false },
});
document.documentElement.lang = i18n.language;

export function applyLocale(locale: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // localStorage indisponível: vale só nesta sessão.
  }
  document.documentElement.lang = locale;
  return i18n.changeLanguage(locale);
}

export default i18n;
