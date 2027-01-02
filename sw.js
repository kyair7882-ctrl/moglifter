/* moglifter service worker: shows workout-day messages. It does not cache or change any page. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data?e.data.text():''}}
 e.waitUntil(self.registration.showNotification(String(d.title||'moglifter').slice(0,80),{body:String(d.body||'').slice(0,200),tag:String(d.tag||'moglifter'),icon:'icon-192.png',badge:'icon-192.png',data:{url:d.url||'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();let u=new URL('./',self.registration.scope).href;
 try{const x=new URL((e.notification.data&&e.notification.data.url)||'./',self.registration.scope);if(x.origin===self.location.origin&&x.href.startsWith(self.registration.scope))u=x.href}catch(err){}
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if('focus' in c){if('navigate' in c)c.navigate(u).catch(()=>{});return c.focus()}}return self.clients.openWindow(u)}))});
