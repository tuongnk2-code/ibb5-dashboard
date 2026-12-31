import './newYearGreeting.css';
import { NyAudio } from './newYearAudio.js';

// Thiệp năm mới riêng từng nhân sự, chỉ hiện ngày 01/01/2027 (giờ Việt Nam).
export const NEW_YEAR_DAYS=['2027-01-01'];
const NEW_YEAR_PHOTOS=['bachnd7','chuonghm','datbth','dathx4','doanlt4','hannvn','hoantb6','hoantt','lanmh2','manlm3','namnh170','nhannt137','oanhlth3','trinp'];
export const newYearPhoto=acc=>{const id=String(acc||'').trim().toLowerCase().replace(/^dng\./,'');return NEW_YEAR_PHOTOS.includes(id)?id:'team';};
const COLORS=['255,130,40','255,205,110','255,240,205','90,160,255','70,215,170','255,95,110'];
const rnd=(a,b)=>a+Math.random()*(b-a);
let shown=false;
export function showNewYearGreeting(day,acc,name,{src=id=>`/newyear/${id}.${id==='music'?'aac':'webp'}`,force=false}={}){
 if(!force&&(!NEW_YEAR_DAYS.includes(day)||shown)||document.querySelector('.ny-greeting'))return false;
 const id=newYearPhoto(acc),dialog=document.createElement('dialog');dialog.className='ny-greeting'+(id==='team'?' is-team':'');dialog.setAttribute('aria-label','Thiệp chúc mừng năm mới 2027 phòng IBB5');
 dialog.innerHTML='<canvas class="ny-sky"></canvas><div class="ny-sign" role="img" aria-label="FPT Đà Nẵng - IBB5"></div><div class="ny-stage"><div class="ny-frame"><div class="ny-photo"><img alt=""></div></div><div class="ny-text"><svg viewBox="0 0 480 175" role="img" aria-label="2027"><text x="8" y="156">2</text><text x="126" y="156">0</text><text x="244" y="156">2</text><text class="ny-old" x="362" y="156">6</text><text class="ny-new" x="362" y="156">7</text></svg><p class="ny-title">Chúc mừng năm mới</p><p class="ny-name"></p><p class="ny-wish">Chúc bạn và gia đình một năm 2027 bình&nbsp;an, nhiều sức&nbsp;khỏe và bứt&nbsp;phá mọi mục&nbsp;tiêu!</p></div></div><canvas class="ny-spark"></canvas><button type="button" class="ny-close ny-mute" aria-label="Tắt nhạc" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path class="w" d="M16.5 8.5a5 5 0 010 7M19 6a8.500 8.500 0 010 12"/><path class="o" d="M17 9l5 6M22 9l-5 6"/></svg></button><button type="button" class="ny-close ny-x" aria-label="Đóng thiệp năm mới" autofocus>×</button>';
 const $=s=>dialog.querySelector(s),img=$('img'),frame=$('.ny-frame'),svg=$('.ny-text svg'),nameEl=$('.ny-name');
 nameEl.textContent=String(name||'Anh em IBB5').replace(/^DNG\./i,'');img.alt=id==='team'?'Tập thể phòng IBB5':'Ảnh '+nameEl.textContent;
 img.onerror=()=>{img.onerror=null;dialog.classList.add('is-team');img.src=src('team');};img.src=src(id);
 $('.ny-sign').style.backgroundImage=`url(${src('sign')})`;document.body.append(dialog);try{dialog.showModal();}catch{dialog.remove();return false;}
 shown=true;
 const sky=$('.ny-sky'),front=$('.ny-spark'),sg=sky.getContext('2d'),fg=front.getContext('2d');let W=0,H=0;
 const size=()=>{W=dialog.clientWidth;H=dialog.clientHeight;const d=Math.min(devicePixelRatio||1,1.5);for(const c of[sky,front]){c.width=W*d;c.height=H*d;c.getContext('2d').setTransform(d,0,0,d,0,0);}
  nameEl.style.fontSize='';const k=nameEl.clientWidth/nameEl.scrollWidth;if(k<1)nameEl.style.fontSize=parseFloat(getComputedStyle(nameEl).fontSize)*k*.98+'px';};size();addEventListener('resize',size);
 const au=new NyAudio(src('music'));const stars=Array.from({length:90},()=>[Math.random(),Math.random()*.8,rnd(.5,1.5),rnd(0,6.3)]);
 let rockets=[],sparks=[],glitter=[],t=0,next=.3,last=performance.now(),raf;
 const burst=(x,y,r)=>{const a=COLORS[Math.random()*COLORS.length|0],b=COLORS[Math.random()*3|0],n=Math.round(60+r*.35);for(let i=0;i<n;i++){const q=rnd(0,6.283),v=r*Math.sqrt(rnd(.1,1))*1.9;sparks.push({x,y,vx:Math.cos(q)*v,vy:Math.sin(q)*v,l:0,m:rnd(1.1,2),c:Math.random()<.6?a:b});}};
 const spray=(x,y,n,v)=>{for(let i=0;i<n;i++){const q=rnd(0,6.283),s=v*Math.random()**1.6;glitter.push({x,y,vx:Math.cos(q)*s,vy:Math.sin(q)*s-v*.15,l:0,m:rnd(.25,.75)});}};
 // Vệt sáng vẽ theo vận tốc nên không để lại bóng mờ trên nền.
 const paint=(g,list,dt,drag,grav,tail,w)=>{const f=Math.exp(-drag*dt);for(const p of list){p.l+=dt;p.vx*=f;p.vy=p.vy*f+grav*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;const a=Math.max(0,1-p.l/p.m);g.strokeStyle=`rgba(${p.c||'255,205,110'},${a})`;g.lineWidth=w;g.beginPath();g.moveTo(p.x-p.vx*tail,p.y-p.vy*tail);g.lineTo(p.x,p.y);g.stroke();if(p.c&&a>.1){g.fillStyle=`rgba(255,250,230,${a})`;g.fillRect(p.x-1.2,p.y-1.2,2.4,2.4);}}return list.filter(p=>p.l<p.m);};
 let flipped=false;
 const tick=now=>{if(!dialog.open)return;const dt=Math.min(.05,(now-last)/1000);last=now;t+=dt;
  sg.clearRect(0,0,W,H);fg.clearRect(0,0,W,H);sg.lineCap=fg.lineCap='round';
  for(const[x,y,r,p]of stars){sg.fillStyle=`rgba(255,255,255,${.35+.35*Math.sin(t*1.6+p)})`;sg.fillRect(x*W,y*H,r,r);}
  sg.globalCompositeOperation=fg.globalCompositeOperation='lighter';
  if((next-=dt)<0){next=rnd(.55,1.15);const y=rnd(.1,.48)*H;rockets.push({x:rnd(.05,.95)*W,y:H,to:y,v:(H-y)/.75});}
  rockets=rockets.filter(k=>{k.y-=k.v*dt;const q=sg.createLinearGradient(0,k.y,0,k.y+70);q.addColorStop(0,'rgba(255,220,150,.45)');q.addColorStop(1,'rgba(255,220,150,0)');sg.strokeStyle=q;sg.lineWidth=1.6;sg.beginPath();sg.moveTo(k.x,k.y+70);sg.lineTo(k.x,k.y);sg.stroke();if(k.y>k.to)return true;burst(k.x,k.to,rnd(.16,.3)*Math.min(W,H));return false;});
  sparks=paint(sg,sparks,dt,1.7,60,.09,1.8);
  const b=svg.getBoundingClientRect(),u=b.width/480;
  // Tia lửa bám nét chữ lúc viết số, rồi bùng lên khi 6 đổi thành 7.
  for(let i=0;i<4;i++){const s=t-(i<3?i*.2:.6);if(s>0&&s<1.4||i===3&&t>2.8&&t<4)spray(b.left+(18+i*118+rnd(0,85))*u,b.top+rnd(25,155)*u,3,150*u+40);}
  if(!flipped&&t>2.7){flipped=true;const x=b.left+415*u,y=b.top+92*u;spray(x,y,260,520*u+80);burst(x,y,190*u);for(const k of[.12,.5,.88])burst(W*k,H*rnd(.12,.3),.3*Math.min(W,H));}
  if(t>4&&Math.random()<dt*9)spray(b.left+rnd(10,470)*u,b.top+rnd(25,155)*u,5,90*u+30);
  // Hai đốm pháo bông chạy quanh khung ảnh.
  if(t>1.1){const w=frame.offsetWidth,h=frame.offsetHeight,m=new DOMMatrix(getComputedStyle(frame).transform),cx=frame.offsetLeft+w/2,cy=frame.offsetTop+h/2,P=2*(w+h);for(const o of[0,.5]){let d=((t*.13+o)%1)*P,x,y;if(d<w){x=d;y=0;}else if((d-=w)<h){x=w;y=d;}else if((d-=h)<w){x=w-d;y=h;}else{x=0;y=h-(d-w);}const q=m.transformPoint(new DOMPoint(x-w/2,y-h/2)),X=cx+q.x,Y=cy+q.y,g=fg.createRadialGradient(X,Y,0,X,Y,20);g.addColorStop(0,'rgba(255,250,225,1)');g.addColorStop(.25,'rgba(255,190,80,.7)');g.addColorStop(1,'rgba(255,120,30,0)');fg.fillStyle=g;fg.fillRect(X-20,Y-20,40,40);spray(X,Y,3,130);}}
  glitter=paint(fg,glitter,dt,2.6,190,.05,1.5);
  sg.globalCompositeOperation=fg.globalCompositeOperation='source-over';raf=requestAnimationFrame(tick);};
 // Nhạc bật mặc định khi mở thiệp. Trình duyệt (nhất là iPhone) chặn tiếng nếu chưa chạm màn hình → tự bật ở lần chạm/cuộn/gõ phím đầu tiên.
 // iPhone để chế độ im lặng vẫn phát (audioSession 'playback', iOS 17+).
 let first=false;try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
 try{au.unlock();au.play().catch(()=>{});const st=()=>dialog.classList.toggle('silent',au.c.state!=='running');au.c.onstatechange=st;st();}catch{}
 const WAKE=['pointerdown','pointerup','touchstart','touchend','click','keydown'];
 const wake=e=>{if(!dialog.classList.contains('silent'))return;first=!!e.target.closest?.('.ny-mute');if(au.muted)au.mute(false);au.c?.resume().catch(()=>{});};
 for(const t of WAKE)document.addEventListener(t,wake,{capture:true,passive:true});
 last=performance.now();raf=requestAnimationFrame(tick);
 $('.ny-mute').onclick=e=>{if(first){first=false;return}const m=!au.muted,b=e.currentTarget;au.mute(m);b.setAttribute('aria-pressed',m);b.setAttribute('aria-label',m?'Bật nhạc':'Tắt nhạc');};
 $('.ny-x').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{cancelAnimationFrame(raf);for(const t of WAKE)document.removeEventListener(t,wake,true);au.stop();removeEventListener('resize',size);dialog.remove();},{once:true});
 return true;
}
