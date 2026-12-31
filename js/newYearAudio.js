const NY_BPM=104,NY_BEAT=60/NY_BPM,NY_LOOP=64*NY_BEAT;
// Nhạc nền Auld Lang Syne (giai điệu thuộc phạm vi công cộng, tự phối), lặp liền mạch.
export class NyAudio{
 constructor(url){this.muted=false;this.raw=fetch(url).then(r=>r.arrayBuffer());this.raw.catch(()=>{})}
 unlock(){if(this.c)return;const X=window.AudioContext||window.webkitAudioContext;this.c=new X;this.c.resume();this.ready=this.raw.then(b=>this.c.decodeAudioData(b));this.ready.catch(()=>{});this.g=this.c.createGain();const lm=this.c.createDynamicsCompressor();lm.threshold.value=-6;lm.ratio.value=8;this.g.connect(lm).connect(this.c.destination);this.vis=()=>document.hidden?this.c.suspend():this.c.resume();document.addEventListener('visibilitychange',this.vis)}
 async play(){const b=await this.ready;if(!this.c||this.c.state==='closed')return;const s=this.c.createBufferSource(),g=this.c.createGain();s.buffer=b;s.loop=true;s.loopStart=1;s.loopEnd=1+NY_LOOP;g.gain.value=.95;s.connect(g).connect(this.g);s.start();this.src=s;this.playing=true}
 mute(m){this.muted=m;if(this.g)this.g.gain.setTargetAtTime(m?0:1,this.c.currentTime,.05)}
 stop(){if(!this.c)return;document.removeEventListener('visibilitychange',this.vis);this.g.gain.setTargetAtTime(0,this.c.currentTime,.12);setTimeout(()=>this.c.close(),600)}}
