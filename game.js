const el=id=>document.getElementById(id);
const armyPalette=['#e5101a','#262b36','#00b4d8','#8a35f0','#f7c400','#f46a0c'];
let colors=armyPalette,names=armyNames;
const hosted=location.protocol.startsWith('http');
const roomCode=new URLSearchParams(location.search).get('sala')?.trim().toUpperCase()||'';
const watchOnly=new URLSearchParams(location.search).has('assistir');
var nextDifficulty='';
const roomTokenKey='atlasKey:'+roomCode,lastRoomKey='atlasLastRoom';
let mode=null;
function networkGame(){return mode==='network'}
function viewer(){return networkGame()?seat:mode==='solo'?0:state.turn}
function commander(i){return (state.playerNames?.[i]||'Jogador '+(i+1))+' · '+names[i]+(state.teams?.[i]!==undefined?' · Equipe '+(state.teams[i]+1):'')}
function escapedName(i){
 const span=document.createElement('span');
 span.textContent=commander(i);
 return span.innerHTML;
}
let state=initial(),seat=-1,token=hosted&&roomCode&&!watchOnly?(sessionStorage.getItem(roomTokenKey)||localStorage.getItem(roomTokenKey)):null,joined=0;
let origin=null,destination=null,weapon='terra',notice='',pending=false,zoom=1,shownBattle=0,feedSeen=null;
const graphics=el('map'),overlay=el('overlay'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
let openedPane=null,selectedCards=[],lastTurn=null;
let latestMessage=0,readMessage=0,celebrationQueue=[],shownEliminations=new Set(),eliminationsPrimed=false;
const paneTitles={chat:'Chat da partida',scoreboard:'Placar da partida',command:'Comando',battle:'Combate',cards:'Suas cartas',mission:'Objetivo secreto',domain:'Domínio',diario:'Diário da partida',rules:'Como jogar'};
let revealed=false;
function paintMission(){
 const player=viewer();
 const m=networkGame()?state.mission:state.missions[player];
 const show=openedPane==='mission'&&m;
 el('king-status').hidden=!state.king;
 if(state.king)el('king-status').textContent='♛ Rei do mapa · '+regions[state.king.territory].name+' · +6 tropas para quem controlar o território no fim da rodada.';
 el('mission-owner').textContent=m?(state.teams?'Equipe '+(state.teams[player]+1)+' · missão compartilhada':'Missão de '+names[player]):'Espectador';
 const info=show?missionStatus(state,player,m):null;
 el('mission-text').textContent=info?.text||'';
 el('mission-progress').textContent=info?.progress||'';
 el('mission-note').textContent=info?.note||'';
}
const symbols=[['▲','Triângulo'],['●','Bola'],['■','Quadrado']];
function setPane(name){
 if(name!=='scoreboard'&&mode&&mayPlay()&&tradeRequired())name='cards';
 revealed=false;
 openedPane=name;el('drawer').hidden=!name;
 document.querySelectorAll('[data-pane]').forEach(p=>p.hidden=p.dataset.pane!==name);
 document.querySelectorAll('[data-open]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.open===name)));
 if(name==='chat'){readMessage=latestMessage;el('chat-unread').textContent='';el('match-log').scrollTop=el('match-log').scrollHeight}
 if(name)el('drawer-title').textContent=paneTitles[name];
 paintMission();
}
document.querySelector('main').addEventListener('click',e=>{const b=e.target.closest('[data-open]');if(b)setPane(openedPane===b.dataset.open?null:b.dataset.open)});
el('close-pane').onclick=()=>{const trigger=document.querySelector('[data-open="'+openedPane+'"]');setPane(null);trigger?.focus()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&openedPane)el('close-pane').click()});
el('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{el('msg').textContent='Use o modo de tela cheia do navegador.'}};
function myHand(){return networkGame()?(state.hand||[]):state.hands[viewer()]}
// True only when the hand was filled in an earlier round, so the trade is due now.
function tradeRequired(){return myHand().length>=handLimit&&(state.fullAt?.[viewer()]??-1)<state.round}
function canTradeCards(){return mayPlay()&&(state.phase==='reforço'||tradeRequired())}
function paintHand(){
 const hand=myHand(),canTrade=canTradeCards();
 selectedCards=selectedCards.filter(id=>hand.includes(id));
 el('card-count').textContent=hand.length;el('trade-value').textContent='Próxima troca da mesa · +'+tradeValue(state.trades)+' tropas';
 el('hand-note').textContent=hand.length===0?'Conquiste um território e encerre o turno para receber sua primeira carta.':!canTrade?'Você pode trocar cartas durante os seus reforços.':(tradeRequired()?'Troca obrigatória. '+(state.phase==='reforço'?'':'As tropas entram no seu próximo reforço. '):'')+'Selecione três símbolos iguais ou um de cada. O coringa vale por qualquer símbolo.';
 el('hand').innerHTML=hand.map(id=>{
  const joker=isJoker(id),[icon,label]=joker?['★','Coringa']:symbols[id%3],selected=selectedCards.includes(id);
  const region=joker?null:regions[id];
  return `<button type="button" class="card" data-card="${id}" data-symbol="${joker?'joker':id%3}" aria-pressed="${selected}" ${!canTrade||pending||selectedCards.length===3&&!selected?'disabled':''}>
    <span class="card-art"><span class="sigil" aria-hidden="true">${icon}</span></span>
    <span class="card-caption"><b>${region?.name||'Coringa'}</b>${joker?'':`<small>${label}</small>`}</span>
  </button>`;
 }).join('');
 const suggest=el('suggest-trade');
 suggest.hidden=!canTrade||!findTradeSet(hand);
 suggest.disabled=pending;
 el('trade').disabled=pending||!canTrade||!validSet(selectedCards);el('trade').textContent='Trocar por '+tradeValue(state.trades)+' tropas';
 const first=Math.max(0,state.trades-1);
 el('trade-ladder').innerHTML=Array.from({length:9},(_,k)=>{
  const n=first+k,cls=n<state.trades?'done':n===state.trades?'current':'';
  return '<li class="'+cls+'"'+(n===state.trades?' aria-current="step"':'')+'>'+(n+1)+'ª troca · '+tradeValue(n)+(n<state.trades?' ✓':'')+'</li>';
 }).join('');
}
el('hand').onclick=e=>{
 const b=e.target.closest('[data-card]');if(!b||b.disabled)return;
 const id=Number(b.dataset.card);selectedCards=selectedCards.includes(id)?selectedCards.filter(n=>n!==id):[...selectedCards,id];
 paintHand();el('hand').querySelector('[data-card="'+id+'"]')?.focus();
};
el('suggest-trade').onclick=()=>{
 if(pending||!canTradeCards())return;
 const cards=findTradeSet(myHand());
 if(!cards)return;
 selectedCards=cards;
 paintHand();
 el('trade').focus();
};
el('trade').onclick=()=>act('trocar',[...selectedCards]);
// Offsets around tightly grouped counters and continent captions.
function getLabelOffsets(){return {
 mundo:{
   7:[0,42],11:[-40,-6],12:[-37,14],13:[6,21],14:[-5,-16],15:[18,21],17:[-5,22],
   24:[33,23],28:[0,22],29:[33,5],30:[29,23],31:[-10,21],32:[15,-16],
   35:[-17,-16],36:[16,21],37:[28,10],38:[17,-16],39:[19,21],40:[9,21],41:[-5,21]
 },
 brasil:{1:[44,0],7:[38,8],21:[44,6],23:[-41,2],26:[50,-4],30:[40,15]},
 europa:{7:[-48,5],8:[-28,4],9:[-29,5],12:[-36,5],15:[-29,5],16:[-18,20],28:[40,-4],29:[29,5],34:[-35,5]}
}[gameMode]}
let labelOffsets=getLabelOffsets();
let selectedContinent=null;
// Place the captions beside the land so that troop counters remain clickable.
function getContinentCaptions(){return gameMode==='brasil'?{
 'Norte':[280,120,106],'Nordeste':[919,143,116],'Centro-Oeste':[283,276,145],
 'Sudeste':[902,340,113],'Sul':[378,425,90]
}:regionalMap?Object.fromEntries(Object.keys(continentBonuses).map((name,i)=>[
 name,[i<3?268:908,(i<3?154:324)+(i%3)*48,154]
])):{
 'América do Norte':[151,291,154],'América do Sul':[231,385,140],
 'Europa':[583,65,90],'África':[561,483,87],
 'Ásia':[1138,169,78],'Oceania':[1057,477,98]
}}
let continentCaptions=getContinentCaptions();
function caption(name){
 const [x,y,w]=continentCaptions[name],bonus=continentBonuses[name],selected=name===selectedContinent;
 return '<g class="continent-caption" data-continent="'+name+'" role="button" tabindex="0" aria-pressed="'+selected+'" aria-label="'+name+', mais '+bonus+' tropas. Destacar fronteira." transform="translate('+x+' '+y+')"><title>'+name+' · +'+bonus+' tropas · mostrar ou ocultar fronteira</title><rect x="'+(-w/2)+'" y="-13" width="'+w+'" height="26" rx="13"/><text y="4.5" text-anchor="middle">'+name+' <tspan>+'+bonus+'</tspan></text></g>';
}
function toggleContinent(name){
 selectedContinent=selectedContinent===name?null:name;
 drawMap();
 for(const button of el('continent-list').querySelectorAll('button')){
   button.setAttribute('aria-pressed',String(button.dataset.continent===selectedContinent));
 }
 el('border-hint').textContent=selectedContinent?'Fronteira em destaque: '+name+' · +'+continentBonuses[name]+' tropas. Clique novamente para ocultar.':'Clique no nome de um continente para destacar sua fronteira.';
}
function pathBetween(a,b){
 const [x,y]=regions[a].center,[u,v]=regions[b].center;
 if(!regionalMap&&Math.abs(x-u)>700){
   const left=x<u, exit=left?0:1200,enter=1200-exit,mid=(y+v)/2-16;
   return 'M'+x+' '+y+'Q'+((x+exit)/2)+' '+mid+' '+exit+' '+mid+'M'+enter+' '+mid+'Q'+((enter+u)/2)+' '+mid+' '+u+' '+v;
 }
 return 'M'+x+' '+y+'Q'+((x+u)/2)+' '+((y+v)/2-Math.min(30,Math.abs(x-u)*.12))+' '+u+' '+v;
}
function blueOcean(prefix='board'){
 return `<g class="blue-ocean" pointer-events="none" aria-hidden="true"><defs>
 <linearGradient id="${prefix}-blue-depth" x2=".35" y2="1"><stop stop-color="#295f80"/><stop offset=".55" stop-color="#173f62"/><stop offset="1" stop-color="#0b2845"/></linearGradient>
 <pattern id="${prefix}-depth-lines" width="310" height="170" patternUnits="userSpaceOnUse">
 <g fill="none" stroke="#acdaef" stroke-width=".8" opacity=".27">
 <path d="M-10 90Q36 38 96 72T215 89T320 47"/><path d="M-10 98Q37 46 97 80T215 97T320 55"/>
 <path d="M-10 111Q38 59 98 93T215 110T320 68"/><path d="M-10 128Q40 76 100 110T215 127T320 85"/>
 <ellipse cx="192" cy="32" rx="23" ry="9"/><ellipse cx="192" cy="32" rx="15" ry="5"/></g></pattern></defs>
 <rect width="1200" height="525" fill="url(#${prefix}-blue-depth)"/><rect width="1200" height="525" fill="url(#${prefix}-depth-lines)"/></g>`;
}
function nauticalOcean(){
 return `<g class="nautical-ocean" pointer-events="none" aria-hidden="true">
 <defs><linearGradient id="sea-emerald" x2=".6" y2="1"><stop stop-color="#285850"/><stop offset=".55" stop-color="#143e3a"/><stop offset="1" stop-color="#092e30"/></linearGradient>
 <pattern id="sea-soundings" width="260" height="148" patternUnits="userSpaceOnUse">
 <g fill="none" stroke="#8ac6ad" stroke-width=".75" opacity=".24"><path d="M-10 102q48 -45 104 -18t75 -4t101 -12"/><path d="M-10 108q48 -45 104 -18t75 -4t101 -12"/><path d="M-10 115q48 -45 104 -18t75 -4t101 -12"/></g></pattern></defs>
 <rect width="1200" height="525" fill="url(#sea-emerald)"/><rect width="1200" height="525" fill="url(#sea-soundings)"/>
 <g stroke="#e6aa78" opacity=".18" stroke-width=".8" fill="none"><path d="M0 425L1200 55M0 425L1060 0M0 425L1200 290M0 425L770 0M0 425L1200 485"/><circle cx="0" cy="425" r="130"/><circle cx="0" cy="425" r="135"/></g></g>`;
}
function observatoryOcean(){
 return `<g class="observatory-ocean" pointer-events="none" aria-hidden="true">
 <defs><radialGradient id="night-sea"><stop stop-color="#44335d"/><stop offset=".63" stop-color="#2d2242"/><stop offset="1" stop-color="#1d182e"/></radialGradient>
 <pattern id="star-chart" width="253" height="149" patternUnits="userSpaceOnUse">
 <path d="M22 52l19 -11 22 6 13 -24" fill="none" stroke="#bda5ce" opacity=".28" stroke-width=".8"/>
 <g fill="#e9ce9c"><circle cx="22" cy="52" r="1.5"/><circle cx="41" cy="41" r="1.1"/><circle cx="63" cy="47" r="1.3"/><circle cx="76" cy="23" r="1.4"/></g>
 <path d="M152 88l1.1 3.1 3.2 1-3.2 1-1.1 3.1-1-3.1-3.2-1 3.2-1z" fill="#d9c2e3" opacity=".75"/>
 <g fill="#d0c5db" opacity=".6"><circle cx="121" cy="28" r=".85"/><circle cx="231" cy="80" r=".8"/><circle cx="54" cy="119" r=".8"/></g></pattern></defs>
 <rect width="1200" height="525" fill="url(#night-sea)"/><rect width="1200" height="525" fill="url(#star-chart)"/></g>`;
}
function printedOcean(){
 return `<g class="printed-ocean" pointer-events="none" aria-hidden="true">
   <defs>
     <linearGradient id="ocean-ink" x2=".35" y2="1">
       <stop stop-color="#8bc5d9"/><stop offset=".52" stop-color="#68aeca"/><stop offset="1" stop-color="#4b91b4"/>
     </linearGradient>
     <pattern id="ocean-ripples" patternUnits="userSpaceOnUse" width="98" height="59">
       <g fill="none" stroke="#e4f3ec" stroke-width="1" stroke-linecap="round">
         <path d="M8 14q5 -3 10 0t10 0" opacity=".55"/><path d="M15 18q4 -2 8 0" opacity=".32"/>
         <path d="M63 42q4 -2 8 0t8 0" opacity=".4"/>
       </g>
     </pattern>
   </defs>
   <rect width="1200" height="525" fill="url(#ocean-ink)"/>
   <rect width="1200" height="525" fill="url(#ocean-ripples)"/>
 </g>`;
}
function getBackground(){return regionalMap?'<rect width="1200" height="525" fill="#10253c"/>'+blueOcean()+printedOcean()+observatoryOcean()+nauticalOcean()+'<path d="'+selectedMap.context+'" fill="#20374a" fill-rule="evenodd" pointer-events="none"/>':'<defs><radialGradient id="seaGlow" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#16345a"/><stop offset=".6" stop-color="#0c1d36"/><stop offset="1" stop-color="#070f1d"/></radialGradient><pattern id="grid" width="200" height="120" patternUnits="userSpaceOnUse"><path d="M0 28 C40 8 80 48 120 28 S180 8 200 28" fill="none" stroke="#5f86b8" stroke-opacity=".16" stroke-width="1"/><path d="M0 64 C50 44 90 84 130 64 S185 44 200 64" fill="none" stroke="#5f86b8" stroke-opacity=".16" stroke-width="1"/><path d="M0 100 C45 80 85 120 125 100 S180 82 200 100" fill="none" stroke="#5f86b8" stroke-opacity=".16" stroke-width="1"/></pattern><pattern id="graticule" width="100" height="87.5" patternUnits="userSpaceOnUse"><path d="M100 0H0V87.5" fill="none" stroke="#e6bb68" stroke-opacity=".09" stroke-width=".8"/></pattern></defs><rect width="1200" height="525" fill="url(#seaGlow)"/>'+blueOcean()+printedOcean()+observatoryOcean()+nauticalOcean()+'<rect width="1200" height="525" fill="url(#grid)"/><rect width="1200" height="525" fill="url(#graticule)"/><rect x="3" y="3" width="1194" height="519" rx="6" fill="none" stroke="#e6bb68" stroke-opacity=".35" stroke-width="1.2"/><g class="sea" text-anchor="middle"><text x="115" y="339">Pacífico</text><text x="434" y="325">Atlântico</text><text x="746" y="415">Índico</text><text x="1123" y="278">Pacífico</text></g><g transform="translate(67 434)" fill="none" stroke="#e6bb68" stroke-opacity=".8"><circle r="22" stroke-opacity=".35"/><path d="M0 -26L5 0L0 -4L-5 0Z" fill="#e6bb68"/><path d="M0 26L-4 0L0 4L4 0Z" fill="#e6bb6855" stroke="none"/><text x="0" y="-32" text-anchor="middle" font-size="11" fill="#e6bb68" stroke="none" font-family="Fraunces,Georgia,serif">N</text></g>'}
let background=getBackground();
function getRoutes(){return passages.map(([a,b])=>'<path d="'+pathBetween(a,b)+'" fill="none" stroke="#f0cf8a" stroke-opacity=".6" stroke-width="1.5" stroke-dasharray="2 6" stroke-linecap="round"/>').join('')}
let routes=getRoutes();
const reliefLayer='<g id="territory-relief" pointer-events="none" aria-hidden="true" stroke-linejoin="round" display="none">'
 +'<defs><path id="raised-territory"/></defs>'
 +'<use href="#raised-territory" transform="translate(2 4)" fill="#10272b" stroke="#10272b" stroke-width="3" opacity=".48"/>'
 +'<g class="relief-piece"><use href="#raised-territory" fill="#31494b" stroke="#1c3438" stroke-width="2.6"/>'
 +'<use href="#raised-territory" transform="translate(0 -4)" fill="#68756a" stroke="#415857" stroke-width="2"/>'
 +'<use id="relief-face" href="#raised-territory" transform="translate(0 -9)" stroke="#ffe19a" stroke-width="3"/></g>'
 +'<g id="relief-compass"><path d="M0 -19l-3 -5h6z M19 0l5 -3v6z M0 19l3 5h-6z M-19 0l-5 3v-6z" fill="#ffe19a" stroke="#263d3f" stroke-width="1.4"/></g></g>';
let lastRaised=null;
function paintRelief(){
 let territory=null;
 if(state.winner===null&&(state.phase==='ataque'||state.phase==='manobra'))territory=origin;
 if(state.phase==='reforço'&&mayPlay())territory=destination;
 const layer=el('territory-relief');
 if(territory===null){lastRaised=null;layer.setAttribute('display','none');return}
 el('raised-territory').setAttribute('d',outlines[territory]);
 el('relief-face').setAttribute('fill',colors[state.owner[territory]]);
 const [x,y]=regions[territory].center;
 el('relief-compass').setAttribute('transform','translate('+x+' '+y+')');
 layer.removeAttribute('display');
 if(territory!==lastRaised&&!reduce.matches){
   const piece=layer.querySelector('.relief-piece');
   for(const animation of piece.getAnimations())animation.cancel();
   piece.animate([
     {transform:'translateY(8px)'},
     {transform:'translateY(-3px)',offset:.65},
     {transform:'translateY(0)'}
   ],state.phase==='ataque'
     ?{duration:850,easing:'ease-in-out'}
     :{duration:340,easing:'ease-out'});
 }
 lastRaised=territory;
}
let shownDeployment=0;
function showDeployment(){
 const event=state.lastDeployment;
 if(!event||event.id<=shownDeployment)return;
 shownDeployment=event.id;
 const [x,y]=regions[event.territory].center;
 const badgeY=y<52?28:-32;
 const badgeWidth=Math.max(34,18+String(event.amount).length*10);
 overlay.querySelector('.reinforcement-arrival')?.remove();
 overlay.insertAdjacentHTML('beforeend','<g class="reinforcement-arrival" transform="translate('+x+' '+y+')" aria-hidden="true" pointer-events="none">'
   +'<circle class="arrival-ring" r="18" fill="none" stroke="#fff1b8" stroke-width="3"/>'
   +'<g transform="translate(0 '+badgeY+')"><g class="arrival-badge"><rect x="'+(-badgeWidth/2)+'" y="-11" width="'+badgeWidth+'" height="22" rx="7" fill="#193b42" stroke="#ffe19a" stroke-width="2"/>'
   +'<text text-anchor="middle" y="5" fill="#fff1c8" font-family="Arial,sans-serif" font-weight="bold" font-size="16">+'+event.amount+'</text></g></g></g>');
 const arrival=overlay.lastElementChild;
 setTimeout(()=>arrival.remove(),1100);
}
let shownMove=0,moveFrame;
// Troop tokens stream from the origin to the destination, then a badge lands on each end.
function showMove(){
 const event=state.lastMove;
 if(!event||event.id<=shownMove)return;
 shownMove=event.id;
 cancelAnimationFrame(moveFrame);
 overlay.querySelector('.troop-move')?.remove();
 const badge=(id,text,cls)=>{
   const [x,y]=regions[id].center,by=y<52?28:-32,w=Math.max(34,18+text.length*10);
   return '<g transform="translate('+x+' '+y+')"><circle class="arrival-ring" r="18" fill="none" stroke="#fff1b8" stroke-width="3"/><g transform="translate(0 '+by+')"><g class="arrival-badge"><rect x="'+(-w/2)+'" y="-11" width="'+w+'" height="22" rx="7" fill="#193b42" stroke="'+cls+'" stroke-width="2"/><text text-anchor="middle" y="5" fill="#fff1c8" font-family="Arial,sans-serif" font-weight="bold" font-size="16">'+text+'</text></g></g></g>';
 };
 const d=pathBetween(event.from,event.to),tint=colors[state.owner[event.to]]||'#ffe29b',n=Math.min(6,event.amount);
 const dots=Array.from({length:n},()=>'<g class="troop-dot" opacity="0"><circle r="9" fill="url(#shotGlow)"/><circle r="4.6" fill="'+tint+'" stroke="#fff6d8" stroke-width="1.8"/></g>').join('');
 overlay.insertAdjacentHTML('beforeend','<g class="troop-move" aria-hidden="true" pointer-events="none"><defs><radialGradient id="shotGlow"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#fff0b8" stop-opacity=".9"/><stop offset="1" stop-color="#ffd26a" stop-opacity="0"/></radialGradient></defs><path class="move-route" d="'+d+'" fill="none" stroke="none"/>'+(reduce.matches?'':dots)+'<g class="move-out">'+badge(event.from,'\u2212'+event.amount,'#ff9a7a')+'</g><g class="move-in" style="display:none">'+badge(event.to,'+'+event.amount,'#ffe19a')+'</g></g>');
 const layer=overlay.lastElementChild,out=layer.querySelector('.move-out'),inn=layer.querySelector('.move-in');
 setTimeout(()=>layer.remove(),1900);
 if(reduce.matches){inn.style.display='';return}
 const route=layer.querySelector('.move-route'),len=route.getTotalLength(),els=[...layer.querySelectorAll('.troop-dot')],t0=performance.now(),travel=560,gap=80;
 let landed=false;
 const step=now=>{
   let done=true;
   els.forEach((dot,k)=>{
     const t=(now-t0-k*gap)/travel;
     if(t<1)done=false;
     if(t<=0||t>=1){dot.setAttribute('opacity','0');return}
     const e=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2,pt=route.getPointAtLength(len*e);
     dot.setAttribute('transform','translate('+pt.x.toFixed(1)+' '+pt.y.toFixed(1)+') scale('+(.8+Math.sin(Math.PI*t)*.5).toFixed(2)+')');
     dot.setAttribute('opacity',String(Math.min(1,t*8,(1-t)*5)));
   });
   if(!landed&&now-t0>=travel*.55+(n-1)*gap*.4){landed=true;inn.style.display=''}
   if(!done)moveFrame=requestAnimationFrame(step);else{inn.style.display='';}
 };
 moveFrame=requestAnimationFrame(step);
}
function drawMap(){
 const labels=[],targets=[];
 let districtMarker='';
 const aiming=origin!==null&&state.phase==='ataque'&&state.winner===null;
 const moving=origin!==null&&state.phase==='manobra'&&state.winner===null;
 const placingBonus=state.phase==='reforço'&&state.winner===null&&Object.values(state.continentReserve||{}).some(n=>n>0);
 const lands=regions.map((region,i)=>{
   const [x,y]=region.center,[dx,dy]=labelOffsets[i]||[0,23],owner=state.owner[i];
   const target=origin!==null&&(state.phase==='ataque'&&!allies(state,state.turn,owner)&&reachable(origin,i,weapon)&&(weapon!=='ar'||canTargetByAir(state,i))||state.phase==='manobra'&&owner===state.turn&&neighbors[origin].has(i));
   const attackable=aiming&&target,destino=moving&&target;
   if(attackable||destino){
     targets.push('<g class="target-mark" data-target="'+i+'"><path d="'+outlines[i]+'" fill="none" stroke="#182933" stroke-width="5.2"/><path d="'+outlines[i]+'" fill="none" stroke="#fff6ce" stroke-width="2.2" stroke-dasharray="7 3"/><path transform="translate('+x+' '+y+')" d="M-17 -6v-7h7m20 0h7v7m0 10v7h-7m-20 0h-7V4" fill="none" stroke="#15242c" stroke-width="5"/><path transform="translate('+x+' '+y+')" d="M-17 -6v-7h7m20 0h7v7m0 10v7h-7m-20 0h-7V4" fill="none" stroke="#fff5bd" stroke-width="2.3"/></g>');
   }
   const borderColor=colors[owner]===armyPalette[1]?'#505764':'#070b14';
   const stroke=origin===i||(state.phase!=='reforço'&&destination===i)?'#122e34':target?'#ffdf88':borderColor;
   if(state.king?.territory===i)labels.push('<text x="'+x+'" y="'+(y-14)+'" text-anchor="middle" fill="#ffe39a" stroke="#0b1020" stroke-width="2" paint-order="stroke" font-size="17" pointer-events="none">♛</text>');
   const aria=region.name+', '+names[owner]+', '+state.troops[i]+' tropas'+(attackable?', disponível para ataque':'')+(destino?', pode receber tropas':'');
   const outsideBonus=placingBonus&&!(state.continentReserve[region.continent]>0),outsideMove=moving&&i!==origin&&!target;
   const badgeOffset=selectedMap.badgeOffsets?.[region.name];
   const badgeTransform=badgeOffset?' transform="translate('+badgeOffset.join(' ')+')"':'';
   if(gameMode==='brasil'&&region.name==='Distrito Federal'){
     const faded=outsideBonus||outsideMove;
     districtMarker=`<g class="district-marker" data-i="${i}" transform="translate(${x} ${y})" opacity="${faded ? .34 : 1}">
       <title>${aria}</title>
       <path d="M0 0L12 -12" fill="none" stroke="#ffe7ae" pointer-events="none"/>
       <circle r="2.4" fill="#ffe7ae" pointer-events="none"/>
       <g transform="translate(15 -16)">
         <rect class="district-hit" x="-17" y="-9" width="36" height="18" rx="8" fill="transparent" stroke="transparent" vector-effect="non-scaling-stroke"/>
         <rect x="-17" y="-9" width="36" height="18" rx="8" fill="#070b14" stroke="${target?'#fff3b1':'#d8c796'}"/>
         <circle cx="-11" cy="0" r="3" fill="${colors[owner]}" stroke="#e9dab5" stroke-width=".7"/>
         <text x="-6" y="3.3" font-size="8" fill="#fff1cd" font-weight="700" pointer-events="none">DF</text>
         <text x="11" y="3.5" text-anchor="middle" font-size="10" fill="white" class="troop-count" data-count="${i}" pointer-events="none">${state.troops[i]}</text>
       </g>
     </g>`;
   }else{
     if(badgeOffset)labels.push('<path d="M'+x+' '+y+'l'+badgeOffset.join(' ')+'" fill="none" stroke="#d2c597" pointer-events="none"/>');
     labels.push('<g'+badgeTransform+' opacity="'+(outsideBonus||outsideMove ? 0.34 : 1)+'" data-i="'+i+'" style="cursor:pointer"><title>'+aria+'</title><rect x="'+(x-10)+'" y="'+(y-10)+'" width="20" height="17" rx="8" fill="#070b14" fill-opacity=".92" stroke="'+(target?'#ffe18a':'#e9d9a6')+'"/><text x="'+x+'" y="'+(y+2.5)+'" text-anchor="middle" fill="white" font-family="JetBrains Mono,Consolas,monospace" font-weight="700" font-size="11" class="troop-count" data-count="'+i+'">'+state.troops[i]+'</text><text class="mapname" x="'+(x+dx)+'" y="'+(y+dy)+'" text-anchor="middle">'+region.name+'</text></g>');
   }
   const dim=!aiming&&selectedContinent&&region.continent!==selectedContinent;
   return '<g class="zone" opacity="'+(outsideBonus||outsideMove ? 0.18 : (!placingBonus && dim ? 0.46 : 1))+'" data-i="'+i+'" role="button" tabindex="0" aria-label="'+aria+'"><title>'+aria+'</title><path class="land" d="'+outlines[i]+'" fill="'+colors[owner]+'" stroke="'+stroke+'" stroke-width="'+(target||origin===i?3:1.1)+'" stroke-linejoin="round" fill-rule="evenodd"/></g>';
 }).join('');
 const border=selectedContinent&&!placingBonus?'<g class="continent-border" pointer-events="none" fill="none" stroke-linejoin="round"><path d="'+continentBorders[selectedContinent]+'" stroke="#173f42" stroke-width="5"/><path d="'+continentBorders[selectedContinent]+'" stroke="#ffe29b" stroke-width="2.4"/></g>':'';
 let bonusBorders='';
 if(placingBonus){
   for(const [continent,remaining] of Object.entries(state.continentReserve||{})){
     if(remaining>0)bonusBorders+='<path d="'+continentBorders[continent]+'"/>';
   }
 }
 const moveOrigin=state.phase==='manobra'&&state.winner===null&&origin!==null?'<g class="origin-border" pointer-events="none" fill="none" stroke-linejoin="round"><path d="'+outlines[origin]+'" stroke="#173f42" stroke-width="6.5"/><path d="'+outlines[origin]+'" stroke="#ffe29b" stroke-width="3.2"/></g>':'';
 const continentalDivide='<path d="'+eurasiaBoundary+'" stroke="#0b1f36" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none" pointer-events="none"/>';
 graphics.innerHTML=background+lands+continentalDivide+'<g pointer-events="none">'+routes+'</g><g pointer-events="none" fill="none" stroke="#ffdf88" stroke-width="2.5" stroke-linejoin="round">'+bonusBorders+'</g>'+border+moveOrigin+'<g pointer-events="none" stroke-linejoin="round">'+targets.join('')+'</g>'+reliefLayer+labels.join('')+districtMarker+Object.keys(continentCaptions).map(caption).join('');
 paintRelief();
 shakeTerritory();
}
let playing=false,battleTimer;
let impact=null;
let shakes=[];
// Each territory trembles with a decaying jitter; the defender reacts harder, a moment later.
function tremorFrames(strength){
 const steps=16,frames=[];
 for(let k=0;k<=steps;k++){
   const decay=Math.pow(1-k/steps,1.7)*strength;
   const x=Math.sin(k*2.9+.6)*decay,y=Math.cos(k*3.7)*decay*.8,r=Math.sin(k*1.9+1.2)*decay*.14;
   frames.push({transform:'translate('+x.toFixed(2)+'px,'+y.toFixed(2)+'px) rotate('+r.toFixed(2)+'deg)'});
 }
 return frames;
}
function quakeWaves(attacker,defender){
 return [
   {id:attacker,delay:0,duration:480,frames:tremorFrames(3.4)},
   {id:defender,delay:0,duration:440,frames:tremorFrames(8.5)}
 ];
}
function shakeTerritory(){
 for(const animation of shakes)animation.cancel();
 shakes=[];
 if(!impact||reduce.matches)return;
 const elapsed=performance.now()-impact.start;
 for(const wave of impact.waves){
   if(elapsed>=wave.delay+wave.duration)continue;
   for(const layer of graphics.querySelectorAll('[data-i=\"'+wave.id+'\"],[data-target=\"'+wave.id+'\"]')){
     const animation=layer.animate(wave.frames,{duration:wave.duration,delay:wave.delay,easing:'linear'});
     animation.currentTime=elapsed;
     shakes.push(animation);
   }
 }
}
function impactPoint(id){
 const path=graphics.querySelector('.zone[data-i="'+id+'"] .land');
 const [x,y]=regions[id].center;
 // Keep the burst on land, even where a small island's label sits offshore.
 for(const radius of [13,7,0,20,28,40]){
   for(let i=0;i<8;i++){
     const angle=(i+.5)*Math.PI/4;
     const point=new DOMPoint(x+radius*Math.cos(angle),y+radius*Math.sin(angle));
     if(path.isPointInFill(point))return point;
   }
 }
 return path.getPointAtLength(path.getTotalLength()/2);
}
// Shock rings ripple out from the defender's outline; fissures split the land from the impact point.
function quakeMarkup(x,y,id){
 const rings=[[.1,2.6,'#fff4c4'],[.26,1.5,'#ffe7a0']].map(([delay,width,color])=>
   '<path class="quake-ring" style="--d:'+delay+'s;transform-origin:'+x+'px '+y+'px" d="'+outlines[id]+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-linejoin="round"/>').join('');
 return '<g class="quake">'+rings+'</g>';
}
function blastMarkup(x,y,air,tint){
 let seed=Math.round(x*31+y*17)+(air?7:0);const rand=()=>((seed=(seed*16807)%2147483647)/2147483647);
 const colors3=['#ffffff',tint,'#ffd26a'];
 const debris=Array.from({length:18},(_,i)=>{
   const angle=rand()*Math.PI*2,dist=18+rand()*34,r=(1.4+rand()*2.4).toFixed(1);
   const dx=(Math.cos(angle)*dist).toFixed(1),dy=(Math.sin(angle)*dist-6).toFixed(1);
   return '<circle class="debris" style="--dx:'+dx+'px;--dy:'+dy+'px;--t:'+(rand()*.12).toFixed(2)+'s" r="'+r+'" fill="'+colors3[i%3]+'"/>';
 }).join('');
 return '<g class="impact-burst" transform="translate('+x+' '+y+')"><circle class="impact-flash" r="26" fill="url(#flashGlow)"/><circle class="shockwave" r="17" fill="none" stroke="#fff4c4" stroke-width="2.4"/><circle class="shockwave late" r="12" fill="none" stroke="'+tint+'" stroke-width="3.2"/><circle class="shockwave later" r="9" fill="none" stroke="#ffd26a" stroke-width="1.6"/>'+debris+'</g>';
}
let dicePopupTimer;
function closeDicePopup(){
 clearTimeout(dicePopupTimer);
 el('dice-popup').hidden=true;
}
el('dismiss-dice').onclick=closeDicePopup;
function paintBattle(event,animate){
 const air=event.weapon==='ar',roll=animate?' rolling':'';
 el('battle-kind').textContent=(air?'Aéreo · ':'Terrestre · ')+event.attackDice.length+(air?'D8':'D6')+' × '+event.defenseDice.length+'D6';
 el('attacker').textContent=names[event.p]+' · '+regions[event.a].name;
 el('defender').textContent=names[event.defender]+' · '+regions[event.b].name;
 function faces(dice){
   const pairs=Math.min(event.attackDice.length,event.defenseDice.length);
   return dice.map((n,i)=>'<span class="die'+(i<pairs?' used':'')+roll+'">'+n+'</span>').join('');
 }
 el('attack-roll').innerHTML=faces(event.attackDice);
 el('defense-roll').innerHTML=faces(event.defenseDice);
 el('battle-result').textContent=event.result;
 if(animate){
   el('popup-kind').textContent=el('battle-kind').textContent;
   el('popup-route').textContent=regions[event.a].name+' → '+regions[event.b].name;
   el('popup-attack').innerHTML=faces(event.attackDice);
   el('popup-defense').innerHTML=faces(event.defenseDice);
   el('popup-result').textContent=event.result;
   el('dice-popup').hidden=false;
   clearTimeout(dicePopupTimer);
   dicePopupTimer=setTimeout(closeDicePopup,4500);
 }
}
const combatLayer=document.createElementNS('http://www.w3.org/2000/svg','g');
function clearBattle(){
 clearTimeout(battleTimer);
 impact=null;playing=false;combatLayer.replaceChildren();
 shakeTerritory();
}
function shotRoute(a,b,tint){
 const d=pathBetween(a,b);
 return '<g class="shot-route" fill="none" stroke-linecap="round"><path d="'+d+'" stroke="'+tint+'" stroke-width="5"/><path d="'+d+'" stroke="#fff6cc" stroke-width="1.6"/></g>';
}
function previewShot(a,b){
 clearBattle();
 closeDicePopup();
 const route=pathBetween(a,b),tint=colors[state.turn];
 overlay.append(combatLayer);
 combatLayer.innerHTML=shotRoute(a,b,tint)+(reduce.matches?'':'<circle r="4" fill="#fff6cc"><animateMotion path="'+route+'" dur=".12s" fill="freeze"/></circle>');
}
function showBattle(event){
 clearBattle();
 playing=true;
 const tint=colors[event.p],outline=outlines[event.b];
 const {x,y}=impactPoint(event.b);
 const defs='<defs><radialGradient id="flashGlow"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#ffeaa8" stop-opacity=".85"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient></defs>';
 overlay.append(combatLayer);
 combatLayer.innerHTML=reduce.matches?'<path d="'+outline+'" fill="none" stroke="#ffe39c" stroke-width="3"/>':
   defs+'<g class="shot-afterglow">'+shotRoute(event.a,event.b,tint)+'</g><path class="land-flash" d="'+outline+'" fill="#fff6d8"/>'+
   quakeMarkup(x,y,event.b)+blastMarkup(x,y,event.weapon==='ar',tint);
 impact={waves:quakeWaves(event.a,event.b),start:performance.now()};
 shakeTerritory();
 paintBattle(event,true);
 battleTimer=setTimeout(()=>{clearBattle();el('msg').textContent=notice},reduce.matches?200:650);
}
function updateBattles(){
 // A poll can contain multiple rolls. Paint the hit belonging to the board on screen.
 const latest=state.battles.at(-1);
 if(!latest||latest.id<=shownBattle)return;
 shownBattle=latest.id;
 showBattle(latest);
}
function mayPlay(){return mode!==null&&!el('setup').open&&state.winner===null&&viewer()===state.turn&&(!networkGame()||joined===state.order.length)}
const picker=el('troop-picker'),chart=picker.closest('.chart'),mapViewport=graphics.closest('.viewport');
let quantity=1;
function pickerLimit(){
 if(state.occupation)return Math.min(2,state.troops[state.occupation.from]-1);
 return state.phase==='reforço'?availableAt(state,destination):state.movable[origin];
}
function placePicker(){
 if(picker.hidden||destination===null)return;
 const frame=chart.getBoundingClientRect(),board=graphics.getBoundingClientRect(),area=mapViewport.getBoundingClientRect();
 const [x,y]=regions[destination].center;
 const box=graphics.viewBox.baseVal;
 const px=board.left+(x-box.x)*board.width/box.width-frame.left,py=board.top+(y-box.y)*board.height/box.height-frame.top;
 const w=picker.offsetWidth,h=picker.offsetHeight;
 const left=px+w+18<frame.width?px+15:px-w-15;
 picker.style.left=Math.max(6,Math.min(frame.width-w-8,left))+'px';
 picker.style.top=Math.max(area.top-frame.top+3,Math.min(area.bottom-frame.top-h-3,py-h/2))+'px';
}
function paintTroopPreview(){
 const live=!picker.hidden&&!state.occupation&&destination!==null;
 for(const counter of graphics.querySelectorAll('.troop-count')){
   const i=Number(counter.dataset.count);
   let value=state.troops[i];
   if(live){
     if(i===destination)value+=quantity;
     if(state.phase==='manobra'&&origin!==null&&i===origin)value-=quantity;
   }
   counter.textContent=value;
 }
}
function paintPicker(){
 const occupy=Boolean(state.occupation),min=occupy?0:1;
 picker.classList.toggle('conquest-picker',occupy);
 picker.hidden=destination===null||!mayPlay()||tradeRequired()||(!occupy&&!['reforço','manobra'].includes(state.phase));
 if(picker.hidden){paintTroopPreview();return}
 const deploy=state.phase==='reforço',max=pickerLimit();
 quantity=Math.max(min,Math.min(quantity,max));
 el('picker-phase').textContent=occupy?'Conquista · tropas extras':deploy?(state.continentReserve?.[regions[destination].continent]>0?'Bônus de '+regions[destination].continent:'Distribuir reforços livres'):'Reposicionar tropas';
 el('picker-title').textContent=deploy?regions[destination].name:regions[origin].name+' → '+regions[destination].name;
 el('qty').textContent=quantity;el('qty-unit').textContent=quantity===1?'tropa':'tropas';
 el('qty-before').textContent=quantity>min?quantity-1:'';
 el('qty-after').textContent=quantity<max?quantity+1:'';
 el('dial').setAttribute('aria-valuenow',quantity);el('dial').setAttribute('aria-valuemax',max);
 el('dial').style.setProperty('--progress',(max?100*quantity/max:0)+'%');
 el('dial').setAttribute('aria-valuemin',min);
 el('qty-down').disabled=pending||quantity===min;el('qty-up').disabled=pending||quantity===max;
 el('picker-apply').disabled=pending;
 el('picker-all').disabled=pending;
 el('picker-all').textContent='Todas ('+max+')';
 el('picker-all').title=(deploy?'Posicionar':'Mover')+' todas as tropas disponíveis aqui';
 const amount=quantity+(quantity===1?' tropa':' tropas');
 const action=occupy?(quantity?'Enviar mais '+amount:'Manter 1 tropa'):(deploy?'Posicionar ':'Mover ')+amount;
 el('picker-apply').title=action;
 el('picker-apply').setAttribute('aria-label','Confirmar: '+action);
 const src=deploy?max:state.troops[origin],dst=state.troops[destination];
 el('picker-totals').innerHTML='<div><span>'+(deploy?'Disponíveis aqui':regions[origin].name)+'</span><b>'+src+' → '+(src-quantity)+'</b></div><div><span>'+regions[destination].name+'</span><b>'+dst+' → '+(dst+quantity)+'</b></div>';
 placePicker();
 paintTroopPreview();
}
function changeQuantity(n){if(!pending&&!picker.hidden){quantity=n;paintPicker()}}
function paintDeploymentSelection(){
 paintRelief();
 paintPicker();
 if(!playing)el('msg').textContent=notice;
}
function cancelPicker(){
 if(pending||picker.hidden)return;
 if(state.occupation){act('ocupar',origin,destination,1);return}
 const last=destination;destination=null;quantity=1;notice='';
 if(state.phase==='reforço')paintDeploymentSelection();else render();
 graphics.querySelector('.zone[data-i="'+last+'"]').focus({preventScroll:true});
}
function confirmQuantity(){
 if(picker.hidden||pending)return;
 if(state.occupation){act('ocupar',origin,destination,quantity+1);return}
 const deploy=state.phase==='reforço';
 act(deploy?'reforçar':'mover',deploy?destination:origin,deploy?undefined:destination,quantity);
}
el('qty-down').onclick=()=>changeQuantity(quantity-1);
el('qty-up').onclick=()=>changeQuantity(quantity+1);
el('picker-all').onclick=()=>{
 if(picker.hidden||pending)return;
 quantity=pickerLimit();paintPicker();
};
el('picker-close').onclick=cancelPicker;el('picker-apply').onclick=confirmQuantity;
picker.onkeydown=e=>{
 if(e.key==='Escape'){cancelPicker();e.preventDefault();return}
 if(['ArrowLeft','ArrowDown','ArrowRight','ArrowUp'].includes(e.key)){
   changeQuantity(quantity+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1));e.preventDefault();
 }else if(e.target===el('dial')){
   if(e.key==='Home')changeQuantity(state.occupation?0:1);else if(e.key==='End')changeQuantity(pickerLimit());
   else if(e.key==='Enter'||e.key===' ')confirmQuantity();else return;
   e.preventDefault();
 }
};
el('dial').addEventListener('wheel',e=>{if(e.deltaY){e.preventDefault();changeQuantity(quantity-Math.sign(e.deltaY))}},{passive:false});
mapViewport.addEventListener('scroll',placePicker,{passive:true});new ResizeObserver(placePicker).observe(graphics);
function showManeuver(){
 el('phase').textContent='Reposicionamento';
 if(!mayPlay())return;
 el('tip').textContent=origin===null?'Escolha um território seu com tropas disponíveis.':destination===null?regions[origin].name+' → escolha um vizinho aliado destacado. Clique na origem de novo para cancelar.':regions[origin].name+' → '+regions[destination].name+' · clique no destino ou na origem para cancelar, ou escolha outro vizinho';
 el('actions').replaceChildren();
}
function troopTotal(player){return state.owner.reduce((sum,owner,i)=>owner===player?sum+state.troops[i]:sum,0)}
// Radar: a thin ring split into one arc per army, sized by its territories.
// The arrow inside the disc points at the army whose turn it is.
function paintRadar(){
 const face=el('radar-face'),arrow=el('radar-arrow');if(!face||!arrow)return;
 const total=state.owner.length;
 const stops=[];let at=0,mid=null;
 for(const p of state.order){
   const n=state.owner.filter(o=>o===p).length;
   if(!n)continue;
   const from=at/total;at+=n;const to=at/total;
   const active=p===state.turn&&state.winner===null;
   if(active)mid=-Math.PI/2+(from+to)/2*Math.PI*2;
   stops.push(colors[p]+(active?'':'73')+' '+(from*100).toFixed(2)+'% '+(to*100).toFixed(2)+'%');
 }
 face.style.background=stops.length?'conic-gradient('+stops.join(',')+')':'none';
 const mask='radial-gradient(circle closest-side,transparent 79%,#000 81%,#000 97%,transparent 99%)';
 face.style.webkitMask=mask;face.style.mask=mask;
 if(mid===null){arrow.hidden=true;return}
 arrow.hidden=false;
 arrow.style.left=(50+22*Math.cos(mid)).toFixed(2)+'%';
 arrow.style.top=(50+22*Math.sin(mid)).toFixed(2)+'%';
 arrow.style.transform='translate(-50%,-50%) rotate('+(mid*180/Math.PI+90).toFixed(1)+'deg)';
}
function paintScoreboard(territoryCounts,waiting){
 const cards=networkGame()?state.handCounts:state.hands.map(hand=>hand.length);
 el('scoreboard-rows').innerHTML=state.order.map((player,index)=>{
   const isTurn=!waiting&&state.winner===null&&player===state.turn;
   let status='';
   if(player===state.winner)status='Vitória';
   else if(territoryCounts[player]===0)status='Eliminado';
   else if(waiting&&player>=joined)status='Lugar livre';
   else if(isTurn)status='Jogando';
   return '<tr'+(isTurn?' aria-current="step"':'')+'><td>'+(index+1)+'º</td>'+
     '<th scope="row"><span class="army-dot" style="background:'+colors[player]+'"></span>'+escapedName(player)+
     (status?'<span class="score-status">'+status+'</span>':'')+'</th>'+
     '<td>'+cards[player]+'</td><td>'+troopTotal(player)+'</td><td>'+territoryCounts[player]+'</td></tr>';
 }).join('');
}
let victoryShown=false;
let announcedTurn='';
function paintTurnRecap(){
 const recap=state.turnRecap;
 el('turn-recap').hidden=!recap?.turns.length;
 if(!recap?.turns.length)return;
 const lines=recap.turns.map(report=>{
   const actor=commander(report.player);
   const actions=[];
   if(report.reinforcements)actions.push('posicionou '+report.reinforcements+(report.reinforcements===1?' reforço':' reforços'));
   if(report.conquered)actions.push('conquistou '+report.conquered+(report.conquered===1?' território':' territórios'));
   if(report.surrendered)actions.push('desistiu da partida');
   let line=actor+' '+(actions.join(' e ')||'encerrou a vez')+'.';
   if(report.losses.length)line+=' Você perdeu '+report.losses.map(i=>regions[i].name).join(', ')+' nesse turno.';
   return line;
 });
 for(const rival of recap.newBorders)lines.push('Você passou a fazer fronteira com '+commander(rival)+'.');
 el('recap-events').replaceChildren(...lines.map(text=>{
   const item=document.createElement('li');item.textContent=text;return item;
 }));
}
function announceTurn(){
 const dialog=el('new-armies');
 if(!mayPlay()||state.phase!=='reforço'||(networkGame()&&!state.yourTurn)){
   if(dialog.open)dialog.close();
   return;
 }
 const key=matchNumber+'/'+state.round+'/'+state.turn;
 if(announcedTurn===key)return;
 announcedTurn=key;
 const player=state.turn,owned=state.owner.filter(owner=>owner===player).length;
 dialog.style.setProperty('--turn-color',colors[player]);
 el('armies-player').textContent='Vez de '+commander(player);
 const lines=[];
 for(const [continent,bonus] of Object.entries(state.continentReserve||{})){
   if(bonus>0)lines.push(bonus+' por dominar '+continent);
 }
 const kingBonus=state.king?.bonus||0;
 if(kingBonus)lines.push(kingBonus+' por controlar o território do Rei do mapa');
 const free=freeReserve(state)-kingBonus;
 lines.push(free===baseAllowance(state)?free+' por ter '+owned+' territórios':free+' de reforço livre disponível');
 el('armies-breakdown').replaceChildren(...lines.map(line=>{
   const row=document.createElement('p');row.textContent=line;return row;
 }));
 el('armies-total').textContent=state.reserve+(state.reserve===1?' exército para posicionar':' exércitos para posicionar');
 paintTurnRecap();
 if(!dialog.open)dialog.showModal();
}
// Match summary and wins per name (kept in this browser only).
function playerLabel(p){return (state.playerNames?.[p]||'Jogador '+(p+1))+(state.bots?.[p]?' 🤖':'')}
function readWins(){try{return JSON.parse(localStorage.getItem('war2Wins')||'{}')}catch{return{}}}
function recordWin(p){
 const wins=readWins(),name=playerLabel(p);
 wins[name]=(wins[name]||0)+1;
 try{localStorage.setItem('war2Wins',JSON.stringify(wins))}catch{}
}
function awardsHtml(){
 const st=state.stats;if(!st)return '';
 const top=arr=>{let best=null;state.order.forEach(p=>{const v=arr?.[p]||0;if(v>0&&(!best||v>best.v))best={p,v}});return best};
 const c=top(st.conquests),d6=top(st.sixes),big=st.biggest,items=[];
 if(c)items.push(['🏴','Maior conquistador',playerLabel(c.p),c.v+(c.v===1?' território tomado':' territórios tomados')]);
 if(d6)items.push(['🎲','Rei dos seis',playerLabel(d6.p),d6.v+' dados 6']);
 if(big)items.push(['💥','Maior ataque',playerLabel(big.p),regions[big.a].name+' → '+regions[big.b].name+' com '+big.troops+' tropas']);
 return items.length?'<ul class="awards">'+items.map(([i,t,w,x])=>'<li><span aria-hidden="true">'+i+'</span><b>'+t+'</b><em>'+escapeText(w)+'</em><small>'+escapeText(x)+'</small></li>').join('')+'</ul>':'';
}
function summaryHtml(winner){
 const rows=state.order.map(p=>{
   const battles=state.battles.filter(b=>b.p===p||b.defender===p).length;
   const territories=state.owner.filter(o=>o===p).length;
   const troops=state.owner.reduce((sum,o,i)=>o===p?sum+state.troops[i]:sum,0);
   const cards=networkGame()?(state.handCounts?.[p]??0):(state.hands?.[p]?.length??0);
   return '<tr'+(p===winner?' class="win"':'')+'><th scope="row"><i style="--tint:'+armyPalette[p]+'"></i>'+escapeText(playerLabel(p))+'</th><td>'+battles+'</td><td>'+territories+'</td><td>'+troops+'</td><td>'+cards+'</td></tr>';
 }).join('');
 const wins=Object.entries(readWins()).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([n,c])=>'<li>'+escapeText(n)+' · '+c+(c===1?' vitória':' vitórias')+'</li>').join('');
 return awardsHtml()+'<table class="summary-table"><thead><tr><th scope="col">Exército</th><th scope="col">Batalhas</th><th scope="col">Territórios</th><th scope="col">Tropas</th><th scope="col">Cartas</th></tr></thead><tbody>'+rows+'</tbody></table>'+(wins?'<p class="wins-title">Vitórias neste navegador</p><ol class="wins-list">'+wins+'</ol>':'');
}
// Eliminations use the victory dialog: same seal, same rise and ring animation, in the eliminated army's colour.
function queueEliminations(){
 if(!mode||setup.open||!state.eliminatedBy)return;
 if(!eliminationsPrimed){eliminationsPrimed=true;state.eliminatedBy.forEach((by,p)=>{if(by!==null)shownEliminations.add(p)});return}
 state.eliminatedBy.forEach((by,p)=>{if(by!==null&&!shownEliminations.has(p)){shownEliminations.add(p);celebrationQueue.push({kind:'elimination',p,by})}});
 showNextCelebration();
}
function showNextCelebration(){
 const dialog=el('victory');
 if(dialog.open)return;
 const next=celebrationQueue.shift();
 if(!next)return;
 const elimination=next.kind==='elimination',p=next.p,draw=next.kind==='victory'&&p<0;
 dialog.classList.toggle('elimination',elimination);
 dialog.style.setProperty('--winner-color',draw?'#c9b26b':colors[p]);
 el('victory-label').textContent=elimination?'Eliminado':draw?'Empate':'Vitória';
 el('victory-seal').textContent=elimination?'✕':draw?'≡':'✦';
 el('victory-name').textContent=draw?'Empate':state.teams?'Equipe '+(state.teams[p]+1):(state.playerNames?.[p]||'Jogador '+(p+1));
 el('victory-army').textContent=draw?'Todos os exércitos aceitaram':'Exército '+names[p];
 el('victory-goal').textContent=elimination?'Sem territórios. Eliminado por '+(state.playerNames?.[next.by]||'Jogador '+(next.by+1))+' ('+names[next.by]+').':state.victoryReason;
 el('dismiss-victory').textContent=elimination?'Continuar':'Ver tabuleiro';
 el('victory-stats').innerHTML=elimination?'':summaryHtml(p);el('victory-stats').hidden=elimination;paintRematch();
 dialog.showModal();
}
function celebrateVictory(){
 if(state.winner===null||victoryShown||setup.open||!mode)return;
 victoryShown=true;
 celebrationQueue.push({kind:'victory',p:state.winner});if(state.winner>=0){
  if(state.teams)state.teams.forEach((team,i)=>{if(team===state.teams[state.winner])recordWin(i)});
  else recordWin(state.winner);
 }
 showNextCelebration();
}
// Chat recipients: "Todos da sala" or one player of the match (not yourself).
function paintRecipients(){
 const select=el('match-to');
 if(!select||!networkGame()||!state.playerNames)return;
 select.hidden=lobby?.privateChat===false;
 const choices=state.playerNames.map((name,i)=>({name,i})).filter(c=>c.i!==seat);
 const key=choices.map(c=>c.i).join(',');
 if(select.dataset.key===key)return;
 const current=select.value;
 select.dataset.key=key;
 select.innerHTML='<option value="all">Todos da sala</option>'+choices.map(c=>'<option value="'+c.i+'">'+escapeText(c.name)+' · '+escapeText(names[c.i])+'</option>').join('');
 if([...select.options].some(o=>o.value===current))select.value=current;
}
function celebrationReset(){celebrationQueue=[];shownEliminations=new Set();eliminationsPrimed=false}
el('dismiss-victory').onclick=()=>{el('victory').close();setTimeout(showNextCelebration,300)};
// Dark army colours (like Grafite) get a light accent so the active phase stays readable.
function relativeLuminance(hex){
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4));
 return .2126*r+.7152*g+.0722*b;
}
const escapeText=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function tintOf(who){return who==null?'#e8dfc2':armyPalette[who]}
// Floating feed: the last events of the match appear over the map and fade away; the full history is in Diário.
function pushFeedItem(entry){
 const item=document.createElement('button');
 item.type='button';item.className='feed-item';item.title='Ver diário da partida';
 item.style.setProperty('--tint',tintOf(entry.who));
 item.textContent=entry.text;
 item.onclick=()=>setPane('diario');
 el('match-feed').replaceChildren(item);
 setTimeout(()=>item.classList.add('out'),2400);
 setTimeout(()=>item.remove(),2900);
}
function paintFeed(){
 const count=state.historyCount||0;
 if(feedSeen===null||count<feedSeen){feedSeen=count;return}
 const fresh=(state.history||[]).filter(entry=>entry.n>feedSeen);
 feedSeen=count;
 for(const entry of fresh.slice(-1))pushFeedItem(entry);
}
function paintDiary(){
 const list=el('diary-list');
 if(!list)return;
 let html='',round=null;
 for(const entry of [...(state.history||[])].reverse()){
   if(entry.round!==round){round=entry.round;html+='<li class="diary-round">Rodada '+round+'</li>'}
   html+='<li class="diary-entry" style="--tint:'+tintOf(entry.who)+'"><span class="diary-dot" aria-hidden="true"></span><span>'+escapeText(entry.text)+'</span></li>';
 }
 list.innerHTML=html||'<li class="diary-empty">A partida ainda não começou.</li>';
}
let wheelSeen=0,wheelShowing=false,wheelTimer=0;
// O resultado da roleta some sozinho depois da animação e de um tempo para ler.
function closeWheelResult(){clearTimeout(wheelTimer);wheelTimer=0;wheelShowing=false;el('wheel-dialog').close();paintWheel()}
function paintWheel(){
 const dialog=el('wheel-dialog'),offer=state.wheelOffers?.[0],result=state.lastWheel;
 if(result&&result.id>wheelSeen){
   wheelSeen=result.id;wheelShowing=true;
   el('wheel-message').textContent=commander(result.p)+' · '+result.detail;
   el('wheel-disc').hidden=false;
   const face=dialog.querySelector('.wheel-face');
   face.style.setProperty('--angle',(360*3-45-result.outcome*90)+'deg');
   face.getAnimations().forEach(a=>a.cancel());
   if(!reduce.matches)face.animate([{transform:'rotate(0deg)'},{transform:'rotate(var(--angle))'}],{duration:1350,easing:'ease-out'});
   clearTimeout(wheelTimer);wheelTimer=setTimeout(closeWheelResult,reduce.matches?2200:3500);
   el('wheel-yes').hidden=el('wheel-no').hidden=true;
 }else if(!wheelShowing&&offer&&state.winner===null&&mode){
   el('wheel-disc').hidden=true;
   el('wheel-yes').hidden=el('wheel-no').hidden=!mayPlay();
   el('wheel-yes').disabled=el('wheel-no').disabled=pending;
   el('wheel-message').textContent=mayPlay()?'Você dominou '+offer.name+'. Quer girar a roleta?':commander(state.turn)+' dominou '+offer.name+' e está decidindo se gira a roleta.';
 }else if(!wheelShowing){dialog.close();return}
 if(!dialog.open)dialog.showModal();
}
el('wheel-yes').onclick=()=>act('girar_roleta');
el('wheel-no').onclick=()=>act('recusar_roleta');
el('wheel-dialog').oncancel=e=>{e.preventDefault();if(wheelShowing)closeWheelResult()};
function render(){
 paintWheel();
 el('admin-hotspot').hidden=!networkGame()||seat<0;
 const p=state.turn,deploy=state.phase==='reforço',active=mayPlay();
 const occupation=state.occupation;
 if(active&&occupation){
   if(destination!==occupation.to)quantity=0;
   origin=occupation.from;destination=occupation.to;
 }
 if(lastTurn!==p){selectedCards=[];if(lastTurn===null||!['scoreboard','chat'].includes(openedPane))setPane(null);lastTurn=p}
 el('turn-panel').style.setProperty('--army',colors[p]);
 el('turn-panel').style.setProperty('--accent',relativeLuminance(colors[p])<.08?'#f4e6c2':'');
 el('status-turn').textContent=commander(p);
 el('status-phase').textContent=state.winner!==null?'Vitória':state.round===1?'Rodada inicial':'Rodada '+state.round;
 for(const step of el('phase-track').children){
   const current=state.winner===null&&step.dataset.step===state.phase;
   if(current)step.setAttribute('aria-current','step');else step.removeAttribute('aria-current');
 }
 el('phase-stock').textContent=deploy&&state.winner===null?'×'+state.reserve:'';
 if(active&&tradeRequired()&&openedPane!=='cards'&&openedPane!=='scoreboard')setPane('cards');
 paintHand();paintMission();
 const count=state.order.length;
 const waiting=networkGame()&&joined<count;
 const inactiveHint=waiting?'Sala em espera · '+joined+' de '+count+' jogadores conectados.':mode==='solo'&&p!==0?'O computador '+names[p]+' está jogando.':'Aguarde sua vez.';
 el('mode').textContent=networkGame()?'Sala VPN · '+joined+'/'+count+' · '+(names[seat]||'Espectador'):mode==='solo'?'Solo · você e '+(count-1)+' computadores':'Mesa local · '+count+' jogadores';
 el('continent-list').innerHTML=continentalControl(state).map(c=>'<button class="playerline" data-continent="'+c.name+'" aria-pressed="'+(selectedContinent===c.name)+'"><span>'+c.name+(c.complete?' <span class="held">✓ '+names[p]+'</span>':'')+'</span><b class="score">+'+c.bonus+'</b></button>').join('');
 el('round').textContent='Rodada '+String(state.round).padStart(2,'0');
 el('turn-order').textContent=state.order.map(commander).join(' → ');
 el('emblem').style.color=colors[p];el('turn').textContent=state.winner===null?commander(p):commander(state.winner)+' venceu';
 el('phase').textContent=state.winner!==null?state.victoryReason:deploy?'Reserva · '+state.reserve+(state.reserve===1?' tropa':' tropas'):'Fase de ataque';
 el('reserve').innerHTML=deploy?Array.from({length:Math.min(20,Math.max(allowance(state),state.reserve))},(_,i)=>'<span class="pip '+(i<state.reserve?'full':'')+'"></span>').join(''):'';
 el('tip').textContent=!active?inactiveHint:deploy?'Clique em um território seu e ajuste a quantidade de reforços pelas setas.':origin===null?'Escolha uma origem com pelo menos duas tropas.':'Origem: '+regions[origin].name+'. Clique em um alvo destacado.';
 if(!playing)el('msg').textContent=notice;
 const territoryCounts=Array(count).fill(0);
 for(const owner of state.owner)territoryCounts[owner]++;
 paintScoreboard(territoryCounts,waiting);
 paintRadar();
 el('roster').innerHTML=names.slice(0,count).map((n,i)=>'<div class="playerline"><span><span class="chip" style="background:'+colors[i]+'">'+n[0]+'</span>'+escapedName(i)+'</span><span class="score">'+territoryCounts[i]+'</span></div>').join('');
 const attack=state.phase==='ataque';
 const selector=el('attack-selector'),advance=el('advance-phase');
 selector.hidden=state.airAttack===false||!attack||!active||tradeRequired();
 for(const button of selector.children){
   button.setAttribute('aria-pressed',String(button.dataset.mode===weapon));
   button.disabled=pending||!!turboRun||(button.dataset.mode==='ar'&&state.airTarget!=null);
 }
 advance.hidden=!active||deploy;
 advance.disabled=pending||!!turboRun||(active&&tradeRequired());
 advance.innerHTML='<span aria-hidden="true">»</span><b>'+(attack?'Passar fase':'Passar a vez')+'</b>';advance.setAttribute('aria-label',attack?'Passar de fase':'Passar a vez');advance.title=attack?'Passar de fase':'Passar a vez';
 advance.title=attack?'Encerrar ataques e iniciar o reposicionamento':'Encerrar o turno';
 el('actions').replaceChildren();
 if(state.phase==='manobra')showManeuver();
 el('phase-help').textContent=state.winner!==null?state.victoryReason:!active?inactiveHint :deploy?(state.round===1?'Distribua a reserva. A vez passa ao posicionar a última tropa.':'Distribua a reserva para começar a atacar.') :state.phase==='ataque'?(origin===null?'Escolha sua origem e depois um alvo rival.':'Ataque de '+regions[origin].name+' · clique em um alvo contornado.') :el('tip').textContent;
 if(active&&attack&&state.airTarget!=null){
   el('phase-help').textContent='Ataque aéreo deste turno já usado em '+regions[state.airTarget].name+'. Continue por terra.';
 }
 if(active&&deploy){
   const grants=Object.entries(state.continentReserve||{}).filter(([,n])=>n>0);
   if(grants.length)el('phase-help').textContent='Posicione primeiro: '+grants.map(([region,n])=>region+' +'+n).join(' · ')+' · Depois: '+freeReserve(state)+' livres';
 }
 const turbo=el('turbo');
 turbo.disabled=!active||state.phase!=='ataque'||tradeRequired();
 turbo.setAttribute('aria-pressed',String(turboArmed||!!turboRun));
 el('turbo-label').textContent=turboRun?'Parar':turboArmed?'Ligado':'Auto';
 turbo.title=turbo.disabled?'Disponível na sua fase de ataque':turboRun?'Parar ataque automático':'Alternar ataque automático';
 turbo.setAttribute('aria-label',turbo.title);
 if(active&&state.phase==='ataque'&&(turboRun||turboArmed)){
   el('phase-help').textContent=turboRun?'Ataque automático em andamento. Clique em Parar para interromper.':origin===null?'Ataque automático ligado. Escolha a origem e depois um alvo vizinho.':'Ataque automático ligado. Clique no alvo vizinho para repetir o ataque.';
   if(turboRun)for(const button of el('actions').querySelectorAll('button:not(#turbo)'))button.disabled=true;
 }
 drawMap();paintPicker();showDeployment();showMove();updateBattles();paintFeed();paintDiary();paintRecipients();el('surrender').hidden=!mode||state.winner!==null||!mayPlay()||state.round===1;paintDraw();scheduleComputer();announceTurn();queueEliminations();celebrateVictory();paintClock();notifyTurn();hideOdds();paintRematch();paintCoach();
}
let serverOffset=0,pausedAt=null;
function paintClock(){
 const clock=el('turn-clock');
 clock.hidden=!mode||state.winner!==null;
 if(clock.hidden)return;
 if(state.turnMs===0){el('clock-value').textContent='Sem limite';el('clock-fill').style.transform='scaleX(1)';return}
 const now=networkGame()?Date.now()+serverOffset:(pausedAt??Date.now());
 const left=Math.min(state.turnMs||turnDuration,Math.max(0,state.turnEndsAt-now));
 el('clock-value').textContent=Math.ceil(left/1000)+' s';
 el('clock-fill').style.transform='scaleX('+left/(state.turnMs||turnDuration)+')';
}
function checkLocalTimeout(){
 if(!mode||networkGame()||setup.open||!expireTurn(state))return false;
 stopTurbo();clearTimeout(computerTimer);computerTimer=null;
 origin=null;destination=null;quantity=1;weapon='terra';notice='';render();return true;
}
async function api(path,body={}){
 const r=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,room:roomCode,token})});
 const d=await r.json();
 if(!r.ok){const error=new Error(d.error);error.status=r.status;throw error}
 if(Number.isFinite(d.serverNow))serverOffset=d.serverNow-Date.now();
 return d;
}
async function act(m,a,b,count){
 if(pending||checkLocalTimeout()||!mayPlay())return;pending=true;el('picker-error').hidden=true;if(!picker.hidden)paintPicker();
 try{
   if(networkGame()){
     const attack=m==='terra'||m==='ar';
     if(attack&&reachable(a,b,m)&&(m!=='ar'||canTargetByAir(state,b)))previewShot(a,b);
     const d=await api('move',{m,a,b,count,rev:state.rev});state=d.state;
   }
   else{move(state,state.turn,m,a,b,count);state.rev++}
   const keepOrigin=['terra','ar','ocupar'].includes(m)&&state.phase==='ataque'&&state.winner===null&&state.troops[a]>=2;
   origin=keepOrigin?a:null;
   destination=null;weapon='terra';notice='';return true;
 }catch(e){if(m==='terra'||m==='ar')clearBattle();notice=e.message;el('picker-error').textContent=e.message;el('picker-error').hidden=false}finally{pending=false;render()}
}
let turboArmed=false,turboRun=null;
function stopTurbo(){turboArmed=false;turboRun=null}
async function repeatAttack(a,b){
 const run={};turboRun=run;turboArmed=false;
 try{
   while(turboRun===run&&mayPlay()&&state.phase==='ataque'&&state.owner[b]!==state.turn&&state.troops[a]>1){
     if(!await act('terra',a,b)||state.owner[b]===state.turn||state.troops[a]<2||state.winner!==null)break;
     await new Promise(done=>setTimeout(done,60));
   }
 }finally{if(turboRun===run){stopTurbo();render()}}
}
function pick(i){
 if(!mayPlay()||pending||turboRun||state.occupation)return;
 if(tradeRequired()){setPane('cards');return}
 if(openedPane)setPane(null);
 if(state.phase==='reforço'){
   if(i===destination){destination=null;quantity=1;notice=''}
   else if(state.owner[i]!==state.turn){notice='Escolha um território da sua cor.';destination=null}
   else if(availableAt(state,i)===0){notice='Escolha um território de um continente com bônus disponível.';destination=null}
   else{destination=i;quantity=1;notice=''}
   paintDeploymentSelection();return;
 }
 if(state.phase==='manobra'){
   notice='';
   if(i===destination){destination=null;quantity=1}
   else if(i===origin){origin=null;destination=null;quantity=1}
   else if(state.owner[i]!==state.turn)notice='Escolha um território aliado.';
   else if(origin!==null&&neighbors[origin].has(i)){destination=i;quantity=1}
   else if(state.movable[i]>0&&[...neighbors[i]].some(n=>state.owner[n]===state.turn)){origin=i;destination=null}
   else notice='Escolha uma origem com tropas disponíveis e pelo menos um vizinho aliado.';
   render();return;
 }
 if(state.owner[i]===state.turn){
   if(i===origin){origin=null;notice='';render();return}
   origin=state.troops[i]>1?i:null;notice=origin===null?'Esse território precisa manter sua última tropa.':'';render();
 }else if(allies(state,state.turn,state.owner[i])){notice='Esse território pertence à sua dupla.';render()
 }else if(origin!==null){if(turboArmed)repeatAttack(origin,i);else act(weapon,origin,i)}
}
el('continent-list').onclick=e=>{const button=e.target.closest('[data-continent]');if(button)toggleContinent(button.dataset.continent)};
/* Chance de conquista ao passar o mouse sobre um alvo */
function hideOdds(){const c=el('odds-chip');if(c)c.hidden=true}
function showOdds(i){
  const chip=el('odds-chip');
  if(!chip||state.winner!==null||state.phase!=='ataque'||!mayPlay()||origin===null||allies(state,state.turn,state.owner[i])||state.troops[origin]<2||!reachable(origin,i,weapon)||(weapon==='ar'&&!canTargetByAir(state,i))){hideOdds();return}
  const A=state.troops[origin],D=state.troops[i],air=weapon==='ar',o=attackOdds(A,D,air),pct=Math.round(o.conquer*100);
  chip.dataset.tone=pct>=60?'good':pct>=35?'mid':'bad';
  chip.innerHTML='<strong>'+pct+'%</strong><span>chance de conquistar '+(air?'neste ataque aéreo':'com ataque contínuo')+'</span><small>'+regions[origin].name+' '+A+' → '+regions[i].name+' '+D+(air?' · baixas esperadas: você '+o.expAtt.toFixed(1)+', defesa '+o.expDef.toFixed(1):'')+'</small>';
  chip.hidden=false;
}
graphics.addEventListener('mouseover',e=>{const g=e.target.closest('[data-i]');g?showOdds(+g.dataset.i):hideOdds()});
graphics.addEventListener('mouseleave',hideOdds);
graphics.addEventListener('focusin',e=>{const g=e.target.closest('[data-i]');if(g)showOdds(+g.dataset.i)});
graphics.addEventListener('focusout',hideOdds);

