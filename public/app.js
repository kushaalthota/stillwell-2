import { icon,esc,br,roles,route,first,avatar,badge,dateText,plainDate,activeLinks,
  button,iconButton,linkButton,empty,formText,formArea,formSelect,check,attrs } from './ui.js';
import { shell,view } from './views.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const native = window.stillwellNative;
const mobile = Boolean(native || location.pathname.startsWith('/mobile'));
const apiBase = native?.apiBase || '';
const tokenKey = 'stillwell-mobile-session';
let state, fingerprint, bootstrap, toastTimer, viewUrl, formHandler;
let connected = navigator.onLine;
let query = '';
let authView = 'signin';
let pendingContact = '';
let pendingCode = '';

const getRoute = () => {
  try { return location.hash.startsWith('#/') ? location.hash.slice(2).split('/').map(decodeURIComponent) : ['overview']; }
  catch { return ['overview']; }
};
const newKey = () => globalThis.crypto?.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,'0')).join('');
const apiHeaders = () => {
  if (!mobile) return {};
  const token=sessionStorage.getItem(tokenKey);
  return { 'X-Stillwell-Client':'mobile', ...(token?{Authorization:'Bearer '+token}:{}) };
};
function responseError(status,error) {
  return Object.assign(new Error(error||'Something went wrong. Please try again.'),{status});
}
async function api(path, data, key) {
  const options = { headers:apiHeaders(),cache:'no-store',credentials:mobile?'omit':'same-origin' };
  if (data!==undefined) {
    options.method='POST';
    options.headers['Content-Type']='application/json';
    if (key) options.headers['Idempotency-Key']=key;
    options.body=JSON.stringify(data);
  }
  const result=await fetch(apiBase+'/api/'+path,options).catch(()=>{ throw responseError(0,'Connection lost. Reconnect and try again.'); });
  const payload=await result.json().catch(()=>({}));
  if (!result.ok) throw responseError(result.status,payload.error);
  return payload;
}
function upload(path,data,key,onProgress) {
  return new Promise((resolve,reject)=>{
    const request=new XMLHttpRequest();
    request.open('POST',apiBase+'/api/'+path);
    for (const [header,value] of Object.entries({...apiHeaders(),'Content-Type':'application/json','Idempotency-Key':key})) request.setRequestHeader(header,value);
    request.upload.addEventListener('progress',event=>{if(event.lengthComputable) onProgress(Math.round(event.loaded*100/event.total));});
    request.responseType='json';
    request.timeout=60000;
    request.onload=()=>request.status>=200 && request.status<300 ? resolve(request.response) : reject(responseError(request.status,request.response?.error));
    request.onerror=()=>reject(responseError(0,'Connection lost during upload. Reconnect and retry the same submission.'));
    request.ontimeout=()=>reject(responseError(0,'The upload timed out. Retry the same submission.'));
    request.send(JSON.stringify(data));
  });
}
function notify(message) {
  clearTimeout(toastTimer);
  toast.innerHTML='<span class="toast-content">'+icon('circle-check',19)+esc(message)+'</span>';
  toastTimer=setTimeout(()=>toast.replaceChildren(),4500);
}
function errorBox(message) {
  const box=dialog.querySelector('[data-error]');
  if (box) {
    box.hidden=false;
    box.textContent=message;
    box.focus();
  } else notify(message);
}
function setToken(result) { if (mobile && result.token) sessionStorage.setItem(tokenKey,result.token); }
function rerender(focusSearch=false) {
  if (!state) { app.innerHTML=authScreen(); return; }
  const location=getRoute();
  app.innerHTML=shell(state,location,view(state,location,query),connected,mobile);
  const selectedTab=app.querySelector('.tabs .selected');
  if (selectedTab) {
    const tabs=selectedTab.parentElement;
    tabs.scrollLeft=Math.max(0,selectedTab.offsetLeft-tabs.offsetLeft-(tabs.clientWidth-selectedTab.clientWidth)/2);
  }
  if (focusSearch) {
    const input=document.querySelector('#student-search');
    input?.focus();
  }
}
async function refresh(quiet=false) {
  try {
    const latest=await api('state');
    const stamp=JSON.stringify(latest);
    const changed=stamp!==fingerprint || !connected;
    const [page,currentStudent]=getRoute();
    if (page==='students' && currentStudent && state?.students.some(student=>student.id===currentStudent) &&
        !latest.students.some(student=>student.id===currentStudent)) {
      if (dialog.open) dialog.close();
      quiet=false;
    }
    state=latest;
    connected=true;
    if (!quiet || changed && !dialog.open && document.activeElement?.id!=='student-search' && !document.querySelector('details[open]')) {
      fingerprint=stamp;
      rerender();
    }
    return true;
  } catch (error) {
    if (error.status===401) {
      sessionStorage.removeItem(tokenKey);
      state=null;
      fingerprint='';
      authView='signin';
      rerender();
      if (dialog.open) dialog.close();
      return false;
    }
    if (!error.status) {
      if (connected) {
        connected=false;
        rerender();
      }
      return false;
    }
    if (!quiet) notify(error.message);
    return false;
  }
}
function navigate(link) {
  if (location.hash!==link) location.hash=link;
  else rerender();
}
function showDialog(title,description,content) {
  formHandler=null;
  if (viewUrl) { URL.revokeObjectURL(viewUrl); viewUrl=null; }
  dialog.innerHTML='<div class="dialog-head"><div><h2 id="dialog-title">'+esc(title)+'</h2>'+(description?'<p>'+esc(description)+'</p>':'')+'</div>'+iconButton('Close dialog','close','x')+'</div>'+content;
  if (!dialog.open) dialog.showModal();
}
function formDialog(title,description,fields,submit,handler) {
  showDialog(title,description,'<form class="dialog-form"><div class="field-stack">'+fields+'</div><div class="form-error" role="alert" tabindex="-1" data-error hidden></div><div class="modal-footer">'+button('Cancel','close','','secondary')+'<button type="submit" class="button primary">'+esc(submit)+'</button></div></form>');
  formHandler=handler;
}
function adHoc(title,description,content) { showDialog(title,description,'<div class="dialog-body">'+content+'</div>'); }
function success(message,link) {
  if (dialog.open) dialog.close();
  if (link) navigate(link);
  notify(message);
}

