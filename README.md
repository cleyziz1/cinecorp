# CineCorp

Projeto independente em React, Vite, Three.js, Fastify e SQLite. Use o arquivo **Abrir CineCorp.cmd** no Windows para abrir a versão instalada. O serviço local escuta em http://127.0.0.1:4173 e usa a internet para carregar os filmes.

## Uso

A aba Séries organiza o conteúdo da pasta Séries no Drive. Abra uma pasta por título e use subpastas de temporada ou arquivos com códigos como S02E03. Para instalar o CineCorp, use o botão no rodapé. Consulte o [guia de séries e instalação](docs/series-web.md).

Os destaques da página inicial alternam a cada sete segundos. Use os controles para pausar, retomar ou escolher um filme. A rotação para enquanto a aba ou o destaque estão fora de vista, quando há uma janela aberta ou durante a navegação pelo teclado na ficha. A rotação começa automaticamente, mesmo com redução de movimento (sem animação nesse modo). A página consulta o catálogo a cada minuto enquanto visível. Os filmes novos com arte entram após o destaque atual. Os pontos mostram grupos de sete, e as setas percorrem todo o conjunto.

Na aba Animes, busque pelo nome no Animes Online ou cole uma URL HTTPS de animesonlinecc.to ou de um vídeo do Vimeo ou YouTube. A rota GET /api/anime (Vercel e servidor local) lê as páginas públicas de busca, séries e episódios. Retorna títulos, navegação e o player incorporável do Blogger. A reprodução ocorre diretamente no provedor, sem retransmitir vídeos nem incorporar o site inteiro. Quando o provedor restringir a incorporação, use “Abrir no site”.

- Clique no avatar no topo para entrar ou criar conta. Cada personagem tem um retrato no atlas `public/elenco.png` e um modelo geométrico animado em `src/Scene.jsx`. A geração dos retratos está documentada em [prompt.md](prompt.md).
- Abra o título em destaque ou um cartaz para ver detalhes. O botão Minha lista salva o filme. Na versão local, contas e histórico ficam no arquivo local `cine.sqlite`. Não há recuperação por e-mail.
- No player, use espaço para pausar, setas para saltar 10 segundos, F para tela cheia e Esc para fechar as opções abertas ou voltar. Se a conexão da sala cair, o filme continua em modo individual. Use **Reconectar à sala** para voltar sem recarregar o vídeo. Votos, sugestões e confirmação de presença precisam ser enviados novamente. A posição é salva a cada dez segundos e na saída para usuários conectados.
- Em Assistir junto, escolha o filme e entre antes de enviar o link. A primeira conexão assume os controles. Cada sala aceita até 12 conexões e desaparece ao esvaziar. No endereço local, use janelas do mesmo computador.
- Para conectar outros dispositivos, o servidor aceita um proxy HTTPS no mesmo host com a variável PUBLIC_ORIGIN definida como a origem HTTPS exata. Preserve o cabeçalho Host e encaminhe WebSocket e Range. Essa configuração externa não foi publicada nem testada. Use uma instância com disco persistente. Revise os direitos sobre mídia e imagens antes de publicar.

## Biblioteca e sessões de filmes

Em **Filmes**, use Biblioteca para consultar o histórico, os títulos concluídos, os que você curtiu e os que ainda não viu. Combine com gênero, intervalo de anos, duração, nota, ordenação e coleções por título. A busca considera título e título original. Termos de até duas letras procuram o começo de cada palavra. Use os filtros separados para ano e gênero. Em **Mais filtros e buscas salvas**, use **Onde buscar** para incluir sinopse, elenco, direção e coleção. O Top 10 ordena por nota. As sugestões usam os gêneros dos filmes curtidos e vistos recentemente. Os tempos de 21 títulos que estavam sem duração vieram dos cabeçalhos MP4 e Matroska dos arquivos existentes, arredondados para minutos. Catálogos atualizados continuam tendo preferência.

A conta mantém lista, posição e duração. O fim do filme corresponde a posição zero com duração positiva. Remover do histórico zera os dois campos sem alterar a lista. `stamp` indica a última atualização. Quando o cliente envia `accountId` diferente da sessão, o servidor recusa a gravação com HTTP 409. No Worker, o identificador da biblioteca é derivado do objeto da conta. O navegador guarda separadamente avaliações pessoais, preferências extras, cenas, marcas e apelidos de amigos. Visitantes compartilham o histórico local de convidado do mesmo perfil de navegador. Limpar o armazenamento do navegador apaga os dados locais. O resumo do ano considera a última visualização de cada título.

Em **Opções**, carregue SRT ou VTT local de até 2 MB e ajuste tamanho, cor e atraso. A legenda é sobreposta à imagem dentro da página. A janela flutuante, quando disponível, mostra o vídeo nativo. No modo individual, marque o fim da abertura e o começo dos créditos no ponto atual. O próximo filme automático é opcional e tem contagem de dez segundos. O temporizador pausa a reprodução individual.

