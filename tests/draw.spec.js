const { test, expect } = require('@playwright/test');
const { regions } = require('../world');

async function createMatch(request) {
  const created = await (await request.post('/create', { data: { name: 'Empate' } })).json();
  const room = created.code;
  const tokens = [created.token];
  for (const color of [1, 2]) {
    const res = await request.post('/join', { data: { room, color } });
    expect(res.ok(), await res.text()).toBeTruthy();
    tokens.push((await res.json()).token);
  }
  const start = await request.post('/start', { data: { room, token: created.token } });
  expect(start.ok(), await start.text()).toBeTruthy();
  return { room, tokens, state: (await start.json()).state };
}

async function startMatch(request) {
  let { room, tokens, state } = await createMatch(request);
  let guard = 0;
  while (state.round === 1 && guard++ < 60) {
    const seat = state.turn;
    const bonus = Object.keys(state.continentReserve || {}).find(key => state.continentReserve[key] > 0);
    const own = state.owner.findIndex((player, i) => player === seat && (!bonus || regions[i].continent === bonus));
    const res = await request.post('/move', {
      data: { room, token: tokens[seat], m: 'reforçar', a: own, b: null, count: bonus ? state.continentReserve[bonus] : state.reserve, rev: state.rev },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    state = (await res.json()).state;
  }
  expect(state.round).toBe(2);
  return { room, tokens, state };
}

async function vote(request, room, token, m, rev) {
  return request.post('/move', { data: { room, token, m, a: null, b: null, count: 1, rev } });
}

test('empate só vale quando todos os exércitos aceitam', async ({ request }) => {
  const { room, tokens, state } = await startMatch(request);

  const opened = await vote(request, room, tokens[0], 'empate', state.rev);
  expect(opened.ok(), await opened.text()).toBeTruthy();
  let s = (await opened.json()).state;
  expect(s.draw).not.toBeNull();
  expect(s.draw.by).toBe(0);

  const second = await vote(request, room, tokens[1], 'aceitar_empate', s.rev);
  expect(second.ok(), await second.text()).toBeTruthy();
  s = (await second.json()).state;
  expect(s.winner).toBeNull();

  const third = await vote(request, room, tokens[2], 'aceitar_empate', s.rev);
  expect(third.ok(), await third.text()).toBeTruthy();
  s = (await third.json()).state;
  expect(s.winner).toBe(-1);
  expect(s.victoryReason).toContain('Empate');
});

test('uma recusa cancela a proposta de empate', async ({ request }) => {
  const { room, tokens, state } = await startMatch(request);

  const opened = await vote(request, room, tokens[0], 'empate', state.rev);
  let s = (await opened.json()).state;

  const refused = await vote(request, room, tokens[1], 'recusar_empate', s.rev);
  expect(refused.ok(), await refused.text()).toBeTruthy();
  s = (await refused.json()).state;
  expect(s.draw).toBeNull();
  expect(s.winner).toBeNull();
});

test('não é possível propor empate na primeira rodada', async ({ request }) => {
  const { room, tokens, state } = await createMatch(request);
  expect(state.round).toBe(1);
  const res = await vote(request, room, tokens[0], 'empate', state.rev);
  expect(res.ok()).toBeFalsy();
});