const contactField = (value='') => formText('Email or phone number','contact',{value,extra:'autocomplete="username"'});
const passwordField = (label='Password',isNew=false) => formText(label,'password',{type:'password',max:128,extra:isNew?'minlength="12" autocomplete="new-password"':'autocomplete="current-password"'});
const demoPeople = [
  ['admin','Emma Mitchell','Administrator'],['maya','Maya Patel','Counselor'],['jordan','Jordan Lee','Counselor'],['noah','Noah Williams','Counselor'],['daniel','Daniel Carter','Parent']
];
const roleButtons = () => demoPeople.filter(person=>!mobile || person[0]!=='admin').map(([key,name,role],index)=>'<button class="role-option" data-do="demo" data-item="'+key+'" type="button">'+avatar(name,index)+'<span class="item-main"><strong>'+name+'</strong><span>'+role+'</span></span>'+icon('chevron-right',17)+'</button>').join('');
function authScreen() {
  const isSetup=authView==='setup';
  const isVerify=authView==='verify' || authView==='accept-invite';
  const isRegister=authView==='register';
  const fields=isSetup?formText('School name','school')+formText('School time zone','timezone',{value:'America/New_York'})+formArea('Urgent-help instructions','urgent')+formText('Your name','name')+contactField()+passwordField('Create a password',true)+formText('Setup token','setup',{type:'password'})
    :isVerify?contactField(pendingContact)+formText('Verification code','code',{value:pendingCode,max:6,extra:'inputmode="numeric" autocomplete="one-time-code"'})+(authView==='accept-invite'?passwordField('Create a password',true):'')
    :isRegister?formText('Full name','name')+contactField()+formSelect('Role','role',[['parent','Parent or guardian'],['counselor','Counselor']])+passwordField('Create a password',true)
    :contactField()+passwordField();
  const heading=isSetup?'Set up your school':isVerify?'Verify your contact':isRegister?'Create an account':'Sign in to Stillwell';
  const action=isSetup?'Create workspace':isVerify?'Verify contact':isRegister?'Request verification':'Sign in';
  return '<main id="main" class="auth"><section class="auth-art"><div class="brand"><span class="brand-mark">'+icon('sprout',23)+'</span><span>Stillwell<small>School counseling</small></span></div><div class="auth-tagline"><h1>A place for school support.</h1><p>Connect counselors, families, and the people who help students thrive.</p></div></section><section class="auth-panel"><div class="auth-inner"><h2>'+heading+'</h2><p>'+(isRegister?'The school reviews your account before granting student access.':isVerify?'Enter the code sent to the contact you provided.':'Open your school counseling workspace.')+'</p>'+
    (!connected?'<div class="form-error">You’re offline. Reconnect to sign in.</div>':'')+
    '<form id="auth-form"><div class="field-stack">'+fields+'</div><div class="form-error" role="alert" data-auth-error hidden></div><button type="submit" class="button primary wide">'+action+'</button></form><div class="auth-links">'+(authView!=='signin'?button('Back to sign in','auth','','text',attrs({mode:'signin'})):button('Register','auth','','text',attrs({mode:'register'}))+button('Enter a verification code','auth','','text',attrs({mode:'verify'}))+button('Accept invitation','auth','','text',attrs({mode:'accept-invite'})))+'</div>'+
    (bootstrap?.demo && authView==='signin'?'<div class="auth-demo"><div class="label">Explore with fictional data</div><div class="role-options">'+roleButtons()+'</div></div>':'')+'</div></section></main>';
}

