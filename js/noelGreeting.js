import './noelGreeting.css';

// Thiệp Noel thay màn hình động viên, chỉ trong các ngày này (giờ Việt Nam).
export const NOEL_DAYS=['2026-12-24','2026-12-25'];
export const isNoelDay=day=>NOEL_DAYS.includes(day);
let shown=false;
export function showNoelGreeting(day,name,fallback=()=>{}){
 if(!isNoelDay(day)||shown||document.querySelector('.noel-greeting'))return false;
 const dialog=document.createElement('dialog');dialog.className='noel-greeting';dialog.setAttribute('aria-label','Thiệp chúc mừng Giáng sinh phòng IBB5');
 dialog.innerHTML='<div class="noel-card"><video autoplay muted loop playsinline preload="auto" src="/noel/ibb5-noel-2026.mp4"></video><div class="noel-wish"><span>Chúc <b></b> &amp; gia đình một mùa Giáng sinh an lành, ấm áp</span></div></div><button type="button" class="noel-close" aria-label="Đóng thiệp Noel" autofocus>×</button><p>Bấm dấu X để vào dashboard.</p>';
 const video=dialog.querySelector('video'),wish=dialog.querySelector('.noel-wish'),line=wish.firstElementChild;video.muted=true;line.querySelector('b').textContent=name||'anh em IBB5';
 document.body.append(dialog);try{dialog.showModal();}catch{dialog.remove();return false;}
 shown=true;
 // Tên dài thì thu chữ cho vừa một dòng.
 const fit=Math.min(1,wish.clientWidth*.94/line.offsetWidth);if(fit>0&&fit<1)line.style.fontSize=(2.9*fit)+'cqw';
 // Dòng chúc hiện dần ở giây 2,1 theo nhịp video.
 const sync=()=>{if(!dialog.open)return;const p=Math.max(0,Math.min(1,video.currentTime-2.1));wish.style.opacity=1-(1-p)**3;requestAnimationFrame(sync);};sync();
 // Không tải được video thì trả lại màn hình động viên như cũ.
 video.addEventListener('error',()=>{if(!dialog.open)return;dialog.close();fallback();},{once:true});
 // iPhone ở chế độ tiết kiệm pin chặn tự phát: hiện nút phát.
 video.play().catch(()=>{if(dialog.open&&!video.error)video.controls=true;});
 dialog.querySelector('.noel-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{video.pause();dialog.remove();},{once:true});
 return true;
}
