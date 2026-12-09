function createEngine(geography,maxPlayers=6){
const territories = geography.regions;
const handLimit=5;
const armyNames=['Vermelho','Grafite','Ciano','Roxo','Amarelo','Laranja'];
function armyName(s,player){return armyNames[s.armyColors?.[player]??player]}
function allies(s,a,b){return a===b||s.teams?.[a]!==undefined&&s.teams[a]===s.teams[b]}
const neighbors = territories.map(()=>new Set());
for(const [a,b] of geography.links){neighbors[a].add(b); neighbors[b].add(a)}
function canTargetByAir(s,b){
  return s.airAttack!==false&&s.airTarget==null;
}
function reachable(a,b,weapon){
  if(neighbors[a].has(b))return true;
  return weapon==='ar' && [...neighbors[a]].some(n=>neighbors[n].has(b));
}
const continentBonuses=geography.bonuses||{'América do Norte':5,'América do Sul':2,'África':3,'Oceania':2,'Ásia':7,'Europa':5};
function continentalControl(s){
  return Object.entries(continentBonuses).map(([name,bonus])=>{
    const owners=territories.flatMap((r,i)=>r.continent===name?[s.owner[i]]:[]);
    return {name,bonus,complete:owners.every(owner=>owner===s.turn)};
  });
}
function baseAllowance(s){
  const count=s.owner.filter(owner=>owner===s.turn).length;
  return Math.max(3,Math.floor(count/2));
}
function continentGrants(s){
  return Object.fromEntries(continentalControl(s).filter(c=>c.complete).map(c=>[c.name,c.bonus]));
}
function allowance(s){
  return baseAllowance(s)+Object.values(continentGrants(s)).reduce((a,b)=>a+b,0);
}
function refreshReserve(s){
  s.continentReserve=continentGrants(s);
  s.reserve=baseAllowance(s)+Object.values(s.continentReserve).reduce((a,b)=>a+b,0);
}
function freeReserve(s){
  return s.reserve-Object.values(s.continentReserve||{}).reduce((a,b)=>a+b,0);
}
function availableAt(s,i){
  if(Object.values(s.continentReserve||{}).some(n=>n>0))return s.continentReserve[territories[i].continent]||0;
  return s.reserve;
}
function shuffle(items){
  for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]]}
  return items;
}
function tradeValue(completed){return [4,6,8,10,12][completed]??(15+5*(completed-5))}
// Card ids 0..41 are territories (symbol = id % 3); the jokers come right after them and match any symbol.
const maxJokers=6;
const firstJoker=territories.length;
function isJoker(i){return i>=firstJoker&&i<firstJoker+maxJokers}
function validSet(cards){
  if(!Array.isArray(cards)||cards.length!==3||new Set(cards).size!==3||!cards.every(i=>Number.isInteger(i)&&i>=0&&i<firstJoker+maxJokers))return false;
  if(cards.some(isJoker))return true;
  const symbols=new Set(cards.map(i=>i%3));
  return symbols.size===1||symbols.size===3;
}
function findTradeSet(hand){
  for(let i=0;i<hand.length;i++)for(let j=i+1;j<hand.length;j++)for(let k=j+1;k<hand.length;k++){
    const cards=[hand[i],hand[j],hand[k]];
    if(validSet(cards))return cards;
  }
  return null;
}
function dealMissions(players){
  const pool=geography.missionDeck?geography.missionDeck.filter(card=>card.type!=='eliminate'||players.includes(card.target)):[
    ...[['América do Norte','África'],['Europa','América do Sul'],['Oceania','África'],
      ['Ásia','América do Sul'],['Ásia','África'],['América do Norte','Oceania']].map(pair=>({type:'continents',pair})),
    ...[['Ásia','Oceania'],['Ásia','África'],['Europa','Oceania'],['América do Norte','América do Sul'],['Europa','América do Sul']].map(pair=>({type:'continents',pair,extra:true})),
    {type:'territories',count:24},...(players.length===3?[]:[{type:'fortify'}]),...players.map(target=>({type:'eliminate',target}))
  ];
  shuffle(pool);
  const missions=[];
  shuffle([...players]).forEach(player=>{
    const i=pool.findIndex(card=>card.type!=='eliminate'||card.target!==player);
    missions[player]=pool.splice(i,1)[0];
  });
  return missions;
}
function missionText(m,targetName){
  if(m.type==='eliminate')return targetName?'Conquiste o último território do exército '+targetName+'.':'Elimine o exército rival indicado na sua carta.';
  if(m.type==='territories')return 'Controle '+m.count+' territórios à sua escolha.';
  if(m.type==='fortify')return 'Mantenha pelo menos duas tropas em cada um de '+(m.count??18)+' territórios seus.';
  const extra=geography.missionDeck?'uma terceira região':'um terceiro continente';
  return 'Domine por completo '+m.pair.join(' e ')+(m.extra?', além de '+extra+' à sua escolha.':'.');
}
function missionStatus(s,p,m){
  const held=territories.map((r,i)=>({...r,ours:allies(s,p,s.owner[i]),troops:s.troops[i]})).filter(r=>r.ours);
  if(m.type==='eliminate'){
    const replacementGoal=m.replacementCount??24;
    const target=armyName(s,m.target),remaining=s.owner.filter(owner=>owner===m.target).length;
    if(!s.surrendered?.[m.target]&&(s.eliminatedBy[m.target]===null||s.eliminatedBy[m.target]===p)){
      return {text:missionText(m,target),progress:remaining+' territórios restantes de '+target+'.',done:s.eliminatedBy[m.target]===p,
        note:'Se o alvo desistir ou outra cor o eliminar, sua meta passa a ser controlar '+replacementGoal+' territórios.'};
    }
    return {text:'Controle '+replacementGoal+' territórios.',progress:held.length+' de '+replacementGoal+' territórios.',done:held.length>=replacementGoal,replacement:true,note:'O exército '+target+(s.surrendered?.[m.target]?' desistiu.':' foi eliminado por outra cor.')};
  }
  if(m.type==='territories'){
    return {text:missionText(m),progress:held.length+' de '+m.count+' territórios.',done:held.length>=m.count};
  }
  if(m.type==='fortify'){
    const goal=m.count??18;
    const n=held.filter(r=>r.troops>=2).length;
    return {text:missionText(m),progress:n+' de '+goal+' territórios fortificados.',done:n>=goal};
  }
  const control=name=>{
    const owned=held.filter(r=>r.continent===name).length,total=territories.filter(r=>r.continent===name).length;
    return {name,missing:total-owned,label:name+' '+owned+'/'+total};
  };
  const required=m.pair.map(control);
  const text=missionText(m);
  const progress=required.map(c=>c.label);
  let done=required.every(c=>c.missing===0);
  if(m.extra){
    const options=Object.keys(continentBonuses).filter(c=>!m.pair.includes(c)).map(control);
    const closest=options.reduce((best,c)=>c.missing<best.missing?c:best);
    progress.push((geography.missionDeck?'Terceira região: ':'Terceiro continente: ')+closest.label);
    return {text,progress:progress.join(' · ')+'.',done:done&&closest.missing===0,third:closest.name};
  }
  return {text,progress:progress.join(' · ')+'.',done};
}
const turnDuration=120000;
// turnMs 0 means no time limit; a large finite value keeps the state JSON-safe.
function turnLength(s){return s.turnMs===0?1e12:(s.turnMs??turnDuration)}
function initial(count=Math.min(5,maxPlayers),chosenColors,options={}){
  if(!Number.isInteger(count)||count<3||count>maxPlayers)throw Error('Escolha entre 3 e '+maxPlayers+' jogadores.');
  const players=Array.from({length:count},(_,i)=>i);
  const armyColors=chosenColors??players;
  if(!Array.isArray(armyColors)||armyColors.length!==count||new Set(armyColors).size!==count||!armyColors.every(i=>Number.isInteger(i)&&i>=0&&i<armyNames.length))throw Error('Cada jogador precisa de uma cor diferente.');
  const allocation=shuffle([...players]);
  const owner=shuffle(territories.map((_,i)=>allocation[i%allocation.length]));
  const order=shuffle([...players]);
  const s={owner,troops:owner.map(()=>1),armyColors:[...armyColors],order,turn:order[0],round:1,rev:0,airTarget:null,phase:'reforço',winner:null,battles:[],battleNumber:0,movable:null,log:'Ordem sorteada. Cada cor posiciona sua reserva inicial.'};
  if(options.duos&&count!==4)throw Error('Duplas exigem quatro participantes.');
  if(options.duos){
    s.teams=[0,1,0,1];
    order.splice(0,4,...order.filter(p=>s.teams[p]===0).flatMap((p,i)=>[p,order.filter(q=>s.teams[q]===1)[i]]));
  }
  if(options.king)s.king={territory:Math.floor(Math.random()*territories.length),pending:players.map(()=>0)};
  s.airAttack=options.airAttack!==false;
  s.wheelEnabled=options.wheelEnabled===true;
  s.jokers=Number.isInteger(options.jokers)?options.jokers:3;s.hands=players.map(()=>[]);s.deck=shuffle([...territories.map((_,i)=>i),...Array.from({length:s.jokers},(_,k)=>firstJoker+k)]);s.discard=[];s.trades=0;s.conquered=false;
  s.missions=s.teams?players.map(()=>({type:'territories',count:Math.ceil(territories.length*2/3)})):dealMissions(players);s.eliminatedBy=players.map(()=>null);s.victoryReason=null;s.difficulty=['facil','medio','dificil'].includes(options.difficulty)?options.difficulty:'medio';s.stats={conquests:[],sixes:[],biggest:null};s.matchId=options.matchId||0;
  s.occupation=null;s.turnEndsAt=Date.now()+turnLength(s);s.history=[];s.historyCount=0;s.logSeen=null;recordHistory(s,null);refreshReserve(s);return s;
}
function visibleState(s,seat){
  const {hands,deck,discard,missions,pendingCards,currentReport,recentTurns,turnRecap,...publicState}=s;
  return {...publicState,turnRecap:seat===s.turn?turnRecap??null:null,yourTurn:seat===s.turn,mission:missions[seat]||null,hand:hands[seat]||[],handCounts:hands.map(hand=>hand.length)};
}
function receiveCards(s,p,cards){
  s.pendingCards??=[];
  s.pendingCards.push(...cards);
  s.hands[p].push(...s.pendingCards.splice(0,Math.max(0,handLimit-s.hands[p].length)));
  s.fullAt??={};
  if(s.hands[p].length>=handLimit){s.fullAt[p]??=s.round}else delete s.fullAt[p];
}
// A full hand forces a trade only from the round after it was reached.
function mustTrade(s,p){return s.hands[p].length>=handLimit&&(s.fullAt?.[p]??-1)<s.round}
// Surrender: the army's territories become neutral with 1 troop each, its cards are discarded and it leaves the turn order.
// Neutral territories use the index after the last army (armyColors.length), so they never take a turn.
// Draw: any active army may propose it; the game ends in a draw only when every active army accepts.
function vote(s,p,m){
  if(s.winner!==null)throw Error('A partida já terminou.');
  if(s.round===1)throw Error('O empate fica disponível depois da primeira rodada.');
  const active=s.order.filter(q=>!s.surrendered?.[q]&&s.owner.includes(q));
  if(!active.includes(p))throw Error('Só os exércitos ativos podem votar.');
  const name=armyName(s,p);
  if(m==='empate'){
    if(s.draw)throw Error('Já existe uma proposta de empate.');
    s.draw={by:p,votes:{[p]:true}};
    s.log=name+' propôs empate. Todos os exércitos precisam aceitar.';
    return;
  }
  if(!s.draw)throw Error('Não há proposta de empate.');
  if(m==='recusar_empate'){s.draw=null;s.log=name+' recusou o empate.';return}
  s.draw.votes[p]=true;
  if(active.every(q=>s.draw.votes[q])){
    s.winner=-1;s.draw=null;s.occupation=null;
    s.victoryReason='Empate acordado por todos os exércitos.';
    s.log='Empate: todos os exércitos aceitaram.';
  }else s.log=name+' aceitou o empate.';
}
function surrender(s,p,advance=true,removed=false){
  const neutral=s.armyColors.length;
  s.draw=null;
  for(let i=0;i<s.owner.length;i++){if(s.owner[i]===p){s.owner[i]=neutral;s.troops[i]=1}}
  s.discard.push(...s.hands[p].splice(0));
  s.surrendered??=[];s.surrendered[p]=true;
  if(advance){s.movable=null;s.airTarget=null;s.occupation=null}
  const alive=s.order.filter(q=>!s.surrendered[q]&&s.owner.includes(q));
  s.log=armyName(s,p)+(removed?' foi removido da partida.':' desistiu.')+' Os territórios viraram neutros com 1 tropa cada.';
  if(alive.length<=1||s.teams&&alive.every(q=>allies(s,alive[0],q))){
    s.winner=alive[0]??p;s.victoryReason='Os outros exércitos desistiram.';
    s.log=armyName(s,s.winner)+' venceu! Os outros exércitos desistiram.';
    return;
  }
  if(advance)nextTurn(s);
}
function turnReport(s){
  return s.currentReport??={player:s.turn,reinforcements:0,conquests:[]};
}
function borderingArmies(s,player){
  const rivals=new Set();
  s.owner.forEach((owner,i)=>{
    if(owner!==player)return;
    for(const n of neighbors[i]){
      const rival=s.owner[n];
      if(!allies(s,player,rival)&&rival<s.armyColors.length)rivals.add(rival);
    }
  });
  return [...rivals];
}
function nextTurn(s){
  s.wheelOffers=[];
  const finished=turnReport(s);
  finished.borders=borderingArmies(s,s.turn);
  finished.surrendered=Boolean(s.surrendered?.[s.turn]);
  const recent=s.recentTurns??=[];
  recent.push(finished);
  if(recent.length>s.order.length)recent.shift();
  s.currentReport=null;
  let index=s.order.indexOf(s.turn);
  do{
    index=(index+1)%s.order.length;
    if(index===0){
      if(s.king){
        const previous=s.king.territory,holder=s.owner[previous];
        if(holder<s.armyColors.length){
          s.king.pending[holder]+=6;
          s.log=armyName(s,holder)+' garantiu 6 tropas extras por controlar '+territories[previous].name+'.';
          recordHistory(s,holder);
        }
        s.king.territory=(previous+1+Math.floor(Math.random()*(territories.length-1)))%territories.length;
      }
      s.round++;
    }
    s.turn=s.order[index];
  }while(!s.owner.includes(s.turn));
  const previous=recent.findLastIndex(report=>report.player===s.turn);
  const oldBorders=recent[previous]?.borders;
  s.turnRecap={
    turns:recent.slice(previous+1).map(({player,reinforcements,conquests,surrendered})=>({
      player,reinforcements,conquered:conquests.length,surrendered,
      losses:conquests.filter(c=>c.from===s.turn).map(c=>c.territory)
    })),
    newBorders:oldBorders?borderingArmies(s,s.turn).filter(p=>!oldBorders.includes(p)):[]
  };
  s.phase='reforço';s.movable=null;s.airTarget=null;s.turnEndsAt=Date.now()+turnLength(s);refreshReserve(s);
  if(s.king){s.king.bonus=s.king.pending[s.turn];s.reserve+=s.king.bonus;s.king.pending[s.turn]=0}
  if(s.savedCardBonus){s.reserve+=s.savedCardBonus[s.turn]||0;s.savedCardBonus[s.turn]=0}
}
function expireTurn(s){
  if(s.winner!==null||Date.now()<s.turnEndsAt)return false;
  const p=s.turn,round=s.round;
  while(s.winner===null&&s.turn===p&&s.round===round){
    const action=s.wheelOffers?.length?['recusar_roleta']:s.phase==='reforço'||mustTrade(s,p)?computerMove(s,0,true):['fim'];
    move(s,p,...action);
  }
  if(s.winner===null)s.log='Tempo de '+armyName(s,p)+' esgotado. Vez de '+armyName(s,s.turn)+'.';
  s.rev++;return true;
}
function move(s,p,m,a,b,count,perfectAttack=false,strongDefense=false){makeMove(s,p,m,a,b,count,perfectAttack,strongDefense);recordHistory(s,p)}
// Every change to the log becomes an entry in the match diary (newest last, capped).
function recordHistory(s,p){
  if(!s.log||s.log===s.logSeen)return;
  s.logSeen=s.log;s.historyCount=(s.historyCount||0)+1;
  s.history=(s.history||[]).concat({n:s.historyCount,round:s.round,who:p??null,text:s.log}).slice(-160);
}
function makeMove(s,p,m,a,b,count,perfectAttack=false,strongDefense=false){
  const previousOffer=s.occupation;
  applyMove(s,p,m,a,b,count,perfectAttack,strongDefense);
  if(!['trocar','girar_roleta','recusar_roleta','expulsar'].includes(m)&&s.occupation===previousOffer)s.occupation=null;
  if(s.round===1)return;
  const active=s.turn,objective=missionStatus(s,active,s.missions[active]);
  const lastTeam=s.teams&&s.owner.every(owner=>owner>=s.armyColors.length||allies(s,active,owner));
  if(lastTeam)s.victoryReason='A equipe adversária ficou sem territórios.';
  else if(objective.done)s.victoryReason='Objetivo cumprido: '+objective.text;
  if(s.victoryReason&&s.winner===null){s.winner=active;s.occupation=null;s.log=armyName(s,active)+' venceu! '+s.victoryReason}
}
function settleWheel(s,p,offer){
  const outcome=Math.floor(Math.random()*4);
  const owned=()=>s.owner.flatMap((owner,i)=>owner===p?[i]:[]);
  let detail;
  if(outcome===0){
    const target=s.owner[offer.territory]===p?offer.territory:owned()[0];
    s.troops[target]+=5;
    detail='Ganhou 5 tropas em '+territories[target].name;
  }else if(outcome===3){
    let lost=0;
    const sources=shuffle(owned());
    for(const i of sources){
      const n=Math.min(5-lost,s.troops[i]-1);
      s.troops[i]-=n;lost+=n;
      if(lost===5)break;
    }
    detail='Perdeu '+lost+' tropas';
  }else{
    const gain=outcome===2;
    const candidates=gain?s.owner.flatMap((owner,i)=>owner!==p?[i]:[]):owned();
    const selected=shuffle(candidates).slice(0,gain?2:Math.min(2,candidates.length-1));
    for(const i of selected){
      const previous=s.owner[i];
      s.owner[i]=gain?p:s.armyColors.length;
      s.troops[i]=1;
      if(gain){
        turnReport(s).conquests.push({territory:i,from:previous});
        if(previous<s.armyColors.length&&!s.owner.includes(previous)){
          s.eliminatedBy[previous]=p;receiveCards(s,p,s.hands[previous].splice(0));
        }
        queueWheel(s,i);
      }
    }
    detail=(gain?'Ganhou ':'Perdeu ')+selected.length+' território(s)'+(selected.length?' · '+selected.map(i=>territories[i].name).join(', '):'');
  }
  const occ=s.occupation;
  if(occ&&(s.owner[occ.from]!==p||s.owner[occ.to]!==p||s.troops[occ.from]<2||s.troops[occ.to]!==1))s.occupation=null;
  s.lastWheel={id:(s.lastWheel?.id||0)+1,p,outcome,detail};
  s.log=armyName(s,p)+' · Roleta: '+detail+'.';
}
function queueWheel(s,i){
  if(!s.wheelEnabled)return;
  const name=territories[i].continent;
  if(s.spunContinents?.includes(name)||s.wheelOffers?.some(offer=>offer.name===name))return;
  if(territories.every((t,k)=>t.continent!==name||s.owner[k]===s.turn)){
    (s.wheelOffers??=[]).push({name,territory:i});
  }
}
/* Ataque garantido (admin): dados com aparência natural, sem sempre dar 6 contra 1.
   - Às vezes (~35%) o atacante perde 1 ou 2 tropas na rodada de dados.
   - Nunca perde tropas a ponto de impedir a conquista nem de ficar com menos de 3 tropas
     na origem depois de conquistar (para poder ocupar com 3). Só perde quando sobra folga:
     perdas permitidas = tropas na origem - 4.
   - Ataque aéreo é um tiro só, então nunca perde tropas (senão poderia falhar a conquista). */
