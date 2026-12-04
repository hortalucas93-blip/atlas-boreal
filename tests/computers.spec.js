const { test, expect } = require('@playwright/test');

async function openLobby(page) {
  await page.goto('/');
  await page.locator('[data-menu=create]').click();
  await expect(page.locator('#size-field')).toBeHidden();
  await page.locator('#start-game').click();
  await expect(page.locator('#copy-room')).toBeVisible();
  return page.url();
}

test('criador convida, ajusta computadores e começa com as pessoas presentes', async ({ page: host, browser }) => {
  const url = await openLobby(host);
  const start = host.getByRole('button', { name: 'Começar partida' });
  await expect(start).toBeDisabled();
  await host.locator('#add-cpu').click();
  await host.locator('#add-cpu').click();
  await host.locator('#lobby-difficulty').selectOption('dificil');
  await expect(host.locator('#lobby-roster [data-state="cpu"]')).toHaveCount(2);

  const guest = await browser.newPage();
  await guest.goto(url);
  await expect(guest.locator('#host-controls')).toBeHidden();
  await guest.locator('#lobby-options [data-color="2"]').click();
  await guest.locator('#confirm-colors').click();
  await expect(host.locator('#lobby-summary')).toContainText('4 de 6');
  await host.reload();
  await expect(start).toBeEnabled();
  await expect(host.locator('#lobby-difficulty')).toHaveValue('dificil');
  await start.click();
  for (const page of [guest, host]) {
    await expect(page.locator('#setup')).toBeHidden();
    await expect(page.locator('#mode')).toContainText('4/4');
    const snapshot = await page.evaluate(() => state);
    expect(snapshot.bots.filter(Boolean)).toHaveLength(2);
    expect(new Set(snapshot.armyColors).size).toBe(4);
    expect(snapshot.difficulty).toBe('dificil');
  }
  await guest.close();
});

test('sala cheia aguarda o criador e permite liberar vagas antes de começar', async ({ page }) => {
  await openLobby(page);
  for (let i = 0; i < 5; i++) await page.locator('#add-cpu').click();
  await expect(page.locator('#add-cpu')).toBeDisabled();
  await expect(page.locator('#lobby-summary')).toContainText('6 de 6');
  await expect(page.locator('#start-room')).toBeEnabled();
  for (let i = 0; i < 3; i++) await page.locator('#remove-cpu').click();
  await expect(page.locator('#lobby-summary')).toContainText('3 de 6');
  await page.locator('#start-room').click();
  await expect(page.locator('#mode')).toContainText('3/3');
});

test('servidor valida criador, mínimo e capacidade ao entrar, sair e iniciar', async ({ request }) => {
  const post = (path, data) => request.post('/' + path, { data });
  const { code: room, token } = await (await post('create', {})).json();
  expect((await post('start', { room, token })).status()).toBe(409);
  const guest = await (await post('join', { room, color: 1 })).json();
  for (const outsider of [undefined, guest.token]) {
    expect((await post('start', { room, token: outsider })).status()).toBe(403);
    expect((await post('computers', { room, token: outsider, computers: 1 })).status()).toBe(403);
  }
  expect((await post('computers', { room, token, computers: 5 })).status()).toBe(409);
  await post('computers', { room, token, computers: 4 });
  expect((await post('join', { room, color: 2 })).status()).toBe(409);
  await post('leave', { room, token: guest.token });
  const joined = await (await post('join', { room, color: 2 })).json();
  expect(joined).toMatchObject({ joined: 6, started: false, isHost: false });
  const started = await (await post('start', { room, token })).json();
  expect(started.state.order).toHaveLength(6);
  expect((await post('computers', { room, token, computers: 0 })).status()).toBe(409);
  expect((await post('start', { room, token })).status()).toBe(409);
});

test('convites no celular abrem o lobby e preservam o papel de espectador', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const url = await openLobby(page);
  await page.locator('#copy-room').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  await page.getByText('Mais opções de convite').click();
  await page.locator('#watch-room').click();
  const watchUrl = await page.evaluate(() => navigator.clipboard.readText());
  const watcher = await context.newPage();
  await watcher.goto(watchUrl);
  await expect(watcher.locator('#confirm-colors')).toBeDisabled();
  await expect(watcher.locator('#host-controls')).toBeHidden();
  await expect(watcher.locator('#lobby-roster .lobby-row')).toHaveCount(1);
  await page.bringToFront();
  await page.locator('#add-cpu').click();
  await page.locator('#add-cpu').click();
  await expect(watcher.locator('#lobby-summary')).toContainText('3 de 6');
  await page.locator('#start-room').click();
  await expect(watcher.locator('#setup')).toBeHidden();
  expect(await watcher.evaluate(() => seat)).toBe(-1);
  expect(await page.evaluate(() => seat)).toBe(0);
});

test('sala com Rei do mapa e duplas exige quatro vagas e identifica as equipes',async({page})=>{
  await page.goto('/');
  await page.locator('[data-menu=create]').click();
  await page.locator('#setup-next').click();
  await page.locator('#room-king').selectOption('on');
  await page.locator('#room-duos').selectOption('on');
  await page.locator('#start-game').click();
  await expect(page.locator('#lobby-summary')).toContainText('1 de 4');
  await expect(page.locator('#room-clock')).toContainText('Rei do mapa');
  for(let i=0;i<2;i++)await page.locator('#add-cpu').click();
  await expect(page.locator('#start-room')).toBeDisabled();
  await page.locator('#add-cpu').click();
  await expect(page.locator('#lobby-roster').getByText(/Equipe 2/)).toHaveCount(2);
  await page.locator('#start-room').click();
  await expect(page.locator('#setup')).toBeHidden();
  await expect(page.locator('#map').getByText('♛',{exact:true})).toHaveCount(1);
});

test('as duas regras também podem ser ativadas na mesa offline',async({page})=>{
  await page.goto('/');
  await page.locator('[data-menu=offline]').click();
  await page.locator('#setup-next').click();
  await page.locator('#offline-king').selectOption('on');
  await page.locator('#offline-duos').selectOption('on');
  await expect(page.locator('#size-field input[value="4"]')).toBeChecked();
  await page.locator('#start-game').click();
  await page.locator('#confirm-colors').click();
  await expect(page.locator('#setup')).toBeHidden();
  expect(await page.evaluate(()=>state.teams)).toEqual([0,1,0,1]);
  await expect(page.locator('#map').getByText('♛',{exact:true})).toHaveCount(1);
});
