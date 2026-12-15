// Cache only a public connection-help page. Reports, sessions, APIs and application code remain network-only.
const CACHE='ibb5-offline-v1',OFFLINE='/offline.html';
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.add(new Request(OFFLINE,{cache:'reload'}))).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('ibb5-offline-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||request.mode!=='navigate'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 event.respondWith(fetch(request).catch(async()=>await caches.match(OFFLINE)||new Response('IBB5: Chưa có kết nối mạng.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})));
});
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let data={};try{data=event.data?.json()||{};}catch{}
  if(data.kind==='brief'){
   await self.registration.showNotification(typeof data.title==='string'?data.title.slice(0,80):'IBB5 · Bản tin sáng',{body:typeof data.body==='string'?data.body.slice(0,220):'Bản tin sáng đã sẵn sàng. Bấm để xem.',icon:'/icons/ibb5-192.png',tag:'ibb5-morning-brief',renotify:true,data:{brief:true},timestamp:Date.now()});
   return;
  }
  const badge=Number.isInteger(data.badge)?Math.max(0,Math.min(data.badge,99999)):0;
  // iPhone chỉ báo (rung/hiện băng rôn) khi có thông báo mới; thay thế cùng tag có thể diễn ra im lặng.
  try{(await self.registration.getNotifications({tag:'ibb5-phone-summary'})).forEach(n=>n.close());}catch{}
  await self.registration.showNotification(typeof data.title==='string'?data.title.slice(0,80):'IBB5 · Thông báo mới',{body:typeof data.body==='string'?data.body.slice(0,220):'Mở IBB5 để xem thông báo mới.',icon:'/icons/ibb5-192.png',tag:'ibb5-phone-summary',renotify:true,data:{inbox:true},timestamp:Date.now()});
  try{if(badge>0)await self.navigator.setAppBadge?.(badge);else await self.navigator.clearAppBadge?.();}catch{}
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});windows.forEach(client=>client.postMessage({type:'IBB5_PUSH_RECEIVED',kind:data.kind==='test'?'test':'summary'}));
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true}),client=windows.find(client=>new URL(client.url).origin===self.location.origin);
  const brief=event.notification.data?.brief===true;
  if(client){await client.focus();client.postMessage({type:brief?'IBB5_OPEN_MORNING_BRIEF':'IBB5_OPEN_NOTIFICATIONS'});}else await self.clients.openWindow(brief?'/?brief=1':'/?inbox=1');
 })());
});
self.addEventListener('message',event=>{
 const {type,count}=event.data||{};if(type!=='IBB5_SYNC_BADGE'||!Number.isInteger(count)||count<0||count>99999||!event.source?.url||new URL(event.source.url).origin!==self.location.origin)return;
 event.waitUntil((async()=>{try{if(count)await self.navigator.setAppBadge?.(count);else{await self.navigator.clearAppBadge?.();const notifications=await self.registration.getNotifications({tag:'ibb5-phone-summary'});notifications.forEach(notification=>notification.close());}}catch{}})());
});
