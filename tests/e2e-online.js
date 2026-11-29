const {chromium}=require('playwright');
const BASE=process.env.BASE||'http://127.0.0.1:3077/';
let ok=0,fail=0;const t=(n,c,x='')=>{c?ok++:fail++;console.log((c?'PASS ':'FAIL ')+n+(x?' — '+x:''))};
const post=async(path,body)=>{const r=await fetch(BASE+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,json:await r.json()}};
const hex=n=>Array.from({length:32},(_,i)=>((n*7+i*3)%16).toString(16)).join('');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const toVictory=async p=>{for(let i=0;i<12;i++){await p.waitForSelector('#victory[open]',{timeout:10000});const lbl=await p.locator('#victory-label').innerText();if(/vitória|empate/i.test(lbl))return lbl;await p.click('#dismiss-victory');await sleep(450)}return ''};
(async()=>{
  const browser=await chromium.launch();const errors=[];
  const newPage=async()=>{const ctx=await browser.newContext({viewport:{width:1280,height:800}});const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/ERR_NAME_NOT_RESOLVED|Failed to load resource/.test(m.text()))errors.push(m.text())});return {ctx,p}};

  // ---- A) link de espectador ANTES da partida começar ----
  const {code:room1,token:creator}=(await post('create',{name:'Sala do teste',turnSeconds:120})).json;
  t('sala criada pela API',/^\d{5}$/.test(room1),room1);
  const w=await newPage();await w.p.goto(BASE+'?sala='+room1+'&assistir=1');
  await w.p.waitForSelector('#confirm-colors',{state:'attached'});
  await w.p.waitForFunction(()=>{const b=document.getElementById('confirm-colors');return b&&/Aguardando a partida/.test(b.textContent)},null,{timeout:8000});
  t('espectador: lobby mostra "Aguardando a partida começar…" e não deixa escolher cor',await w.p.locator('#confirm-colors').isDisabled()&&!(await w.p.locator('#lobby-palette').isVisible()));
  // ---- B) humano pela interface + 2 assentos pela API ----
  await post('join',{room:room1,token:creator,color:1,name:'Bia'});
  const human=await newPage();await human.p.goto(BASE+'?sala='+room1);
  await human.p.waitForSelector('#setup[open]');
  await human.p.waitForSelector('#lobby-options button[data-color="0"]:not([disabled])',{timeout:8000});
  await human.p.click('#lobby-options button[data-color="0"]');
  await human.p.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'shot-lobby.png')});
  await post('join',{room:room1,token:hex(2),players:3,color:2,name:'Caio'});
  await human.p.click('#confirm-colors');
  await human.p.waitForFunction(()=>lobby.seat>=0);
  const start=await post('start',{room:room1,token:creator});
  t('criador iniciou a partida',start.status===200);
  await human.p.waitForFunction(()=>typeof mode!=='undefined'&&mode==='network'&&!document.getElementById('setup').open&&state.order.length===3,null,{timeout:15000});
  t('humano entrou na partida online pela interface',true);
  await w.p.waitForFunction(()=>typeof mode!=='undefined'&&mode==='network'&&seat===-1&&!document.getElementById('setup').open,null,{timeout:15000});
  t('espectador entrou sozinho quando a partida começou (seat = -1)',true);
  await human.p.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'shot-online.png')});

  // ---- C) humano "some" -> computador assume os 3 assentos e a partida termina ----
  await human.ctx.setOffline(true);
  let sawBots=false,winner=null,t0=Date.now();
  while(Date.now()-t0<150000){
    const s=await w.p.evaluate(()=>({bots:state.bots||[],winner:state.winner,round:state.round}));
    if(s.bots.filter(Boolean).length>=1)sawBots=true;
    if(s.winner!==null){winner=s.winner;break}
    await sleep(1000);
  }
  t('computador assumiu assentos de quem sumiu (state.bots)',sawBots);
  t('partida andou sozinha até terminar sem ninguém jogando',winner!==null,'vencedor='+winner+' em '+Math.round((Date.now()-t0)/1000)+'s');
  t('vitória (espectador): diálogo final aparece',/vitória|empate/i.test(await toVictory(w.p)));
  const awards=await w.p.locator('#victory-stats .awards li').allInnerTexts();
  t('vitória (espectador): mostra os 3 destaques',awards.length===3&&/maior conquistador/i.test(awards.join())&&/rei dos seis/i.test(awards.join())&&/maior ataque/i.test(awards.join()),awards.map(a=>a.replace(/\n/g,' · ')).join(' || ').slice(0,200));
  t('vitória (espectador): botão "Jogar de novo" fica escondido',!(await w.p.locator('#rematch').isVisible()));
  await w.p.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'shot-victory.png')});

  // ---- D) humano volta: reassume o comando e vê a revanche ----
  await human.ctx.setOffline(false);
  t('vitória (humano que voltou): diálogo final aparece',/vitória|empate/i.test(await toVictory(human.p)));
  await human.p.waitForSelector('#rematch',{state:'visible',timeout:5000});
  const label=await human.p.locator('#rematch').innerText();
  t('humano que voltou vê "Jogar de novo (x/3)"',/Jogar de novo \(\d\/3\)/.test(label),label);
  const mine=await human.p.evaluate(()=>seat),bots=await human.p.evaluate(()=>state.bots);
  const colorsBefore=await human.p.evaluate(()=>state.armyColors);
  t('ao voltar, o humano reassume o assento (bot desligado só no dele)',bots[mine]===false&&bots.filter(Boolean).length===2,'assento '+mine+' '+JSON.stringify(bots));
  await human.p.click('#rematch');
  await human.p.waitForFunction(()=>state.matchId===1&&state.winner===null&&state.round===1&&!document.getElementById('victory').open,null,{timeout:15000});
  t('revanche: nova partida na mesma sala (matchId 1, rodada 1, vitória fechada)',true);
  await w.p.waitForFunction(()=>state.matchId===1&&state.winner===null&&!document.getElementById('victory').open,null,{timeout:15000});
  t('revanche: espectador acompanha a nova partida sozinho',true);
  const seats=await human.p.evaluate(()=>state.armyColors);
  t('revanche mantém as mesmas cores dos jogadores',JSON.stringify(seats)===JSON.stringify(colorsBefore),JSON.stringify(colorsBefore)+' → '+JSON.stringify(seats));
  await human.p.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'shot-rematch.png')});

  // ---- E) regras no servidor ----
  const early=await post('rematch',{room:room1,token:creator});
  t('servidor recusa revanche antes da partida terminar',early.status===400||early.status===409,early.json.error);
  const spect=await post('rematch',{room:room1,token:'0'.repeat(32)});
  t('servidor recusa revanche de quem não jogou',spect.status===403,spect.json.error);
  t('sem erros de JavaScript nas páginas',errors.length===0,errors.slice(0,3).join(' | '));
  await browser.close();
  console.log('\nONLINE: '+ok+' ok, '+fail+' falhas');process.exit(fail?1:0);
})().catch(e=>{console.error('ERRO NO TESTE:',e.message);process.exit(2)});