const studentOptions = () => [['','Choose a student'],...state.students.filter(student=>student.active).map(student=>[student.id,student.name])];
const personOptions = people => people.map(person=>[person.id,person.name]);
const schoolDateTime = instant => new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'short',timeZone:state.school.timezone}).format(new Date(instant)).replace(' ','T');
const attachmentsField = (visibility, audio=false) => '<div class="attachment-field">'+formText('Attachments','files',{type:'file',required:false,extra:'multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf'+(audio?',audio/mpeg,audio/wav,audio/mp4':'')+'"'})+'<p>'+esc(visibility)+' Up to three files, 8 MB each.</p><progress max="100" value="0" class="upload-progress" aria-label="Upload progress" hidden></progress><p class="upload-status" role="status"></p></div>';
const dictationField = (question,index) => '<div class="dictation-field">'+formArea(question,'answer-'+index,{required:false,rows:3,max:1500})+button('Dictate','dictate','mic','text',attrs({field:'answer-'+index}))+'<span class="dictation-status" role="status"></span></div>';

async function filesFrom(input) {
  const files=[...(input?.files||[])];
  if (files.length>3 || files.some(file=>file.size>8*1024*1024)) throw new Error('Choose up to three files, 8 MB each.');
  return Promise.all(files.map(file=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve({name:file.name,mime:file.type,data:reader.result.split(',')[1]});
    reader.onerror=()=>reject(new Error('One of the files could not be read. Choose it again.'));
    reader.readAsDataURL(file);
  })));
}
function mutate(path, data, label, target) {
  return async(form,element,key)=>{
    if (!connected) throw new Error('Reconnect to save your changes.');
    const values=Object.fromEntries(form);
    const payload=typeof data==='function'?data(values,form):{...values,...data};
    const fileInput=element.elements.namedItem('files');
    delete payload.files;
    const uploads=await filesFrom(fileInput);
    const apiPath=typeof path==='function'?path(payload):path;
    let result;
    if (uploads.length) {
      payload.files=uploads;
      const progress=dialog.querySelector('progress');
      const status=dialog.querySelector('.upload-status');
      progress.hidden=false;
      result=await upload(apiPath,payload,key,value=>{
        progress.value=value;
        status.textContent=value===100?'Upload received. Validating files…':'Uploading '+value+'%';
      });
    } else result=await api(apiPath,payload,key);
    await refresh();
    if (result.demoCode) {
      adHoc('Invitation created','Demo delivery is simulated. Copy this code and use Accept invitation on the sign-in screen.','<p class="verification-code">'+esc(result.demoCode)+'</p>');
      return;
    }
    success(label,typeof target==='function'?target(result):target);
  };
}
function studentForm(student) {
  const fields=formText('Student name','name',{value:student?.name,extra:'autocomplete="off"'})+formText('Year or grade','grade',{value:student?.grade,max:35});
  formDialog(student?'Edit student':'Add student','Use a fictional student name for the demo.',fields,student?'Save student':'Create student',
    mutate('students'+(student?'/'+student.id:''),{},student?'Student details saved.':'Student created.',result=>route('students',result.id)));
}
function sessionForm(student,session) {
  const selected=student?.id || state.students.find(record=>record.active && activeLinks(record,'counselor').length)?.id || '';
  const record=state.students.find(record=>record.id===selected);
  const people=record?activeLinks(record,'counselor'):[];
  const fields=(student?'':formSelect('Student','student',studentOptions(),selected))+formSelect('Assigned counselor','counselor',[['','Choose a counselor'],...personOptions(people)],session?.counselor)+
    formText('Session title','title',{value:session?.title})+formSelect('Session type','type',[['Check-in','Check-in'],['Counseling','Counseling'],['Progress review','Progress review'],['Other','Other']],session?.type)+
    '<div class="form-grid">'+formText('Starts at school time','start',{type:'datetime-local',value:session?schoolDateTime(session.start):''})+formText('Minutes','duration',{type:'number',value:session?.duration||30,extra:'min="5" max="240"'})+'</div>'+
    (session&&!session.canceled?button('Cancel this session','cancel-session','x','text',attrs({student:student.id,item:session.id})):'');
  formDialog(session?'Edit session':'Schedule session','School time zone: '+state.school.timezone,fields,'Save session',
    mutate(payload=>'sessions/'+(student?.id||payload.student)+(session?'/'+session.id:''),{},'Session saved.'));
}
function goalForm(student,goal) {
  const templates=state.categories.flatMap(category=>category.templates.map(template=>({...template,category:category.id})));
  const categoryItems=[['','Choose a category'],...state.categories.map(category=>[category.id,category.title])];
  const fields=(goal?'':formSelect('Start from a template (optional)','goal-template',[['','Write a new goal'],...templates.map(template=>[template.id,template.title])]))+
    formSelect('Goal category','category',categoryItems,goal?.category)+formText('Goal title','title',{value:goal?.title})+formArea('Measurable completion criteria','criteria',{value:goal?.criteria,max:3000})+
    '<div class="form-grid">'+formText('Start date','start',{type:'date',value:goal?.start||plainDate()})+formText('Target date','target',{type:'date',value:goal?.target})+'</div>';
  formDialog(goal?'Edit goal':'Add student goal','Goals and internal notes are visible to staff with student access.',fields,'Save goal',
    mutate('goals/'+student.id+(goal?'/'+goal.id:''),{},'Goal saved.',route('students',student.id,'goals')));
}
function compose(student,mode,target,activity) {
  const parent=state.user.role==='parent';
  const people=activeLinks(student,parent?'counselor':'parent');
  if (!people.length) {
    adHoc('No recipient available','A verified guardian or assigned counselor must be linked before sending a message.','');
    return;
  }
  const select=formSelect(parent?'Counselor':'Guardian','to',[...(!parent?[['','All linked guardians']]:[]),...personOptions(people)],target||(parent?people[0].id:''),parent);
  const fields=select+(mode==='daily'?state.school.questions.map(dictationField).join(''):formArea(activity?'Activity reply':'Message','body',{required:false}))+
    attachmentsField(parent?'Your assigned counselor can see these files.':'The verified guardians selected above can see these files.');
  formDialog(mode==='daily'?'Daily update':activity?'Reply to activity':'New message','About '+student.name+'.',fields,mode==='daily'?'Submit update':'Send message',
    mutate((mode==='daily'?'daily/':'messages/')+student.id,values=>mode==='daily'
      ?{to:values.to,answers:state.school.questions.map((_,index)=>values['answer-'+index])}
      :{to:values.to,body:values.body,activity},mode==='daily'?'Daily update submitted.':'Message sent.',route('students',student.id,'messages')));
}

