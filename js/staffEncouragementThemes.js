export const ENCOURAGEMENT_THEMES = {
  rocket:{accent:'#88c8ff',colors:['#07213f','#15375c','#28487a'],glow:'#35588766'},
  sunrise:{accent:'#ffdc96',colors:['#291a3b','#683651','#9b4d43'],glow:'#ffbe6733'},
  flame:{accent:'#ffc499',colors:['#21143d','#49316f','#6f3560'],glow:'#ffab7d22'},
  trophy:{accent:'#ffe494',colors:['#082f38','#0e5754','#1f6854'],glow:'#ffdb7022'},
  target:{accent:'#9ff4df',colors:['#09283e','#145c72','#237b84'],glow:'#57e8cb22'},
  mountain:{accent:'#ded8ff',colors:['#142546','#364c7a','#59638b'],glow:'#b6a0ff22'},
};

// Ảnh nền tạo động lực (anh Tường duyệt 18/12/2026): chinh phục đỉnh núi, về đích, đội nhóm ăn mừng, chiến thắng.
export const ENCOURAGEMENT_BACKGROUNDS={
  'summit-victory':{author:'Nilina',url:'https://www.pexels.com/photo/silhouette-photography-of-person-standing-on-rock-584179/'},
  'summit-sunrise':{author:'Tolga Aslantürk',url:'https://www.pexels.com/photo/woman-on-mountain-top-at-sunrise-14560330/'},
  'peak-triumph':{author:'Jordi Costa Tomé',url:'https://www.pexels.com/photo/hiker-celebrates-on-mountain-with-majestic-peak-32377230/'},
  'finish-line':{author:'RUN 4 FFWPU',url:'https://www.pexels.com/photo/a-man-winning-the-marathon-2600456/'},
  'team-triumph':{author:'Andrea Piacquadio',url:'https://www.pexels.com/photo/excited-multiracial-colleagues-enjoying-triumph-together-in-front-of-laptop-in-office-3931634/'},
  'sales-high-five':{author:'Yan Krukau',url:'https://www.pexels.com/photo/people-giving-high-five-8866739/'},
  'office-celebrate':{author:'Yan Krukau',url:'https://www.pexels.com/photo/people-celebrating-at-the-office-7793999/'},
  'sunset-victory':{author:'Scott Webb',url:'https://www.pexels.com/photo/silhouette-of-person-raising-hands-136415/'},
};
export function nextEncouragementBackground(history={},random=Math.random){
  const pool=Object.keys(ENCOURAGEMENT_BACKGROUNDS);
  let remaining=Array.isArray(history?.remaining)?[...new Set(history.remaining.filter(id=>pool.includes(id)))]:[];
  if(!remaining.length)remaining=[...pool];let candidates=remaining.filter(id=>id!==history?.last);
  if(!candidates.length){remaining=[...pool];candidates=remaining.filter(id=>id!==history?.last);}
  const id=candidates[Math.min(candidates.length-1,Math.max(0,Math.floor(random()*candidates.length)))];
  return {id,src:'/encouragement/'+id+'.webp',...ENCOURAGEMENT_BACKGROUNDS[id],history:{last:id,remaining:remaining.filter(value=>value!==id)}};
}

// A shuffled bag avoids the previous illustration and uses each eligible theme before cycling.
export function nextEncouragementTheme(kind,history={},random=Math.random) {
  const pool=Object.keys(ENCOURAGEMENT_THEMES).filter(id=>id!=='trophy'||kind==='positive');
  let remaining=Array.isArray(history?.remaining)?[...new Set(history.remaining.filter(id=>pool.includes(id)))]:[];
  if(!remaining.length)remaining=[...pool];
  let candidates=remaining.filter(id=>id!==history?.last);
  if(!candidates.length){remaining=[...pool];candidates=remaining.filter(id=>id!==history?.last);}
  const index=Math.min(candidates.length-1,Math.max(0,Math.floor(random()*candidates.length))),id=candidates[index];
  return {id,theme:ENCOURAGEMENT_THEMES[id],history:{last:id,remaining:remaining.filter(value=>value!==id)}};
}
