export const WIDTH = 9;
export const HEIGHT = 4;
export const STYLES = {metal:'工业平台',sand:'沙地遗迹',metro:'叙拉古地铁',wild:'荒野营地',ice:'冰原',tower:'教堂钟楼'};
export const STYLE_SCENES={sand:'act3autochess_m01',metro:'act2autochess_m01',wild:'act2autochess_m03',ice:'act3autochess_m09',tower:'act3autochess_m10'};
export const DEFAULT_STYLE='metal';
export const SURFACES = {
  concrete: '混凝土地砖', concreteStripe: '警戒黄线', concreteArrow: '导向箭头',
  concreteRed: '红色标线', concreteRailL: '侧边护轨', hatch: '格栅',
  lift: '升降台', ringHatch: '圆形舱盖', slats: '金属百叶', steel: '钢板',
  plateS: '装甲平台', plateM: '拼接平台',
};
export const GROUND = {road: '地面部署格', floor: '通路 · 禁止部署', high: '高台 · 远程部署', wall: '障碍 · 禁止通行'};
export const EFFECTS = {
  none: ['无效果', '', '#757d80'], infection: ['活性源石', '晶', '#de8164'],
  mire: ['沼泽', '沼', '#abb969'], deepsea: ['深水区', '水', '#55b6df'],
  smog: ['烟雾', '雾', '#bca5de'], speedup: ['加速地板', '速', '#ffca62'],
  duelGrass: ['隐匿草地', '隐', '#56c8a2'],
};
export const position = i => [12 - Math.floor(i / WIDTH), 2 + i % WIDTH];
export const indexAt = (r,c) => r >= 9 && r <= 12 && c >= 2 && c <= 10 ? (12-r)*WIDTH+c-2 : -1;
export const adjacent = (a,b) => Math.abs(a%WIDTH - b%WIDTH) + Math.abs(Math.floor(a/WIDTH) - Math.floor(b/WIDTH)) === 1;
export function exampleMap() {
  const cells = Array.from({length: WIDTH*HEIGHT}, (_, i) => ({
    art: i % WIDTH === 4 ? 'concreteStripe' : 'concrete', rot: 0, ground: 'road', effect: 'none',
  }));
  for (const i of [2, 6, 20, 24]) Object.assign(cells[i], {ground:'high', art:'plateS'});
  for (const i of [0,8,18,26]) Object.assign(cells[i],{ground:'wall',art:'hatch'});
  for (const i of [1,7,19,25]) Object.assign(cells[i],{art:'concreteRailL',rot:i%2});
  for (const i of [3,5,21,23]) cells[i].art='plateM';
  for (const i of [9,17]) cells[i].art='concreteArrow';
  for (const [i,e] of [[10,'infection'],[12,'mire'],[14,'smog'],[16,'speedup'],[28,'deepsea'],[32,'duelGrass']]) cells[i].effect=e;
  return {v:1,style:'sand',name:'交错防线',cells,routes:[[17,16,15,14,13,22,21,12,11,10,9]]};
}
export function validateMap(m) {
  if (!m || m.v !== 1 || typeof m.name !== 'string' || !m.name.trim() || m.name.trim().length > 32) throw Error('地图名称需要 1 至 32 个字符');
  if (!Array.isArray(m.cells) || m.cells.length !== WIDTH*HEIGHT) throw Error('一般战场需要 9 × 4 格');
  const cells = m.cells.map((c,i) => {
    if (!c || !Object.hasOwn(SURFACES,c.art) || !Object.hasOwn(GROUND,c.ground) || !Object.hasOwn(EFFECTS,c.effect) || !Number.isInteger(c.rot) || c.rot<0 || c.rot>3) throw Error('第 '+(i+1)+' 格含有未知地块');
    if (c.ground === 'wall' && c.effect !== 'none') throw Error('障碍格无法触发地板效果');
    return {art:c.art, rot:c.rot, ground:c.ground, effect:c.effect};
  });
  if (!Array.isArray(m.routes) || !m.routes.length || m.routes.length>4) throw Error('请设定 1 至 4 条敌人路线');
  const starts=new Set(), ends=new Set();
  const routes=m.routes.map((route,n) => {
    if (!Array.isArray(route) || route.length<2 || route.length>72) throw Error('路线 '+(n+1)+' 需要出生点、蓝门，且最多 72 格');
    for (const [j,i] of route.entries()) {
      if (!Number.isInteger(i) || !cells[i] || !['floor','road'].includes(cells[i].ground)) throw Error('路线 '+(n+1)+' 经过高台、障碍或战场外');
      if (j && !adjacent(route[j-1],i)) throw Error('路线 '+(n+1)+' 需要逐格相连');
    }
    starts.add(route[0]); ends.add(route.at(-1));
    return [...route];
  });
  if ([...starts].some(i=>ends.has(i))) throw Error('出生点和蓝门不能在同一格');
  if (!cells.some((c,i)=>!starts.has(i)&&!ends.has(i)&&['high','road'].includes(c.ground))) throw Error('请保留至少一个可部署格');
  const style=m.style===undefined?DEFAULT_STYLE:m.style;
  if(typeof style!=='string'||!Object.hasOwn(STYLES,style))throw Error('未知的战场风格');
  return {v:1,style,name:m.name.trim(),cells,routes};
}


