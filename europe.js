// Each row records the name, group, and connections by stable territory index.
const europeMap = (() => {
  const {centers,outlines,context,landLinks}=typeof module==="undefined"?europeGeometry:require("./europe-geometry");
  const groups = ['Ilhas Britânicas','Península Ibérica','Europa Nórdica','Europa Ocidental','Europa Central','Europa Oriental'];
  const [isles,iberia,north,west,central,east]=groups;
  const missionDeck=[
    ...[[west,central],[east,north],[east,iberia],[east,isles],[central,north],[west,north]]
      .map(pair=>({type:'continents',pair})),
    ...[[isles,iberia],[iberia,west],[isles,north]]
      .map(pair=>({type:'continents',pair,extra:true})),
    {type:'territories',count:21},
    {type:'fortify',count:16},
    {type:'eliminate',replacementCount:21}
  ];
  const bonuses = Object.fromEntries(groups.map((name,i)=>[name,[1,2,3,4,5,6][i]]));
  const rows = [
    ["Reiquiavique",2,""],
    ["Edimburgo",0,"3"],
    ["Dublin",0,""],
    ["Londres",0,""],
    ["Oslo",2,"5"],
    ["Estocolmo",2,"6"],
    ["Helsinque",2,"26"],
    ["Copenhague",2,"18"],
    ["Porto",1,"9 10"],
    ["Lisboa",1,"10 11"],
    ["Barcelona",1,"11 14"],
    ["Madri",1,""],
    ["Benelux",3,"13 19"],
    ["Paris",3,"14 15 19"],
    ["Lyon",3,"15 16"],
    ["Berna",3,"16 19"],
    ["Milão",3,"17 19 21 24"],
    ["Roma",3,""],
    ["Berlim",4,"19 20 30 31"],
    ["Essen",4,"20 21"],
    ["Praga",4,"21 22 31"],
    ["Viena",4,"22 24"],
    ["Budapeste",4,"23 24 35"],
    ["Bucareste",4,"24 25 35"],
    ["Belgrado",4,"25"],
    ["Sófia",4,""],
    ["São Petersburgo",5,"27 28 32 33"],
    ["Kazan",5,"33"],
    ["Tallinn",5,"29"],
    ["Riga",5,"32 34"],
    ["Varsóvia",5,"31 32 34"],
    ["Cracóvia",5,"35"],
    ["Minsk",5,"33 34 35"],
    ["Moscou",5,"35"],
    ["Vilnius",5,""],
    ["Kiev",5,""]
  ];
  const regions=rows.map(([name,group],i)=>({name,continent:groups[group],center:centers[i]}));
  const seaLinks=[[0,4],[0,8],[1,4],[1,2],[2,3],[2,10],[3,13],[4,7],[5,7],[6,28],[11,17],[11,24]];
  const links=rows.flatMap((row,i)=>row[2]?row[2].split(' ').map(id=>[i,Number(id)]):[]).concat(seaLinks);
  const sharedBorders=new Set(landLinks);
  const passages=links.filter(([a,b])=>!sharedBorders.has([Math.min(a,b),Math.max(a,b)].join(":")));
  const continentBorders=Object.fromEntries(groups.map(name=>[name,regions.map((r,i)=>r.continent===name?outlines[i]:'').join('')]));
  return {regions,links,passages,outlines,context,continentBorders,eurasiaBoundary:'',bonuses,missionDeck};
})();
if(typeof module!=='undefined')module.exports=europeMap;
