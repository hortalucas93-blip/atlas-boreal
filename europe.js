// Each row records the name, and group by stable territory index.
const europeMap = (() => {
  const {centers,outlines,context,landLinks}=typeof module==="undefined"?europeGeometry:require("./europe-geometry");
  const groups = ['Ilhas Britânicas','Península Ibérica','Europa Nórdica','Europa Ocidental','Europa Central','Europa Oriental'];
  const [isles,iberia,north,west,central,east]=groups;
  const missionDeck=[
    ...[[west,central],[east,north],[east,iberia],[central,north]]
      .map(pair=>({type:'continents',pair})),
    ...[[isles,iberia],[iberia,west]]
      .map(pair=>({type:'continents',pair,extra:true})),
    {type:'territories',count:21},
    {type:'fortify',count:16},
    ...[0,1,2,3].map(target=>({type:'eliminate',target,replacementCount:21}))
  ];
  const bonuses = Object.fromEntries(groups.map((name,i)=>[name,[1,2,3,4,5,6][i]]));
  const rows = [
    ["Reiquiavique",2],
    ["Edimburgo",0],
    ["Dublin",0],
    ["Londres",0],
    ["Oslo",2],
    ["Estocolmo",2],
    ["Helsinque",2],
    ["Copenhague",2],
    ["Porto",1],
    ["Lisboa",1],
    ["Barcelona",1],
    ["Madri",1],
    ["Benelux",3],
    ["Paris",3],
    ["Lyon",3],
    ["Berna",3],
    ["Milão",3],
    ["Roma",3],
    ["Berlim",4],
    ["Essen",4],
    ["Praga",4],
    ["Viena",4],
    ["Budapeste",4],
    ["Bucareste",4],
    ["Belgrado",4],
    ["Sófia",4],
    ["São Petersburgo",5],
    ["Kazan",5],
    ["Tallinn",5],
    ["Riga",5],
    ["Varsóvia",5],
    ["Cracóvia",5],
    ["Minsk",5],
    ["Moscou",5],
    ["Vilnius",5],
    ["Kiev",5]
  ];
  const regions=rows.map(([name,group],i)=>({name,continent:groups[group],center:centers[i]}));
  const seaLinks=[[0,4],[0,8],[1,4],[1,2],[2,3],[2,10],[3,13],[4,7],[5,7],[6,28],[11,17],[11,24]];
  const sharedBorders=new Set(landLinks);
  const passages=seaLinks.filter(([a,b])=>!sharedBorders.has([Math.min(a,b),Math.max(a,b)].join(':')));
  const links=landLinks.map(pair=>pair.split(':').map(Number)).concat(passages);
  const continentBorders=Object.fromEntries(groups.map(name=>[name,regions.map((r,i)=>r.continent===name?outlines[i]:'').join('')]));
  return {regions,links,passages,outlines,context,continentBorders,eurasiaBoundary:'',bonuses,missionDeck};
})();
if(typeof module!=='undefined')module.exports=europeMap;