/* Aviso de "é sua vez" no online: título piscando + sinal sonoro, com botão de silenciar */
var wasMyTurn=false,titleTimer=null,baseTitle=document.title,audioCtx=null,soundOn=true;
try{soundOn=localStorage.getItem('war2-sound')!=='off'}catch{}
function chime(){
  if(!soundOn)return;
  try{audioCtx??=new(window.AudioContext||window.webkitAudioContext)();audioCtx.resume?.();
    [[660,0],[880,.16]].forEach(([f,t])=>{const o=audioCtx.createOscillator(),g=audioCtx.createGain(),at=audioCtx.currentTime+t;
      o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.18,at+.02);g.gain.exponentialRampToValueAtTime(.0001,at+.28);
      o.connect(g).connect(audioCtx.destination);o.start(at);o.stop(at+.3)})}catch{}
}
function stopBlink(){clearInterval(titleTimer);titleTimer=null;document.title=baseTitle}
function notifyTurn(){
  const toggle=el('sound-toggle');
  if(toggle){toggle.hidden=!networkGame();toggle.setAttribute('aria-pressed',String(soundOn));toggle.textContent=soundOn?'🔔':'🔕'}
  const mine=networkGame()&&state.winner===null&&state.yourTurn===true&&joined===state.order.length;
  if(mine&&!wasMyTurn){
    chime();
    if(document.hidden&&!titleTimer){let on=false;titleTimer=setInterval(()=>{on=!on;document.title=on?'⚔ É a sua vez!':baseTitle},900)}
  }
  if(!mine)stopBlink();
  wasMyTurn=mine;
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)stopBlink()});
el('sound-toggle').onclick=()=>{soundOn=!soundOn;try{localStorage.setItem('war2-sound',soundOn?'on':'off')}catch{}if(soundOn)chime();notifyTurn()};
/* Revanche, link de espectador e tutorial da primeira partida */
function paintRematch(){
 const b=el('rematch');if(!b)return;
 if(state.winner===null||el('victory').classList.contains('elimination')){b.hidden=true;return}
 if(networkGame()){const votes=(state.rematch||[]).filter(Boolean).length,total=state.order.length,voted=seat>=0&&state.rematch?.[seat];
   b.hidden=seat<0;b.disabled=Boolean(voted);b.textContent=voted?'Aguardando os outros ('+votes+'/'+total+')':'Jogar de novo ('+votes+'/'+total+')'}
 else{b.hidden=false;b.disabled=false;b.textContent='Jogar de novo'}
}
el('rematch').onclick=async()=>{
 if(networkGame()){
   try{const d=await api('rematch',{});if(d.state.matchId!==state.matchId){startMatch('network',{state:d.state,seat,joined:d.joined,chatEnabled:lobby?.chatEnabled},d.state.order.length);return}state=d.state;render()}
   catch(e){notice=e.message;render()}
   return;
 }
 nextDifficulty=state.difficulty||'medio';startMatch(mode,null,state.order.length,state.armyColors,state.airAttack,state.wheelEnabled);
};
function inviteLink(spectator=false){
 const url=new URL(location.pathname,location.origin);
 setGameModeParam(url,gameMode);
 url.searchParams.set('sala',roomCode);
 if(spectator)url.searchParams.set('assistir','1');
 return url.href;
}
async function copyInvite(buttonId,value){
 const field=el('invite-copy-value'),button=el(buttonId);
 field.hidden=true;
 try{
   await navigator.clipboard.writeText(value);
   const original=button.dataset.label||button.textContent;
   button.dataset.label=original;button.textContent='Copiado ✓';
   setTimeout(()=>{button.textContent=original},1800);
 }catch{
   button.after(field);field.value=value;field.hidden=false;field.focus();field.select();
 }
}
el('watch-room').onclick=()=>copyInvite('watch-room',inviteLink(true));
const coachSteps={
 'reforço':'Fase 1 · Reforço — clique nos seus territórios para posicionar tropas. Quando a reserva acabar, você passa a atacar.',
 'ataque':'Fase 2 · Ataque — clique num território seu com 2+ tropas (origem) e depois num vizinho rival (alvo). Passe o mouse no alvo para ver a chance de conquistar.',
 'manobra':'Fase 3 · Manobra — mova tropas entre territórios seus conectados e passe a vez. Seu objetivo secreto está no botão redondo ao lado das cartas.'
},coachSeen=new Set();
function coachDone(){try{return localStorage.getItem('war2-tutorial')==='done'}catch{return false}}
function paintCoach(){
 const box=el('coach');if(!box)return;
 const phase=state.phase,text=mode==='solo'&&!coachDone()&&state.winner===null&&mayPlay()&&!setup.open&&!el('new-armies').open&&!el('victory').open?coachSteps[phase]:null;
 if(!text||coachSeen.has(phase)){box.hidden=true;return}
 el('coach-text').textContent=text;box.dataset.phase=phase;box.hidden=false;
}
for(const id of ['new-armies','victory'])el(id).addEventListener('close',()=>setTimeout(paintCoach,50));
el('coach-ok').onclick=()=>{const phase=el('coach').dataset.phase;coachSeen.add(phase);if(phase==='manobra')try{localStorage.setItem('war2-tutorial','done')}catch{}paintCoach()};
el('coach-skip').onclick=()=>{try{localStorage.setItem('war2-tutorial','done')}catch{}paintCoach()};
graphics.onclick=e=>{const c=e.target.closest('[data-continent]');if(c){toggleContinent(c.dataset.continent);return}const g=e.target.closest('[data-i]');if(g)pick(+g.dataset.i)};
graphics.onkeydown=e=>{
 if(!['Enter',' '].includes(e.key))return;
 const {continent,i}=e.target.dataset;
 if(continent){e.preventDefault();toggleContinent(continent);graphics.querySelector('[data-continent="'+continent+'"]').focus({preventScroll:true})}
 else if(i!==undefined){e.preventDefault();pick(+i);(picker.hidden?graphics.querySelector('.zone[data-i="'+i+'"]'):el('dial'))?.focus({preventScroll:true})}
};
el('turbo').onclick=()=>{
 if(mayPlay()&&state.phase==='ataque'){
   if(turboRun||turboArmed)stopTurbo();else{turboArmed=true;weapon='terra'}
   render();return;
 }
};
el('attack-selector').onclick=e=>{
 const button=e.target.closest('[data-mode]');
 if(!button||button.disabled||pending||turboRun)return;
 stopTurbo();weapon=button.dataset.mode;render();
};
el('advance-phase').onclick=()=>{
 if(pending||turboRun||!mayPlay())return;
 stopTurbo();
 if(state.phase==='ataque')act('manobrar');
 else if(state.phase==='manobra')act('fim');
};
new ResizeObserver(()=>document.querySelector('.dock').style.setProperty('--turn-height',el('turn-panel').offsetHeight+'px')).observe(el('turn-panel'));
function magnify(value,x,y){
 const frame=mapViewport.getBoundingClientRect(),before=graphics.getBoundingClientRect();
 x??=frame.left+frame.width/2;y??=frame.top+frame.height/2;
 const u=(x-before.left)/before.width,v=(y-before.top)/before.height;
 zoom=Math.min(2.5,Math.max(1,Math.round(value*100)/100));
 graphics.classList.toggle('show-names',zoom>1);
 const sheet=el('sheet');sheet.style.setProperty('--map-zoom',zoom);
 const after=graphics.getBoundingClientRect();
 if(before.width&&before.height)mapViewport.scrollBy(after.left+u*after.width-x,after.top+v*after.height-y);
 el('scale').textContent=Math.round(zoom*100)+'%';el('less').disabled=zoom===1;el('more').disabled=zoom===2.5;
 placePicker();
}
mapViewport.addEventListener('wheel',e=>{
 if(!e.deltaY)return;e.preventDefault();
 magnify(zoom*Math.exp(-Math.max(-220,Math.min(220,e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?mapViewport.clientHeight:1)))*.002),e.clientX,e.clientY);
},{passive:false});
let drag=null,blockMapClick=false;
mapViewport.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='mouse'||e.button!==0)return;
 blockMapClick=false;drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:mapViewport.scrollLeft,top:mapViewport.scrollTop};
});
window.addEventListener('pointermove',e=>{
 if(drag?.id!==e.pointerId)return;
 if(!(e.buttons&1)){drag=null;return}
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(!blockMapClick&&Math.hypot(dx,dy)<5)return;
 if(!blockMapClick){blockMapClick=true;mapViewport.setPointerCapture(e.pointerId);mapViewport.classList.add('dragging')}
 mapViewport.scrollTo(drag.left-dx,drag.top-dy);
});
function endDrag(e){if(drag?.id===e.pointerId){drag=null;mapViewport.classList.remove('dragging')}}
window.addEventListener('pointerup',endDrag);window.addEventListener('pointercancel',endDrag);
mapViewport.addEventListener('click',e=>{if(blockMapClick&&e.detail){e.stopImmediatePropagation();blockMapClick=false}},true);
el('more').onclick=()=>magnify(zoom+.5);el('less').onclick=()=>magnify(zoom-.5);el('scale').onclick=()=>magnify(1);
const setup=el('setup'),form=el('setup-form');
const battlePlaceholder=document.querySelector('[data-pane="battle"]').innerHTML;
let computerTimer=null,computerTurn='',attackCount=0;
let matchNumber=0,syncing=false,lobby=null,loadingLobby=false,lobbyRequest=0;
let colorSetup=null,pollingColors=false;
function scheduleComputer(){
 if(mode!=='solo'||setup.open||state.turn===0||state.winner!==null||computerTimer!==null)return;
 const key=state.round+'/'+state.turn;
 if(computerTurn!==key){attackCount=0;computerTurn=key}
 computerTimer=setTimeout(()=>{
   computerTimer=null;
   if(checkLocalTimeout())return;
   const [action,...args]=computerMove(state,attackCount);
   move(state,state.turn,action,...args);
   if(action==='terra'||action==='ar')attackCount++;
   state.rev++;notice='';render();
 },playing?1000:520);
}
let bubblesReady=false;
// Speech bubble under the chat button when someone writes and the chat is closed.
function showChatBubble(m){
 const box=el('chat-bubbles');
 while(box.children.length>=3)box.firstElementChild.remove();
 const bubble=document.createElement('button'),head=document.createElement('span'),dot=document.createElement('i'),who=document.createElement('strong'),text=document.createElement('span');
 bubble.type='button';bubble.className='chat-bubble';bubble.setAttribute('role','status');
 head.className='bubble-head';dot.style.background=colors[m.from]||'#e6bb68';
 who.textContent=m.who||'Jogador';head.append(dot,who);
 if(m.to!=null){const tag=document.createElement('em');tag.textContent='privado';head.append(tag)}
 text.className='bubble-text';text.textContent=m.text;
 bubble.append(head,text);
 const close=()=>{bubble.classList.add('leaving');setTimeout(()=>bubble.remove(),220)};
 bubble.onclick=()=>{bubble.remove();setPane('chat');el('match-text').focus()};
 let timer=setTimeout(close,7000);
 bubble.onmouseenter=()=>clearTimeout(timer);bubble.onmouseleave=()=>{timer=setTimeout(close,2500)};
 box.append(bubble);
}
function paintMessages(messages){
 const firstPaint=!bubblesReady;bubblesReady=true;
 const last=messages?.at(-1)?.id||0;if(last<=latestMessage)return;
 const fresh=firstPaint?[]:messages.filter(m=>m.id>latestMessage&&m.from!==seat);
 const log=el('match-log'),follow=log.scrollHeight-log.scrollTop-log.clientHeight<30;
 latestMessage=last;
 log.replaceChildren(...messages.map(m=>{
   const p=document.createElement('p'),who=document.createElement('strong');
   if(m.to==null)who.textContent=m.who+' · ';
   else{p.classList.add('whisper');who.textContent=(m.from===seat?'Você → '+(state.playerNames?.[m.to]||'Jogador'):m.who+' → você')+' (privado) · '}
   p.append(who,m.text);return p;
 }));
 if(openedPane==='chat'){readMessage=last;if(follow)log.scrollTop=log.scrollHeight}
 else fresh.slice(-3).forEach(showChatBubble);
 el('chat-unread').textContent=last>readMessage?String(Math.min(messages.length,last-readMessage)):'';
}
el('match-chat-form').onsubmit=async e=>{
 e.preventDefault();const input=el('match-text'),text=input.value.trim(),match=matchNumber;
 if(!text||input.disabled)return;
 input.disabled=true;el('match-chat-error').textContent='';
 try{const d=await api('match-chat',{text,to:el('match-to').value==='all'?null:Number(el('match-to').value)});if(match===matchNumber){paintMessages(d.messages);input.value=''}}
 catch(err){if(match===matchNumber)el('match-chat-error').textContent=err.message}
 finally{input.disabled=false;if(openedPane==='chat')input.focus()}
};
async function sync(){
 if(!networkGame()||setup.open||syncing||pending)return;
 const match=matchNumber;
 syncing=true;
 try{
   const d=await api('state');
   if(match!==matchNumber||pending)return;
   if(d.state.matchId!==state.matchId){startMatch('network',{state:d.state,seat,joined:d.joined,chatEnabled:lobby?.chatEnabled},d.state.order.length);return}
   if(d.state.rev<state.rev)return;
   if(d.state.rev===state.rev)state.turnEndsAt=d.state.turnEndsAt;
   paintMessages(d.messages);
   if(d.state.rev!==state.rev||joined!==d.joined){
     if(d.state.rev!==state.rev){origin=null;destination=null;quantity=1}
     state=d.state;joined=d.joined;notice='';render();
   }
 }catch{if(match===matchNumber)el('msg').textContent='Conexão interrompida. Tentando reconectar…'}
 finally{syncing=false}
}
let currentGameMode=gameModes[gameMode];
let maxLocalPlayers=Math.min(5,currentGameMode.maxPlayers);
let menuHome=!roomCode,setupStep=1;
function showSetupStep(step){
 setupStep=step;
 setupError('');
 paintSetup();
 setup.scrollTop=0;
 el('setup-title').focus({preventScroll:true});
}
function paintSetup(){
 const choice=form.elements['play-mode'].value;
 const network=choice==='network',locked=network&&Boolean(lobby);
 el('offline-room-note').hidden=hosted;
 el('room-controls').hidden=!network;
 const tab=form.elements['net-tab'].value,inRoom=network&&hosted&&Boolean(roomCode),joinTab=network&&!roomCode&&tab==='join';
 const screen=network?(inRoom?'room':tab):'offline';
 const home=menuHome&&!mode&&!roomCode&&!colorSetup;
 const guided=!home&&!mode&&(screen==='offline'||screen==='create');
 setup.dataset.screen=home?'home':screen;
 setup.dataset.step=guided?String(setupStep):'';
 el('menu-home').hidden=!home;
 el('carousel-name').textContent=currentGameMode.name;
 if(!colorSetup){
   form.hidden=home;
   setup.setAttribute('aria-labelledby',home?'menu-home-title':'setup-title');
 }
 el('menu-back').hidden=Boolean(mode)||inRoom;
 el('menu-back').disabled=pending;
 el('menu-back').textContent=guided&&setupStep===2?'← Voltar ao mapa':'← Menu principal';
 el('setup-steps').hidden=!guided;
 el('tab-map').textContent=network?'Mapa e sala':'Mapa e mesa';
 el('tab-rules').disabled=pending||network&&!hosted;
 el('tab-map').disabled=pending;
 el('setup-step-map').setAttribute('aria-current',setupStep===1?'step':'false');
 el('setup-step-rules').setAttribute('aria-current',setupStep===2?'step':'false');
 el('setup-next').hidden=!guided||setupStep!==1;
 el('setup-next').disabled=pending||network&&!hosted;
 el('setup-title').textContent={offline:'Jogar offline',create:'Criar sala',join:'Entrar com código',room:'Sala online'}[screen];
 el('offline-modes').hidden=network;
 el('offline-air-setting').hidden=network;
 el('board-mode').hidden=joinTab||inRoom;
 for(const button of setup.querySelectorAll('[data-menu]')){
   button.disabled=Boolean(roomCode)||Boolean(mode)||pending;
   if(button.dataset.menu===screen)button.setAttribute('aria-current','page');
   else button.removeAttribute('aria-current');
 }
 el('join-pane').hidden=!joinTab;el('create-pane').hidden=!(network&&!roomCode&&tab==='create');
 if(!colorSetup&&inRoom&&lobby?.started){
   el('room-controls').append(el('room-pane'));
   el('room-pane').hidden=false;
 }
 el('join-room').disabled=!hosted||pending;
 el('board-mode').disabled=Boolean(roomCode)||Boolean(mode)||pending;
 const fixedSize=!network&&el('offline-duos').value==='on';
 if(fixedSize)form.elements.size.value='4';
 el('size-field').hidden=network;
 el('difficulty-field').hidden=choice!=='solo';
 el('start-game').hidden=joinTab||guided&&setupStep===1;
 el('lineup').hidden=joinTab||inRoom||guided&&setupStep===1;
 const count=Number(form.elements.size.value);
 el('size-field').disabled=network||fixedSize;
 el('start-game').disabled=pending||network&&(!hosted||loadingLobby||(roomCode&&!locked));
 el('start-game').classList.toggle('busy',pending||loadingLobby&&network);
 el('resume-game').hidden=!mode;
 el('exit-game').hidden=!mode;el('admin-panel').hidden=!networkGame()||seat<0;el('admin-hotspot').hidden=!networkGame()||seat<0;
 el('return-room').hidden=!!mode||!!roomCode||!hosted||!localStorage.getItem(lastRoomKey);
 let label='Escolher cores';
 let description=choice==='solo'?'Você enfrenta '+(count-1)+' computadores.':count+' pessoas se revezam neste computador.';
 if(network){
   if(!hosted){description='Abra a versão hospedada para jogar pela internet.';label='Criar sala online'}
   else if(loadingLobby){description='Consultando a sala…';label='Aguarde'}
   else if(locked){
     description='';
     label=lobby.started?(lobby.seat>=0?'Voltar à partida':'Assistir à partida'):'Abrir lobby';
   }else{description=roomCode?'Confira o código da sala ou volte à página inicial.':'Crie a sala para convidar pessoas e adicionar computadores.';label=roomCode?'Abrir lobby':'Criar sala online'}
 }
 el('lineup').textContent=description;el('start-game').textContent=label;
}
function setupError(message){
 el('setup-error').textContent=message;el('setup-error').hidden=!message;
}
async function refreshLobby(restoreSeat=false){
 if(!roomCode){paintSetup();return}
 const request=++lobbyRequest;
 loadingLobby=true;paintSetup();
 try{
   const data=await api('lobby');
   if(request!==lobbyRequest)return;
   lobby=data;
   loadingLobby=false;
   if(token&&data.seat<0)forgetSeat();
   if(restoreSeat&&!colorSetup&&form.elements['play-mode'].value==='network'){
     if(data.seat>=0)rememberSeat(token);
     openColorLobby('network',data.players);
   }
 }
 catch(error){
   if(request===lobbyRequest){
     if(error.status===404)forgetSeat();
     setupError(error.message);
   }
 }
 finally{if(request===lobbyRequest){loadingLobby=false;paintSetup()}}
}
function openSetup(restoreSeat=false){
 if(pending)return;
 if(mode&&!networkGame()){checkLocalTimeout();pausedAt=Date.now()}
 stopTurbo();
 clearTimeout(computerTimer);computerTimer=null;
 setupError('');setup.showModal();paintSetup();
 if(hosted&&form.elements['play-mode'].value==='network')refreshLobby(restoreSeat===true);
}
function resume(){
 if(!mode||pending)return;
 if(!networkGame()&&pausedAt!==null)state.turnEndsAt+=Date.now()-pausedAt;
 pausedAt=null;
 setup.close();render();el('open-menu').focus();
 if(networkGame())sync();
}
function startMatch(choice,data,count,chosenColors,airAttack=true,wheelEnabled=false){
 wheelSeen=data?.state?.lastWheel?.id||0;wheelShowing=false;clearTimeout(wheelTimer);el('wheel-dialog').close();
 pausedAt=null;
 mode=choice;matchNumber++;feedSeen=null;celebrationReset();if(el('victory').open)el('victory').close();
 clearTimeout(computerTimer);computerTimer=null;computerTurn='';attackCount=0;
 clearBattle();overlay.replaceChildren();closeDicePopup();
 document.querySelector('[data-pane="battle"]').innerHTML=battlePlaceholder;
 state=data?data.state:initial(count,chosenColors,{airAttack,wheelEnabled,king:el('offline-king').value==='on',duos:el('offline-duos').value==='on',difficulty:nextDifficulty||form.elements.difficulty?.value||'medio'});nextDifficulty='';
 el('air-rules').hidden=state.airAttack===false;
 el('ground-rules').hidden=state.airAttack!==false;
 victoryShown=false;
 if(!data)state.playerNames=Array.from({length:count},(_,i)=>colorSetup?.playerNames[i]?.trim()||(choice==='solo'&&i>0?'Computador '+i:'Jogador '+(i+1)));
 const palette=state.armyColors??Array.from({length:count},(_,i)=>i);
 colors=[...palette.map(i=>armyPalette[i]),'#7c8184'];names=[...palette.map(i=>armyNames[i]),'Neutro'];
 if(regionalMap){
   const items=selectedMap.missionDeck.map(card=>{
     const item=document.createElement('li');
     item.textContent=card.type==='eliminate'&&card.target>=palette.length
       ?'Eliminação do quarto exército (fora do sorteio com três participantes).'
       :activeEngine.missionText(card,armyNames[palette[card.target]]);
     return item;
   });
   el('objective-list').replaceChildren(...items);
 }
 seat=data?data.seat:-1;joined=data?data.joined:count;
 latestMessage=readMessage=0;bubblesReady=false;el('chat-bubbles').replaceChildren();el('match-log').replaceChildren();el('match-text').value='';el('match-chat-error').textContent='';el('chat-unread').textContent='';
 el('match-chat-button').hidden=!networkGame()||seat<0||data?.chatEnabled===false;
 closeColorLobby();
 lastTurn=null;origin=null;destination=null;quantity=1;selectedCards=[];selectedContinent=null;weapon='terra';notice='';
 el('border-hint').textContent='Clique no nome de um continente para destacar sua fronteira.';
 shownBattle=state.battleNumber;
 shownDeployment=state.lastDeployment?.id||0;shownMove=state.lastMove?.id||0;
 lastRaised=null;
 if(shownBattle)paintBattle(state.battles.at(-1),false);
 magnify(1);mapViewport.scrollTo(0,0);setup.close();render();el('open-menu').focus();
}
el('open-menu').onclick=openSetup;el('resume-game').onclick=resume;
{
 const login=el('admin-login'),tools=el('admin-tools'),field=el('admin-password');
 // A senha é digitada uma única vez: o servidor devolve uma chave de acesso e só ela fica guardada neste navegador.
 const adminKey='atlasAdmin:'+roomCode;
 let generation=0;
 const savedKey=()=>{try{return localStorage.getItem(adminKey)||''}catch{return ''}};
 const keepKey=value=>{try{if(value)localStorage.setItem(adminKey,value);else localStorage.removeItem(adminKey)}catch{}};
 const askPassword=()=>{generation++;field.value='';el('admin-error').textContent='';if(!login.open)login.showModal();field.focus()};
 const showTools=(result,attempt)=>{
   el('admin-actions').replaceChildren(...(result.actions||[]).map(([power,label])=>{
     const button=document.createElement('button');button.textContent=label;
     button.onclick=async()=>{button.disabled=true;try{
       if(power.startsWith('kick:')&&!confirm(label+'?'))return;
       const result=await api('admin',{power,adminToken:savedKey()});
       // Remover/bloquear jogadores mantém o painel aberto, já atualizado, para continuar usando.
       if(/^(kick|mute|unmute):/.test(power)||power.startsWith('defense-')){if(tools.open&&generation===attempt)showTools(result,attempt)}
       else if(tools.open&&generation===attempt)tools.close();
     }catch(err){
       if(err.status===401){keepKey('');if(tools.open){tools.close();askPassword()}return}
       if(tools.open&&generation===attempt)el('admin-result').textContent=err.message;
     }finally{button.disabled=false}};
     return button;
   }));
   if(result.cardHands?.length&&result.candidates?.length){
     const panel=document.createElement('form');
     panel.setAttribute('aria-label','Substituir carta');
     const picker=(label,options)=>{
       const wrapper=document.createElement('label'),select=document.createElement('select');
       wrapper.append(label,select);
       select.replaceChildren(...options.map(option=>new Option(option.name,option.id)));
       panel.append(wrapper);
       return select;
     };
     const player=picker('Jogador',result.cardHands);
     const card=picker('Carta atual',result.cardHands[0].cards);
     const replacement=picker('Nova carta',result.candidates);
     player.onchange=()=>card.replaceChildren(...result.cardHands.find(hand=>hand.id===Number(player.value)).cards.map(option=>new Option(option.name,option.id)));
     const submit=document.createElement('button');
     submit.textContent='Substituir carta';
     panel.append(submit);
     panel.onsubmit=async event=>{
       event.preventDefault();
       submit.disabled=true;
       try{
         const updated=await api('admin',{power:'replace-card',target:Number(player.value),from:Number(card.value),to:Number(replacement.value),adminToken:savedKey()});
         if(tools.open&&generation===attempt)showTools(updated,attempt);
       }catch(err){
         if(err.status===401){keepKey('');if(tools.open){tools.close();askPassword()}return}
         if(tools.open&&generation===attempt)el('admin-result').textContent=err.message;
       }finally{submit.disabled=false}
     };
     el('admin-actions').append(panel);
   }
   el('admin-result').textContent=result.message||'';
   if(!tools.open)tools.showModal();
 };
 const openAdmin=async()=>{
   if(login.open||tools.open||!networkGame()||seat<0)return;
   const key=savedKey();
   if(!key){askPassword();return}
   const attempt=++generation;
   try{
     const result=await api('admin',{power:'status',adminToken:key});
     if(attempt===generation&&!login.open&&!tools.open)showTools(result,attempt);
   }catch(err){
     if(attempt!==generation||login.open||tools.open)return;
     if(err.status===401){keepKey('');askPassword()}
     else showTools({actions:[],message:err.message},attempt);
   }
 };
 el('admin-panel').onclick=openAdmin;
 el('admin-hotspot').onclick=openAdmin;
 for(const dialog of [login,tools])dialog.querySelector('[data-dismiss]').onclick=()=>dialog.close();
 login.onclose=()=>{field.value=''};
 tools.onclose=()=>{generation++;el('admin-actions').replaceChildren();el('admin-result').textContent=''};
 el('admin-auth').onsubmit=async event=>{
   event.preventDefault();const password=field.value,attempt=++generation;
   try{
     const result=await api('admin',{power:'status',password});
     if(!login.open||attempt!==generation)return;
     keepKey(result.adminToken||'');login.close();
     showTools(result,attempt);
   }catch(err){if(login.open&&attempt===generation){el('admin-error').textContent=err.message;field.select()}}
 };
}
el('exit-game').onclick=()=>{
 if(!mode||pending)return;
 if(!networkGame()&&!window.confirm('Sair e encerrar esta partida neste computador?'))return;
 const home=new URL(location.href);home.searchParams.delete('sala');
 location.replace(home.href);
};
let offlineChoice='solo';
for(const button of setup.querySelectorAll('[data-menu]')){
 button.onclick=()=>{
   const screen=button.dataset.menu;
   menuHome=false;setupStep=1;
   const current=form.elements['play-mode'].value;
   if(current!=='network')offlineChoice=current;
   form.elements['play-mode'].value=screen==='offline'?offlineChoice:'network';
   if(screen!=='offline')form.elements['net-tab'].value=screen;
   setupError('');
   paintSetup();
   setup.scrollTop=0;
   (screen==='join'?el('room-code'):el('setup-title')).focus({preventScroll:true});
 };
}
function cycleMenuBoard(direction){
 const boards=Object.keys(gameModes);
 const next=boards[(boards.indexOf(gameMode)+direction+boards.length)%boards.length];
 if(!selectBoard(next))return;
 const url=new URL(location.href);
 setGameModeParam(url,next);
 if(hosted)history.replaceState(history.state,'',url);
 el('carousel-name').textContent=currentGameMode.name;
}
el('previous-board').onclick=()=>cycleMenuBoard(-1);
el('next-board').onclick=()=>cycleMenuBoard(1);
el('tab-map').onclick=()=>showSetupStep(1);
el('tab-rules').onclick=()=>showSetupStep(2);
el('setup-next').onclick=()=>showSetupStep(2);
el('menu-back').onclick=()=>{
 if(setup.dataset.step==='2'){showSetupStep(1);return}
 menuHome=true;setupError('');paintSetup();setup.scrollTop=0;
 el('menu-home-title').focus({preventScroll:true});
};
el('return-room').onclick=()=>{const code=localStorage.getItem(lastRoomKey);if(code)openRoom(code)};
setup.addEventListener('cancel',e=>{e.preventDefault();if(colorSetup){if(!pending&&!(colorSetup.choice==='network'&&lobby?.seat>=0))leaveColorLobby()}else if(!mode&&!pending&&!el('menu-back').hidden&&!menuHome)el('menu-back').click();else resume()});
form.onchange=e=>{
 if(e.target.name==='board-mode'){
   const url=new URL(location.href);
   if(!selectBoard(e.target.value))return;
   setGameModeParam(url,gameMode);
   if(hosted)history.replaceState(history.state,'',url);
   return;
 }
 setupError('');
 if(hosted&&e.target.name==='play-mode'&&e.target.value==='network')refreshLobby();
 else paintSetup();
};
function openRoom(code){
 const address=new URL(location.href);
 address.searchParams.set('sala',code);
 location.assign(address.href);
}
function rememberSeat(key){
 token=key;
 sessionStorage.setItem(roomTokenKey,key);
 localStorage.setItem(roomTokenKey,key);
 localStorage.setItem(lastRoomKey,roomCode);
}
function forgetSeat(){
 if(localStorage.getItem(roomTokenKey)===token){
   localStorage.removeItem(roomTokenKey);
   if(localStorage.getItem(lastRoomKey)===roomCode)localStorage.removeItem(lastRoomKey);
 }
 sessionStorage.removeItem(roomTokenKey);token=null;
}
el('join-room').onclick=()=>{
 let code=el('room-code').value.trim();
 try{code=new URL(code).searchParams.get('sala')||''}catch{}
 code=code.toUpperCase();
 if(!/^(?:[0-9]{5}|[A-F0-9]{32})$/.test(code))code='';
 if(!code){setupError('Não encontrei um convite válido. Digite os cinco dígitos ou cole o link completo.');el('room-code').focus();return}
 openRoom(code);
};
el('room-code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();el('join-room').click()}});
el('copy-room').onclick=()=>copyInvite('copy-room',inviteLink());
el('table-invite').onclick=()=>copyInvite('table-invite',inviteLink());
form.onsubmit=async e=>{
 e.preventDefault();
 if(pending||el('start-game').disabled||el('start-game').hidden)return;
 const choice=form.elements['play-mode'].value,count=Number(form.elements.size.value);
 if(choice!=='network'&&(!Number.isInteger(count)||count<3||count>maxLocalPlayers)){
   setupError('Escolha entre 3 e '+maxLocalPlayers+' participantes.');
   return;
 }
 if(choice==='network'&&!roomCode){
   pending=true;paintSetup();
   try{
     const pass=el('room-pass-new').value.trim();
     const created=await api('create',{map:gameMode,
       name:el('room-name').value.trim(),welcome:el('room-welcome').value,password:pass,
       chatEnabled:el('room-chat-setting').value==='on',privateChat:el('room-private').value==='on',
       turnSeconds:Number(form.elements['turn-time'].value),jokers:Number(el('room-jokers').value),wheelEnabled:el('room-wheel').value==='on',airAttack:el('room-air').value==='on',king:el('room-king').value==='on',duos:el('room-duos').value==='on'
     });
     sessionStorage.setItem('atlasKey:'+created.code,created.token);
     localStorage.setItem('atlasKey:'+created.code,created.token);
     if(pass)sessionStorage.setItem('atlasPass:'+created.code,pass);
     openRoom(created.code);
   }
   catch(error){setupError(error.message)}
   finally{pending=false;paintSetup()}
   return;
 }
 openColorLobby(choice,choice==='network'?lobby.players:count);
};
function swatch(color){
 return '<i class="lobby-swatch" aria-hidden="true" style="background:'+armyPalette[color]+'"></i>';
}
function lobbyError(message){
 el('lobby-error').textContent=message;el('lobby-error').hidden=!message;
}
function selectLobbyPage(page){
 el('color-lobby').dataset.page=page;
 for(const button of el('lobby-pages').children){
   button.setAttribute('aria-pressed',String(button.dataset.lobbyPage===page));
 }
}
el('lobby-pages').onclick=event=>{
 const button=event.target.closest('[data-lobby-page]');
 if(button)selectLobbyPage(button.dataset.lobbyPage);
};
function openColorLobby(choice,count){
 const online=choice==='network';
 el('color-lobby').classList.toggle('online-lobby',online);
 el('lobby-pages').hidden=!online;
 selectLobbyPage(online&&lobby?.seat<0&&!watchOnly&&!lobby.started?'profile':'table');
 colorSetup={choice,count,colors:Array.from({length:count},(_,i)=>i),draft:null,wheelEnabled:el('offline-wheel').value==='on',airAttack:choice==='network'?lobby.airAttack!==false:el('offline-air').value==='on'};
 colorSetup.playerNames=[];
 const fields=el('player-names');fields.replaceChildren();
 const total=choice==='local'?count:1;
 for(let i=0;i<total;i++){
   const label=document.createElement('label'),input=document.createElement('input');
   label.textContent=choice==='local'?'Nome do jogador '+(i+1):'Seu nome';
   input.maxLength=32;input.placeholder='Opcional';
   if(choice==='network'&&lobby?.seat>=0)input.value=lobby.names[lobby.seat]||'';
   colorSetup.playerNames[i]=input.value;
   input.oninput=()=>{colorSetup.playerNames[i]=input.value;if(choice==='network')paintColorLobby()};
   label.append(input);fields.append(label);
 }
 const gated=choice==='network'&&lobby?.needsPassword&&!(lobby?.seat>=0)&&!sessionStorage.getItem('atlasPass:'+roomCode);
 el('color-lobby').classList.toggle('locked',Boolean(gated));
 el('gate-password').value='';el('gate-error').textContent='';
 if(choice==='network'&&lobby?.seat>=0)colorSetup.draft=lobby.slots[lobby.seat];
 el('lobby-summary').before(el('room-pane'));
 form.hidden=true;el('color-lobby').hidden=false;setup.setAttribute('aria-labelledby','lobby-title');
 lobbyError('');paintColorLobby();el('lobby-title').focus();setup.scrollTop=0;
 if(choice==='network'){
   if(lobby?.started)confirmColors();
   else pollColorLobby();
 }
}
function closeColorLobby(){
 colorSetup=null;el('color-lobby').hidden=true;form.hidden=false;setup.setAttribute('aria-labelledby','setup-title');
}
function paintColorLobby(){
 const draft=colorSetup;
 if(!draft)return;
 const network=draft.choice==='network',room=network?lobby:null;
 if(room?.players)draft.count=room.players;
 const slots=network?(room?.players?room.slots:Array(draft.count).fill(null)):draft.colors;
 const mine=room?.seat??-1,started=Boolean(room?.started);
 const confirmed=mine>=0?slots[mine]:null;
 el('player-names').hidden=network&&(started||watchOnly);
 if(network&&slots.some((color,i)=>i!==mine&&color!==null&&color===draft.draft))draft.draft=null;
 if(network&&draft.draft===null&&confirmed!==null)draft.draft=confirmed;
 const changed=network&&mine>=0&&(draft.draft!==confirmed||(draft.playerNames[0]||'').trim()!==(room.names[mine]||''));
 const full=network&&room.players>=room.maxPlayers;
 const host=network&&room.isHost&&!watchOnly&&!started;
 el('room-pane').hidden=!network||started||watchOnly;
 el('lobby-kicker').textContent=currentGameMode.name+(network?' · Sala online':' · Escolha de exércitos');
 el('host-controls').hidden=!host;
 if(network){
   el('host-wheel').value=room.wheelEnabled?'on':'off';el('host-wheel').disabled=pending;
   el('room-short').textContent=roomCode;
   el('room-clock').textContent=(room.turnSeconds?room.turnSeconds/60+' min por turno':'Sem limite por turno')+' · '+(room.airAttack===false?'Sem ataque aéreo':'Com ataque aéreo')+(room.wheelEnabled?' · Com roleta':' · Sem roleta')+(room.king?' · Rei do mapa':'')+(room.duos?' · Duplas':'');
   el('welcome-note').hidden=!room.welcome;el('welcome-note').textContent=room.welcome;
   const missing=room.minPlayers-room.players;
   let status='Aguardando o anfitrião começar a partida.';
   if(started)status='Partida em andamento.';
   else if(host&&changed)status='Salve suas alterações de nome ou cor para começar.';
   else if(mine<0&&!watchOnly)status=full?'Sala cheia. Aguarde uma vaga ou assista à partida.':'Escolha uma cor e confirme para entrar.';
   else if(missing>0)status=missing===1?'Falta 1 participante para começar.':'Faltam '+missing+' participantes para começar.';
   else if(host)status='Você já pode começar a partida.';
   el('lobby-summary').textContent=room.players+' de '+room.maxPlayers+' participantes · '+status;
   el('add-cpu').disabled=pending||full;
   el('remove-cpu').disabled=pending||!room.computers;
   el('cpu-level').hidden=!room.computers;
   el('lobby-difficulty').value=room.difficulty;
   el('lobby-difficulty').disabled=pending;
   el('start-room').disabled=pending||missing>0||changed;
   const select=el('next-host'),selected=select.value;
   const options=[];
   if(host)room.memberIds.forEach((id,i)=>{
     if(id&&i!==mine)options.push(new Option((room.names[i]||'Jogador '+(i+1))+' · '+armyNames[slots[i]],id));
   });
   el('host-transfer').hidden=!options.length;
   select.replaceChildren(new Option('Escolha uma pessoa',''),...options);
   select.value=options.some(option=>option.value===selected)?selected:'';
   select.disabled=pending;
   el('transfer-host').disabled=pending||!select.value;
 }else el('lobby-summary').textContent=draft.choice==='solo'?'Escolha a sua cor e as dos computadores.':'Escolha uma cor para cada jogador.';
 el('lobby-roster').innerHTML=slots.map((color,i)=>{
   const person=network?(room.names[i]||'Jogador '+(i+1)).replace(/[&<>]/g,c=>'&#'+c.charCodeAt(0)+';'):draft.choice==='solo'?(i===0?'Você':'Computador '+i):'Jogador '+(i+1);
   const cpu=network&&Boolean(room?.cpu?.[i]);
   let field=cpu?(color===null?'Cor sorteada ao iniciar':swatch(color)+armyNames[color]):color===null?'Vaga livre':swatch(color)+armyNames[color];
   if(!network){
     field=swatch(color)+'<select data-slot="'+i+'" aria-label="Cor de '+person+'">'+armyNames.map((name,c)=>'<option value="'+c+'"'+(c===color?' selected':'')+'>'+name+'</option>').join('')+'</select>';
   }
   const state=cpu?'cpu':color===null?'free':(network&&i!==mine?'ready':'me'),tag=!network?'':cpu?'🤖 Computador':color===null?'Vaga livre':i===room.hostSeat?(i===mine?'Você · anfitrião':'Anfitrião'):i===mine?'Você':'Pronto';
   return '<div class="lobby-row" data-state="'+state+'"><i class="seat-shield"'+(color!==null?' style="--c:'+armyPalette[color]+'"':'')+'>'+(i+1)+'</i><span class="seat-who"><strong>'+person+(network&&room.duos?' · Equipe '+(i%2+1):'')+'</strong><span class="lobby-army">'+field+'</span></span>'+(tag?'<em class="seat-tag">'+tag+'</em>':'')+'</div>';
 }).join('');
 el('lobby-roster').style.setProperty('--filled',network?room.players/room.maxPlayers:1);
 el('lobby-title').textContent=network?(room.name||'Lobby da sala'):'Lobby de cores';
 el('lobby-chat').hidden=!(network&&mine>=0&&!started&&room?.chatEnabled!==false);
 {const log=el('chat-log'),msgs=network&&room?.chat||[],stick=log.scrollTop+log.clientHeight>=log.scrollHeight-30,safe=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 log.innerHTML=msgs.length?msgs.map(m=>'<p><i style="background:'+armyPalette[m.c]+'"></i><b>'+safe(m.who)+'</b> '+safe(m.text)+'</p>').join(''):'<p class="chat-empty">Diga oi para o pessoal…</p>';
 if(stick||!msgs.length)log.scrollTop=log.scrollHeight}
 el('lobby-palette').hidden=!network||started||watchOnly;
 if(network&&!started){
   el('lobby-options').innerHTML=armyNames.map((name,c)=>{
     const occupied=slots.includes(c)&&confirmed!==c;
     return '<button type="button" data-color="'+c+'" aria-pressed="'+(draft.draft===c)+'" '+(occupied||pending?'disabled':'')+'>'+swatch(c)+'<b>'+name+'</b>'+(occupied?'<small>em uso</small>':'')+'</button>';
   }).join('');
 }
 const waiting=network&&mine>=0&&!changed;
 el('confirm-colors').hidden=network&&waiting&&!watchOnly&&!started;
 el('confirm-colors').textContent=!network?'Iniciar partida':started?(mine>=0?'Entrar na partida':'Assistir à partida'):waiting?'Aguardando jogadores…':mine>=0?'Salvar minhas alterações':'Confirmar minha cor';
 el('confirm-colors').disabled=pending||network&&!started&&(waiting||draft.draft===null||mine<0&&full);
 if(watchOnly&&network&&!started){el('confirm-colors').textContent='Aguardando a partida começar…';el('confirm-colors').disabled=true}
 el('leave-lobby').textContent=!network?'Voltar':host?'Voltar ao menu':mine>=0&&!started?'Sair e liberar minha vaga':'Voltar';
 el('leave-lobby').disabled=pending;
 if(network){
   const panel=el('color-lobby');
   const available={table:true,profile:!watchOnly&&!started,invite:!el('room-pane').hidden,chat:!el('lobby-chat').hidden};
   for(const button of el('lobby-pages').children)button.hidden=!available[button.dataset.lobbyPage];
   if(!available[panel.dataset.page])selectLobbyPage('table');
   if(!started){
     for(let i=slots.length;i<room.maxPlayers;i++){
       const free=document.createElement('div');
       free.className='open-seat';
       free.textContent='Lugar '+(i+1)+' · Livre';
       el('lobby-roster').append(free);
     }
   }
 }
}
el('lobby-roster').onchange=e=>{
 const field=e.target.closest('select[data-slot]');if(!field||!colorSetup)return;
 const i=Number(field.dataset.slot),color=Number(field.value),chosen=colorSetup.colors;
 const other=chosen.indexOf(color);
 if(other>=0)chosen[other]=chosen[i];
 chosen[i]=color;paintColorLobby();el('lobby-roster').querySelector('[data-slot="'+i+'"]').focus();
};
el('lobby-options').onclick=e=>{
 const button=e.target.closest('[data-color]');if(!button||button.disabled||!colorSetup)return;
 colorSetup.draft=Number(button.dataset.color);lobbyError('');paintColorLobby();
 el('lobby-options').querySelector('[data-color="'+colorSetup.draft+'"]').focus();
};
async function pollColorLobby(){
 if(colorSetup?.choice!=='network'||pending||pollingColors)return;
 const draft=colorSetup,revision=lobbyRequest;
 pollingColors=true;
 try{
   const data=await api('lobby');
   if(colorSetup!==draft||pending||revision!==lobbyRequest)return;
   if(draft.connectionFailed){draft.connectionFailed=false;lobbyError('')}
   if(JSON.stringify(data)!==JSON.stringify(lobby)){lobby=data;paintColorLobby()}
   if(data.started&&(data.seat>=0||watchOnly))await confirmColors();
 }catch{if(colorSetup===draft){draft.connectionFailed=true;lobbyError('Aguardando conexão com o anfitrião…')}}
 finally{pollingColors=false}
}
async function confirmColors(){
 const draft=colorSetup;if(!draft||pending)return;
 if(draft.choice!=='network'){startMatch(draft.choice,null,draft.count,draft.colors,draft.airAttack,draft.wheelEnabled);return}
 const started=Boolean(lobby?.started);
 if(!started&&draft.draft===null)return;
 if(!token&&!started){
   token=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
   sessionStorage.setItem(roomTokenKey,token);
   localStorage.setItem(roomTokenKey,token);
 }
 pending=true;lobbyRequest++;lobbyError('');paintColorLobby();
 try{
   const data=await api('join',started?{}:{color:draft.draft,name:draft.playerNames[0],password:sessionStorage.getItem('atlasPass:'+roomCode)||''});
   if(data.seat>=0&&data.token)rememberSeat(data.token);
   if(data.state){pending=false;startMatch('network',data,data.players);return}
   const {state:unusedState,token:unusedToken,...room}=data;
   lobby=room;
 }catch(err){
   lobbyError(err.message);
   try{lobby=await api('lobby')}catch{}
 }finally{pending=false;paintColorLobby()}
}
async function hostAction(path,options={}){
 if(!lobby?.isHost||watchOnly||pending)return;
 pending=true;lobbyRequest++;lobbyError('');paintColorLobby();
 try{
   const data=await api(path,options);
   if(data.state){pending=false;startMatch('network',data,data.players);return}
   lobby=data;
 }catch(err){lobbyError(err.message)}
 finally{pending=false;paintColorLobby()}
}
el('host-wheel').onchange=e=>hostAction('wheel-rule',{enabled:e.target.value==='on'});
el('add-cpu').onclick=()=>hostAction('computers',{computers:lobby.computers+1});
el('remove-cpu').onclick=()=>hostAction('computers',{computers:lobby.computers-1});
el('lobby-difficulty').onchange=e=>hostAction('computers',{difficulty:e.target.value});
el('start-room').onclick=()=>hostAction('start');
el('next-host').onchange=e=>{el('transfer-host').disabled=pending||!e.target.value};
el('transfer-host').onclick=()=>hostAction('transfer-host',{memberId:el('next-host').value});
async function leaveColorLobby(){
 if(!colorSetup||pending)return;
 if(colorSetup.choice==='network'&&lobby?.seat>=0&&!lobby.isHost&&!lobby.started){
   pending=true;lobbyRequest++;paintColorLobby();
   try{
     lobby=await api('leave');
     forgetSeat();
   }
   catch(err){lobbyError(err.message);return}
   finally{pending=false;paintColorLobby()}
 }
 if(colorSetup.choice==='network'&&!mode){location.assign(location.pathname);return}
 closeColorLobby();paintSetup();el('start-game').focus();
}
el('chat-form').onsubmit=async e=>{e.preventDefault();const input=el('chat-input'),text=input.value.trim();if(!text)return;input.value='';try{lobby=await api('chat',{text});paintColorLobby()}catch(err){lobbyError(err.message)}};
document.querySelector('.reactions').onclick=async e=>{
 const button=e.target.closest('[data-reaction]');
 if(!button)return;
 try{const d=await api('match-chat',{text:button.dataset.reaction,to:el('match-to').value==='all'?null:Number(el('match-to').value)});paintMessages(d.messages)}
 catch(err){el('match-chat-error').textContent=err.message}
};
// Draw voting works online, where each player has their own seat.
function paintDraw(){
 const online=networkGame()&&state.winner===null&&state.round>1;
 const drawing=online&&Boolean(state.draw);
 const canPropose=online&&!drawing&&seat>=0&&state.order.includes(seat)&&!state.surrendered?.[seat]&&state.owner.includes(seat);
 el('propose-draw').hidden=!canPropose;
 el('draw-panel').hidden=!drawing;
 if(!drawing)return;
 const active=state.order.filter(q=>!state.surrendered?.[q]&&state.owner.includes(q));
 const voted=state.draw.votes||{};
 el('draw-text').textContent=playerLabel(state.draw.by)+' propôs empate. Aceitaram: '+active.filter(q=>voted[q]).length+' de '+active.length+'.';
 const mine=seat>=0&&active.includes(seat)&&!voted[seat];
 el('draw-accept').hidden=!mine;el('draw-refuse').hidden=!mine;
}
async function sendVote(m){
 if(!networkGame()||pending)return;
 pending=true;
 try{const d=await api('move',{m,a:null,b:null,count:1,rev:state.rev});state=d.state}
 catch(err){el('msg').textContent=err.message}
 finally{pending=false;render()}
}
el('propose-draw').onclick=()=>sendVote('empate');
el('draw-accept').onclick=()=>sendVote('aceitar_empate');
el('draw-refuse').onclick=()=>sendVote('recusar_empate');
el('surrender').onclick=()=>{
 if(!confirm('Desistir da partida? Seus territórios viram neutros, com 1 tropa cada, e você sai do turno.'))return;
 act('desistir',null,null,1);
};
el('copy-code').onclick=()=>copyInvite('copy-code',roomCode);
el('share-room').onclick=async()=>{
 const url=inviteLink(),text='Entra na minha sala de WAR 2'+(lobby?.name?' — '+lobby.name:'');
 if(navigator.share){
   try{await navigator.share({title:'WAR 2',text,url});return}
   catch(err){if(err.name==='AbortError')return}
 }
 window.open('https://wa.me/?text='+encodeURIComponent(text+' '+url),'_blank','noopener');
};
el('confirm-colors').onclick=confirmColors;el('leave-lobby').onclick=leaveColorLobby;
if(hosted&&roomCode){
 form.elements['play-mode'].value='network';
}
const boardOptions=el('board-mode').querySelector('.board-options');
for(const [id,option] of Object.entries(gameModes)){
 const label=document.createElement('label');
 label.innerHTML='<input type="radio" name="board-mode" value="'+id+'"><span><b>'+option.name+'</b><small>Até '+option.maxPlayers+' participantes</small></span>';
 label.querySelector('input').checked=id===gameMode;
 boardOptions.append(label);
}
const defaultBoardText=Object.fromEntries(['starting-share','mission-deal-rule','cartography-source'].map(id=>[id,el(id).textContent]));
function paintBoardSetup(){
 for(const input of boardOptions.querySelectorAll('input'))input.checked=input.value===gameMode;
 const box=regionalMap?'185 0 830 525':'0 0 1200 525';
 for(const id of ['map','overlay','cover-map'])el(id).setAttribute('viewBox',box);
 el('sheet').classList.toggle('regional-sheet',regionalMap);
 const continentalNames=Object.keys(continentBonuses);
 el('cover-map').innerHTML=blueOcean('cover')+outlines.map((d,i)=>'<path d="'+d+'" fill="'+armyPalette[continentalNames.indexOf(regions[i].continent)]+'" stroke="#192035" stroke-width="1.5"/>').join('')
  +(regionalMap?routes:'<g fill="none" stroke="#f1c16e" stroke-width="3" stroke-dasharray="7 8"><path d="M245 155Q410 27 571 102T876 249"/></g>'
  +[[245,155],[571,102],[876,249]].map(([x,y])=>'<g transform="translate('+x+' '+y+')"><circle r="13" fill="#214849" stroke="#edce89" stroke-width="2"/><circle r="5" fill="#f4cd7e"/></g>').join(''));
 for(const input of form.querySelectorAll('input[name="size"]')){
  input.disabled=Number(input.value)>maxLocalPlayers;
  input.closest('label').hidden=input.disabled;
 }
 if(Number(form.elements.size.value)>maxLocalPlayers)form.elements.size.value=String(maxLocalPlayers);
 el('solo-note').textContent='Treine sozinho contra 2 a '+(maxLocalPlayers-1)+' computadores.';
 el('cover-territories').textContent=regions.length;
 el('cover-regions').textContent=continentalNames.length;
 el('cover-capacity').textContent='3–'+currentGameMode.maxPlayers;
 el('map').setAttribute('aria-label',currentGameMode.name+' · territórios clicáveis');
 el('regional-objectives').hidden=!regionalMap;
 for(const [id,value] of Object.entries(defaultBoardText))el(id).textContent=value;
  el('preview-title').textContent=currentGameMode.name;
 if(regionalMap){
  el('starting-share').textContent='Com três participantes, cada exército começa com 12 territórios. Com quatro, cada um começa com 9.';
  el('mission-deal-rule').textContent='O baralho tem 8 cartas de conquista ou fortificação e 4 de eliminação. Cada exército em jogo fornece uma carta de eliminação com a sua cor. Com três participantes, entram 11 cartas no sorteio. O alvo é sempre outra cor. Se o seu alvo desistir ou outra cor o eliminar, a meta passa a ser controlar 21 territórios.';
  const objectives=el('regional-objectives');
  objectives.querySelector('summary').textContent=gameMode==='brasil'?'Os 12 objetivos do Brasil':'Os 12 objetivos da Europa';
  if(gameMode==='brasil')el('cartography-source').textContent='Territórios baseados na malha de Regiões Geográficas Intermediárias de 2024 do IBGE. Países vizinhos desenhados com dados do Natural Earth.';
 }
}
function selectBoard(value){
 const next=normalizeGameMode(value);
 if(next===gameMode||mode||roomCode||pending||colorSetup)return false;
 gameMode=next;
 regionalMap=next!=='mundo';
 selectedMap=boardMaps[next];
 ({regions,links,passages,outlines,continentBorders,eurasiaBoundary}=selectedMap);
 selectBrowserEngine();
 currentGameMode=gameModes[next];
 maxLocalPlayers=Math.min(5,currentGameMode.maxPlayers);
 labelOffsets=getLabelOffsets();
 continentCaptions=getContinentCaptions();
 background=getBackground();
 routes=getRoutes();
 state=initial();
 selectedContinent=null;
 setupError('');
 paintBoardSetup();
 magnify(1);
 paintSetup();
 render();
 return true;
}
paintBoardSetup();
magnify(1);openSetup(Boolean(roomCode));render();
setInterval(()=>{if(!checkLocalTimeout())paintClock()},150);
if(hosted){
 setInterval(sync,650);setInterval(pollColorLobby,900);
}

// Password gate: asked before the colour choice; accepted passwords are kept for this tab.
el('gate-enter').onclick=async()=>{
 const password=el('gate-password').value.trim();
 if(!password){el('gate-error').textContent='Digite a senha da sala.';return}
 try{
   lobby=await api('unlock',{password});
   sessionStorage.setItem('atlasPass:'+roomCode,password);
   el('color-lobby').classList.remove('locked');
   paintColorLobby();
 }catch(err){el('gate-error').textContent=err.message}
};
el('gate-password').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();el('gate-enter').click()}});
