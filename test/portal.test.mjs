import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { makeServer } from '../server/index.mjs';

let server, base;
before(async()=>{
  server=makeServer({ path:':memory:',demo:true }).listen(0,'127.0.0.1');
  await once(server,'listening');
  base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{
  if (server) await new Promise(resolve=>server.close(resolve));
});

async function request(path,{session,body,mobile=false,key,origin,expect=200}={}) {
  const headers = {
    ...(body===undefined?{}:{'Content-Type':'application/json'}),
    ...(session?.cookie?{Cookie:session.cookie}:{}),
    ...(session?.token?{Authorization:'Bearer '+session.token}:{}),
    ...(mobile||session?.token?{'X-Stillwell-Client':'mobile'}:{}),
    ...(key?{'Idempotency-Key':key}:{}),
    ...(origin?{Origin:origin}:{})
  };
  const response=await fetch(base+'/api/'+path,{headers,method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body)});
  const type=response.headers.get('content-type') || '';
  const payload=type.includes('json')?await response.json():Buffer.from(await response.arrayBuffer());
  assert.equal(response.status,expect,path+' '+JSON.stringify(payload));
  return { response,payload };
}
async function demo(user,mobile=false) {
  const {response,payload}=await request('demo',{body:{user},mobile});
  return mobile?{token:payload.token}:{cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
const post = async (session,path,body,expect=200,key=randomUUID()) => (await request(path,{session,body,expect,key})).payload;
const get = async (session,path,expect=200) => (await request(path,{session,expect})).payload;
const png = { name:'practice.png',mime:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl4sAAAAASUVORK5CYII=' };
const wavBytes=Buffer.alloc(46);
wavBytes.write('RIFF');wavBytes.writeUInt32LE(38,4);wavBytes.write('WAVEfmt ',8);wavBytes.writeUInt32LE(16,16);
wavBytes.writeUInt16LE(1,20);wavBytes.writeUInt16LE(1,22);wavBytes.writeUInt32LE(8000,24);wavBytes.writeUInt32LE(16000,28);
wavBytes.writeUInt16LE(2,32);wavBytes.writeUInt16LE(16,34);wavBytes.write('data',36);wavBytes.writeUInt32LE(2,40);
const wav={name:'support.wav',mime:'audio/wav',data:wavBytes.toString('base64')};

test('assignment controls search, records, messages and files; retries preserve a unique student count',async()=>{
  const admin=await demo('admin');
  const maya=await demo('maya');
  const jordan=await demo('jordan');
  const noah=await demo('noah');
  const before=(await get(admin,'state')).stats.students;
  const key=randomUUID();
  const newStudent={name:'Casey Rivers',grade:'8'};
  const {id}=await post(admin,'students',newStudent,200,key);
  assert.deepEqual(await post(admin,'students',newStudent,200,key),{id});
  await post(admin,'students',{...newStudent,grade:'7'},409,key);
  await post(admin,'links/'+id,{user:'maya'});
  await post(admin,'links/'+id,{user:'jordan'});
  await post(admin,'links/'+id,{user:'daniel'});
  assert.equal((await get(admin,'state')).stats.students,before+1);
  assert.equal((await get(maya,'students?q=Casey'))[0].id,id);
  assert.equal((await get(jordan,'students/'+id)).name,'Casey Rivers');
  assert.deepEqual(await get(noah,'students?q=Casey'),[]);
  await get(noah,'students/'+id,404);
  const {id:messageId}=await post(maya,'messages/'+id,{body:'A private attachment.',files:[png]});
  const detail=await get(maya,'students/'+id);
  const file=detail.messages[0].files[0];
  await get(noah,'messages/'+id+'/'+messageId,404);
  await get(noah,'files/'+file.id,404);
  assert.ok(Buffer.isBuffer(await get(maya,'files/'+file.id)));
  const mayaLink=(await get(admin,'students/'+id)).links.find(link=>link.id==='maya').link;
  await post(admin,'links/'+id+'/'+mayaLink,{});
  await get(maya,'students/'+id,404);
  await get(maya,'messages/'+id+'/'+messageId,404);
  await get(maya,'files/'+file.id,404);
  assert.equal((await get(jordan,'students/'+id)).id,id);
});

test('mobile registration requires contact verification, school approval and a guardian link',async()=>{
  const admin=await demo('admin');
  const account={contact:'sasha@example.test',name:'Sasha Rivers',role:'parent',password:'demo passphrase 42'};
  const {payload:registration}=await request('register',{body:account,mobile:true});
  await post(admin,'accounts/'+registration.id,{status:'active'},400);
  await request('verify',{body:{contact:account.contact,code:'000000'},mobile:true,expect:400});
  await request('verify',{body:{contact:account.contact,code:registration.demoCode},mobile:true});
  await request('login',{body:account,mobile:true,expect:403});
  await post(admin,'accounts/'+registration.id,{status:'active'});
  const {payload:login}=await request('login',{body:account,mobile:true});
  const mobile={token:login.token};
  assert.deepEqual(await get(mobile,'students'),[]);
  const newLink=await post(admin,'links/olivia',{user:registration.id});
  const student=await get(mobile,'students/olivia');
  assert.equal(student.name,'Olivia Carter');
  assert.ok(student.sessions.length && student.links.some(link=>link.role==='counselor'));
  assert.ok(student.progress[0].summary);
  assert.equal(Object.hasOwn(student.progress[0],'notes'),false);
  assert.deepEqual(student.goals,[]);
  await get(mobile,'students/ethan',404);
  await post(mobile,'goals/olivia',{},403);
  await post(mobile,'students',{name:'Blocked',grade:'7'},403);
  await request('demo',{body:{user:'admin'},mobile:true,expect:403});
  await request('students',{session:admin,mobile:true,body:{name:'Blocked',grade:'7'},expect:401});
  await post(admin,'links/olivia/'+newLink.id,{});
  await get(mobile,'students/olivia',404);
});

test('web activities, mobile replies and daily updates sync through the same files and inbox',async()=>{
  const maya=await demo('maya');
  const jordan=await demo('jordan');
  const parent=await demo('daniel',true);
  const {id:activity}=await post(maya,'activities/olivia',{title:'Practice check-in',instructions:'Offer a quiet moment.',files:[png]});
  const family=await get(parent,'students/olivia');
  assert.ok(family.activities.find(entry=>entry.id===activity));
  assert.ok((await get(parent,'state')).notifications.length);
  const {id:reply}=await post(parent,'messages/olivia',{to:'maya',body:'Here is our reply.',activity,files:[png]});
  const staff=await get(maya,'students/olivia');
  const related=staff.messages.find(message=>message.id===reply);
  assert.equal(related.kind,'activity reply');
  assert.ok(Buffer.isBuffer(await get(maya,'files/'+related.files[0].id)));
  await get(jordan,'files/'+related.files[0].id,404);
  await post(parent,'daily/olivia',{to:'maya',answers:['Edited transcription','','']});
  assert.ok((await get(maya,'students/olivia')).messages.some(message=>message.kind==='daily'&&message.body.includes('Edited transcription')));
  await post(parent,'messages/olivia',{to:'maya',body:'Unsafe MIME',files:[{...png,mime:'text/html'}]},400);
});

test('drafts stay private and published plan media and messages use the assigned counselor',async()=>{
  const maya=await demo('maya');
  const parent=await demo('daniel',true);
  const fields={signs:'Ask before changing routines.',steps:'Pause.\\nSpeak calmly.',avoid:'Avoid rushing.',help:'Follow school instructions.'};
  const draft=await post(maya,'plans/olivia',{...fields,files:[wav]});
  const draftFile=(await get(maya,'students/olivia')).plans.find(plan=>plan.id===draft.id).files[0];
  assert.ok(!(await get(parent,'students/olivia')).plans.some(plan=>plan.id===draft.id));
  await get(parent,'files/'+draftFile.id,404);
  await post(maya,'plans/olivia/'+draft.id,{...fields,publish:true});
  const plan=(await get(parent,'students/olivia')).plans[0];
  assert.equal(plan.id,draft.id);
  assert.equal(plan.author,'maya');
  assert.ok(Buffer.isBuffer(await get(parent,'files/'+draftFile.id)));
  const {id:message}=await post(parent,'messages/olivia',{to:plan.author,body:'A question about the plan.'});
  assert.equal((await get(maya,'messages/olivia/'+message)).body,'A question about the plan.');
});

test('school scheduling flags conflicts and validates same-origin writes',async()=>{
  const admin=await demo('admin');
  const body={counselor:'maya',title:'Time-zone check',type:'Check-in',start:'2030-03-12T15:30',duration:30};
  const {id}=await post(admin,'sessions/olivia',body);
  const wanted=(await get(admin,'students/olivia')).sessions.find(session=>session.id===id);
  assert.equal(wanted.start,'2030-03-12T19:30:00.000Z');
  await post(admin,'sessions/amelia',{...body,start:'2030-03-12T15:45'},409);
  await post(admin,'sessions/amelia',{...body,start:'2030-03-12T16:00'});
  await request('students',{session:admin,body:{},origin:'https://unrecognized.example',expect:403});
});
