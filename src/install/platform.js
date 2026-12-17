export function platform({
  userAgent = "",
  platform: os = "",
  maxTouchPoints = 0,
}) {
  if (/android/i.test(userAgent)) return "android";
  // O iPad se apresenta como Mac, mas tem tela de toque.
  if (
    /iphone|ipad|ipod/i.test(userAgent) ||
    (/mac/i.test(os) && maxTouchPoints > 1)
  )
    return "ios";
  return "desktop";
}
export const guides = {
  android: {
    label: "Android",
    browsers: [
      {
        name: "Chrome",
        steps: [
          "Toque no menu de três pontos.",
          "Escolha “Adicionar à tela inicial” e depois “Instalar”.",
          "Confirme. O ícone do CineCorp aparece junto dos outros apps.",
        ],
      },
      {
        name: "Samsung Internet",
        steps: [
          "Abra o menu do navegador.",
          "Escolha “Adicionar página a” e depois “Tela inicial”.",
          "Confirme para adicionar.",
        ],
      },
      {
        name: "Firefox",
        steps: [
          "Toque no menu de três pontos.",
          "Escolha a opção de adicionar à tela inicial.",
          "Confirme para adicionar.",
        ],
      },
    ],
  },
  ios: {
    label: "iPhone e iPad",
    browsers: [
      {
        name: "Safari",
        steps: [
          "Toque em Compartilhar. Se o botão não aparecer, abra antes o menu de três pontos.",
          "Role as opções e toque em “Adicionar à Tela de Início”.",
          "Se houver a opção de abrir como app, deixe ativada. Toque em “Adicionar”.",
        ],
      },
      {
        name: "Chrome, Edge e Firefox",
        steps: [
          "Abra o menu de compartilhar do navegador.",
          "Toque em “Adicionar à Tela de Início”.",
          "Se a opção não aparecer, abra este endereço no Safari.",
        ],
      },
    ],
  },
  desktop: {
    label: "Computador",
    browsers: [
      {
        name: "Chrome",
        steps: [
          "Clique no ícone de instalar, no fim da barra de endereço.",
          "Sem o ícone, abra o menu de três pontos, “Transmitir, salvar e compartilhar” e “Instalar página como app”.",
          "Confirme em “Instalar”.",
        ],
      },
      {
        name: "Edge",
        steps: [
          "Clique no ícone de aplicativo disponível, na barra de endereço.",
          "Sem o ícone, abra o menu de três pontos, procure “Aplicativos” e escolha instalar este site.",
          "Confirme em “Instalar”.",
        ],
      },
      {
        name: "Safari no Mac",
        steps: [
          "Requer macOS Sonoma ou mais recente.",
          "No menu Arquivo, escolha “Adicionar ao Dock”.",
          "Confirme em “Adicionar”.",
        ],
      },
      {
        name: "Firefox",
        steps: [
          "No Windows, as versões recentes mostram um ícone de app na barra de endereço. Clique nele e adicione à barra de tarefas.",
          "No Mac e no Linux, o Firefox não instala sites. Salve nos favoritos com Ctrl+D ou Command+D.",
        ],
      },
    ],
  },
};
