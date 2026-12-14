# Cine Pompeia Nova

Projeto independente em React, Vite, Three.js, Fastify e SQLite. Use o arquivo **Abrir Cine Pompeia.cmd** no Windows para abrir a versão instalada. O serviço local escuta em http://127.0.0.1:4173 e usa a internet para carregar os filmes.

## Uso

- Clique no avatar no topo para entrar ou criar conta. Cada personagem tem um retrato no atlas `public/elenco.png` e um modelo geométrico animado em `src/Scene.jsx`. A geração dos retratos está documentada em [prompt.md](prompt.md).
- Abra o título em destaque ou um cartaz para ver detalhes. O botão Minha lista salva o filme. Contas e histórico ficam no arquivo local `cine.sqlite`. Não há recuperação por e-mail.
- No player, use espaço para pausar, setas para saltar 10 segundos, F para tela cheia e Esc para voltar. A posição é salva a cada dez segundos e na saída para usuários conectados.
- Em Assistir junto, escolha o filme e entre antes de enviar o link. A primeira conexão assume os controles. Cada sala aceita até 12 conexões e desaparece ao esvaziar. No endereço local, use janelas do mesmo computador.
- Para conectar outros dispositivos, o servidor aceita um proxy HTTPS no mesmo host com a variável PUBLIC_ORIGIN definida como a origem HTTPS exata. Preserve o cabeçalho Host e encaminhe WebSocket e Range. Essa configuração externa não foi publicada nem testada. Use uma instância com disco persistente. Revise os direitos sobre mídia e imagens antes de publicar.

## Desenvolvimento

Testado com Node 26.12.1 e Chrome. Em nova instalação, execute em ordem os comandos abaixo.

```sh
npm ci
npm run catalog
npm run build
npm start
```

O catálogo usa o endpoint público do Worker do Cine Pompeia e arte do catálogo, incluindo imagens do TMDB. Não usa arquivos nem credenciais da instalação anterior. O aplicativo guarda metadados e imagens localmente, preserva a ordem da seleção e mantém as rotas de streaming em `streams.json`, ignorado pelo Git. O comando de catálogo requer que os títulos atuais continuem disponíveis. Em caso de remoção, revise os IDs e as seleções em src/main.jsx antes de substituir o catálogo. Após alterações, repita o build e reinicie o servidor.

A rota de mídia transmite os bytes sob demanda. Disponibilidade, áudio e vídeo dependem do Worker e dos formatos aceitos pelo navegador. Sem transcodificação local. Carros e Pinóquio usam o próprio cartaz nos detalhes por falta de imagem horizontal.

## Validação

- `npm run lint` verifica formatação com Prettier. O build valida a compilação.
- `npm test` testa a API com SQLite em memória.
- `npm run smoke` abre Chrome pelo Playwright em servidor isolado com banco em memória. Usa mídia real para testar conta, lista, reprodução, retomada e sala entre duas janelas.
- `node preview.mjs` captura a interface no servidor local em desktop e celular e confere as prévias de avatar.
