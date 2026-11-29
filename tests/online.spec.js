const { test, expect } = require('@playwright/test');

// Quando a partida começa, a vez do primeiro jogador abre um aviso de reforços que cobre a tela.
async function closeArmies(page) {
  const dialog = page.locator('#new-armies');
  await dialog.waitFor({ state: 'visible', timeout: 3000 }).then(() => dialog.locator('.armies-ok').click()).catch(() => {});
}

async function newPage(browser) {
  return (await browser.newContext()).newPage();
}

// Cria uma sala pelo menu e devolve o código da sala.
async function createRoom(page, { password = '', privateChat = 'on' } = {}) {
  await page.goto('/');
  await page.locator('input[name="play-mode"][value="network"]').check({ force: true });
  await page.locator('input[name="net-tab"][value="create"]').check({ force: true });
  await page.locator('#room-name').fill('Teste');
  await page.locator('#room-pass-new').fill(password);
  await page.locator('#room-private').selectOption(privateChat);
  await page.locator('#start-game').click();
  await page.waitForURL(/sala=\d+/);
  return new URL(page.url()).searchParams.get('sala');
}

test('sala com senha pede a senha antes das cores', async ({ browser }) => {
  const host = await newPage(browser);
  const code = await createRoom(host, { password: 'segredo' });

  const guest = await newPage(browser);
  await guest.goto('/?sala=' + code);
  await expect(guest.locator('#password-gate')).toBeVisible();
  await expect(guest.locator('#confirm-colors')).toBeHidden();

  await guest.locator('#gate-password').fill('errada');
  await guest.locator('#gate-enter').click();
  await expect(guest.locator('#gate-error')).toHaveText('Senha incorreta.');

  await guest.locator('#gate-password').clear(); // o Chromium trunca o texto novo se o campo ainda tiver o antigo
  await guest.locator('#gate-password').fill('segredo');
  await guest.locator('#gate-enter').click();
  await expect(guest.locator('#lobby-options').getByRole('button', { name: 'Grafite' })).toBeVisible();
});

test('mensagem privada chega só ao destinatário', async ({ browser }) => {
  const ana = await newPage(browser);
  const bruno = await newPage(browser);
  const carla = await newPage(browser);
  const code = await createRoom(ana);

  // Cada jogador escolhe uma cor e confirma.
  for (const [page, color] of [[ana, 'Vermelho'], [bruno, 'Grafite'], [carla, 'Ciano']]) {
    await page.goto('/?sala=' + code);
    await page.locator('#lobby-options').getByRole('button', { name: color }).click();
    if (page !== ana) await page.locator('#confirm-colors').click();
  }

  await ana.locator('#start-room').click();

  // Ana manda uma mensagem privada para o Jogador 2 (Bruno).
  await closeArmies(ana);
  await ana.locator('#match-chat-button').click();
  await ana.locator('#match-to').selectOption('1') // assento do Jogador 2 (Bruno);
  await ana.locator('#match-text').fill('segredo');
  await ana.locator('#match-chat-form button').click();

  await closeArmies(bruno);
  await bruno.locator('#match-chat-button').click();
  await expect(bruno.locator('#match-log')).toContainText('segredo');

  await closeArmies(carla);
  await carla.locator('#match-chat-button').click();
  await expect(carla.locator('#match-log')).not.toContainText('segredo');
});