function rigDice(attackers,sides,n,m,air){
  const pairs=Math.min(n,m);
  const budget=air?0:Math.max(0,attackers-4);
  const maxLoss=Math.min(2,pairs,budget);
  const loss=maxLoss>0&&Math.random()<.35?1+Math.floor(Math.random()*maxLoss):0;
  const wins=pairs-loss;
  const roll=f=>1+Math.floor(Math.random()*f);
  const rollArmy=(count,f)=>Array.from({length:count},()=>roll(f)).sort((x,y)=>y-x);
  for(let i=0;i<5000;i++){
    const att=rollArmy(n,sides),def=rollArmy(m,6);
    let w=0;for(let j=0;j<pairs;j++)if(att[j]>def[j])w++;
    if(w===wins)return {att,def};
  }
  return {att:Array(n).fill(sides),def:Array(m).fill(1)};
}
function applyMove(s,p,m,a,b,count,perfectAttack=false,strongDefense=false){
  if(m==='empate'||m==='aceitar_empate'||m==='recusar_empate')return vote(s,p,m);
  // Remoção feita pelo administrador: vale a qualquer momento, mesmo fora da vez do jogador removido.
  if(m==='expulsar'){
    if(s.winner!==null||s.surrendered?.[p]||!s.owner.includes(p))throw Error('Esse jogador já está fora da partida.');
    return surrender(s,p,s.turn===p,true);
  }
  if(!Number.isInteger(p)||s.turn!==p||s.winner!==null)throw Error('Aguarde seu turno.');
  if(m==='desistir'){
    if(s.round===1)throw Error('Desistir fica disponível depois da primeira rodada.');
    return surrender(s,p);
  }
  if(s.wheelOffers?.length){
    if(m!=='girar_roleta'&&m!=='recusar_roleta')throw Error('Responda à roleta antes de continuar.');
    const offer=s.wheelOffers.shift();
    if(m==='girar_roleta'){
      if(s.spunContinents?.includes(offer.name))throw Error('A roleta dessa região já foi girada.');
      (s.spunContinents??=[]).push(offer.name);
      settleWheel(s,p,offer);
    }
    else s.log=armyName(s,p)+' recusou a roleta de '+offer.name+'.';
    return;
  }
  if(mustTrade(s,p)&&m!=='trocar')throw Error('Com cinco cartas, a troca é obrigatória.');
  if(s.round===1&&m!=='trocar'&&m!=='reforçar')throw Error('Na primeira rodada, cada jogador posiciona sua reserva.');
  if(m==='ocupar'){
    const offer=s.occupation;
    if(!offer||s.phase!=='ataque'||a!==offer.from||b!==offer.to||s.owner[a]!==p||s.owner[b]!==p||s.troops[b]!==1||![1,2,3].includes(count)||count>s.troops[a])throw Error('Essa opção de ocupação não está mais disponível.');
    s.troops[a]-=count-1;s.troops[b]+=count-1;
    s.log=territories[b].name+' ficou com '+count+(count===1?' tropa.':' tropas.');return;
  }
  if(m==='manobrar' && s.phase==='ataque'){
    s.phase='manobra';
    s.movable=s.troops.map((n,i)=>s.owner[i]===p?n-1:0);
    s.log='Ataques encerrados. Escolha uma origem e um destino aliado para mover tropas.';return;
  }
  if(m==='fim' && (s.phase==='ataque'||s.phase==='manobra')){
    let awarded=false;
    if(s.conquered){
      if(!s.deck.length)s.deck=shuffle(s.discard.splice(0));
      if(s.deck.length){receiveCards(s,p,[s.deck.pop()]);awarded=true}
    }
    s.conquered=false;
    nextTurn(s);s.log=(awarded?'Uma carta por conquista entregue. ':'')+'Começou a distribuição de reforços.';return;
  }
  if(m==='trocar'){
    if((s.phase!=='reforço'&&s.hands[p].length<handLimit)||!validSet(a)||!a.every(id=>s.hands[p].includes(id)))throw Error('Escolha três cartas suas com símbolos iguais ou todos diferentes durante os reforços.');
    const bonus=tradeValue(s.trades++);
    s.hands[p]=s.hands[p].filter(id=>!a.includes(id));s.discard.push(...a);
    receiveCards(s,p,[]);
    if(s.phase==='reforço')s.reserve+=bonus;
    else{
      s.savedCardBonus??={};
      s.savedCardBonus[p]=(s.savedCardBonus[p]||0)+bonus;
    }
    s.log='Troca concluída · +'+bonus+' tropas.';
    return;
  }
  if(!Number.isInteger(a)||s.owner[a]!==p)throw Error('Escolha um território da sua cor.');
  if(m==='mover' && s.phase==='manobra'){
    if(!Number.isInteger(b)||s.owner[b]!==p||!neighbors[a].has(b))throw Error('O destino precisa ser um território aliado vizinho.');
    if(!Number.isInteger(count)||count<1||count>s.movable[a]||count>=s.troops[a])throw Error('Escolha uma quantidade disponível e deixe uma tropa na origem.');
    s.troops[a]-=count;s.troops[b]+=count;s.movable[a]-=count;
    s.lastMove={id:(s.lastMove?.id||0)+1,from:a,to:b,amount:count};
    s.log=territories[a].name+' → '+territories[b].name+' · '+count+(count===1?' tropa reposicionada.':' tropas reposicionadas.');return;
  }
  if(m==='reforçar' && s.phase==='reforço' && s.reserve>0){
    if(mustTrade(s,p))throw Error('Abra Cartas e faça uma troca antes de posicionar os reforços.');
    const amount=count===undefined?1:count;
    if(!Number.isInteger(amount)||amount<1||amount>s.reserve)throw Error('Escolha uma quantidade entre 1 e a reserva disponível.');
    if(amount>availableAt(s,a))throw Error('Os bônus restantes devem ser colocados nos continentes que os concederam.');
    const continent=territories[a].continent;
    if(s.continentReserve?.[continent])s.continentReserve[continent]-=Math.min(amount,s.continentReserve[continent]);
    s.troops[a]+=amount;s.reserve-=amount;
    turnReport(s).reinforcements+=amount;
    s.lastDeployment={id:(s.lastDeployment?.id||0)+1,territory:a,amount};
    s.log=territories[a].name+' recebeu '+amount+(amount===1?' tropa.':' tropas.');
    if(!s.reserve){
      if(s.round===1){
        nextTurn(s);
        s.log=s.round===1?'Próxima cor: posicione sua reserva inicial.':'Todos posicionaram. Começa a segunda rodada.';
      }else s.phase='ataque';
    }
    return;
  }
  if(s.phase!=='ataque')throw Error('Distribua a reserva antes de atacar.');
  if(!['terra','ar'].includes(m)||!Number.isInteger(b)||!territories[b]||allies(s,p,s.owner[b])||s.troops[a]<2)throw Error('Escolha uma origem com duas tropas e um alvo rival.');
  if(m==='ar'&&s.airAttack===false)throw Error('O ataque aéreo está desativado nesta partida.');
  if(m==='ar'&&!canTargetByAir(s,b))throw Error('O ataque aéreo só pode ser usado uma vez por turno.');
  if(!reachable(a,b,m))throw Error('Este alvo está fora do alcance.');
  if(m==='ar')s.airTarget=b;
  const sides=m==='ar'?8:6;
  const roll=faces=>1+Math.floor(Math.random()*faces);
  const rollArmy=(dice,faces)=>Array.from({length:dice},()=>roll(faces)).sort((a,b)=>b-a);
  const attackDice=rollArmy(Math.min(s.troops[a]-1,3),sides);
  const defenseDice=rollArmy(Math.min(s.troops[b],3),6);
  const weights=sides===6&&!perfectAttack&&landWinPercent[attackDice.length]?.[defenseDice.length];
  if(strongDefense||weights){
    const pairs=Math.min(attackDice.length,defenseDice.length);
    let losses=0;
    if(strongDefense){
      for(let i=0;i<pairs;i++)if(Math.random()>=.70)losses++;
    }else{
      let ticket=Math.floor(Math.random()*100);
      while(ticket>=weights[losses])ticket-=weights[losses++];
    }
    // Display sorted dice that match the sampled number of defensive losses.
    const matches=()=>attackDice.slice(0,pairs).filter((die,i)=>die>defenseDice[i]).length===losses;
    for(let attempt=0;attempt<128&&!matches();attempt++){
      attackDice.splice(0,attackDice.length,...rollArmy(attackDice.length,sides));
      defenseDice.splice(0,defenseDice.length,...rollArmy(defenseDice.length,6));
    }
    if(!matches()){
      defenseDice.fill(3);
      for(let i=0;i<attackDice.length;i++)attackDice[i]=i<losses?4:3;
    }
  }else if(perfectAttack){const r=rigDice(s.troops[a],sides,attackDice.length,defenseDice.length,m==='ar');attackDice.splice(0,attackDice.length,...r.att);defenseDice.splice(0,defenseDice.length,...r.def)}
  const st=s.stats??={conquests:[],sixes:[],biggest:null};
  attackDice.forEach(v=>{if(v===6)st.sixes[p]=(st.sixes[p]||0)+1});defenseDice.forEach(v=>{if(v===6)st.sixes[s.owner[b]]=(st.sixes[s.owner[b]]||0)+1});
  if(!st.biggest||s.troops[a]>st.biggest.troops)st.biggest={p,a,b,troops:s.troops[a]};
  const attack=Math.max(...attackDice),defense=Math.max(...defenseDice),defender=s.owner[b];
  const pairs=Math.min(attackDice.length,defenseDice.length);
  let defenseLoss=0;
  for(let i=0;i<pairs;i++)if(attackDice[i]>defenseDice[i])defenseLoss++;
  const attackLoss=Math.min(pairs-defenseLoss,s.troops[a]-1);
  s.troops[a]-=attackLoss;s.troops[b]-=defenseLoss;
  let result='Baixas: ataque '+attackLoss+' · defesa '+defenseLoss;
  if(s.troops[b]===0){
    turnReport(s).conquests.push({territory:b,from:defender});
    s.owner[b]=p;s.troops[b]=1;s.troops[a]--;s.conquered=true;result='Território conquistado';st.conquests[p]=(st.conquests[p]||0)+1;
    queueWheel(s,b);
    if(s.troops[a]>=2)s.occupation={from:a,to:b};
    if(defender<s.armyColors.length&&!s.owner.includes(defender)){s.eliminatedBy[defender]=p;receiveCards(s,p,s.hands[defender].splice(0))}
  }
  s.battles.push({id:++s.battleNumber,a,b,p,defender,weapon:m,attackDice,defenseDice,attack,defense,attackLoss,defenseLoss,result});
  if(s.battles.length>20)s.battles.shift();
  s.log=territories[a].name+' → '+territories[b].name+' · '+result+'.';
}