Em **Assistir junto**, a janela de convite permite salvar um evento de calendário e copiar um convite com o apelido de um amigo. Não envia mensagens nem reserva uma sala. Dentro da sala, abra **Opções e sessão**. Cada conexão tem um voto, uma sugestão e uma nota. A fila gera convites para os próximos filmes. Quem tem controle pode pausar para intervalo e retomar manualmente. Os sinais usam o WebSocket de filmes existente, com `action` contendo `kind` e `value` e uma resposta agregada `session`. Os dados são descartados ao desconectar. Só o anfitrião controla o relógio da sessão. Não há serviço de notificações, cobrança ou nova persistência no servidor.

## Segunda etapa de filmes no desktop

Na barra superior, **Seu CineCorp** abre novidades, preferências de fileiras, gêneros favoritos, retrospectiva local e reprodução privada. O tempo mede reprodução neste navegador a partir desta versão. Pausas e espera de dados ficam de fora. Em modo privado, a posição, o histórico e o tempo não são atualizados. O painel de atividade continua contando a aba sem identificar a pessoa.

A ficha aceita `/?filme=<id>` e `/#<id>`. O botão de compartilhamento usa a primeira forma. A seleção de filmes em destaque é editorial e aceita preferências pessoais. O Top 10 usa notas. Consulte [as fontes e limites das fichas](editorial/NOTAS.md). Use `npm run audit:catalog` para conferir campos, duplicatas e artes da cópia local sem rede. A auditoria não reproduz filmes.

Em **Minha lista**, crie coleções pela ficha, ordene, compartilhe títulos com um link e compare os títulos recebidos com seus favoritos. A cópia manual transfere coleções pessoais, marcações, avaliações e opções entre computadores. A cópia na conta tem limite de tamanho e requer confirmação. Para bibliotecas maiores há exportação em arquivo. O progresso e a lista principal da conta continuam automáticos.

Em **Segurança e sessões**, confirme e-mail e senha para gerar um código de recuperação de uso único. Guarde-o fora do site. Cada código novo substitui o anterior. A troca ou recuperação da senha invalida o código e as sessões. Sem código prévio não há recuperação automática. A API usa a rota de login com ações validadas e limite de tentativas. Não se deve informar senhas ou códigos no chat.

Em **Opções e sessão**, configure os participantes, use um apelido temporário ou uma reação. Em tela cheia, revele a lista no canto superior esquerdo com o mouse ou o teclado. Não há chat. O controle pode ser transferido ou compartilhado. Bloquear entrada evita novas conexões, inclusive reconexões. Remover encerra a conexão sem banimento permanente. A troca coletiva usa o mesmo código de convite com o ID do novo filme. O primeiro conectado assume o controle da nova sala. Uma falha de rede pode exigir reentrada pelo convite. Atualize o Worker antes de integrar o frontend.

O painel **Administração do CineCorp** requer `CINECORP_ADMIN_ID` com o identificador permanente da conta no ambiente correspondente. O Worker compara o ID da biblioteca da conta autenticada. O servidor local usa o ID do SQLite. Sem configuração o monitor fica desligado. A contagem agrega conexões WebSocket e players de filmes abertos. O último aviso voluntário de cada aba inclui somente filme e categoria e expira ao desconectar. A ausência de conexões não prova que o site está vazio. Antes de publicar, confira plano Free, confirmação do responsável, atividade e versão ativa. Mantenha o Worker anterior disponível para reversão. Não apague as classes, dados ou segredos.

Testes em [qa/README.md](qa/README.md). Use sempre uma exportação descartável para o harness. `node account-smoke.mjs` testa a autenticação apenas no emulador em 127.0.0.1 na porta 5198 com conta sintética. O emulador não configura privilégios reais.

## Desenvolvimento

Testado com Node 26.12.1 e Chrome. Em nova instalação, execute em ordem os comandos abaixo.

```sh
npm ci
npm run catalog
npm run build
npm start
```

O CineCorp lê diretamente a pasta Cine pompeia no Google Drive. CINECORP_READER é a conexão de leitura separada do Worker, com client_id, client_secret, refresh_token e folder em um JSON secreto. O Google concede drive.readonly para a conta. O indexador restringe a descoberta à pasta configurada e às pastas auxiliares de áudio, vídeo compatível e prévias. Só coloque na pasta monitorada vídeos que deseja disponibilizar no site. A pasta de MP4 continua reservada ao conversor.

O índice privado roda no objeto library-v1. A primeira consulta agenda verificações a cada 15 minutos. Com o site aberto, a atualização de catálogo consulta a pasta a partir de 90 segundos da última tentativa. O botão Sincronizar Drive agora exige autorização administrativa e respeita um intervalo de 12 segundos. Falhas de leitura, resposta vazia ou queda superior a 35% preservam a última lista válida. Consulte pendências no painel.

Arquivos restaurados retornam com a mesma identidade. Para trocar de cópia, use Título (ano) 1080p.mkv, por exemplo. A combinação exige título normalizado e ano iguais, duração próxima quando conhecida e uma única correspondência. A resolução medida tem prioridade sobre o nome. O índice guarda a referência anterior para reconhecer restaurações e nunca apaga arquivos. O servidor local usa as rotas públicas do próprio CineCorp. O adaptador antigo é usado apenas por testes com fonte injetada.