async function dictate(button) {
  const group=button.closest('.dictation-field');
  const field=group.querySelector('textarea');
  const status=group.querySelector('.dictation-status');
  const BrowserRecognition=window.SpeechRecognition || window.webkitSpeechRecognition;
  const append=text=>{
    field.value=(field.value.trim()?field.value.trim()+' ':'')+text;
    field.dispatchEvent(new Event('input',{bubbles:true}));
    status.textContent='Review and edit the transcription before submitting.';
    field.focus();
  };
  const unavailable='Dictation is unavailable here. You can type your answer.';
  if (native && window.Capacitor?.registerPlugin) {
    const speech=window.Capacitor.registerPlugin('SpeechRecognition');
    button.disabled=true;
    try {
      const access=await speech.requestPermissions();
      if (access.speechRecognition!=='granted') { status.textContent='Microphone permission was declined. You can type your answer.'; return; }
      status.textContent='Listening…';
      const result=await speech.start({language:navigator.language,maxResults:1,partialResults:false,popup:true});
      if (result.matches?.[0]) append(result.matches[0]);
      else status.textContent='No speech was recognized. Try again or type your answer.';
    } catch { status.textContent=unavailable; }
    finally { button.disabled=false; }
    return;
  }
  if (!BrowserRecognition) { status.textContent=unavailable; return; }
  const speech=new BrowserRecognition();
  speech.lang=navigator.language;
  speech.interimResults=false;
  speech.onstart=()=>{status.textContent='Listening…';};
  speech.onresult=event=>append(event.results[0][0].transcript);
  speech.onerror=event=>{
    status.textContent=event.error==='not-allowed'?'Microphone permission was declined. You can type your answer.':unavailable;
  };
  speech.onend=()=>{button.disabled=false;if(status.textContent==='Listening…') status.textContent='No speech was recognized. Try again or type your answer.';};
  dialog.addEventListener('close',()=>speech.abort(),{once:true});
  button.disabled=true;
  try { speech.start(); } catch { status.textContent=unavailable;button.disabled=false; }
}

