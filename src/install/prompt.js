// Guarda o convite de instalação do navegador sem esconder a interface dele.
let event = null;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    event = e;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    event = null;
    emit();
  });
}
export const installEvent = () => event;
export function onInstallChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
// Cada convite só pode ser usado uma vez.
export async function askInstall() {
  const current = event;
  if (!current) return "unavailable";
  event = null;
  try {
    await current.prompt();
    return (await current.userChoice).outcome;
  } catch {
    return "unavailable";
  } finally {
    emit();
  }
}
