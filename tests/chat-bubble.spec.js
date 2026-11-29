const { test, expect } = require('@playwright/test');

async function newPage(browser) {
  return (await browser.newContext()).newPage();
}

// Sala de 3 jogadores com a rodada 1 já concluída pela API (as abas continuam sincronizando sozinhas).
async function startMatch(browser, baseURL) {
  const pages = [await newPage(browser), await newPage(browser), await newPage(browser)];
  const [ana] = pages;
  await ana.goto('/');
  await ana.locator('input[name="play-mode"][value="network"]').check({ force: true });
  await ana.locator('input[name="net-tab"][value="create"]').check({ force: true });
  await ana.locator('#room-name').fill('Balão');
  await ana.locator('#start-game').click();
  await ana.waitForURL(/sala=\d+/);
  const code = new URL(ana.url()).searchParams.get('sala');
  for (const [page, color] of [[pages[0], 'Vermelho'], [pages[1], 'Grafite'], [pages[2], 'Ciano']]) {
    await page.goto('/?sala=' + code);
    await page.locator('#lobby-options').getByRole('button', { name: color }).click();
    if (page !== ana) await page.locator('#confirm-colors').click();
  }
  await ana.locator('#start-room').click();
  // Espera a abertura do tabuleiro nas três abas.
  await expect.poll(async () => (await Promise.all(pages.map((p) => p.evaluate(() => seat)))).every((n) => n >= 0), { timeout: 15000 }).toBe(true);
  const tokens = await Promise.all(pages.map((p) => p.evaluate(() => token)));
  const seats = await Promise.all(pages.map((p) => p.evaluate(() => seat)));
  let current = await ana.evaluate(() => JSON.parse(JSON.stringify(state)));
  let guard = 0;
  while (current.round === 1 && guard++ < 60) {
    const turn = current.turn;
    // Atalho: tudo no primeiro território. Se o sorteio deu continentes inteiros ao jogador, o bônus só vale
    // neles (às vezes em mais de um), então a reserva é posicionada de 1 em 1 no primeiro território que aceitar.
    const place = async (territory, count) => {
      const res = await fetch(`${baseURL}/move`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ room: code, token: tokens[seats.indexOf(turn)], m: 'reforçar', a: territory, b: null, count, rev: current.rev }),
      });
      return res.json();
    };
    const owned = current.owner.map((o, i) => (o === turn ? i : -1)).filter((i) => i >= 0);
    let body = await place(owned[0], current.reserve);
    if (body.state) current = body.state;
    else {
      while (current.turn === turn && current.round === 1 && current.reserve > 0) {
        let placed = false;
        for (const territory of owned) {
          body = await place(territory, 1);
          if (body.state) { current = body.state; placed = true; break; }
        }
        expect(placed, JSON.stringify(body) + ' seats=' + seats + ' turn=' + turn).toBe(true);
      }
    }
  }
  expect(current.round).toBe(2);
  return pages;
}

test('chat, empate e desistir ficam na barra superior e o chat mostra um balão', async ({ browser, baseURL }) => {
  const [ana, bruno, carla] = await startMatch(browser, baseURL);
  // A API já avançou a rodada. Espere cada aba atualizar o turno antes de fechar seu aviso.
  for (const page of [ana, bruno, carla]) {
    await page.waitForFunction(() => state.round === 2);
    if (await page.evaluate(() => state.yourTurn)) {
      await page.locator('#new-armies[open] .armies-ok').click();
    }
  }
  // Botões visíveis sem abrir nenhum painel.
  for (const page of [ana, bruno, carla]) {
    await expect(page.locator('.appbar #match-chat-button')).toBeVisible();
    await expect(page.locator('.appbar #propose-draw')).toBeVisible();
  }

  // Mensagem pública de Ana: Bruno e Carla recebem um balão com o texto, sem abrir o chat.
  await ana.locator('#match-chat-button').click();
  await ana.locator('#match-text').fill('Bora fechar um acordo?');
  await ana.locator('#match-chat-form button').click();
  for (const page of [bruno, carla]) {
    const bubble = page.locator('#chat-bubbles .chat-bubble');
    await expect(bubble).toContainText('Bora fechar um acordo?', { timeout: 10000 });
    await expect(page.locator('#chat-unread')).toHaveText('1');
  }
  // Quem escreveu não recebe balão da própria mensagem.
  await expect(ana.locator('#chat-bubbles .chat-bubble')).toHaveCount(0);

  // Clicar no balão abre o chat com a mensagem.
  await bruno.locator('#chat-bubbles .chat-bubble').click();
  await expect(bruno.locator('#match-log')).toContainText('Bora fechar um acordo?');
  await expect(bruno.locator('#chat-bubbles .chat-bubble')).toHaveCount(0);

  // Proposta de empate aparece como aviso no mapa para os outros jogadores.
  await ana.locator('#propose-draw').click();
  await expect(carla.locator('#draw-panel')).toBeVisible({ timeout: 10000 });
  await expect(carla.locator('#draw-accept')).toBeVisible();
});