async function openFile(key) {
  const metadata=state.students.flatMap(student=>[...student.messages.flatMap(message=>message.files),...student.plans.flatMap(plan=>plan.files)]).find(file=>file.id===key);
  if (!metadata) return notify('This file is unavailable.');
  adHoc(metadata.name,'Checking access…','<div class="loading-inline" role="status">Loading file…</div>');
  const result=await fetch(apiBase+'/api/files/'+encodeURIComponent(key),{headers:apiHeaders(),cache:'no-store',credentials:mobile?'omit':'same-origin'}).catch(()=>null);
  if (!dialog.open) return;
  if (!result?.ok) { adHoc(metadata.name,'File unavailable. Check your connection or ask the school about access.',''); return; }
  const blob=await result.blob();
  if (!dialog.open) return;
  const url=URL.createObjectURL(blob);
  const media=metadata.mime.startsWith('image/')?'<img class="preview-media" src="'+url+'" alt="'+esc(metadata.name)+'">'
    :metadata.mime.startsWith('video/')?'<video class="preview-media" controls playsinline src="'+url+'"></video>'
      :metadata.mime.startsWith('audio/')?'<audio class="preview-media" controls src="'+url+'"></audio>':'';
  adHoc(metadata.name,'Authorized file preview.',media+'<a class="button primary" href="'+url+'" download="'+esc(metadata.name)+'">'+icon('download',17)+'Download file</a>');
  viewUrl=url;
}

