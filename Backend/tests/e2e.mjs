const B=process.env.BASE_URL||'http://localhost:5000';
let fails=0;
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) fails++;};
const call=async(m,p,tok,body)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json()}catch{};return {s:r.status,j}};
const reg=async(n,e)=>(await call('POST','/api/auth/register',null,{full_name:n,email:e,password:'secret1'})).j;
const a=await reg('Alice','alice@x.com'), b=await reg('Bob','bob@x.com');
ok(a.token&&b.token,'register');
let r=await call('POST','/api/auth/register',null,{full_name:'Eve',email:'eve@x.com',password:'secret1',role:'admin'});
ok(r.j.user.role==='member','role escalation blocked');
r=await call('POST','/api/auth/register',null,{full_name:'A',email:'alice@x.com',password:'secret1'}); ok(r.s===409,'dup email 409');
r=await call('POST','/api/auth/login',null,{email:'alice@x.com',password:'bad'}); ok(r.s===401,'bad login 401');
r=await call('GET','/api/groups'); ok(r.s===401,'no token 401');
r=await call('POST','/api/groups',a.token,{name:'Test Motshelo',second_signatory_email:'bob@x.com',second_signatory_name:'Bob'});
ok(r.s===201,'create group'); const g=r.j.group.id;
r=await call('GET','/api/groups',b.token); ok(r.j.length===1&&r.j[0].is_signatory===true,'bob signatory in list');
// third signatory refused
r=await call('POST',`/api/groups/${g}/members`,a.token,{email:'carol@x.com',full_name:'Carol',is_signatory:true}); ok(r.s===400,'3rd signatory refused');
r=await call('POST',`/api/groups/${g}/members`,a.token,{email:'carol@x.com',full_name:'Carol'}); ok(r.s===201&&r.j.temporary_password,'enroll carol');
const cl=await call('POST','/api/auth/login',null,{email:'carol@x.com',password:r.j.temporary_password}); ok(cl.s===200,'carol temp login'); const c=cl.j.token;
r=await call('POST',`/api/groups/${g}/members`,c,{email:'d@x.com',full_name:'D'}); ok(r.s===403,'non-signatory cannot enroll');
// outsider
const o=await reg('Out','out@x.com'); r=await call('GET',`/api/groups/${g}/loans`,o.token); ok(r.s===403,'outsider blocked');
// contributions
const mk=(tok,amt,mo)=>call('POST',`/api/groups/${g}/contributions`,tok,{amount:amt,month:mo,year:2026});
r=await mk(c,1000,12); ok(r.s===201,'carol contributes'); const cid=r.j.contribution_id;
r=await mk(c,1000,12); ok(r.s===409,'duplicate month 409');
r=await call('PUT',`/api/groups/${g}/contributions/${cid}/approve`,c); ok(r.s===403,'member cannot approve');
r=await call('PUT',`/api/groups/${g}/contributions/${cid}/approve`,a.token); ok(r.s===200,'alice approves');
r=await call('PUT',`/api/groups/${g}/contributions/${cid}/approve`,b.token); ok(r.s===400,'double approve blocked');
for (const t of [a.token,b.token]) { const x=await mk(t,1000,12); await call('PUT',`/api/groups/${g}/contributions/${x.j.contribution_id}/approve`,t); }
r=await call('GET',`/api/groups/${g}/contributions/${(await mk(a.token,1000,11)).j.contribution_id}`,a.token);
// own approval blocked
const own=await mk(b.token,1000,10); r=await call('PUT',`/api/groups/${g}/contributions/${own.j.contribution_id}/approve`,b.token); ok(r.s===403,'self approval blocked');
r=await call('PUT',`/api/groups/${g}/contributions/${own.j.contribution_id}/approve`,a.token); ok(r.s===200,'other signatory approves');
r=await call('GET',`/api/groups/${g}/contributions/balances?year=2026`,a.token); ok(r.s===200&&r.j.length===3,'balances');
r=await call('GET',`/api/groups/${g}/summary`,a.token); console.log(r.j);
// proof of payment upload + authenticated download
{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
  const form=new FormData(); form.append('amount','1000'); form.append('month','9'); form.append('year','2026');
  form.append('proof',new Blob([png],{type:'image/png'}),'receipt.png');
  const up=await fetch(B+`/api/groups/${g}/contributions`,{method:'POST',headers:{Authorization:'Bearer '+c},body:form});
  const upj=await up.json(); ok(up.status===201,'contribution with proof uploads');
  const dl=await fetch(B+`/api/groups/${g}/contributions/${upj.contribution_id}/proof`,{headers:{Authorization:'Bearer '+a.token}});
  const bytes=Buffer.from(await dl.arrayBuffer());
  ok(dl.status===200&&dl.headers.get('content-type')==='image/png'&&bytes.equals(png),'proof downloads byte-for-byte');
  const anon=await fetch(B+`/api/groups/${g}/contributions/${upj.contribution_id}/proof`); ok(anon.status===401,'proof needs a login');
  const out=await fetch(B+`/api/groups/${g}/contributions/${upj.contribution_id}/proof`,{headers:{Authorization:'Bearer '+o.token}}); ok(out.status===403,'outsider cannot read proof');
  const bad=new FormData(); bad.append('amount','1000'); bad.append('month','8'); bad.append('year','2026'); bad.append('proof',new Blob(['x'],{type:'text/plain'}),'x.txt');
  const badr=await fetch(B+`/api/groups/${g}/contributions`,{method:'POST',headers:{Authorization:'Bearer '+c},body:bad}); ok(badr.status===400,'bad file type rejected');
}
// loans
r=await call('POST',`/api/groups/${g}/loans`,c,{principal_amount:1000,notes:'fees'}); ok(r.s===201,'loan apply'); const lid=r.j.loan_id;
r=await call('PUT',`/api/groups/${g}/loans/${lid}/disburse`,a.token); ok(r.s===400,'cannot disburse unapproved');
r=await call('PUT',`/api/groups/${g}/loans/${lid}/approve`,a.token); ok(r.s===200,'approval 1');
r=await call('PUT',`/api/groups/${g}/loans/${lid}/approve`,a.token); ok(r.s===400,'same signatory twice blocked');
r=await call('PUT',`/api/groups/${g}/loans/${lid}/approve`,b.token); ok(r.s===200&&/fully/.test(r.j.message),'approval 2');
r=await call('PUT',`/api/groups/${g}/loans/${lid}/disburse`,a.token); ok(r.s===200,'disburse');
r=await call('POST',`/api/groups/${g}/loans/${lid}/payments`,c,{amount:5000}); ok(r.s===400,'overpay blocked');
r=await call('POST',`/api/groups/${g}/loans/${lid}/payments`,c,{amount:700}); ok(r.s===201,'pay 700'); const pid=r.j.payment_id;
r=await call('PUT',`/api/groups/${g}/loans/payments/${pid}/approve`,c); ok(r.s===403,'member cannot approve payment');
r=await call('PUT',`/api/groups/${g}/loans/payments/${pid}/approve`,a.token); ok(r.s===200&&r.j.interest_paid===200&&r.j.principal_paid===500&&r.j.balance===500,'split 200 int/500 princ: '+JSON.stringify(r.j));
r=await call('POST',`/api/groups/${g}/loans/${lid}/payments`,c,{amount:600}); ok(r.s===201,'final pay 600 (500+100)');
r=await call('PUT',`/api/groups/${g}/loans/payments/${r.j.payment_id}/approve`,b.token); ok(r.j.balance===0,'balance 0');
r=await call('GET',`/api/groups/${g}/loans`,a.token); ok(r.j[0].status==='completed','loan completed');
for (const p of ['year-end?year=2026','member-ranking','interest-report','contribution-report?year=2026','loan-report']) { r=await call('GET',`/api/groups/${g}/reports/${p}`,a.token); ok(r.s===200,'report '+p); if(p.startsWith('year')) console.log(JSON.stringify(r.j.members[0]), r.j.interest_share_per_member); }
r=await call('PUT','/api/auth/password',c,{current_password:'x',new_password:'newpass1'}); ok(r.s===400,'wrong current pw');
r=await call('GET','/api/nope'); ok(r.s===404,'404 json');
console.log(fails?`${fails} FAILURES`:'ALL PASSED');
