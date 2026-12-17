import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ArrowLeft, Copy, Download } from "lucide-react";
import { askInstall, installEvent, onInstallChange } from "./prompt";
import { guides, platform } from "./platform";
import "./install.css";

const standalone = () =>
  matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone === true;

export default function InstallPage({ onClose }) {
  const event = useSyncExternalStore(onInstallChange, installEvent);
  const [installed] = useState(standalone);
  const [device, choose] = useState(() => platform(navigator));
  const [message, say] = useState("");
  const heading = useRef(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  async function install() {
    const outcome = await askInstall();
    say(
      outcome === "accepted"
        ? "Instalação aceita. Procure o CineCorp entre os seus apps."
        : outcome === "dismissed"
          ? "Instalação cancelada. Você ainda pode usar o menu do navegador."
          : "O navegador não abriu a instalação. Siga os passos abaixo.",
    );
    heading.current?.focus({ preventScroll: true });
  }
  async function copy() {
    const address = location.origin + "/";
    try {
      await navigator.clipboard.writeText(address);
      say("Endereço copiado.");
    } catch {
      say("Copie o endereço: " + address);
    }
  }
  return (
    <main className="installPage">
      {onClose && (
        <button className="installBack" onClick={onClose}>
          <ArrowLeft size={18} aria-hidden="true" />
          Voltar ao início
        </button>
      )}
      <div className="installHero">
        <img src="/install/icon-192.png" alt="" width="112" height="112" />
        <div>
          <div className="eyebrow">
            <span aria-hidden="true">///</span> NO SEU APARELHO
          </div>
          <h2 ref={heading} tabIndex={-1}>
            Instalar o CineCorp
          </h2>
          <p>
            Abra pelo ícone, em janela própria e sem loja de aplicativos. Os
            vídeos continuam vindo da internet. Nenhum filme fica salvo no
            aparelho.
          </p>
          <div className="installActions">
            {installed ? (
              <p>
                <b>Você já está usando o CineCorp instalado.</b>
              </p>
            ) : event ? (
              <button className="primary" onClick={install}>
                <Download size={18} aria-hidden="true" />
                Instalar agora
              </button>
            ) : (
              <p>
                Este navegador não ofereceu a instalação automática. Siga os
                passos do seu aparelho.
              </p>
            )}
            <button className="secondary" onClick={copy}>
              <Copy size={17} aria-hidden="true" />
              Copiar endereço
            </button>
          </div>
          <p role="status">{message}</p>
        </div>
      </div>
      <div className="installChoice" role="group" aria-label="Aparelho">
        {Object.entries(guides).map(([key, guide]) => (
          <button
            key={key}
            aria-pressed={device === key}
            onClick={() => choose(key)}
          >
            {guide.label}
          </button>
        ))}
      </div>
      <div className="installGuides">
        {guides[device].browsers.map((browser) => (
          <section key={browser.name}>
            <h3>{browser.name}</h3>
            <ol>
              {browser.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <section className="installHelp">
        <h3>Se a opção não aparecer</h3>
        <p>
          Os nomes mudam conforme a versão do navegador. Saia da janela anônima,
          atualize o navegador e recarregue a página. Links abertos dentro de
          redes sociais precisam ser abertos no navegador do aparelho. Você
          também pode salvar o CineCorp nos favoritos e usar o site normalmente.
        </p>
        <p>
          Para remover, desinstale como qualquer outro app. A sua conta não é
          apagada.
        </p>
      </section>
    </main>
  );
}