function confirm(title,description,label,path,data,message,target) {
  formDialog(title,description,'',label,mutate(path,data,message,target));
}
const actions = {
  close:()=>dialog.close(),
  menu:()=>document.querySelector('.shell')?.classList.toggle('menu-open'),
  search:()=>{
    navigate(route('students'));
    setTimeout(()=>document.querySelector('#student-search')?.focus(),25);
  },
  switch:()=>adHoc('Switch demo role','Choose a fictional account to see its workspace and permissions.','<div class="role-options">'+roleButtons()+'</div>'+
    (!mobile?linkButton('Open family & counselor mobile app','/mobile/','smartphone','secondary'):'')+
    (state.download&&!mobile?linkButton('Download demo ZIP','/download/stillwell-demo.zip','download','text'):'')),
  profile:()=>adHoc(state.user.name,roles[state.user.role]+' · '+state.school.name,
    '<div class="profile-actions">'+(state.demo?button('Switch demo role','switch','chevrons-up-down','secondary'):'')+button('Sign out','signout','log-out','secondary')+'</div>'),
  notifications:()=>{
    const notes=state.notifications;
    adHoc('Notifications','Activity in your school workspace.',notes.length?
      '<div class="simple-rows">'+notes.map(note=>'<div class="simple-row"><span class="tile sage small">'+icon('bell',16)+'</span><span class="item-main"><strong>'+esc(note.title)+'</strong><span>'+esc(dateText(note.created))+'</span></span></div>').join('')+'</div>'+
      (notes.some(note=>!note.seen)?button('Mark all as read','read-notifications','check','secondary'):''):empty('No notifications yet','Your school updates will appear here.','bell'));
  },
  'read-notifications':async()=>{await api('notifications',{},newKey());await refresh();success('Notifications marked as read.');},
  demo:async({item})=>{
    setToken(await api('demo',{user:item}));
    if (dialog.open) dialog.close();
    navigate(route('overview'));
    await refresh();
  },
  signout:async()=>{
    await api('logout',{});
    sessionStorage.removeItem(tokenKey);
    state=null;
    fingerprint='';
    authView='signin';
    if(dialog.open) dialog.close();
    navigate(route('overview'));
    rerender();
  },
  auth:({mode})=>{authView=mode;pendingCode='';rerender();},
  student:(_,student)=>studentForm(student),
  archive:(_,student)=>confirm('Archive student',student.name+' will be archived and active links will end.','Archive student','students/'+student.id,{archive:true},'Student archived.',route('students')),
  link:(_,student)=>{
    const existing=new Set(activeLinks(student).map(link=>link.id));
    const people=state.users.filter(person=>person.status==='active' && person.verified && person.role!=='admin' && !existing.has(person.id));
    if (!people.length) return adHoc('No available accounts','Invite or approve a verified account before adding a link.','');
    const fields=formSelect('Counselor or guardian','user',[['','Choose a person'],...people.map(person=>[person.id,person.name+' · '+roles[person.role]])]);
    formDialog('Add a student link','This person will gain access to '+student.name+' while the link is active.',fields,'Add link',mutate('links/'+student.id,{},'Student link added.'));
  },
  unlink:({item},student)=>confirm('End access to this student','This person will immediately lose access to the record. The link remains in the assignment history.','End link','links/'+student.id+'/'+item,{},'Student link ended.'),
  invite:({role})=>formDialog('Invite account','The recipient must verify their contact before school approval.',formText('Full name','name')+contactField()+formSelect('Role','role',[['counselor','Counselor'],['parent','Parent or guardian'],['admin','Administrator']],role),'Send invitation',mutate('accounts',{},'Invitation sent.')),
  account:({item,status})=>{
    const person=state.users.find(person=>person.id===item);
    if (!person) return;
    const disabled=status==='disabled';
    confirm(disabled?'Disable account':'Approve account',disabled?person.name+' will lose access to the portal and active student links will end.':person.name+' can sign in once approved. Link any student records under Assignments.',disabled?'Disable account':'Approve account','accounts/'+item,{status},disabled?'Account disabled.':'Account approved.');
  },
  session:({item},student)=>sessionForm(student,student?.sessions.find(session=>session.id===item)),
  'cancel-session':({item},student)=>confirm('Cancel session','Participants will no longer see this session as upcoming.','Cancel session','sessions/'+student.id+'/'+item,{cancel:true},'Session canceled.'),
  category:({item})=>{
    const category=state.categories.find(category=>category.id===item);
    formDialog(category?'Edit category':'Add category','Categories can hold multiple reusable templates.',formText('Category name','title',{value:category?.title}),'Save category',mutate('categories'+(item?'/'+item:''),{},'Category saved.'));
  },
  template:({item,category})=>{
    const template=state.categories.find(entry=>entry.id===category)?.templates.find(entry=>entry.id===item);
    formDialog(template?'Edit template':'Add template','Describe the criteria a counselor can measure.',formText('Template title','title',{value:template?.title})+formArea('Completion criteria','criteria',{value:template?.criteria,max:3000}),'Save template',mutate('templates/'+category+(item?'/'+item:''),{},'Template saved.'));
  },
  goal:({item},student)=>{
    if (!state.categories.length) {
      return adHoc('Create a goal category','A student goal belongs to a category.',linkButton('Open goal library',route('goals'),'arrow-right','primary'));
    }
    goalForm(student,student.goals.find(goal=>goal.id===item));
  },
  progress:({item},student)=>{
    const fields=formText('Progress date','day',{type:'date',value:plainDate()})+formArea('Staff notes','notes',{max:3000})+check('Mark this goal achieved','achieved')+
      check('Share a summary with verified guardians','share')+'<div data-shared-summary hidden>'+formArea('Parent-facing summary','summary',{max:3000,required:false})+'</div>';
    formDialog('Log progress','Staff notes are visible in the staff workspace.',fields,'Save progress',
      mutate('progress/'+student.id+'/'+item,values=>({...values,share:values.share==='on',achieved:values.achieved==='on'}),'Progress recorded.'));
  },
  activity:(_,student)=>{
    const fields=formText('Activity title','title')+formArea('Instructions','instructions')+formText('Due date (optional)','due',{type:'date',required:false})+
      attachmentsField('The activity and files are shared with linked verified guardians.');
    formDialog('Send practice activity','The parent workspace will receive a message and notification.',fields,'Send activity',mutate('activities/'+student.id,{},'Activity sent.'));
  },
  message:({to,activity},student)=>compose(student,'message',to,activity),
  daily:({to},student)=>compose(student,'daily',to),
  dictate:(_,__,button)=>dictate(button),
  plan:({item},student)=>{
    const draft=student.plans.find(plan=>plan.id===item);
    const fields=formArea('Early signs of distress','signs',{value:draft?.signs,max:3000})+
      formArea('Support steps, one per line','steps',{value:draft?.steps})+formArea('What to avoid','avoid',{value:draft?.avoid,max:3000})+
      formArea('When to seek additional help','help',{value:draft?.help,max:3000})+
      attachmentsField('Published media is visible to verified guardians and assigned counselors.',true)+check('Publish this version for verified guardians','publish');
    formDialog(draft?'Edit plan draft':'Create crisis plan','The plan is saved as a staff draft unless you select Publish.',fields,'Save plan',
      mutate('plans/'+student.id+(item?'/'+item:''),values=>({...values,publish:values.publish==='on'}),'Crisis support plan saved.'));
  },
  settings:()=>{
    const school=state.school;
    const fields=formText('School time zone','timezone',{value:school.timezone})+formArea('Approved urgent-help instructions','urgent',{value:school.urgent})+
      formArea('Daily update questions, one per line','questions',{value:school.questions.join('\n'),max:1200})+
      formText('Audit retention days','retention',{type:'number',value:school.retention_days,extra:'min="30" max="3650"'});
    formDialog('School settings','These settings apply to all three workspaces.',fields,'Save settings',mutate('settings',{},'School settings saved.'));
  },
  file:({item})=>openFile(item)
};

