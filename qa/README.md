# QA do CineCorp · segunda etapa

- `qa/harness.mjs`: o harness isolado da primeira etapa (`claude/corp-qa`, c2f644f com o ajuste de 5667441). Servidor com SQLite em memória, mídia de teste gerada pelo FFmpeg e rede externa bloqueada.
- `qa/evolucao.test.mjs`: cenários da segunda etapa (duas contas, convidado, duas abas, sala sem chat, apelidos, avatares, ocultação e tela cheia, recuperação de conta, links diretos e teclado). Recurso ausente vira "lacuna" em vez de falha.
- `qa/EVOLUCAO.md`: SHA revisado, comandos, resultados, defeitos e lacunas.

Rodar a partir desta cópia, com `QA_ROOT` numa exportação limpa do SHA alvo já com `npm ci` e `npm run build`:

```sh
QA_ROOT=/caminho/da/exportacao QA_CHROME=/caminho/do/chrome \
  node --test --test-reporter=spec qa/evolucao.test.mjs
```

Sem `QA_CHROME`, o harness usa o Chrome instalado (`channel: "chrome"`). Capturas e `lacunas.json` vão para `qa/out/`, que não é versionada.
