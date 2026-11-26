import i18n from "../i18n";
import { pushToast } from "../store";

export async function copyText(text: string, message = i18n.t("common.copied")) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback para quando a Clipboard API não está disponível (contexto não seguro).
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  pushToast("success", message);
}