O player consulta o plano do arquivo selecionado. Aproveita MP4, áudio M4A em português e prévias já disponíveis no Drive. Novos arquivos dependem dos codecs aceitos no navegador. O comando npm run catalog mostra o inventário publicado sem gravar arquivos.

A rota de mídia transmite os bytes sob demanda. Disponibilidade, áudio e vídeo dependem do Worker e dos formatos aceitos pelo navegador. Sem transcodificação local. Carros e Pinóquio usam o próprio cartaz nos detalhes por falta de imagem horizontal.

## Validação

- `npm run lint` verifica formatação com Prettier. O build valida a compilação.
- `npm test` testa a API com SQLite em memória e mapa de mídia sintético. Basta instalar as dependências com Node 22.15 ou superior compatível com `module.registerHooks`. A suíte dispensa `npm run catalog`.
- `npm run smoke` abre Chrome pelo Playwright em servidor isolado com banco em memória. Usa mídia real para testar conta, lista, reprodução, retomada e sala entre duas janelas.
- `node preview.mjs` captura a interface no servidor local em desktop e celular e confere as prévias de avatar.

## Hospedagem do CineCorp

O build de produção usa Vite com o plugin da Cloudflare, Workers Static Assets, um Durable Object SQLite por conta e outro por sala com WebSocket. A mídia é lida pelo Worker do CineCorp diretamente do Drive. A conta local do Fastify não é transferida.

Após instalar as dependências e gerar o catálogo, use `npm run edge` e `npx cf deploy --prebuilt --dry-run`. Para testar o Worker localmente, execute `npx vite --host 127.0.0.1 --port 5197 --strictPort` e em outro terminal `npm run smoke -- --edge`. O teste cria uma conta somente no emulador local.

A publicação é manual pelo CLI cf com `npx cf deploy --prebuilt`, após verificar o plano Free e o destino cinecorp. O GitHub privado guarda o código. Não há Actions, contratação de domínio ou deploy automático. O plano Free compartilha as cotas da conta com outros Workers. Ao atingir limites gratuitos, operações podem falhar. Para reverter código, gere um novo build do commit anterior compatível com as classes persistentes, sem remover as classes nem apagar dados de produção.

## Vercel e Cloudflare

A integração Git da Vercel publica a interface em https://cinecorpomp.vercel.app a partir da main. As cinco rotas de conta passam pelo proxy da Vercel, com sessões separadas por domínio. Os dois sites usam a mesma base de contas. Vídeo e WebSocket vão direto para https://cinecorp.cz-santosf.workers.dev. Apenas a origem exata de produção da Vercel foi adicionada à lista de origens confiáveis. Não use URLs de preview para testar login de produção.

Em Perfil, escolha um dos nove avatares e edite o apelido. Em Configurações, selecione volume inicial, velocidade e resolução máxima de exibição. O seletor de versões aparece na reprodução individual quando o índice encontra cópias compatíveis. O navegador pode reduzir a resolução de exibição, sem diminuir o tráfego. Nas salas, o anfitrião usa 1×. A cada 750 ms, o espectador compara sua posição com a do anfitrião, estimando a latência dos dois trajetos até a sala. Até 55 ms de diferença, mantém 1×. Para desvios maiores, ajusta temporariamente a velocidade entre 0,95× e 1,05×. Acima de 400 ms, reposiciona o vídeo com proteção contra buscas repetidas. A pausa usa a posição exata enviada, sem compensar latência.

