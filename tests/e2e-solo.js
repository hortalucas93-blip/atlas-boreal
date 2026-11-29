const {chromium}=require('playwright');
const BASE=process.env.BASE||'http://127.0.0.1:3077/';
let ok=0,fail=0;const t=(n,c,x='')=>{c?ok++:fail++;console.log((c?'PASS ':'FAIL ')+n+(x?' — '+x:''))};
(async()=>{
  const browser=await chromium.launch();
  const page=await (await browser.newContext({viewport:{width:1280,height:800}})).newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/ERR_NAME_NOT_RESOLVED/.test(m.text()))errors.push(m.text())});
  await page.goto(BASE);await page.waitForSelector('#setup[open]');
  await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'shot-menu.png')});
  t('menu abre com dificuldade visível no modo solo',await page.locator('#difficulty-field').isVisible());
  await page.locator('#difficulty-field label:has-text("Difícil")').click();
  await page.click('#start-game');                       // abre o lobby de cores (solo)
  await page.waitForTimeout(300);
  const confirm=page.locator('#confirm-colors');
  if(await confirm.isVisible())await confirm.click();
  await page.waitForFunction(()=>typeof mode!=='undefined'&&mode==='solo'&&!document.querySelector('#setup').open,null,{timeout:10000});
  t('partida solo começou com dificuldade "difícil"',await page.evaluate(()=>state.difficulty)==='dificil');
  // espera a vez do jogador
  await page.waitForFunction(()=>mayPlay(),null,{timeout:90000});
  await page.waitForTimeout(400);
  t('tutorial espera o aviso "novos exércitos" fechar',!(await page.locator('#coach').isVisible()));
  if(await page.locator('#new-armies[open]').count())await page.click('#new-armies .armies-ok');
  await page.waitForSelector('#coach:not([hidden])',{timeout:5000});
  t('tutorial: card de Reforço aparece na 1ª partida',await page.locator('#coach').isVisible()&&/Reforço/.test(await page.locator('#coach-text').innerText()));
  await page.click('#coach-ok');
  t('tutorial: "Entendi" fecha o card',!(await page.locator('#coach').isVisible()));
  // layout: objetivo/turbo lado a lado, relógio sob o nome, sem botão revelar
  const box=async s=>page.locator(s).boundingBox();
  const m=await box('#mission-btn'),tb=await box('#turbo');
  t('botão de objetivo redondo no painel da vez',!!m&&Math.abs(m.width-m.height)<1&&m.y>500,JSON.stringify(m&&{w:m.width,h:m.height}));
  t('turbo ao lado do objetivo (mesma linha)',!!tb&&Math.abs(tb.y-m.y)<12&&Math.abs(tb.x-m.x)<120,'dx='+Math.round(tb.x-m.x)+' dy='+Math.round(tb.y-m.y));
  t('botão "Revelar objetivo" não existe',(await page.locator('#mission-reveal').count())===0);
  await page.click('#mission-btn');
  t('objetivo aparece direto ao clicar',(await page.locator('#mission-text').innerText()).trim().length>10,(await page.locator('#mission-text').innerText()).slice(0,70));
  await page.click('#close-pane');
  const clockParent=await page.evaluate(()=>document.getElementById('turn-clock')?.closest('.army-id')!==null);
  t('tempo do turno fica sob o nome do jogador',clockParent);
  // deploy da reserva pela engine (mesma move() que a interface chama) até o ataque
  for(let guard=0;guard<80;guard++){
    const st=await page.evaluate(()=>({phase:state.phase,my:mayPlay(),round:state.round}));
    if(st.phase==='ataque'&&st.my)break;
    if(st.phase==='reforço'&&st.my){await page.evaluate(()=>{const p=state.turn;const owned=state.owner.map((o,i)=>o===p?i:-1).filter(i=>i>=0&&availableAt(state,i)>0);const i=owned[0];move(state,p,'reforçar',i,null,availableAt(state,i));state.rev++;render()})}
    else await page.waitForTimeout(500);
  }
  const closeDialogs=()=>page.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))if(d.id!=='setup')d.close()});
  await closeDialogs();
  t('chegou na fase de ataque',await page.evaluate(()=>state.phase)==='ataque');
  await page.waitForTimeout(300);
  t('tutorial: card de Ataque aparece',await page.locator('#coach').isVisible()&&/Ataque/.test(await page.locator('#coach-text').innerText()));
  await page.click('#coach-skip');
  t('tutorial: "Pular tutorial" fecha e persiste',!(await page.locator('#coach').isVisible())&&await page.evaluate(()=>localStorage.getItem('war2-tutorial'))==='done');
  // chance de vitória: escolhe origem (UI) e passa o mouse no alvo
  const pair=await page.evaluate(()=>{const p=state.turn;let best=null;for(let a=0;a<state.owner.length;a++){if(state.owner[a]!==p)continue;for(let b=0;b<state.owner.length;b++)if(state.owner[b]!==p&&reachable(a,b,'terra')){if(state.troops[a]<2)state.troops[a]=6;best=[a,b];return best}}});
  await page.evaluate(()=>render());
  await page.locator('.zone[data-i="'+pair[0]+'"] .land').click({force:true});
  await page.locator('.zone[data-i="'+pair[1]+'"] .land').hover({force:true});
  await page.waitForSelector('#odds-chip:not([hidden])',{timeout:3000});
  const chip=await page.locator('#odds-chip strong').innerText();
  const expected=await page.evaluate(([a,b])=>Math.round(attackOdds(state.troops[a],state.troops[b],false).conquer*100)+'%',pair);
  t('chance de conquista aparece ao passar o mouse no alvo',chip===expected,'cartão='+chip+' esperado='+expected);
  await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'shot-game.png')});
  // ataque aéreo: só 1 por turno
  const air=await page.evaluate(()=>{const p=state.turn;for(let a=0;a<state.owner.length;a++){if(state.owner[a]!==p)continue;for(let b=0;b<state.owner.length;b++)if(state.owner[b]!==p&&reachable(a,b,'ar')&&!reachable(a,b,'terra')){state.troops[a]=Math.max(state.troops[a],12);state.troops[b]=Math.max(state.troops[b],12);return [a,b]}}return null});
  if(air){
    await page.evaluate(([a,b])=>{move(state,state.turn,'ar',a,b);state.rev++;origin=null;render()},air);
    t('ataque aéreo: botão do avião desativado depois de usar',await page.locator('#attack-selector button[data-mode="ar"]').isDisabled());
    t('ataque aéreo: dica avisa que já foi usado',/já usado/.test(await page.locator('#phase-help').innerText()));
    const blocked=await page.evaluate(([a,b])=>{try{move(state,state.turn,'ar',a,b);return false}catch(e){return e.message}},air);
    t('ataque aéreo: segundo ataque é bloqueado pelo motor',/uma vez por turno/.test(String(blocked)),String(blocked));
  }
  t('sem erros de JavaScript no console',errors.length===0,errors.slice(0,3).join(' | '));
  await browser.close();
  console.log('\nSOLO: '+ok+' ok, '+fail+' falhas');process.exit(fail?1:0);
})().catch(e=>{console.error('ERRO NO TESTE:',e.message);process.exit(2)});