const specials = {infection:'tile_infection',mire:'tile_mire',deepsea:'tile_deepsea',smog:'tile_smog',speedup:'tile_speedup',duelGrass:'tile_duel_grassland'};
const visualGlyph = {infection:'i',mire:'m',deepsea:'d',smog:'g',speedup:'r',duelGrass:'w'};
const grounds = {road:['tile_road','r'],floor:['tile_floor','f'],high:['tile_wall','h'],wall:['tile_forbidden','#']};

export function buildWorkshopStage(map,base,stageId) {
  const stage=structuredClone(base);
  Object.assign(stage,{id:stageId,name:map.name,weight:50,active:true,workshop:map});
  const players=(stage.regions || []).map((region,index)=>({region,index})).filter(x=>x.region.role==='player');
  const offsets=players.length ? players.map(({region,index})=>({dr:region.rect[0]-7,dc:region.rect[2],deploy:stage.deployTiles.regions[index]})) : [{dr:0,dc:0}];
  const outside=pos=>!pos || offsets.every(({dr,dc})=>indexAt(pos[0]-dr,pos[1]-dc)<0);
  stage.devices=(stage.devices || []).filter(d=>outside(d.pos));
  stage.mapChars=(stage.mapChars || []).filter(d=>outside(d.pos));
  if(players.length){
    for(const {deploy} of offsets)for(const key of ['melee','rangedOnly','changedByDevices'])deploy[key]=(deploy[key] || []).filter(outside);
  }else{
    for(const key of ['groundPaths','groundPathsWithDevices','deployTiles'])delete stage[key];
  }
  const starts=new Set(map.routes.map(r=>r[0])), ends=new Set(map.routes.map(r=>r.at(-1)));
  const rows=stage.rows.map(row=>[...row]);
  for (const [i,cell] of map.cells.entries()) {
    const [r,c]=position(i), gate=starts.has(i)?'S':ends.has(i)?'E':null;
    const high=cell.ground==='high', wall=cell.ground==='wall', pass=!(high||wall);
    const glyph=String.fromCharCode(0xe000+i);
    stage.tiles[glyph]={
      tileKey:gate==='S'?'tile_start':gate==='E'?'tile_end':specials[cell.effect]||grounds[cell.ground][0],
      height:pass?'LOW':'HIGH', buildable:gate||wall||cell.ground==='floor'?'NONE':high?'RANGED':'ALL',
      passable:pass?'ALL':'FLY_ONLY',groundPassable:pass,flyPassable:true,
      terrain:cell.effect==='none'?null:cell.effect==='duelGrass'?'concealment':cell.effect,special:null,bb:{},
      workshopGlyph:gate || (high||wall?grounds[cell.ground][1]:visualGlyph[cell.effect]||grounds[cell.ground][1]),
    };
    for(const {dr,dc,deploy} of offsets){
      const pos=[r+dr,c+dc];
      rows[pos[0]][pos[1]]=glyph;
      if(deploy && !gate && (high || cell.ground==='road'))deploy[high?'rangedOnly':'melee'].push(pos);
    }
  }
  stage.rows=rows.map(row=>row.join(''));
  return stage;
}