Nos quatro títulos recentes da Barbie (Portal Secreto, Sapatilhas Mágicas, A Princesa e a Pop Star e Butterfly), **Auto · IA** usa o [Anime4K CNN x2 S](https://github.com/bloc97/Anime4K/blob/7684e9586f8dcc738af08a1cdceb024cc184f426/glsl/Upscale/Anime4K_Upscale_CNN_x2_S.glsl) de bloc97, com licença MIT no arquivo GLSL. A GPU do espectador amostra o quadro em metade do tamanho de saída e a rede reconstrói o dobro, até 1920 × 1080 conforme a proporção e o limite do perfil. As duas resoluções no player indicam entrada e saída. A reconstrução pode suavizar texturas ou acentuar artefatos. Não cria uma cópia em HD no Drive. Sem WebGL 2 com suporte a buffers de ponto flutuante ou com perdas frequentes de quadros, o player tenta Leve. A escolha de nitidez nesses quatro filmes é salva separadamente das demais.

Passe o mouse na barra de posição para ver o horário e uma cena aproximada, inclusive como convidado. O CineCorp consulta a grade do filme em GET /api/play/:id/storyboard.jpg no primeiro uso. O cabeçalho X-Storyboard informa colunas, linhas e quantidade de cenas. Sem grade, o horário continua disponível. A prévia não altera a posição nem abre outro vídeo.

O player de filmes mostra a resolução recebida. Use **Usar original** para suspender um limite do perfil durante o filme. A opção **Nitidez** fica salva neste navegador. Auto aplica o filtro leve em vídeos com largura inferior a 1280 e altura inferior a 720. Original exibe o vídeo sem filtro. Leve e Forte ajustam o contraste dos contornos via WebGL, com ampliação de até 2× nas fontes menores. Isso consome recursos gráficos locais e não recupera detalhes perdidos. Se o filtro estiver indisponível, o vídeo continua no player nativo. Não há alteração no Drive, na faixa de áudio ou na sincronia.

## Assistir junto em Animes

**Em dupla · Grátis** é o catálogo padrão. Escolha uma série, use a lista de episódios e abra uma sala. Cada pessoa reproduz o vídeo no player oficial incorporado. A mensagem de relógio pode incluir o ID do episódio, e o convidado acompanha apenas trocas dentro da mesma série. Este fluxo dispensa extensões e compartilhamento de tela. O YouTube pode exibir anúncios ou limitar a disponibilidade por região.

A seleção em src/freeAnime.json foi feita a partir de links de canais oficiais encontrados na [Sessão Grátis](https://cosmonautageek.com/sessao-gratis/) e conferidos no YouTube. A busca é local. O catálogo guarda IDs públicos dos vídeos, sem cópias de mídia ou chave de API.

Abra o episódio, escolha **Assistir junto** e copie o convite privado. A outra pessoa abre o link e escolhe **Entrar na sala**. Só há uma vaga. Encerrar a sala ou sair da aba Animes fecha a transmissão. O convite não aparece em Lives.

Vimeo, Wikimedia Commons, arquivos locais e YouTube acompanham o relógio do anfitrião. Em **Todas as fontes**, filtre por provedor ou cole um link público do Vimeo que permita incorporação. Os curtas de src/shortFilms.json são reproduzidos diretamente pelo provedor. Para arquivos, cada participante escolhe a mesma cópia MP4 ou WebM no próprio aparelho. O convite usa uma impressão parcial do tamanho e das extremidades do arquivo para detectar enganos. O arquivo e o nome ficam no dispositivo. A sala usa o protocolo existente, sem retransmissão de mídia ou nova API paga.

 No Animes Online, **Assistir junto** usa dois players independentes. Em cada computador, baixe [a extensão do CineCorp](https://cinecorpomp.vercel.app/cinecorp-sync.zip), extraia a pasta e use a opção de carregar uma extensão sem compactação no modo de desenvolvedor do Chrome, Edge ou Brave. Recarregue a página e dê play uma vez em cada aparelho. O convite vale enquanto a sala estiver aberta. Próximo episódio e Episódio anterior trocam o vídeo dos dois na mesma aba. O navegador pode pedir play no novo vídeo. A extensão continua a mesma. Só o anfitrião pode enviar a mensagem episode com o identificador do episódio. O convidado resolve o player pela API do CineCorp e só volta a seguir o relógio após a troca.

O build da Vercel gera o ZIP a partir de extension/. A extensão só atua no CineCorp e no vídeo de youtube.googleapis.com incorporado pelo Blogger dentro dele. Ela usa eventos e controles do vídeo local. A sala transmite apenas o relógio e o estado de reprodução. Não há captura de tela nesse modo.

Para usar **Compartilhar player** como alternativa no Blogger, use Chrome ou Edge com captura de elemento no computador, escolha a aba atual e inclua o áudio. O convidado recebe a imagem do player e todo o áudio da aba por WebRTC. Não há acesso ao microfone nem envio da tela inteira. Uma rede que bloqueie conexões diretas pode impedir a transmissão. Não há relay TURN pago. O servidor local e o Worker usam WebSocket em /api/anime-room/:id/:role apenas para controle e negociação.

## Lives e vídeos

Em **Lives**, cole o link HTTPS de um canal da Twitch ou do Kick, de um vídeo gravado da Twitch ou de um vídeo, Short ou live do YouTube. Os players oficiais da Twitch e do Kick têm controles independentes por aba e não são recarregados automaticamente. A Twitch exige largura mínima de 400 px. Em telas menores, gire o celular ou use o link para a Twitch.

A sincronia automática vale para vídeos do YouTube com incorporação permitida e lives com retrocesso disponível. Use **Abrir segunda aba** no mesmo navegador, perfil e domínio. As abas começam a 50% de volume. Se houver eco, silencie a segunda aba. A aba principal controla pausa e retomada. Ao fechá-la, a próxima assume.

A coordenação é local por vídeo via Web Locks e BroadcastChannel, sem criar sala no servidor. A segunda aba confirma o desvio antes de reposicionar o player e aumenta o intervalo entre tentativas quando o vídeo não permite alcançar a posição. Anúncios, páginas suspensas e lives sem DVR podem impedir o alinhamento. Não sincroniza navegadores ou dispositivos distintos.

Após o build, rode `node live-smoke.mjs` para testar no Chrome com duas abas e players simulados.

### Fila e sala pública

Ao assistir, cole um link na fila e use **+**. As setas mudam a ordem, o ícone de lixeira remove e o nome toca o item escolhido. A fila comporta 20 próximos itens diferentes e dura durante a reprodução. O YouTube avança ao terminar. Na Twitch e no Kick, use **Próximo**. A fila não altera o vídeo atual até você pedir a troca ou ele terminar.

Por padrão a reprodução é privada. Quem escolher **Abrir sala pública** compartilha o conteúdo atual e a fila com quem entrar. Há uma sala pública de até 12 participantes, incluindo o anfitrião. Qualquer visitante em **Lives** vê o título ou canal e pode clicar em **Entrar**, sem conta ou convite. O anfitrião controla a ordem e as trocas. No YouTube, quem entra acompanha o tempo e a pausa. Nos outros players, cada pessoa recebe o mesmo canal ou vídeo, com controles e atrasos independentes. O anfitrião pode encerrar e continuar em particular. Sair voluntariamente da sala como convidado não encerra a transmissão. No YouTube, o player inicia com som a 50% em cada perfil. Se o navegador bloquear o início automático, clique em **Reproduzir com som**. Use **Encerrar sala** para liberar a sala imediatamente. Se o navegador fechar, volte a Lives no mesmo site e perfil e use **Reconectar como anfitrião** durante a reserva de até dez minutos. A aba aberta tenta reconectar sozinha. O navegador guarda temporariamente a fila e o comprovante local de controle, válido apenas para a sessão correspondente. Quem compartilha o mesmo perfil pode retomar o controle. O registro expira onze minutos após a última renovação e é descartado na próxima consulta, ao encerrar ou sair da conta. Sem armazenamento local, em outra origem ou após a perda da reserva no servidor, a retomada manual fica indisponível. Salas de filmes continuam separadas.

O WebSocket em `/api/live-room` usa o mesmo protocolo no Fastify e no Worker. A lista pública anuncia apenas identificador e contagem. Apenas o anfitrião pode publicar posição e fila. O servidor entrega um comprovante aleatório apenas ao anfitrião para recuperar a conexão. Convidados voltam somente à mesma sala, respeitando a lotação. A sessão fica nos anexos das conexões do objeto Room dedicado, sem alterar o banco de contas. Para testar com dois perfis no emulador, use `node live-smoke.mjs --edge` com Vite na porta 5197. O modo `--production` não cria sala pública.

## Prévias e AVI

Na página inicial, a imagem do destaque dá lugar a um trecho do filme assim que a reprodução começa. O som inicia desligado. Use o alto-falante para mudar essa escolha durante a rotação. Sair da área de destaque ou abrir a ficha encerra a prévia. Sem mídia compatível, com economia de dados ou com redução de movimento, o carrossel mantém as imagens.

No player de filmes, passe o mouse sobre o alto-falante ou navegue com Tab para abrir o volume vertical. Use as setas para ajustar. O botão e o atalho M restauram o volume anterior. No toque, use o ícone para alternar o som.

Com Chrome e FFmpeg instalados, após o build, execute `node --import ./test-streams.mjs hero-smoke.mjs` para testar a prévia e o volume com mídia sintética.

No desktop, deixar o mouse por 550 ms sobre a capa inicia o trailer sem som ou, na ausência dele, uma prévia de até 12 segundos do filme. A estrela alterna os favoritos sem abrir a ficha. Na ficha, o vídeo tem controles e começa sem som. Com redução de movimento ou economia de dados, use o botão de reprodução. A busca automática prioriza trailers oficiais brasileiros dublados e tenta novamente após uma semana quando falta um vídeo. O catálogo também usa a seleção revisada em editorial/trailers.json. Sair da capa, trocar de aba ou abrir detalhes encerra a reprodução. Economia de dados e redução de movimento desativam a prévia.

O workflow avi.yml verifica a fila a cada duas horas e admite execução manual na main. Para cada AVI novo, baixa a origem por intervalos, usa FFmpeg para criar um MP4 H.264/AAC e confere duração e codecs. Prefere áudio marcado como português e mantém a primeira faixa quando não há marcação. O original é somente lido. A cópia privada fica fora da pasta monitorada, identificada pelo filme e data de entrada. Falhas voltam à fila. Espaço no Drive, limites do runner e minutos do GitHub Actions se aplicam.

O Worker cinecorp usa o segredo CINECORP_DRIVE com client_id, client_secret, refresh_token e folder de uma conexão própria com escopo drive.file. O robô autentica por OIDC e recebe uma sessão de envio só para a cópia. Sem conexão, o player sinaliza a pendência. Para reverter, desative o workflow e restaure o frontend e o Worker anteriores. Nenhum arquivo precisa ser apagado.

O CineCorp limpa sufixos de conversores e perfis nos nomes dos filmes. Quando a origem ainda não identificou o título, usa fichas revisadas e, para capas ausentes, consulta o Cinemeta pelo título limpo. Resultados ambíguos são descartados. A imagem de fundo e o título servem de reserva se a capa falhar. O player apresenta avisos de processamento e de ausência confirmada de português. O idioma indefinido não gera aviso nem consultas repetidas. Se a origem já oferece uma cópia compatível completa, o player pode usá-la enquanto não houver cópia no Drive do CineCorp. O conversor verifica o formato real de arquivos com extensão AVI.

## Em alta e acompanhamento

O monitor existente soma sessões por filme após 30 segundos efetivos de reprodução. Pausas, esperas, prévias e o modo privado ficam fora da contagem. A aba evita repetir o filme no mesmo dia após confirmação. São sessões estimadas, não espectadores únicos. A fileira aparece a partir de duas reproduções por filme e mostra até dez filmes nos sete dias de calendário mais recentes (UTC−3).

O painel administrativo acompanha problemas, lacunas de catálogo e a média até iniciar a reprodução individual. A atualização automática faz até 15 consultas por rodada, uma por minuto com a aba visível. A saída do último player observado não garante ausência de espectadores desconectados. Nenhuma publicação é automática pelo painel.

O Worker grava apenas totais diários por filme no monitor existente e descarta dias vencidos na próxima escrita. O servidor local mantém esses totais em memória. A ficha e o player compartilham a consulta de formato por até dois minutos, sem guardar mídia. Para reverter, restaure a versão anterior do Worker e o commit anterior da interface, preservando os dados.

## Faixa de áudio preferida

No catálogo de filmes, o player usa a faixa M4A em português quando disponível. Caso contrário, procura a faixa principal em português brasileiro e depois outras variantes de português. Comentários do diretor ficam fora da preferência. O conversor AVI usa a mesma regra. Faixas sem identificação mantêm o idioma do arquivo.

Quando a seleção nativa é insuficiente, o navegador usa Mediabunny e o decodificador AC-3/E-AC-3 sob demanda. Esse modo pode ler o arquivo uma segunda vez e consumir mais banda e CPU no computador. Não cria cópias no Drive. A reprodução original continua disponível se a preparação falhar.

A auditoria manual npm run audit:audio lê metadados públicos do CineCorp e gera audio-review.log localmente. Aceita IDs separados por espaço com npm run audit:audio -- ID. Confira o resultado antes de atualizar src/audioHints.json. As dicas de reprodução só valem para a mesma versão do filme. Uma substituição invalida a dica pelo addedAt. O relatório não comprova o idioma falado em faixas sem identificação.

### Catálogo automático

A pasta de entrada continua sendo Cine pompeia. Prefira nomes como `Filme (2020).mp4`. A leitura do Drive independe do enriquecimento. A biblioteca inicia a busca durante a atualização do índice, prioriza filmes sem capa e processa até seis títulos por lote automático. Se ainda houver itens elegíveis, agenda a continuação em 30 segundos. A resposta pública aguarda até 1,2 segundo pelo lote, e a sincronização administrativa até três segundos. A busca continua em segundo plano se a fonte demorar. O Worker grava as fichas por identificador no SQLite de library-v1, sem alterar vídeos. O importador confere a identidade e testa o tipo e os bytes iniciais de até três capas da mesma ficha antes de salvar uma imagem automática. Sem ano e duração, um título de pelo menos cinco palavras pode ser identificado se as buscas em português e pelo nome original retornarem uma correspondência única com o mesmo ID e ano, confirmada nos detalhes. Casos incertos permanecem no painel. O botão de busca processa pendências elegíveis. Reprocessar filme antecipa a tentativa individual.

O segredo opcional `TMDB_TOKEN` é o token de leitura do TMDB para uso não comercial com créditos no rodapé. Sem ele, o provedor é Cinemeta. Só saem consultas por título limpo e identificador público do provedor. O limite interno combinado é 250 chamadas por dia UTC, incluindo buscas administrativas. Falhas de autenticação e HTTP 429 suspendem as buscas por uma hora, respeitado o limite diário. Após a busca inicial, apenas lacunas essenciais (capa, ano, duração, sinopse em português e gêneros) voltam à fila semanal. Se a identificação falhar, há novas tentativas após 15 minutos, seis horas e um dia antes do intervalo semanal. A chegada da duração pelo Drive antecipa a busca. Fichas que continuam sem capa mesmo após a identificação são consultadas após seis horas. Uma diferença de duração, por si só, preserva a ficha e sinaliza a versão para revisão. Se a fonte estiver indisponível, a falha aparece no painel e a consulta volta à fila após uma hora, mesmo com os campos essenciais completos. Classificação indicativa e título original são complementares. Não é necessário assinar serviços pagos.

Uma correspondência única exige título normalizado e ano quando informado, sem divergência substancial de duração. Sem ano, exige duração compatível. Se a busca exata falhar, um resultado único de ano vizinho ou o primeiro filme de uma série nomeado com 1 no final exige ano conhecido e diferença de até três minutos entre a duração medida e a ficha. Homônimos ambíguos continuam em revisão. A pontuação é uma regra interna, sem probabilidade estatística. A busca pode deixar pendências quando não houver vídeo oficial, classificação brasileira ou identificação segura. As fichas editoriais têm preferência sobre os dados automáticos.

Em Administração, Gerenciar catálogo, confira título, ano e duração antes de salvar. A prévia mantém capa e fundo atuais por padrão. Para trocar, escolha outra imagem antes de salvar. O painel aceita links HTTPS de youtube.com, m.youtube.com e youtu.be e descarta parâmetros de tempo. Uma seleção manual bloqueia novas buscas para o filme até o desbloqueio. A prévia vale por dez minutos e é substituída pela próxima seleção. A API de edição requer a sessão administrativa do Worker. Os testes locais usam fontes simuladas. Para reverter, republique os builds anteriores da interface e do Worker preservando os dados e segredos.

### Estabilidade da reprodução

O endereço inicial de um filme ou sala pode aguardar o catálogo do Drive. Quando o espectador navega, atualizações em segundo plano não voltam a abrir a ficha. O player conserva a lista usada no início da sessão e a vitrine aplica a versão mais recente ao sair. Fichas inválidas mantêm a cópia anterior. Para testar localmente após o build, rode `node --test qa/player-refresh.test.mjs` em uma cópia de QA sem dados reais.

## Cópias, descoberta e listas web

O índice do Drive agrupa cópias por obra. Depois de uma leitura completa, o campo opcional `versions` oferece a principal e até doze alternativas, com chave opaca para a rota de reprodução existente. A comparação exige título normalizado igual, anos sem conflito e durações medidas com até dois segundos de diferença. Arquivos AVI ficam fora do seletor. A versão principal continua nas salas, nas prévias e nos clientes anteriores. A posição fica vinculada à obra. No painel, **Testar arquivos** solicita somente o primeiro byte de cada opção escolhida. Esse teste não valida toda a reprodução.

Após uma falha, o player individual tenta cada reserva automática uma vez. Exige mesma soma de verificação e tamanho informados pelo Drive e ausência de arquivos auxiliares de áudio ou vídeo compatível. Outras cópias elegíveis dependem da escolha do espectador. Nenhum caminho do Drive vai para a ficha pública. Desfazer a mudança envolve reverter o PR e restaurar o Worker anterior, sem migração ou troca de credenciais.

A fileira semanal cruza a primeira página de tendências mundiais do TMDB com IDs do acervo. A consulta em segundo plano usa o token já configurado, reserva as últimas 20 consultas diárias para as fichas e mantém os resultados por até 24 h. O intervalo normal é de seis horas, com nova tentativa em uma hora se falhar. A seleção do Oscar é editorial, vinculada a cinco IDs e anos.

Em **Lives → Minha programação**, abra M3U/TXT de até 256 KB ou cole links HTTPS autorizados do YouTube, Twitch e Kick. Use #EXTINF com group-title para informar o grupo e o nome. A importação aceita até 100 entradas únicas e a fila comporta a atual mais 20. Não conecta painéis IPTV, não busca listas remotas e não aceita mídia arbitrária. Os horários de eventos são manuais, no horário local. Os avisos dependem da aba aberta e podem atrasar em segundo plano. Recarregar ou trocar de conta limpa a lista e os lembretes. A busca inclui as entradas importadas e episódios dos animes locais.

A busca geral consulta o mesmo índice do Drive que src/series/SeriesPage.jsx. O build carrega a página de instalação por src/install/InstallPage.jsx. Após o build, execute node qa/browser-series.mjs e node --test qa/sources.test.mjs.

## Compatibilidade de vídeo e resolução

No player, **Qualidade** troca a resolução de exibição sem reiniciar a sessão. Original preserva o tamanho recebido. As opções de 160p, 240p, 360p, 480p, 720p, 1080p, 1440p e 2160p aparecem até a altura real do vídeo. A preferência da conta limita a exibição. O consumo de rede continua igual. A janela flutuante nativa usa a fonte recebida.

O workflow avi.yml (a cada duas horas, também manual) consulta a fila do catálogo. FFprobe identifica o vídeo principal dos novos arquivos, sem contar a capa anexada. H.264, VP8 e VP9 em 4:2:0 de 8 bits seguem diretos. Os demais entram na fila MP4 H.264 até 1080p, com AAC quando há áudio. AVI mantém a conversão existente. O arquivo original permanece no Drive. Falhas de leitura ficam pendentes para uma nova tentativa.

O Worker aceita o resultado somente pelo fluxo OIDC da main. POST /api/avi/:id com addedAt e convert booleano registra a análise no índice privado. Edição desatualizada retorna 409. O envio de MP4 mantém o contrato anterior. Alterações de arquivo ou revisão invalidam a análise. Para reversão, reverta a versão e publique novamente o Worker sem apagar as cópias existentes.

### Som e controles de imagem

A cada duas horas o workflow avi.yml verifica filmes novos e substituídos após a análise de vídeo. O FFprobe enumera as faixas na fonte usada pelo player, priorizando áudio separado e depois MP4 compatível. A seleção prioriza português brasileiro e evita comentários. O FFmpeg extrai até oito trechos de 27 segundos em memória. O Whisper base roda no executor, sem enviar falas a serviços de transcrição. Uma amostra com probabilidade de português a partir de 80% confirma o idioma por amostragem. Música, pouco diálogo ou idioma diferente podem exigir revisão. A análise não garante som contínuo nem distingue variantes do português.

Em Testar arquivos, o administrador vê os casos pendentes, sem faixa, com silêncio nas amostras ou idioma inconclusivo. Falhas técnicas ficam na fila. Apenas o workflow autorizado por OIDC grava o diagnóstico. O terceiro campo opcional de audioHints.json indica a fonte testada em português na auditoria inicial, vinculada ao addedAt. O resultado automático tem precedência. A verificação não altera o vídeo ou cria dublagens.

Na barra do player, Qualidade e nitidez mostra as dimensões reais do vídeo recebido. Original conserva toda a resolução, inclusive em formatos de cinema com altura intermediária. Reduzir a resolução de exibição não reduz o tráfego.

### Salas públicas de filmes

Em **Assistir junto**, escolha um filme, clique em **Assistir junto** na ficha e entre na sala. A primeira pessoa a entrar é anfitriã. A sala começa privada. Em **Opções e sessão**, use **Tornar sala pública** para exibir o filme e a ocupação na aba **Assistir junto**. Até 12 pessoas podem participar. A lista atualiza a cada oito segundos enquanto a aba está visível.

**Tornar sala privada** retira o cartão e invalida a entrada pública. Quem já entrou continua na sessão. O convite original continua funcionando. **Bloquear novas entradas** também impede convites e, ao liberar, a sala continua privada. Transferir a função de anfitrião mantém a visibilidade. Se o anfitrião sair sem transferir, a sala volta a ser privada.

Fastify e Worker aceitam a ação WebSocket de anfitrião `{"kind":"public","value":true}` ou `false` dentro de `action`. O campo `session.public` confirma a visibilidade. `GET /api/film-rooms` lista somente `movie`, `count` e uma `key` temporária com prefixo `public-`. A rota WebSocket existente revalida essa chave na sala. O Worker renova o registro a cada minuto e o descarta após dois minutos sem renovação. A fila usa um convite separado para o próximo filme após a primeira publicação.

### Início sincronizado e entrada no meio do filme

Ao entrar na sala, mesmo sozinho, o player começa a baixar o vídeo em paralelo à consulta de áudio quando o catálogo indica `roomDirect: true`. O navegador decide o volume de pré-carregamento. Arquivos AVI, versões compatíveis e catálogos antigos seguem a consulta de formato antes do download. A confirmação da cena aguarda o resultado da consulta ou o tratamento de falha. O contador “Estou pronto” registra a escolha de cada pessoa.

Ao tocar em **Reproduzir** ou retomar o filme, a sala aguarda todos os participantes conectados carregarem a mesma cena e até 1,5 segundo de vídeo à frente. O contador é automático, independente do botão **Estou pronto**. O anfitrião pode cancelar a espera pelo botão de pausa. Depois de 12 segundos, a sala inicia na próxima confirmação ou consulta se pelo menos uma pessoa já tiver carregado a cena. Os demais acompanham ao terminar de carregar. Após 16 segundos sem metadados, o player tenta recarregar a mídia uma vez. Se a espera persistir, oferece nova tentativa. Se alguém sair, a sala recalcula a contagem. Abas de versões anteriores precisam ser atualizadas para confirmar o carregamento.

O player aceita uma diferença de até 50 ms entre a posição da sala e o primeiro quadro disponível. Só o trecho efetivamente carregado conta para o mínimo de vídeo à frente.

Cada navegador usa uma chave aleatória da sala no subprotocolo WebSocket. Uma segunda aba do mesmo perfil assume a conexão e pausa a anterior. A chave não aparece no convite nem na lista de pessoas. Ao sair por Voltar, o controle passa imediatamente. Em uma queda, ele fica reservado por 90 segundos enquanto houver participantes na sala. O relógio continua avançando mesmo se o anfitrião estiver em outra aba. A sessão termina quando todos saem.

O player consulta a posição no servidor e corrige pequenos desvios com até 5% de variação na velocidade. Pausas de carregamento são locais. A pausa usa a posição do relógio da sala. Ao mudar de cena durante a reprodução, os participantes preparam juntos o novo trecho antes de continuar. Em segundo plano, o navegador pode suspender a aba. Ao voltar, ela consulta a posição atual.

O servidor aceita `prepare` com `time` e `cancelStart` de quem tem controle. Cada conexão confirma o identificador da tentativa em `bufferedFor` com `ready`. Ao concluir, o servidor envia `lead` de 500 ms para todos agendarem a reprodução descontando a latência estimada. O relógio fica em memória na sessão. Ao entrar durante uma pausa, o player busca o quadro indicado assim que recebe os metadados. Durante a reprodução, acompanha o tempo atual sem reiniciar o filme para os demais. O navegador pode exigir um toque para liberar som ou reprodução.
