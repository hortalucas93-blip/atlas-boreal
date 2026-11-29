const { test, expect } = require('@playwright/test');
const { initial, move, visibleState } = require('../engine');
const { regions } = require('../world');

test('o comando passa a outra pessoa no mesmo convite, inclusive após a saída do criador', async ({ page, browser, request }) => {
  await page.goto('/');
  await page.locator('input[name="play-mode"][value="network"]').check({ force: true });
  await page.locator('#start-game').click();
  await expect(page.locator('#add-cpu')).toBeVisible();
  const invitation = page.url();
  const room = new URL(invitation).searchParams.get('sala');
  const previousToken = await page.evaluate(() => token);
  await page.locator('#add-cpu').click();
  await expect(page.locator('#host-transfer')).toBeHidden();

  const guest = await browser.newPage();
  await guest.goto(invitation);
  await guest.locator('#player-names input').fill('Ana');
  await guest.locator('#lobby-options [data-color="2"]').click();
  await guest.locator('#confirm-colors').click();
  await expect(page.locator('#next-host option')).toHaveCount(2);
  const memberId = await page.locator('#next-host option').last().getAttribute('value');
  const transfer = token => request.post('/transfer-host', { data: { room, token, memberId } });
  expect((await transfer(await guest.evaluate(() => token))).status()).toBe(403);
  expect((await transfer(undefined)).status()).toBe(403);
  await page.locator('#next-host').selectOption(memberId);
  await page.getByRole('button', { name: 'Passar o comando' }).click();
  await expect(page.locator('#host-controls')).toBeHidden();
  expect((await request.post('/start', { data: { room, token: previousToken } })).status()).toBe(403);
  await guest.reload();
  await expect(guest.locator('#start-room')).toBeEnabled();
  await page.getByRole('button', { name: 'Sair e liberar minha vaga' }).click();
  await expect(guest.locator('#lobby-summary')).toContainText('2 de 6');
  await guest.locator('#add-cpu').click();
  await guest.locator('#start-room').click();
  await expect(guest.locator('#mode')).toContainText('3/3');
  expect(guest.url()).toBe(invitation);
  await guest.close();
});

test('ao reabrir seu turno, o participante vê os reforços de quem jogou antes', async ({ page, request }) => {
  const post = async (path, data) => {
    const response = await request.post('/' + path, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  const { code: room, token } = await post('create', {});
  const tokens = [token];
  for (const color of [1, 2]) tokens.push((await post('join', { room, color })).token);
  let { state } = await post('start', { room, token });
  const first = state.turn, second = state.order[1], total = state.reserve;
  while (state.turn === first) {
    const bonus = Object.keys(state.continentReserve).find(c => state.continentReserve[c] > 0);
    const a = state.owner.findIndex((owner, i) => owner === first && (!bonus || regions[i].continent === bonus));
    ({ state } = await post('move', { room, token: tokens[first], rev: state.rev, m: 'reforçar', a,
      count: bonus ? state.continentReserve[bonus] : state.reserve }));
  }
  await page.addInitScript(({ room, token }) => sessionStorage.setItem('atlasKey:' + room, token), { room, token: tokens[second] });
  await page.goto('/?sala=' + room);
  await expect(page.locator('#new-armies[open] #recap-events li')).toHaveCount(1);
  await expect(page.locator('#turn-recap')).toContainText('Jogador ' + (first + 1));
  await expect(page.locator('#turn-recap')).toContainText('posicionou ' + total + ' reforços');
});

test('o resumo identifica a perda, a nova fronteira e apenas os turnos desde a última vez', () => {
  const s = initial(3);
  s.order = [0, 1, 2];
  s.turn = 0;
  s.round = 2;
  s.missions = s.order.map(() => ({ type: 'territories', count: 99 }));
  s.owner.fill(2);
  s.owner[0] = 1; // Alasca
  s.owner[3] = s.owner[4] = 0; // Ottawa e Labrador
  s.troops[0] = 2;
  s.phase = 'ataque';
  move(s, 0, 'fim');
  s.phase = 'ataque';
  const random = Math.random;
  const rolls = [0.99, 0];
  try {
    Math.random = () => rolls.shift();
    move(s, 1, 'ar', 0, 3);
  } finally { Math.random = random; }
  move(s, 1, 'fim');
  s.phase = 'ataque';
  move(s, 2, 'fim');
  const recap = visibleState(s, 0).turnRecap;
  expect(recap.turns.map(r => r.player)).toEqual([1, 2]);
  expect(recap.turns[0]).toMatchObject({ conquered: 1, losses: [3] });
  expect(recap.newBorders).toEqual([1]);
  expect(visibleState(s, -1).turnRecap).toBeNull();
  for (const p of [0, 1, 2]) { s.phase = 'ataque'; move(s, p, 'fim'); }
  expect(s.turnRecap.newBorders).toEqual([]);
  expect(s.turnRecap.turns.every(r => r.losses.length === 0)).toBe(true);
});