document.addEventListener('click',async event=>{
  const control=event.target.closest('[data-do]');
  if (!control) {
    if (dialog.open && event.target.closest('#dialog a[href^="#/"]')) dialog.close();
    return;
  }
  const action=actions[control.dataset.do];
  if (!action) return;
  const student=control.dataset.student ? state?.students.find(student=>student.id===control.dataset.student) : null;
  if (control.dataset.student && !student) return notify('This student record is unavailable.');
  try { await action(control.dataset,student,control); }
  catch(error) {
    if (!state && !dialog.open) {
      const errorBox=document.querySelector('[data-auth-error]');
      if (errorBox) { errorBox.hidden=false;errorBox.textContent=error.message; }
    } else errorBox(error.message);
  }
});

document.addEventListener('submit',async event=>{
  const form=event.target;
  if (!form.matches('#auth-form,.dialog-form')) return;
  event.preventDefault();
  const submit=form.querySelector('[type=submit]');
  if (submit.disabled) return;
  const fields=new FormData(form);
  const signature=JSON.stringify([...fields].map(([key,value])=>typeof value==='string'?[key,value]:[key,value.name,value.size,value.lastModified]));
  if (form.dataset.signature!==signature) {
    form.dataset.signature=signature;
    form.dataset.key=newKey();
  }
  submit.disabled=true;
  try {
    if (form.matches('.dialog-form')) {
      await formHandler?.(fields,form,form.dataset.key);
      return;
    }
    const values=Object.fromEntries(fields);
    const action=authView==='signin'?'login':authView;
    const result=await api(action,values);
    if (action==='register') {
      authView='verify';
      pendingContact=values.contact;
      pendingCode=result.demoCode||'';
      rerender();
      notify(result.demoCode?'Demo verification code filled in.':'Verification code sent.');
    } else if (action==='verify'||action==='accept-invite') {
      authView='signin';
      pendingCode='';
      rerender();
      notify('Contact verified. Your account is waiting for school approval.');
    } else {
      setToken(result);
      await refresh();
    }
  } catch (error) {
    if (form.matches('.dialog-form')) errorBox(error.message);
    else {
      const box=form.querySelector('[data-auth-error]');
      box.hidden=false;
      box.textContent=error.message;
    }
  } finally { submit.disabled=false; }
});

