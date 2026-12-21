# Navegação e reprodução

A busca principal agrupa filmes, séries, animes do Drive, os animes da seleção gratuita e links de lives disponíveis. Os filtros de gênero, ano e nota pertencem aos filmes. Em telas de até 760 px, abra **Filtros e ordenação**. A navegação principal fica na parte inferior.

**Continuar assistindo** escolhe a retomada mais recente de cada série ou anime e intercala filmes por data. Favoritos também influenciam as sugestões locais. Após a primeira visita à lista, o perfil neste navegador assinala episódios adicionados pelo ID do arquivo até a abertura do título. Substituir um arquivo com outro ID também pode gerar aviso.

A ação principal usa a temporada selecionada. A lista de episódios no player está disponível em reprodução individual e para quem controla a sala. A opção **Próximo episódio automático** mantém a preferência salva e a contagem cancelável de dez segundos na reprodução individual. O **Modo cinema** recolhe participantes e encurta a exibição dos controles. O tempo em ms é a menor ida e volta das últimas amostras válidas da sala, não o desvio entre vídeos.

## Rede e administração

O catálogo público de filmes pode reaparecer nesta aba por até seis horas, com atualização imediata na abertura e a cada dois minutos em primeiro plano fora do player. O navegador agrupa leituras simultâneas e reutiliza respostas por 30 segundos. Uma atualização manual pode ignorar esse intervalo. Séries continuam com atualização por minuto na página ativa. A consulta periódica do painel administrativo passa a ser opcional.

O painel mostra problemas por filme e uso local dos catálogos desde a abertura. Os MB representam JSON sem compressão. Para cotas e faturamento da conta, use os painéis dos provedores. O código não requer serviços, planos, credenciais, migrações ou novas rotas. A ficha de 1917 usa a nota editorial de reserva do [IMDb](https://www.imdb.com/title/tt8579674/) consultada em 21/12/2026 apenas para a edição de 119 minutos identificada. Uma nota do catálogo prevalece.

## Verificação local

Em cópia limpa com as dependências, Chrome e FFmpeg, execute npm run lint, npm run build, npm test e depois node qa/browser-catalog.mjs, node qa/browser-series.mjs e node qa/browser-playback.mjs. Os cenários de navegador usam dados locais. O servidor Node e o Worker preservam os contratos de HTTP e sala. Para reverter, reverta os commits do PR e republique o frontend pelo fluxo Git. Nenhum progresso precisa ser apagado.
