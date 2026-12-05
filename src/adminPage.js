'use strict';
/** Self-contained team dashboard. All data is rendered with textContent, never innerHTML. */
function adminPage(nonce) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Team dashboard | Swalpa Chaos</title>
<style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f4f2fb;color:#16133F}
header{background:#16133F;color:#fff;padding:14px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}header b{font-size:18px}header span{color:#FFB81C;font-size:12px;letter-spacing:.12em}
main{max-width:1200px;margin:0 auto;padding:20px}.card{background:#fff;border:1px solid #e1def0;border-radius:14px;padding:18px;margin-bottom:18px}
input,select,button{font:inherit;padding:9px 12px;border-radius:10px;border:1.5px solid #cfcbe6;background:#fff;color:inherit}button{cursor:pointer;background:#16133F;color:#fff;border-color:#16133F;font-weight:600}button.o{background:#fff;color:#16133F}button:disabled{opacity:.6}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.counts{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px}.pill{padding:6px 12px;border-radius:99px;background:#efedf8;font-size:13px;font-weight:600;cursor:pointer;border:1.5px solid transparent}.pill.on{border-color:#16133F;background:#fff}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px 8px;border-top:1px solid #efedf8;vertical-align:top;font-size:14px}th{font-size:12px;color:#5d5a82;text-transform:uppercase;letter-spacing:.06em;border-top:0}.w{overflow-x:auto}
.mono{font-family:Consolas,Menlo,monospace}.muted{color:#5d5a82;font-size:13px}.bad{color:#b00b3e;font-weight:600}.ok{color:#0b7d78;font-weight:600}.err{color:#b00b3e;min-height:1.4em}
details summary{cursor:pointer;color:#5d5a82;font-size:13px}.notes{white-space:pre-wrap;margin:6px 0 0;font-size:13px}
</style></head><body>
<header><div><span>SWALPA CHAOS</span><br><b>Team dashboard</b></div><div class="row" id="bar" hidden><button class="o" id="exp">Export CSV</button><button class="o" id="out">Sign out</button></div></header>
<main>
<section class="card" id="login" style="max-width:460px;margin-left:auto;margin-right:auto"><h2 style="margin-top:0">Team sign-in</h2><p class="muted">Only the team email and password open this dashboard. You stay signed in for this browser tab for up to 8 hours.</p><form id="lf" style="display:grid;gap:10px"><input id="em" type="email" autocomplete="username" placeholder="Team email" required><input id="pw" type="password" autocomplete="current-password" placeholder="Password" required><button type="submit" id="lbtn">Sign in</button></form><div class="err" id="lerr" role="alert"></div></section>
<div id="app" hidden>
<section class="card"><div class="counts" id="counts"></div><div class="row"><input id="q" type="search" placeholder="Search name, email, phone, ID" style="min-width:260px"><button class="o" id="refresh">Refresh</button></div></section>
<section class="card"><div class="w"><table><thead><tr><th>Registration</th><th>Customer</th><th>Details</th><th>Amount</th><th>Emails</th><th>Status</th></tr></thead><tbody id="rows"></tbody></table></div><p class="muted" id="empty" hidden>No registrations yet.</p></section>
<section class="card"><h3 style="margin-top:0">Other submissions</h3><p class="muted">Waitlist, contact, partner, incident, and event-update forms. Email is queued until delivery succeeds.</p><div class="w"><table><thead><tr><th>Type and date</th><th>Contact</th><th>Details</th><th>Email state</th><th></th></tr></thead><tbody id="frows"></tbody></table></div><p class="muted" id="fempty" hidden>No other submissions yet.</p></section>
<section class="card"><h3 style="margin-top:0">Email delivery problems</h3><p class="muted" id="mailnote"></p><div class="w"><table><thead><tr><th>Registration</th><th>Type</th><th>To</th><th>State</th><th>Last error</th><th></th></tr></thead><tbody id="mrows"></tbody></table></div></section>
</div></main>
<div id="viewer" hidden style="position:fixed;inset:0;background:rgba(22,19,63,.88);display:none;align-items:center;justify-content:center;padding:20px;z-index:9"><div style="max-width:min(900px,96vw);max-height:94vh;display:flex;flex-direction:column;gap:10px"><div class="row" style="justify-content:space-between;color:#fff"><b id="vt"></b><button class="o" id="vx">Close</button></div><img id="vi" alt="ID photo" style="max-width:100%;max-height:80vh;object-fit:contain;background:#fff;border-radius:10px"></div></div>
<script nonce="${nonce}">
(function(){
var T=sessionStorage.getItem('sc_admin_session')||'',F='',Q='',timer=null,STAT=[];
var $=function(i){return document.getElementById(i)};
function el(t,a,k){var e=document.createElement(t);if(a)for(var x in a){if(x==='text')e.textContent=a[x];else if(x==='class')e.className=a[x];else e.setAttribute(x,a[x])}(k||[]).forEach(function(c){e.appendChild(typeof c==='string'?document.createTextNode(c):c)});return e}
function api(p,o){o=o||{};o.headers=Object.assign({'Authorization':'Bearer '+T},o.headers||{});return fetch(p,o).then(function(r){if(r.status===401||r.status===429||r.status===503||r.status===404||r.status===500){return r.json().then(function(j){if(r.status===401)signedOut();throw new Error(j.error||'Not allowed')})}return r})}
function signedOut(){sessionStorage.removeItem('sc_admin_session');T='';clearInterval(timer);show(false)}
function fmt(ms){return new Date(ms).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true})}
function show(on){$('login').hidden=on;$('app').hidden=!on;$('bar').hidden=!on}
function mailTxt(m){function s(k){return m[k]?m[k]:'none'}return 'Team: '+s('internal')+' / Customer: '+s('customer')}
function load(){
  var u='/api/admin/registrations?status='+encodeURIComponent(F)+'&q='+encodeURIComponent(Q);
  return api(u).then(function(r){return r.json()}).then(function(d){
    STAT=d.statuses;var c=$('counts');c.textContent='';
    var all=el('span',{class:'pill'+(F===''?' on':''),text:'All'});all.onclick=function(){F='';load()};c.appendChild(all);
    d.statuses.forEach(function(s){var p=el('span',{class:'pill'+(F===s.key?' on':''),text:s.label+': '+d.counts[s.key]});p.onclick=function(){F=s.key;load()};c.appendChild(p)});
    var tb=$('rows');tb.textContent='';$('empty').hidden=d.registrations.length>0;
    d.registrations.forEach(function(r){
      var sel=el('select',{'aria-label':'Status for '+r.name});d.statuses.forEach(function(s){var o=el('option',{value:s.key,text:s.label});if(s.key===r.status)o.selected=true;sel.appendChild(o)});
      sel.onchange=function(){sel.disabled=true;api('/api/admin/registrations/'+encodeURIComponent(r.id)+'/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:sel.value})}).then(function(){return load()}).catch(function(e){alert(e.message);load()})};
      var idBox=el('div',{class:'row',style:'margin-top:8px'});
      if(r.idFront||r.idBack){
        idBox.appendChild(el('span',{class:'muted',text:r.idLabel+':'}));
        [['front',r.idFront],['back',r.idBack]].forEach(function(x){if(!x[1])return;var vb=el('button',{class:'o',type:'button',text:'View '+x[0]});vb.onclick=function(){viewId(r,x[0])};idBox.appendChild(vb)});
        var db=el('button',{class:'o',type:'button',text:'Delete ID photos'});db.onclick=function(){if(confirm('Permanently delete the ID photos for '+r.name+'? This cannot be undone.'))api('/api/admin/registrations/'+encodeURIComponent(r.id)+'/id/delete',{method:'POST'}).then(function(){return load()}).catch(function(e){alert(e.message)})};idBox.appendChild(db);
      }else{idBox.appendChild(el('span',{class:'muted',text:r.idPurged?'ID photos were deleted.':(r.idLabel?'No ID photo on file.':'No ID collected.')}))}
      var det=el('details',{},[el('summary',{text:'More'}),el('div',{class:'notes',text:'Food: '+r.food+'\\nVisiting or local: '+r.residency+'\\nCountry: '+(r.country||'-')+'\\nHeard via: '+(r.heard||'-')+'\\nInterests: '+(r.interests.join(', ')||'-')+'\\nNotes: '+(r.notes||'-')}),idBox]);
      var mail=r.mail||{};var bad=mail.internal==='failed'||mail.customer==='failed'||mail.internal==='pending'||mail.customer==='pending';
      tb.appendChild(el('tr',{},[
        el('td',{},[el('div',{class:'mono',text:r.id}),el('div',{class:'muted',text:fmt(r.created)}),el('div',{class:'muted',text:r.event})]),
        el('td',{},[el('b',{text:r.name}),el('div',{text:r.phone}),el('div',{class:'muted',text:r.email})]),
        el('td',{},[el('div',{text:'Age '+r.age+', '+r.ticket}),det]),
        el('td',{text:'\\u20B9'+Number(r.amount).toLocaleString('en-IN')}),
        el('td',{class:bad?'bad':'ok',text:mailTxt(mail)}),
        el('td',{},[sel])]));
    });
  });
}
function loadMail(){
  return api('/api/admin/emails').then(function(r){return r.json()}).then(function(d){
    $('mailnote').textContent=d.configured?'Emails that failed or are waiting to be retried are listed here. Failed emails are retried automatically with increasing delays.':'Email is not configured on the server (SMTP settings missing). Registrations are saved and emails are queued, and will send once SMTP is set up.';
    var tb=$('mrows');tb.textContent='';
    d.emails.filter(function(e){return e.status!=='sent'}).forEach(function(e){
      var b=el('button',{class:'o',text:'Retry now'});b.onclick=function(){b.disabled=true;api('/api/admin/emails/'+e.id+'/retry',{method:'POST'}).then(function(){return Promise.all([load(),loadMail()])}).catch(function(x){alert(x.message);b.disabled=false})};
      tb.appendChild(el('tr',{},[el('td',{class:'mono',text:e.reg_id}),el('td',{text:e.kind==='internal'?'Team':'Customer'}),el('td',{text:e.to_addr}),el('td',{class:e.status==='failed'?'bad':'',text:e.status+' ('+e.attempts+' tries)'}),el('td',{class:'muted',text:e.last_error||'-'}),el('td',{},[b])]));
    });
  });
}
function loadForms(){
  return api('/api/admin/forms').then(function(r){return r.json()}).then(function(d){
    var tb=$('frows');tb.textContent='';$('fempty').hidden=d.submissions.length>0;
    d.submissions.forEach(function(s){
      var p=s.payload||{};var lines=Object.keys(p).filter(function(k){return k!=='consent'}).map(function(k){return k+': '+String(p[k])}).join('\\n');
      var det=el('details',{},[el('summary',{text:'View details'}),el('div',{class:'notes',text:lines})]);
      var contact=p.name||p.email||p.contact||'Anonymous';
      var retry=el('button',{class:'o',type:'button',text:'Retry email'});retry.hidden=s.mail_status==='sent';
      retry.onclick=function(){retry.disabled=true;api('/api/admin/forms/'+s.id+'/retry',{method:'POST'}).then(function(){return loadForms()}).catch(function(e){alert(e.message);retry.disabled=false})};
      tb.appendChild(el('tr',{},[el('td',{},[el('b',{text:s.kind}),el('div',{class:'muted',text:fmt(s.created_at)})]),el('td',{text:contact}),el('td',{},[det]),el('td',{class:s.mail_status==='failed'?'bad':'',text:s.mail_status+' ('+s.mail_attempts+' tries)'}),el('td',{},[retry])]));
    });
  });
}
var vurl='';
function closeViewer(){$('viewer').style.display='none';$('viewer').hidden=true;$('vi').removeAttribute('src');if(vurl){URL.revokeObjectURL(vurl);vurl=''}}
function viewId(r,side){
  api('/api/admin/registrations/'+encodeURIComponent(r.id)+'/id/'+side).then(function(x){return x.blob()}).then(function(b){
    if(vurl)URL.revokeObjectURL(vurl);vurl=URL.createObjectURL(b);$('vi').src=vurl;$('vt').textContent=r.name+' | '+r.idLabel+' | '+side;$('viewer').hidden=false;$('viewer').style.display='flex';
  }).catch(function(e){alert(e.message)});
}
$('vx').onclick=closeViewer;
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeViewer()});
function start(){
  show(true);return Promise.all([load(),loadMail(),loadForms()]).then(function(){clearInterval(timer);timer=setInterval(function(){load();loadMail();loadForms()},30000)}).catch(function(e){signedOut();$('lerr').textContent=e.message})
}
$('lf').onsubmit=function(ev){
  ev.preventDefault();$('lerr').textContent='';var b=$('lbtn');b.disabled=true;
  fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('em').value,password:$('pw').value})})
    .then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})})
    .then(function(x){b.disabled=false;if(!x.ok||!x.j.ok){$('lerr').textContent=x.j.error||'Could not sign in.';return}$('pw').value='';T=x.j.token;sessionStorage.setItem('sc_admin_session',T);start()})
    .catch(function(){b.disabled=false;$('lerr').textContent='Could not reach the server. Please try again.'});
};
$('out').onclick=function(){var t=T;fetch('/api/admin/logout',{method:'POST',headers:{'Authorization':'Bearer '+t}}).catch(function(){});$('em').value='';$('pw').value='';signedOut()};
$('refresh').onclick=function(){load();loadMail();loadForms()};
var qt;$('q').oninput=function(){clearTimeout(qt);qt=setTimeout(function(){Q=$('q').value;load()},250)};
$('exp').onclick=function(){api('/api/admin/export.csv').then(function(r){return r.blob()}).then(function(b){var a=el('a',{href:URL.createObjectURL(b),download:'registrations.csv'});document.body.appendChild(a);a.click();a.remove()}).catch(function(e){alert(e.message)})};
if(T)start();
})();
</script></body></html>`;
}
module.exports = { adminPage };
