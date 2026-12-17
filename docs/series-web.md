# Séries, episódios e instalação web

## Contrato com o restante do site

| Módulo                        | Uso                                                                                                                                                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/series/SeriesPage.jsx`   | Componente padrão com `{ profileId, query, onClose }`. `profileId` é o id da conta ou `"guest"`. Uma `query` com um único resultado abre a série. Aceita `markSource`, opcional e desligado por padrão.         |
| `src/series/search.js`        | `searchSeries(query)` retorna `[{ id, title, kind }]`, com `kind` igual a `"series"` ou `"anime"`. Busca vazia retorna `[]`.                                                                                    |
| `src/Animes.jsx`              | Aceita `initialQuery`. Convites têm precedência sobre a busca.                                                                                                                                                  |
| `src/install/InstallPage.jsx` | Componente padrão com `{ onClose }`.                                                                                                                                                                            |
| `src/install/prompt.js`       | Precisa ser importado na carga inicial, pois o navegador emite `beforeinstallprompt` uma única vez. Hoje `Animes.jsx` faz isso. Se `Animes` passar a ser carregado sob demanda, importe o módulo em `main.jsx`. |

`episodeFor(id)` em `src/freeAnime.js` agora também resolve episódios de séries. `series`, `total` e `filterSeries` continuam só com animes.

## Catálogo

Os animes vêm de `src/freeAnime.json`, sem cópia. As séries ficam em `src/series/shows.json`:

- **Os Vampiros** (Les Vampires, 1915–1916), dez episódios, domínio público.
- **Caminandes**, três episódios, CC BY 3.0 (1 e 3) e CC BY-SA 3.0 (2), da Blender Foundation.

Ordem, duração, licença e endereço foram lidos na API do Wikimedia Commons em 17/12/2026. Os títulos dos episódios de Os Vampiros em português são traduções livres. Nenhuma classificação indicativa é exibida, pois a fonte não a informa.

Só há temporadas quando o próprio catálogo identifica a continuação (Kamisama Hajimemashita 1 e 2). Nos demais títulos, a lista aparece como “Episódios”.

Para incluir uma série, confirme a licença e use ids de **11 caracteres** (`[A-Za-z0-9_-]`). O convite e o relógio da sala só transportam esse formato. Não reutilize ids.

## Progresso local

Chave `cinecorp.series.1.guest` ou `cinecorp.series.1.user.<id>`, uma por perfil:

```json
{
  "version": 1,
  "episodes": {
    "<episódio>": { "position": 0, "duration": 0, "done": false, "stamp": 0 }
  },
  "favorites": { "<série>": 0 },
  "marks": {
    "<episódio>": {
      "duration": 0,
      "introStart": 0,
      "introEnd": 0,
      "credits": 0
    }
  },
  "options": { "next": true, "suggest": false }
}
```

- Cada gravação relê a chave antes, para não apagar o que outra aba salvou.
- Entradas inválidas são descartadas uma a uma. Uma versão futura nunca é sobrescrita.
- Sem armazenamento, o progresso vale até fechar a página e há um aviso.
- O modo privado de **Seu CineCorp** impede a gravação do progresso. Favoritas, marcações e “visto” manual continuam salvos, por serem escolhas explícitas.
- Limpar os dados do navegador apaga tudo. Visitantes do mesmo navegador compartilham o perfil `guest`.

### Sincronização futura por conta

Nada foi criado no servidor. Proposta para o responsável pelo backend:

1. Guardar por conta no objeto `Account` linhas `(episode, position, duration, done, stamp)`, com limite de linhas e de tamanho.
2. Enviar `accountId` e recusar com HTTP 409 se a sessão mudou, como em `/api/save`.
3. Mesclar por episódio com `stamp` do servidor: vence a última gravação recebida. `done` só volta a falso por ação explícita, o que exige registrar a remoção.
4. Manter um objeto por conta e gravar o lote com a API síncrona que ele já usa (`ctx.storage.kv`), sem `await` entre as gravações, para que o lote não fique pela metade. Agrupar envios do cliente, em vez de um por gravação local.
5. Importar o progresso de visitante apenas com confirmação da pessoa.
6. Manter a cópia local como reserva e nunca enviar em modo privado.

## Reprodução e salas

O player é o `AnimeDuo` existente, sem alteração. O componente novo só lê o `<video>` ou a instância registrada em `YT.get(id)`. `YT.get` existe na API do YouTube, mas não consta na referência pública. Se for removido, o vídeo continua e apenas progresso, retomada e contagem deixam de funcionar no YouTube.

O próximo episódio conta dez segundos e pode ser cancelado por botão ou Esc. Troca de temporada exige clique, porque encerra a sala. O convidado entra pela página de Animes, acompanha o anfitrião e não recebe controles de pular. O progresso do convidado não é gravado.

## Abertura e créditos

Nada é pulado sozinho. O botão aparece dentro do trecho, o salto passa pelo relógio da sala e pode ser desfeito por 12 segundos. A marcação manual vence a automática campo a campo. Uma marcação só vale se a duração medida diferir em até dois segundos da duração gravada.

### Fontes avaliadas em 17/12/2026

| Fonte                               | Leitura                        | Duração                             | Termos                                                                                           | Decisão                                          |
| ----------------------------------- | ------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| [SkipDB](https://skipdb.tv/docs)    | Sem chave, 120 por minuto      | Aceita `duration` e informa `match` | [ODbL 1.0 com reciprocidade](https://skipdb.tv/terms). Leitura para exibir trechos não é afetada | Adaptador pronto, desligado                      |
| [IntroDB](https://introdb.app/docs) | Sem chave                      | Não aceita nem informa              | [Permite players](https://introdb.app/docs/terms), atribuição opcional                           | Não integrado, pois não permite validar a edição |
| TheIntroDB e AniSkip                | Documentação não pôde ser lida | Não verificado                      | Não verificado                                                                                   | Não integrado                                    |

O adaptador `src/series/skipdb.js` exige IMDb, temporada, episódio e duração conferidos no catálogo. Só aceita `match: "exact"`, sem ajuste, com confiança mínima de 0,8. Limita a 30 consultas por minuto, pausa após 429, erro do servidor ou falha de rede e guarda respostas apenas em memória.

Foi testado com respostas simuladas. Uma consulta manual confirmou o formato e o CORS aberto. O SkipDB não tinha marcações para o primeiro episódio de Os Vampiros, e os animes não têm identidade IMDb conferida. Por isso, a ativação hoje não traria resultado. Para ativar, passe `createSkipDb()` (criado uma vez, fora do componente) em `markSource`. A pessoa ainda precisa aceitar a opção na página, que informa os dados enviados.

## Instalação

`public/manifest.webmanifest` e `public/install/` atendem Android, iOS e computadores. Não há service worker, portanto não existe cache novo de mídia, URLs assinadas ou respostas privadas. O app instalado precisa de internet. Os nomes dos menus variam com a versão do navegador.

## Testes

```sh
npm run build
node --test qa/series-unit.test.mjs
node --test --test-concurrency=1 qa/series-browser.test.mjs qa/install-browser.test.mjs
```

Requer Chrome e FFmpeg. `qa/series-host.mjs` monta as páginas com mídia sintética. O harness bloqueia qualquer acesso externo, inclusive à produção. Capturas em `qa/out/`.

Skills aplicadas: `vercel-react-best-practices` (carregamento sob demanda, esquema versionado no armazenamento, estado derivado), `web-design-guidelines` e `accessibility` (foco, teclado, nomes, contraste, movimento reduzido), `performance` e `core-web-vitals` (dimensões reservadas, imagens adiadas, `content-visibility`) e `webapp-testing` (Playwright). `workers-best-practices` e `durable-objects` foram consultadas só para revisar a proposta de sincronização, que não foi implementada nem testada. `cf-cli` não foi usada, pois não houve mudança no Worker.