/* Probabilidade de combate: mesma regra de dados de move() */
// Index within each distribution is the number of comparisons won by the attacker.
const landWinPercent={
  2:{1:[42,58],2:[45,32,23],3:[62,25,13]},
  3:{1:[34,66],2:[29,34,37],3:[38,27,21,14]}
};
const oddsTables={},oddsMemo=new Map();
function rollTable(n,m,sides){
  const key=n+'-'+m+'-'+sides;if(oddsTables[key])return oddsTables[key];
  const weights=sides===6&&landWinPercent[n]?.[m];
  if(weights)return oddsTables[key]=weights.map(percent=>percent/100);
  const faces=(count,f)=>{let all=[[]];for(let i=0;i<count;i++){const next=[];for(const r of all)for(let v=1;v<=f;v++)next.push([...r,v]);all=next}return all.map(r=>r.sort((a,b)=>b-a))};
  const pairs=Math.min(n,m),out=Array(pairs+1).fill(0),total=Math.pow(sides,n)*Math.pow(6,m);
  for(const x of faces(n,sides))for(const y of faces(m,6)){let w=0;for(let i=0;i<pairs;i++)if(x[i]>y[i])w++;out[w]++}
  return oddsTables[key]=out.map(c=>c/total);
}
function attackOdds(A,D,air){
  const sides=air?8:6,mk=A+'/'+D+'/'+sides;if(oddsMemo.has(mk))return oddsMemo.get(mk);
  const memo=new Map();
  const conquer=(a,d)=>{
    if(d<=0)return 1;if(a<2)return 0;
    const k=a*10000+d;if(memo.has(k))return memo.get(k);
    const n=Math.min(a-1,3),m=Math.min(d,3),pairs=Math.min(n,m);let p=0;
    rollTable(n,m,sides).forEach((pr,w)=>{if(pr)p+=pr*conquer(a-(pairs-w),d-w)});
    memo.set(k,p);return p;
  };
  const n=Math.min(A-1,3),m=Math.min(D,3),pairs=Math.min(n,m);let oneShot=0,expDef=0,expAtt=0;
  rollTable(n,m,sides).forEach((pr,w)=>{expDef+=pr*w;expAtt+=pr*(pairs-w);if(w>=D)oneShot+=pr});
  const result={conquer:air?oneShot:conquer(A,D),oneShot,expDef,expAtt};
  if(oddsMemo.size>400)oddsMemo.clear();oddsMemo.set(mk,result);return result;
}
function computerMove(s,attacks=0,mandatoryTradesOnly=false){
  if(s.wheelOffers?.length)return [Math.random()<.75?'girar_roleta':'recusar_roleta'];
  const player=s.turn,mission=s.missions[player],diff=s.difficulty||'medio';
  const owned=territories.map((_,i)=>i).filter(i=>s.owner[i]===player);
  const rivals=i=>[...neighbors[i]].filter(j=>!allies(s,player,s.owner[j]));
  const third=mission.extra?missionStatus(s,player,mission).third:null;
  const targetValue=i=>{
    if(mission.type==='eliminate'&&s.owner[i]===mission.target)return 2;
    if(mission.type==='continents'&&(mission.pair.includes(territories[i].continent)||territories[i].continent===third))return 2;
    return 0;
  };
  if(s.phase==='reforço'||mustTrade(s,player)){
    const hand=mandatoryTradesOnly&&!mustTrade(s,player)?[]:s.hands[player];
    const cards=findTradeSet(hand);
    if(cards)return ['trocar',cards];
  }
  if(s.phase==='reforço'){
    const strength=i=>{
      const enemies=rivals(i);
      if(!enemies.length)return -s.troops[i];
      const opportunity=Math.max(...enemies.map(j=>targetValue(j)-Math.min(4,s.troops[j])));
      const army=s.round===1?-s.troops[i]:Math.min(6,s.troops[i]);
      return 12+opportunity+Math.min(enemies.length,3)+army+(mission.type==='fortify'&&s.troops[i]===1?7:0);
    };
    const open=owned.filter(i=>availableAt(s,i)>0);
    const site=diff==='facil'?open[Math.floor(Math.random()*open.length)]:open.reduce((best,i)=>strength(i)>strength(best)?i:best);
    const limit=availableAt(s,site);
    const amount=s.round===1?Math.min(limit,Math.max(2,Math.ceil(s.reserve/2))):limit;
    return ['reforçar',site,null,amount];
  }
  if(s.phase==='manobra'){
    for(const from of owned){
      if(s.movable[from]<1||rivals(from).length)continue;
      const front=[...neighbors[from]].filter(i=>s.owner[i]===player&&rivals(i).length);
      if(front.length)return ['mover',from,front.sort((a,b)=>s.troops[a]-s.troops[b])[0],s.movable[from]];
    }
    return ['fim'];
  }
  if(s.occupation&&rivals(s.occupation.to).length){
    return ['ocupar',s.occupation.from,s.occupation.to,Math.min(3,s.troops[s.occupation.from])];
  }
  let best=null,score=-Infinity;
  const attackLimit=diff==='facil'?2:Math.max(diff==='dificil'?10:6,...owned.map(i=>s.troops[i]));
  if(attacks<attackLimit){
    for(const a of owned){
      if(s.troops[a]<2)continue;
      for(let b=0;b<territories.length;b++){
        if(allies(s,player,s.owner[b]))continue;
        const land=neighbors[a].has(b);
        const air=canTargetByAir(s,b)&&reachable(a,b,'ar');
        if(!land&&!air)continue;
        let value;
        if(diff==='dificil'){const o=attackOdds(s.troops[a],s.troops[b],!land);if(o.conquer<0.42)continue;value=o.conquer*10+targetValue(b)*2+(land?0.5:0)}
        else{if(s.troops[b]>s.troops[a])continue;value=diff==='facil'?Math.random()*10:Math.min(6,s.troops[a])-2*s.troops[b]+targetValue(b)+(land?0.5:0)}
        if(value>score){score=value;best=[air&&(!land||s.troops[b]>=3)?'ar':'terra',a,b]}
      }
    }
  }
  return best||['manobrar'];
}
return {allies,missionText,territories,handLimit,armyNames,neighbors,canTargetByAir,reachable,continentBonuses,continentalControl,baseAllowance,allowance,freeReserve,availableAt,tradeValue,isJoker,validSet,findTradeSet,missionStatus,turnDuration,turnLength,initial,visibleState,surrender,expireTurn,move,attackOdds,computerMove};
}
let activeEngine=typeof module==="undefined"
  ?createEngine(selectedMap,gameModes[gameMode].maxPlayers)
  :createEngine(require("./world"));
let {allies,territories,handLimit,armyNames,neighbors,canTargetByAir,reachable,continentBonuses,continentalControl,baseAllowance,allowance,freeReserve,availableAt,tradeValue,isJoker,validSet,findTradeSet,missionStatus,turnDuration,turnLength,initial,visibleState,surrender,expireTurn,move,attackOdds,computerMove}=activeEngine;
function selectBrowserEngine(){
  activeEngine=createEngine(selectedMap,gameModes[gameMode].maxPlayers);
  ({allies,territories,handLimit,armyNames,neighbors,canTargetByAir,reachable,continentBonuses,continentalControl,baseAllowance,allowance,freeReserve,availableAt,tradeValue,isJoker,validSet,findTradeSet,missionStatus,turnDuration,turnLength,initial,visibleState,surrender,expireTurn,move,attackOdds,computerMove}=activeEngine);
}
if(typeof module!=="undefined")module.exports={...activeEngine,createEngine};