document.addEventListener('input',event=>{
  if (event.target.id!=='student-search' || getRoute()[1]) return;
  query=event.target.value;
  const restore=event.target.selectionStart;
  rerender(true);
  if (restore!==null) document.querySelector('#student-search')?.setSelectionRange(restore,restore);
});

dialog.addEventListener('change',event=>{
  const {name,value,form} = event.target;
  if (!form) return;
  if (name==='student') {
    const record=state.students.find(student=>student.id===value);
    const select=form.elements.namedItem('counselor');
    select.replaceChildren(new Option('Choose a counselor',''),...(record?activeLinks(record,'counselor').map(person=>new Option(person.name,person.id)):[]));
  }
  if (name==='goal-template' && value) {
    const category=state.categories.find(category=>category.templates.some(template=>template.id===value));
    const template=category?.templates.find(template=>template.id===value);
    if (template) {
      form.elements.namedItem('category').value=category.id;
      form.elements.namedItem('title').value=template.title;
      form.elements.namedItem('criteria').value=template.criteria;
    }
  }
  if (name==='share') {
    form.querySelector('[data-shared-summary]').hidden=!event.target.checked;
    form.elements.namedItem('summary').required=event.target.checked;
  }
});

dialog.addEventListener('close',()=>{
  formHandler=null;
  if(viewUrl) { URL.revokeObjectURL(viewUrl);viewUrl=null; }
});
window.addEventListener('hashchange',()=>{
  if(location.hash==='#main') return;
  query='';
  rerender();
  window.scrollTo(0,0);
});
window.addEventListener('offline',()=>{connected=false;rerender();});
window.addEventListener('online',()=>state?refresh():initialize());
document.addEventListener('visibilitychange',()=>{if(!document.hidden && state) refresh(true);});
setInterval(()=>{if(state && !document.hidden) refresh(true);},7000);

async function initialize() {
  try {
    bootstrap=await api('bootstrap');
    connected=true;
    if (bootstrap.signedIn) { await refresh(); return; }
    if (bootstrap.setup && !mobile) authView='setup';
    if (bootstrap.demo && !mobile && !sessionStorage.getItem('stillwell-visited')) {
      setToken(await api('demo',{user:'admin'}));
      sessionStorage.setItem('stillwell-visited','1');
      await refresh();
      return;
    }
  } catch { connected=false; }
  rerender();
}
if (mobile && !native && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
initialize();
