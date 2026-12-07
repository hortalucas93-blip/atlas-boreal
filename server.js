const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID,randomInt}=require('node:crypto');
const localConfig=path.join(__dirname,'.env.local');
if(fs.existsSync(localConfig))process.loadEnvFile(localConfig);
const worldEngine=require('./engine');
const {gameModes,normalizeGameMode,setGameModeParam}=require('./game-modes');
const engines={
  mundo:worldEngine,
  europa:worldEngine.createEngine(require('./europe'),gameModes.europa.maxPlayers),
  brasil:worldEngine.createEngine(require('./brazil'),gameModes.brasil.maxPlayers)
};
const engineFor=room=>engines[room.map];
const afkMs=Number(process.env.ATLAS_AFK_MS||45000),botMs=Number(process.env.ATLAS_BOT_MS||900);
function syncMeta(room){const s=room.state;if(!s)return;s.bots=room.seats.map(x=>Boolean(x?.bot));s.rematch=room.seats.map(x=>Boolean(x?.rematch||x?.bot))}
// Quem some da sala tem o assento assumido por um computador até voltar.
function botStep(room){
  const {computerMove,move,expireTurn}=engineFor(room);
  const {state,seats}=room;if(!state||state.winner!==null)return;
  const p=state.turn,mine=seats[p];if(!mine)return;
  if(!mine.bot&&Date.now()-(mine.seen||0)>afkMs){mine.bot=true;state.log=(state.playerNames?.[p]||'Jogador '+(p+1))+' desconectou. O computador assumiu a vez.';state.rev++;syncMeta(room)}
  if(!mine.bot)return;
  for(let n=0;n<(botMs<50?60:1);n++){
    if(Date.now()<(room.botAt||0)||state.winner!==null||state.turn!==p&&n>0&&!seats[state.turn]?.bot)break;
    const q=state.turn;if(!seats[q]?.bot)break;
    room.botAt=Date.now()+botMs;
    const key=state.round+'/'+q;if(room.botTurn!==key){room.botTurn=key;room.botAttacks=0}
    try{const [action,...args]=computerMove(state,room.botAttacks);moveWithAdmin(room,move,q,action,...args);settleAdmin(room);if(action==='terra'||action==='ar')room.botAttacks++;state.rev++}
    catch{state.turnEndsAt=0;expireTurn(state);state.rev++}
  }
}
// Cada poder expira no fim da vez de quem o ativou.
function settleAdmin(room){
  const {state,seats}=room;if(!state)return;
  seats.forEach((s,i)=>{
    if(!s)return;
    for(const [match,seen] of [['perfectMatch','perfectSeen'],['defenseMatch','defenseSeen']]){
      if(s[match]!==state)continue;
      if(state.turn===i)s[seen]=true;
      else if(s[seen]){s[match]=null;s[seen]=false}
    }
  });
}
function moveWithAdmin(room,move,seat,action,a,b,count){
  const {state,seats}=room;
  const defender=seats[state.owner[b]];
  move(state,seat,action,a,b,count,seats[seat].perfectMatch===state,defender?.defenseMatch===state);
}
const minPlayers=3;
const rooms=new Map();
const roomLifetime=24*60*60*1000;
setInterval(()=>{
  for(const [code,room] of rooms){
    if(Date.now()-room.lastSeen>roomLifetime)rooms.delete(code);
    else if(room.state){botStep(room);engineFor(room).expireTurn(room.state);settleAdmin(room);syncMeta(room)}
  }
},200).unref();
function visibleMessages(room,seat){return (room.messages||[]).filter(m=>m.to==null||m.from===seat||m.to===seat)}
function lobbyInfo(room,seat){
  const {state,seats}=room;
  const hostSeat=seats.findIndex(s=>s.id===room.hostId);
  return {map:room.map,hostSeat,memberIds:seats.map(s=>s.id??null),isHost:seat>=0&&seat===hostSeat,
    wheelEnabled:room.wheelEnabled===true,airAttack:room.airAttack!==false,needsPassword:Boolean(room.password),privateChat:room.privateChat!==false,players:seats.length,joined:seats.length,minPlayers:room.duos?4:minPlayers,maxPlayers:room.duos?4:gameModes[room.map].maxPlayers,king:room.king,duos:room.duos,seat,slots:seats.map(s=>s?.color??null),names:seats.map(s=>s?.name||null),computers:seats.filter(s=>s.cpu).length,cpu:seats.map(s=>Boolean(s?.cpu)),difficulty:room.difficulty||'medio',started:Boolean(state),name:room.name||'',welcome:room.welcome||'',chatEnabled:room.chatEnabled!==false,turnSeconds:(room.turnMs??120000)/1000,chat:room.chat||[]};
}
const server=http.createServer(async(req,res)=>{function json(code,o){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(o))}
try{if(req.method==='GET'){
  const url=new URL(req.url,'http://localhost'),pathname=url.pathname;
  const room=pathname==='/'&&rooms.get(url.searchParams.get('sala'));
  if(room&&normalizeGameMode(url.searchParams.get('mapa'))!==room.map){
    setGameModeParam(url,room.map);res.writeHead(302,{Location:'/'+url.search,'Cache-Control':'no-store'});return res.end();
  }
  const file={'/':'index.html','/game-modes.js':'game-modes.js','/europe.js':'europe.js','/europe-geometry.js':'europe-geometry.js','/brazil.js':'brazil.js','/brazil-geometry.js':'brazil-geometry.js','/engine.js':'engine.js','/game.js':'game.js','/world.js':'world.js','/menu.css':'menu.css','/theme.css':'theme.css','/player-theme.js':'player-theme.js'}[pathname];
  if(typeof file!=='string')return json(404,{});
  res.writeHead(200,{'Content-Type':file.endsWith('js')?'text/javascript':file.endsWith('css')?'text/css':'text/html; charset=utf-8','Cache-Control':'no-cache'});
  return res.end(fs.readFileSync(path.join(__dirname,file)));
}
if(req.method!=='POST'||req.headers['content-type']!=='application/json')return json(400,{error:'Pedido inválido.'});let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2048)return json(413,{error:'Pedido muito grande.'})}
const d=JSON.parse(raw);
if(req.url==='/create'){
  if(d.computers)return json(400,{error:'Adicione os computadores no lobby da sala.'});
  if(rooms.size>=500)return json(503,{error:'Limite de salas atingido. Tente mais tarde.'});
  let code;
  do{code=String(randomInt(10000,100000))}while(rooms.has(code));
  const jokers=[0,2,3,5].includes(d.jokers)?d.jokers:3;
  const password=typeof d.password==='string'?d.password.trim().slice(0,12):'';
  const token=randomUUID().replaceAll('-','');
  const hostId=randomUUID();
  const seats=[{id:hostId,token,color:0,seen:Date.now()}];
  rooms.set(code,{map:normalizeGameMode(d.map),hostId,jokers,king:d.king===true,duos:d.duos===true,wheelEnabled:d.wheelEnabled===true,airAttack:d.airAttack!==false,difficulty:'medio',password,privateChat:d.privateChat!==false,state:null,seats,lastSeen:Date.now(),welcome:typeof d.welcome==='string'?d.welcome.trim().slice(0,100):'',chatEnabled:d.chatEnabled!==false,name:typeof d.name==='string'?d.name.trim().slice(0,40):'',turnMs:([0,60,120,180].includes(d.turnSeconds)?d.turnSeconds:120)*1000,chat:[]});
  return json(201,{code,token});
}
const room=rooms.get(d.room);
if(!room)return json(404,{error:'Sala não encontrada. Confira o código do convite.'});
const maxPlayers=room.duos?4:gameModes[room.map].maxPlayers;
const {initial,move,visibleState,armyNames,expireTurn,turnLength}=engineFor(room);
const {seats}=room;
let {state}=room;
room.lastSeen=Date.now();
if(state){expireTurn(state);settleAdmin(room)}
let seat=seats.findIndex(s=>s&&s.token&&s.token===d.token);
if(seat>=0){seats[seat].seen=Date.now();if(seats[seat].bot&&state){seats[seat].bot=false;state.rev++;state.log=(state.playerNames?.[seat]||'Jogador '+(seat+1))+' voltou e reassumiu o comando.'}}
syncMeta(room);
if(req.url==='/lobby')return json(200,lobbyInfo(room,seat));
if(req.url==='/unlock'){
  if(seat<0&&room.password&&d.password!==room.password)return json(403,{error:'Senha incorreta.'});
  return json(200,lobbyInfo(room,seat));
}
if(req.url==='/chat'){
  if(room.chatEnabled===false)return json(403,{error:'O chat desta sala está desativado.'});
  if(seat<0)return json(403,{error:'Entre na sala para conversar.'});
  if(seats[seat].muted)return json(403,{error:'Chat indisponível.'});
  const text=typeof d.text==='string'?d.text.trim().slice(0,200):'';
  if(text){room.chat.push({who:seats[seat].name||'Jogador '+(seat+1),c:seats[seat].color,text});room.chat=room.chat.slice(-50)}
  return json(200,lobbyInfo(room,seat));
}
if(req.url==='/leave'){
  if(state)return json(409,{error:'A partida já começou.'});
  if(seats[seat]?.id===room.hostId)return json(409,{error:'Passe o comando antes de liberar sua vaga.'});
  if(seat>=0)seats.splice(seat,1);
  return json(200,lobbyInfo(room,-1));
}
if(req.url==='/wheel-rule'||req.url==='/computers'||req.url==='/start'||req.url==='/transfer-host'){
  if(seats[seat]?.id!==room.hostId)return json(403,{error:'Apenas o anfitrião pode fazer isso.'});
  if(state)return json(409,{error:'A partida já começou.'});
  if(req.url==='/wheel-rule'){
    if(typeof d.enabled!=='boolean')return json(400,{error:'Regra inválida.'});
    room.wheelEnabled=d.enabled;
    return json(200,lobbyInfo(room,seat));
  }
  if(req.url==='/transfer-host'){
    const next=seats.find(s=>!s.cpu&&s.id===d.memberId);
    if(!next||next===seats[seat])return json(409,{error:'Escolha outra pessoa que ainda esteja na sala.'});
    room.hostId=next.id;
    return json(200,lobbyInfo(room,seat));
  }
  if(req.url==='/computers'){
    const current=seats.filter(s=>s.cpu).length;
    const count=d.computers??current;
    if(!Number.isInteger(count)||count<0||seats.length-current+count>maxPlayers)
      return json(409,{error:'A sala comporta até '+maxPlayers+' participantes.'});
    if(d.difficulty!==undefined&&!['facil','medio','dificil'].includes(d.difficulty))
      return json(400,{error:'Dificuldade inválida.'});
    if(d.difficulty!==undefined)room.difficulty=d.difficulty;
    for(let i=current;i<count;i++)seats.push({cpu:true,bot:true,name:'Computador '+(i+1)});
    for(let i=current;i>count;i--)seats.splice(seats.findLastIndex(s=>s.cpu),1);
    return json(200,lobbyInfo(room,seat));
  }
  if(room.duos&&seats.length!==4)return json(409,{error:'Duplas exigem quatro participantes.'});
  if(seats.length<minPlayers)return json(409,{error:'São necessários ao menos três participantes.'});
  const free=armyNames.map((_,c)=>c).filter(c=>!seats.some(s=>s.color===c));
  for(const s of seats)if(s.cpu)s.color=free.splice(randomInt(free.length),1)[0];
  state=room.state=initial(seats.length,seats.map(s=>s.color),{jokers:room.jokers,king:room.king,duos:room.duos,wheelEnabled:room.wheelEnabled,airAttack:room.airAttack,difficulty:room.difficulty});
  state.turnMs=room.turnMs;state.turnEndsAt=Date.now()+turnLength(state);
  state.playerNames=seats.map((s,i)=>s.name||'Jogador '+(i+1));
  seats.forEach(s=>{s.seen=Date.now()});
  syncMeta(room);
  return json(200,{...lobbyInfo(room,seat),state:visibleState(state,seat),serverNow:Date.now()});
}
if(req.url==='/join'){
  if(state){
    if(seat<0&&d.color!==undefined)return json(409,{error:'A partida já começou. Você pode assistir.'});
  }else{
    if(seat<0&&seats.length>=maxPlayers)return json(409,{error:'A sala está cheia.'});
    if(seat<0&&room.password&&d.password!==room.password)return json(403,{error:'Senha incorreta.'});
    if(!Number.isInteger(d.color)||d.color<0||d.color>=armyNames.length)return json(400,{error:'Escolha uma cor disponível.'});
    if(seats.some((s,i)=>i!==seat&&s?.color===d.color))return json(409,{error:'Outra pessoa já escolheu essa cor. Escolha uma das cores livres.'});
    if(seat<0){
      seat=seats.length;
      const key=typeof d.token==='string'&&/^[a-f0-9]{32}$/i.test(d.token)?d.token:randomUUID();
      seats[seat]={id:randomUUID(),token:key,color:d.color,seen:Date.now()};
    }else seats[seat].color=d.color;
    if(typeof d.name==='string')seats[seat].name=d.name.trim().slice(0,32);
  }
  return json(200,{...lobbyInfo(room,seat),token:seats[seat]?.token||'',state:state?visibleState(state,seat):null,serverNow:Date.now()});
}
if(!state)return json(409,{error:'Aguardando o anfitrião iniciar a partida.'});
if(req.url==='/match-chat'){
  if(seat<0||room.chatEnabled===false||seats[seat].muted)return json(403,{error:'Chat indisponível.'});
  const text=typeof d.text==='string'?d.text.trim().slice(0,200):'';
  if(!text)return json(400,{error:'Escreva uma mensagem.'});
  const to=Number.isInteger(d.to)?d.to:null;
  if(to!==null&&room.privateChat===false)return json(403,{error:'As mensagens privadas estão desativadas nesta sala.'});
  if(to!==null&&(to===seat||to<0||to>=seats.length||!seats[to]))return json(400,{error:'Escolha um jogador da partida.'});
  const messages=room.messages??=[];
  messages.push({id:(messages.at(-1)?.id||0)+1,from:seat,to,who:state.playerNames[seat],text});
  if(messages.length>80)messages.shift();
  return json(200,{messages:visibleMessages(room,seat)});
}
if(req.url==='/rematch'){
  if(seat<0)return json(403,{error:'Só quem jogou pode pedir revanche.'});
  if(state.winner===null)return json(409,{error:'A partida ainda não terminou.'});
  seats[seat].rematch=true;state.rev++;
  if(seats.every(s=>s.rematch||s.bot)){
    room.matchId=(room.matchId||0)+1;
    state=room.state=initial(seats.length,seats.map(s=>s.color),{jokers:room.jokers??3,king:room.king,duos:room.duos,wheelEnabled:room.wheelEnabled,airAttack:room.airAttack,difficulty:room.difficulty,matchId:room.matchId});
    state.turnMs=room.turnMs??120000;state.turnEndsAt=Date.now()+turnLength(state);
    state.playerNames=seats.map((s,i)=>s.name||'Jogador '+(i+1));
    seats.forEach(s=>{delete s.rematch;s.bot=Boolean(s.cpu||s.kicked);s.seen=Date.now()});room.messages=[];
  }
  syncMeta(room);
  return json(200,{state:visibleState(state,seat),joined:seats.length,messages:[],serverNow:Date.now()});
}
if(req.url==='/admin'){
  if(seat<0||state.winner!==null)return json(403,{error:'Entre em uma partida em andamento.'});
  const secret=process.env.ATLAS_ADMIN_PASSWORD;
  if(!secret)return json(503,{error:'Configure ATLAS_ADMIN_PASSWORD no servidor.'});
  const player=seats[seat],now=Date.now();
  const crypto=require('node:crypto');
  const digest=value=>crypto.createHash('sha256').update(value).digest();
  const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&crypto.timingSafeEqual(digest(a),digest(b));
  const byPassword=typeof d.adminToken!=='string';
  if(byPassword){
    if(now<(player.adminRetry||0))return json(429,{error:'Aguarde alguns segundos antes de tentar novamente.'});
    if(!same(d.password,secret)){player.adminRetry=now+5000;return json(403,{error:'Senha incorreta.'});}
    player.adminToken=player.adminToken||crypto.randomUUID().replaceAll('-','');
  }else if(!player.adminToken||!same(d.adminToken,player.adminToken)){
    return json(401,{error:'Acesso administrativo expirado. Digite a senha novamente.'});
  }
  settleAdmin(room);
  if(d.power==='on'||d.power==='off'){player.perfectMatch=d.power==='on'?state:null;player.perfectSeen=false;settleAdmin(room)}
  else if(d.power==='defense-on'||d.power==='defense-off'){
    player.defenseMatch=d.power==='defense-on'?state:null;
    player.defenseSeen=false;
    settleAdmin(room);
  }else if(d.power==='time'){
    if(state.turn!==seat||!state.turnMs)return json(409,{error:'Use no seu turno, com relógio ativo.'});
    state.turnEndsAt+=60000;
  }else if(/^(kick|mute|unmute):\d+$/.test(String(d.power))){
    const [cmd,arg]=d.power.split(':'),target=Number(arg),victim=seats[target];
    if(!victim||target===seat)return json(409,{error:'Escolha outro jogador.'});
    if(cmd==='kick'){
      if(state.surrendered?.[target]||!state.owner.includes(target))return json(409,{error:'Esse jogador já está fora da partida.'});
      move(state,target,'expulsar');
      victim.kicked=true;victim.bot=true;victim.token=null;victim.perfectMatch=null;victim.defenseMatch=null;state.rev++;
    }else{
      if(victim.cpu)return json(409,{error:'Computadores não usam o chat.'});
      victim.muted=cmd==='mute';
    }
  }else if(d.power==='replace-card'){
    const {target,from,to}=d;
    const hand=Number.isInteger(target)?state.hands[target]:null;
    const slot=hand?.indexOf(from)??-1;
    const pool=state.deck.includes(to)?state.deck:state.discard;
    const replacement=pool.indexOf(to);
    if(slot<0||replacement<0)return json(409,{error:'As cartas mudaram. Abra o painel novamente e confira as opções.'});
    hand[slot]=to;
    pool[replacement]=from;
    state.rev++;
  }else if(d.power!=='status')return json(400,{error:'Comando inválido.'});
  const nameOf=i=>state.playerNames?.[i]||seats[i].name||'Jogador '+(i+1);
  const actions=[['on','Ativar ataque garantido'],['off','Desativar ataque garantido'],player.defenseMatch===state?['defense-off','Desativar defesa forte']:['defense-on','Ativar defesa forte'],['time','Adicionar 1 minuto ao meu turno']];
  seats.forEach((s,i)=>{
    if(i===seat||!s)return;
    if(!s.cpu)actions.push([(s.muted?'unmute:':'mute:')+i,(s.muted?'Liberar chat de ':'Bloquear chat de ')+nameOf(i)]);
    if(!state.surrendered?.[i]&&state.owner.includes(i))actions.push(['kick:'+i,'Tirar da partida: '+nameOf(i)]);
  });
  const cardName=id=>engineFor(room).territories[id]?.name||'Coringa';
  const cardOption=id=>({id,name:cardName(id)});
  const cardHands=state.hands.flatMap((hand,i)=>hand.length?[{id:i,name:nameOf(i),cards:hand.map(cardOption)}]:[]);
  const candidates=[...state.deck,...state.discard].sort((a,b)=>a-b).map(cardOption);
  const done=d.power==='replace-card'?'Carta substituída. ':String(d.power).startsWith('kick:')?'Jogador removido. ':String(d.power).startsWith('mute:')?'Chat bloqueado. ':String(d.power).startsWith('unmute:')?'Chat liberado. ':'';
  return json(200,{message:(d.power==='time'?'Tempo adicionado. ':'')+done+(player.perfectMatch===state?'Ataque garantido ativo.':'Ataque garantido desativado.')+(player.defenseMatch===state?' Defesa forte ativa.':' Defesa forte desativada.'),
    actions,cardHands,candidates,
    ...(byPassword?{adminToken:player.adminToken}:{})});
}
if(req.url==='/move'){
  if(seats.length!==state.order.length||seat<0||d.rev!==state.rev)return json(409,{error:'Aguarde a atualização da sala.'});
  moveWithAdmin(room,move,seat,d.m,d.a,d.b,d.count);state.rev++;settleAdmin(room);
}else if(req.url!=='/state')return json(404,{});
json(200,{state:visibleState(state,seat),joined:seats.length,messages:seat>=0&&room.chatEnabled!==false?visibleMessages(room,seat):[],serverNow:Date.now()});
}catch(e){json(400,{error:e.message})}});
const port=Number(process.env.ATLAS_PORT||3037);server.listen(port,process.env.ATLAS_BIND||'0.0.0.0',()=>{console.log('WAR 2: http://127.0.0.1:'+port);for(const [name,interfaces] of Object.entries(os.networkInterfaces()))for(const nic of interfaces||[])if(nic.family==='IPv4'&&!nic.internal)console.log(name+'   http://'+nic.address+':'+port);console.log('Mantenha esta janela aberta durante a partida.')});
