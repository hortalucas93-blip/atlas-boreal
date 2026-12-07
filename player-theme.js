// Apply personal palettes to the original stylesheet declarations. Keep team colors in game state.
(()=>{
 const key='atlas-player-theme';
 const themes=['azul','verde','claro','observatorio','grafite','pergaminho'];
 const declarations=[];

 function recolor(hex,theme){
   let value=hex.slice(1);
   if(value.length<5)value=[...value].map(c=>c+c).join('');
   const [r,g,b]=[0,2,4].map(i=>parseInt(value.slice(i,i+2),16)/255);
   const high=Math.max(r,g,b),low=Math.min(r,g,b),range=high-low;
   let light=(high+low)/2;
   let hue=range?((high===r?(g-b)/range:high===g?(b-r)/range+2:(r-g)/range+4)*60+360)%360:0;
   let sat=range?range/(1-Math.abs(2*light-1)):0;
   if(theme==='grafite'){
     hue=0;sat=0;
     light=light>.48?Math.min(.98,.55+light*.43):light*.78;
   }else if(theme==='pergaminho'){
     const gold=hue>=25&&hue<=65&&sat>.35;
     hue=gold?219:light>.45?34:42;
     sat=gold ? .58 : light>.45 ? .24 : .35;
     light=gold ? Math.max(.21,.94-light) : light<.30 ? .84-light*.58 : .94-light*.87;
   }else if(theme==='observatorio'){
     if(light>.83){hue=275;sat=.25}
     else if(hue>=165&&hue<=265||sat<.18){hue=270+light*16;sat=.32;light=.04+light*.95}
     else if(hue>=25&&hue<=65){hue=39;sat=.65;light=Math.min(.89,light+.05)}
   }else if(theme==='verde'){
     if(hue>=193&&hue<=255){hue=169;sat=Math.min(sat,.39);light=Math.min(.91,light*1.13+.012)}
     else if(hue>=32&&hue<=60){hue=22;sat=Math.min(sat,.69);light=Math.min(.95,light+.02)}
     else sat*=.73;
   }else{
     // Sample print inks and paper tones from the original atlas design.
     const ramp=['#faf7eb','#f3efdf','#dddcca','#bbc4ad','#819687','#526d60','#314d40','#1a352c'];
     const ink=ramp[Math.min(ramp.length-1,Math.floor(light*ramp.length))];
     return ink+value.slice(6);
   }
   function channel(n){
     const k=(n+hue/30)%12;
     const fraction=light-sat*Math.min(light,1-light)*Math.max(-1,Math.min(k-3,9-k,1));
     return Math.round(255*fraction).toString(16).padStart(2,'0');
   }
   return '#'+channel(0)+channel(8)+channel(4)+value.slice(6);
 }
 function collect(rules){
   for(const rule of rules){
     if(rule.cssRules)collect(rule.cssRules);
     if(!rule.style||rule.selectorText?.includes('data-player-theme'))continue;
     for(const prop of Array.from(rule.style)){
       const original=rule.style.getPropertyValue(prop);
       if(/#[\da-f]{3}|rgba?\(/i.test(original))declarations.push({style:rule.style,prop,original,priority:rule.style.getPropertyPriority(prop)});
     }
   }
 }
 for(const sheet of document.styleSheets){
   if(sheet.href&&new URL(sheet.href).origin!==location.origin)continue;
   try{collect(sheet.cssRules)}catch{/* Fonts and other external styles may restrict access. */}
 }
 function palette(value,theme){
   return value.replace(/url\([^)]*\)|rgba?\(([^)]+)\)|#[\da-f]{3,8}\b/gi,(match,channels)=>{
     if(match.startsWith('url'))return match;
     if(!channels)return recolor(match,theme);
     const parts=channels.split(',').map(Number);
     if(parts.length<3||parts.some(x=>!Number.isFinite(x)))return match;
     const hex=parts.slice(0,3).map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
     return recolor('#'+hex+(parts.length===4?Math.round(parts[3]*255).toString(16).padStart(2,'0'):''),theme);
   });
 }
 const controls=document.querySelectorAll('[data-theme-picker]');
 function apply(theme){
   if(!themes.includes(theme))theme='azul';
   document.documentElement.dataset.playerTheme=theme;
   for(const d of declarations)d.style.setProperty(d.prop,theme==='azul'?d.original:palette(d.original,theme),d.priority);
   for(const control of controls)control.value=theme;
 }
 let saved='azul';
 try{saved=localStorage.getItem(key)||saved}catch{}
 if(saved==='azul')document.documentElement.dataset.playerTheme='azul';
 else apply(saved);
 for(const control of controls)control.onchange=()=>{
   apply(control.value);
   try{localStorage.setItem(key,control.value)}catch{}
 };
})();
