# Testes

- `engine.test.js` — regras do motor (dificuldades da IA, estatísticas, ataque aéreo). `node tests/engine.test.js`
- `e2e-solo.js` e `e2e-online.js` — Playwright. Suba o servidor com
  `ATLAS_PORT=3077 ATLAS_AFK_MS=1500 ATLAS_BOT_MS=0 node server.js` e rode
  `BASE=http://127.0.0.1:3077/ node tests/e2e-solo.js` (idem `e2e-online.js`).
- `npm test` executa os arquivos `*.spec.js`. Os testes do lobby verificam a criação sem tamanho definido, o convite, a entrada e saída de participantes, o ajuste de computadores e dificuldade, a capacidade da sala e o início manual pelo criador.
