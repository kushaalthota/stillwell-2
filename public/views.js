import { icon,esc,br,roles,route,first,avatar,badge,fmt,dateText,dayText,activeLinks,linkedPeople,
  navItem,button,iconButton,linkButton,empty,panel,pageTitle,attrs } from './ui.js';

const nav = {
  admin: [
    ['Workspace',[['Overview','overview','layout-dashboard'],['Students','students','users-round'],['Counselors','counselors','contact'],['Assignments','assignments','link-2'],['Schedule','schedule','calendar-days'],['Goals','goals','target']]],
    ['Administration',[['Registrations','registrations','inbox'],['Settings','settings','settings']]]
  ],
  counselor: [
    ['Workspace',[['Overview','overview','layout-dashboard'],['My students','students','users-round'],['Schedule','schedule','calendar-days'],['Goal library','goals','target'],['Inbox','inbox','messages-square']]]
  ],
  parent: [
    ['Family',[['Overview','overview','layout-dashboard'],['My students','students','users-round'],['Schedule','schedule','calendar-days'],['Inbox','inbox','messages-square']]]
  ]
};
const tabs = {
  admin:[['Summary','summary'],['Assignments','assignments'],['Schedule','schedule'],['Goals','goals']],
  counselor:[['Summary','summary'],['Goals & progress','goals'],['Activities','activities'],['Messages','messages'],['Files','files'],['Crisis support','crisis']],
  parent:[['Summary','summary'],['Shared progress','progress'],['Activities','activities'],['Messages','messages'],['Files','files'],['Crisis support','crisis']]
};

function scheduleRows(sessions, state, managed=false) {
  if (!sessions.length) return empty('No sessions to show','Scheduled sessions will appear here.','calendar-days');
  const tz = state.school.timezone;
  return '<div class="schedule-list">'+sessions.map(session=>{
    const student = state.students.find(record=>record.id===session.student);
    const month = fmt(session.start,{month:'short',timeZone:tz});
    const day = fmt(session.start,{day:'numeric',timeZone:tz});
    const time = fmt(session.start,{hour:'numeric',minute:'2-digit',timeZone:tz});
    const details = esc(student?.name||'')+' <span aria-hidden="true">·</span> '+esc(session.counselor_name);
    return '<div class="schedule-row"><div class="date-tile"><small>'+esc(month)+'</small><b>'+esc(day)+'</b></div><div class="item-main"><strong>'+esc(session.title)+'</strong><span>'+details+'</span></div><div class="schedule-end">'+(session.canceled?badge('Canceled','sand'):'<span class="session-time">'+icon('clock',14)+esc(time)+'</span>')+(managed?iconButton('Edit session','session','pencil',attrs({student:session.student,item:session.id})):'')+'</div></div>';
  }).join('')+'</div>';
}

function allSessions(state) {
  return state.students.flatMap(record=>record.sessions).sort((a,b)=>a.start.localeCompare(b.start));
}
function upcoming(state) {
  return allSessions(state).filter(session=>!session.canceled && Date.parse(session.start)+session.duration*60000>=Date.now());
}

export function shell(state, location, body, connected, mobile) {
  const { user,school } = state;
  const [where] = location;
  const unread = state.notifications.filter(note=>!note.seen).length;
  const groups = nav[user.role];
  const sectionName = groups.flatMap(([,items])=>items).find(([,key])=>key===where)?.[0] || 'Student record';
  return '<div class="shell"><aside class="sidebar" id="sidebar"><a href="'+route('overview')+'" class="brand"><span class="brand-mark">'+icon('sprout',23)+'</span><span>Stillwell<small>School counseling</small></span></a><div class="school"><span class="school-emblem">'+icon('book-open',18)+'</span><div><strong>'+esc(school.name)+'</strong><small>'+esc(roles[user.role])+' workspace</small></div></div><nav aria-label="Main navigation">'+groups.map(([group,items])=>'<div class="nav-group"><p>'+esc(group)+'</p>'+items.map(([name,key,glyph])=>navItem(name,route(key),glyph,key===where,key==='registrations'?state.stats.pending:0)).join('')+'</div>').join('')+'</nav><div class="sidebar-bottom">'+(state.demo?'<div class="demo-note"><div class="demo-label"><span></span> Demo workspace</div><p>Fictional school data</p>'+button('Switch demo role','switch','arrow-right','text')+(state.download&&!mobile?linkButton('Download demo ZIP','/download/stillwell-demo.zip','download','text'):'')+'</div>':'')+button('Sign out','signout','log-out','text signout')+'</div></aside><button class="scrim" aria-label="Close menu" data-do="menu"></button><div class="workspace"><header class="topbar"><div class="top-left">'+iconButton('Open menu','menu','menu')+'<div class="breadcrumb">Workspace '+icon('chevron-right',13)+' <strong>'+esc(sectionName)+'</strong></div><span class="mobile-wordmark">Stillwell</span></div><div class="top-actions">'+iconButton('Search students','search','search')+'<span class="top-bell">'+iconButton('Notifications','notifications','bell')+(unread?'<span class="unread-dot"></span>':'')+'</span><span class="top-divider"></span><button class="profile" type="button" data-do="profile" aria-label="Account menu">'+avatar(user.name,0,'profile-avatar')+'<span><strong>'+esc(user.name)+'</strong><small>'+esc(roles[user.role])+'</small></span>'+icon('chevrons-up-down',14)+'</button></div></header>'+
    (!connected?'<div class="offline" role="status">'+icon('wifi-off',17)+' Connection lost. Showing the last loaded view. Changes are paused until you reconnect.</div>':'')+
    '<main id="main" tabindex="-1" class="content">'+body+'</main><footer class="footer"><span>'+icon('sprout',16)+' Stillwell</span>'+(state.download&&!mobile?'<a href="/download/stillwell-demo.zip">'+icon('download',15)+' Download demo ZIP</a>':'')+'</footer></div></div>';
}

function hero(state) {
  const {user,school}=state;
  const isAdmin=user.role==='admin';
  const label = isAdmin?'School overview':user.role==='counselor'?'Counselor workspace':'Family workspace';
  const description = isAdmin?'A clear view of students, counselors, and the support happening across your school.'
    :user.role==='counselor'?'See your assigned students, upcoming sessions, and family updates in one place.'
    :'Keep up with your child’s sessions, support plan, and updates from their counseling team.';
  const control = isAdmin?button('Add student','student','plus','hero-button')
    :linkButton('View students',route('students'),'arrow-right','hero-button');
  const secondary = isAdmin?linkButton('View schedule',route('schedule'),'calendar-days','hero-link'):'';
  return '<section class="hero"><div class="hero-copy"><div class="hero-kicker"><span></span>'+label+'</div><h1>Welcome back, '+esc(first(user.name))+'.</h1><p>'+description+'</p><div class="hero-actions">'+control+secondary+'</div></div><div class="hero-caption">'+icon('calendar-days',15)+esc(fmt(Date.now(),{weekday:'long',month:'long',day:'numeric',timeZone:school.timezone}))+'</div></section>';
}

function overview(state) {
  const { role } = state.user;
  const sessions = upcoming(state).slice(0,3);
  const schedule = panel('Upcoming sessions','A look at the next sessions on the calendar.',scheduleRows(sessions,state),linkButton('View schedule',route('schedule'),'arrow-up-right','text'), 'calendar-days');
  if (role!=='admin') {
    const messages = state.students.flatMap(student=>student.messages.filter(message=>message.author!==state.user.id).map(message=>({...message,student:student.id,name:student.name}))).sort((a,b)=>b.sent.localeCompare(a.sent)).slice(0,3);
    const updates = messages.length?'<div class="simple-rows">'+messages.map(message=>'<a class="simple-row" href="'+route('students',message.student,'messages')+'">'+avatar(message.name,0)+'<span class="item-main"><strong>'+esc(message.author_name)+'</strong><span>'+esc(message.name)+' · '+esc(message.kind==='activity'?'New activity':message.kind==='daily'?'Daily update':'Message')+'</span></span>'+icon('chevron-right',16)+'</a>').join('')+'</div>':empty('No messages yet','New messages will appear here.','messages-square');
    const studentCards=state.students.length?'<div class="student-cards">'+state.students.map((student,index)=>studentCard(student,index,role)).join('')+'</div>'
      :empty('No linked students','Student records appear after the school confirms a link.','users-round');
    return hero(state)+'<div class="dashboard-grid">'+schedule+panel('Recent messages','Your latest conversations.',updates,linkButton('Open inbox',route('inbox'),'arrow-up-right','text'),'messages-square')+'</div>'+panel(role==='parent'?'Your linked students':'Your assigned students','Open a student record to see their support workspace.',studentCards,'','users-round');
  }
  const metrics = [
    ['Active students',state.stats.students,'users-round','sage','Students receiving school support',route('students')],
    ['Active counselors',state.stats.counselors,'contact','blue','Counselors available for assignments',route('counselors')],
    ['Unassigned students',state.stats.unassigned,'link-2','sand','Students awaiting a counselor',route('assignments','unassigned')],
    ['Pending registrations',state.stats.pending,'inbox','violet','Accounts awaiting school review',route('registrations')]
  ];
  const students = state.students.filter(student=>student.active).slice(0,3);
  const studentList = students.length?'<div class="simple-rows">'+students.map((student,index)=>{
    const links = activeLinks(student,'counselor');
    return '<a href="'+route('students',student.id)+'" class="simple-row">'+avatar(student.name,index+1)+'<span class="item-main"><strong>'+esc(student.name)+'</strong><span>Grade '+esc(student.grade)+'</span></span>'+badge(links.length?links.length+' '+(links.length===1?'counselor':'counselors'):'Unassigned',links.length?'sage':'sand')+icon('chevron-right',15)+'</a>';
  }).join('')+'</div>':empty('No students yet','Add a student to start tracking assignments.','users-round');
  const activity = state.audit.length?'<div class="simple-rows">'+state.audit.slice(0,3).map(entry=>'<div class="simple-row"><span class="tile sage small">'+icon('history',16)+'</span><span class="item-main"><strong>'+esc(entry.action)+'</strong><span>'+esc(entry.actor)+'</span></span><span class="muted">'+esc(dateText(entry.created))+'</span></div>').join('')+'</div>':empty('No recent activity','Workspace changes will appear here.','history');
  return hero(state)+'<div class="section-label"><h2>Workspace at a glance</h2><span><i></i> Current school data</span></div><div class="metrics">'+metrics.map(([label,count,glyph,tone,caption,href])=>'<a class="metric" href="'+href+'"><div class="metric-top"><span class="tile '+tone+'">'+icon(glyph,20)+'</span>'+icon('arrow-up-right',17)+'</div><div class="metric-number">'+count+'</div><strong>'+label+'</strong><p>'+caption+'</p></a>').join('')+'</div><div class="dashboard-grid">'+schedule+panel('Recent students','Recently added student records.',studentList,linkButton('View students',route('students'),'arrow-up-right','text'),'users-round')+'</div>'+panel('Workspace activity','Recent school administration changes.',activity,'','history');
}

function studentCard(student,index,role) {
  const people = activeLinks(student,'counselor');
  return '<a class="student-card" href="'+route('students',student.id)+'">'+avatar(student.name,index)+'<div class="item-main"><strong>'+esc(student.name)+'</strong><span>Grade '+esc(student.grade)+'</span></div>'+icon('chevron-right',18)+'<p>'+esc(people.length?linkedPeople(people):role==='parent'?'Counselor assignment pending':'Unassigned')+'</p></a>';
}

function studentList(state, search) {
  const isAdmin = state.user.role==='admin';
  const visible = state.students.filter(student=>student.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const content = visible.length ? (isAdmin?'<div class="table-wrap"><table><thead><tr><th>Student</th><th>Grade</th><th>Assigned counselors</th><th>Status</th><th><span class="sr-only">Open</span></th></tr></thead><tbody>'+visible.map((student,index)=>{
    const links = activeLinks(student,'counselor');
    return '<tr><td><a class="cell-person" href="'+route('students',student.id)+'">'+avatar(student.name,index)+'<strong>'+esc(student.name)+'</strong></a></td><td>'+esc(student.grade)+'</td><td>'+esc(linkedPeople(links)||'Unassigned')+'</td><td>'+badge(student.active?'Active':'Archived',student.active?'sage':'sand')+'</td><td><a class="table-open" href="'+route('students',student.id)+'" aria-label="Open '+esc(student.name)+'">'+icon('chevron-right',18)+'</a></td></tr>';
  }).join('')+'</tbody></table></div>':'<div class="student-cards">'+visible.map((student,index)=>studentCard(student,index,state.user.role)).join('')+'</div>')
    :empty('No matching students','Try a different name or check your student links.','search');
  return pageTitle(isAdmin?'Students':'My students',isAdmin?'Find student records and their support teams.':'Open a student record, schedule, or support plan.',isAdmin?button('Add student','student','plus','primary'):'')+
    '<div class="list-toolbar"><label class="search-input">'+icon('search',18)+'<input type="search" id="student-search" aria-label="Search students by name" placeholder="Search students by name" value="'+esc(search)+'"></label><span class="muted">'+visible.length+' '+(visible.length===1?'student':'students')+'</span></div><section class="panel">'+content+'</section>';
}

function staffList(state) {
  const counselors = state.users.filter(person=>person.role==='counselor');
  return pageTitle('Counselors','Manage counselor accounts and active caseloads.',button('Invite counselor','invite','plus','primary',attrs({role:'counselor'})))+
    '<section class="panel"><div class="table-wrap"><table><thead><tr><th>Counselor</th><th>Active caseload</th><th>Account status</th><th>Manage</th></tr></thead><tbody>'+
    counselors.map((person,index)=>{
      const cases=state.students.filter(student=>student.active && activeLinks(student,'counselor').some(link=>link.id===person.id));
      return '<tr><td><span class="cell-person">'+avatar(person.name,index)+'<span><strong>'+esc(person.name)+'</strong><small>'+esc(person.contact)+'</small></span></span></td><td>'+cases.length+(cases.length?'<small>'+esc(cases.map(student=>student.name).join(', '))+'</small>':'')+'</td><td>'+badge(person.status,person.status==='active'?'sage':'sand')+'</td><td>'+button(person.status==='active'?'Disable':'Approve','account',person.status==='active'?'archive':'check','text',attrs({item:person.id,status:person.status==='active'?'disabled':'active'}))+'</td></tr>';
    }).join('')+'</tbody></table></div></section>';
}

function registrations(state) {
  const pending = state.users.filter(person=>person.status==='pending');
  const managed = state.users.filter(person=>person.role!=='counselor' && person.id!==state.user.id && person.status!=='pending');
  const pendingRows = pending.length?'<div class="simple-rows">'+pending.map((person,index)=>'<div class="simple-row">'+avatar(person.name,index)+'<span class="item-main"><strong>'+esc(person.name)+'</strong><span>'+roles[person.role]+' · '+esc(person.contact)+'</span></span>'+badge(person.verified?'Verified':'Awaiting verification',person.verified?'sage':'sand')+(person.verified?button('Approve','account','check','secondary',attrs({item:person.id,status:'active'})):'')+iconButton('Disable account','account','archive',attrs({item:person.id,status:'disabled'}))+'</div>').join('')+'</div>':empty('All caught up','New registrations and invitations will appear here.','inbox');
  return pageTitle('Registrations','Review contact verification and approve school access.',button('Invite account','invite','plus','primary'))+
    panel('Pending review','Approve verified accounts, then link guardians to student records.',pendingRows,'','inbox')+
    panel('Guardian and administrator accounts','Manage approved and disabled accounts.',managed.length?'<div class="simple-rows">'+managed.map((person,index)=>'<div class="simple-row">'+avatar(person.name,index)+'<span class="item-main"><strong>'+esc(person.name)+'</strong><span>'+roles[person.role]+' · '+esc(person.contact)+'</span></span>'+badge(person.status,person.status==='active'?'sage':'sand')+button(person.status==='active'?'Disable':'Approve','account','','secondary',attrs({item:person.id,status:person.status==='active'?'disabled':'active'}))+'</div>').join('')+'</div>':empty('No accounts to show','Approved accounts will appear here.','users-round'),'','users-round');
}

function assignments(state,only) {
  const students = state.students.filter(student=>student.active && (!only || !activeLinks(student,'counselor').length));
  return pageTitle('Assignments','Link counselors and verified guardians to student records.',linkButton(only?'Show all students':'Show unassigned',route('assignments',...(only?[]:['unassigned'])),'filter'))+
    panel(only?'Unassigned students':'Active students','Access follows active student links.',students.length?'<div class="simple-rows">'+students.map((student,index)=>'<div class="simple-row">'+avatar(student.name,index)+'<a class="item-main" href="'+route('students',student.id,'assignments')+'"><strong>'+esc(student.name)+'</strong><span>'+esc(linkedPeople(activeLinks(student,'counselor'))||'No active counselor')+'</span></a>'+button('Manage','link','link-2','secondary',attrs({student:student.id}))+'</div>').join('')+'</div>':empty('No students to show','Student assignments will appear here.','link-2'),'','link-2');
}
function schedule(state) {
  const admin=state.user.role==='admin';
  const future=upcoming(state);
  const past=allSessions(state).filter(session=>!future.some(up=>up.id===session.id)).reverse();
  return pageTitle('Schedule','Times shown in '+state.school.timezone.replaceAll('_',' ')+'.',admin?button('Schedule session','session','plus','primary'):'')+
    panel('Upcoming sessions','',scheduleRows(future,state,admin),'','calendar-days')+
    (past.length?panel('Past and canceled sessions','',scheduleRows(past,state,admin),'','history'):'');
}

function goalLibrary(state) {
  return pageTitle('Goal library','Organize reusable goal templates for counselors.',button('Add category','category','plus','primary'))+
    (state.categories.length?state.categories.map(category=>panel(category.title,'Goal templates in this category',
      category.templates.length?'<div class="simple-rows">'+category.templates.map(template=>'<div class="simple-row"><span class="tile small sage">'+icon('target',17)+'</span><div class="item-main"><strong>'+esc(template.title)+'</strong><span>'+esc(template.criteria)+'</span></div>'+iconButton('Edit template','template','pencil',attrs({item:template.id,category:category.id}))+'</div>').join('')+'</div>':empty('No templates yet','Add a reusable goal to this category.','target'),
      '<div class="inline-actions">'+iconButton('Edit category','category','pencil',attrs({item:category.id}))+button('Add template','template','plus','secondary',attrs({category:category.id}))+'</div>','target')).join('')
      :panel('Categories','',empty('No categories yet','Create a category to organize goal templates.','target')));
}

function linksPanel(student,role) {
  const showHistory=role==='admin';
  const links=showHistory?student.links:activeLinks(student,'counselor');
  return panel(showHistory?'Support team and guardians':'Assigned counselors',showHistory?'Active links grant access to this student.':'Contact the student’s school counseling team.',
    links.length?'<div class="simple-rows">'+links.map((link,index)=>'<div class="simple-row">'+avatar(link.name,index)+'<span class="item-main"><strong>'+esc(link.name)+'</strong><span>'+esc(roles[link.role])+(link.role==='parent' && link.verified?' · Verified guardian':'')+'</span></span>'+badge(link.ended?'Ended':link.status==='active'?'Active':link.status,link.ended?'sand':'sage')+
      (showHistory&&!link.ended?iconButton('End link','unlink','x',attrs({student:student.id,item:link.link})):'')+(role==='parent'?button('Message','message','messages-square','text',attrs({student:student.id,to:link.id})):'')+'</div>').join('')+'</div>':empty('No active support team','School staff can manage student links.','link-2'),
    showHistory&&student.active?button('Add link','link','plus','secondary',attrs({student:student.id})):'','link-2');
}

function sharedProgress(student) {
  return panel('Shared progress','Updates published by the counseling team.',student.progress.length?'<div class="stack">'+student.progress.map(entry=>'<article class="record"><div class="record-head"><strong>'+esc(entry.author_name)+'</strong><span>'+esc(dateText(entry.day))+'</span></div><p>'+br(entry.summary)+'</p></article>').join('')+'</div>':
    empty('No shared updates yet','When your counselor shares a summary, it will appear here.','clipboard-check'),'','clipboard-check');
}

function goalsFor(student,state) {
  const canEdit=student.active;
  const goals=student.goals.length?'<div class="stack">'+student.goals.map(goal=>{
    const history = student.progress.filter(entry=>entry.goal===goal.id);
    return '<article class="record"><div class="record-head"><div><div class="label">'+esc(goal.category_title)+'</div><h3>'+esc(goal.title)+'</h3></div>'+badge(goal.achieved?'Achieved':'In progress',goal.achieved?'sage':'blue')+'</div><p>'+esc(goal.criteria)+'</p><p class="muted">'+esc(dateText(goal.start))+' → '+esc(dateText(goal.target))+'</p><div class="inline-actions">'+(canEdit?button('Edit goal','goal','pencil','text',attrs({student:student.id,item:goal.id})):'')+
      (state.user.role==='counselor'?button('Log progress','progress','plus','secondary',attrs({student:student.id,item:goal.id})):'')+'</div>'+
      (history.length?'<details class="history"><summary>Progress history ('+history.length+')</summary>'+history.map(entry=>'<div class="history-item"><strong>'+esc(dateText(entry.day))+' · '+esc(entry.author_name)+'</strong><p>'+br(entry.notes)+'</p>'+(entry.summary?'<p><b>Shared summary</b><br>'+br(entry.summary)+'</p>':'')+'</div>').join('')+'</details>':'')+'</article>';
  }).join('')+'</div>':empty('No goals yet','Set a measurable goal for this student.','target');
  return panel('Student goals','Set targets and review progress in the staff workspace.',goals,canEdit?button('Add goal','goal','plus','secondary',attrs({student:student.id})):'','target');
}

const renderFiles = files => files.length?'<div class="file-links">'+files.map(file=>button(file.name,'file',file.mime.startsWith('audio')?'headphones':'paperclip','secondary',attrs({item:file.id}))).join('')+'</div>':'';

function activities(student,role) {
  return panel('Practice activities','Activities from the student’s counseling team.',student.activities.length?'<div class="stack">'+student.activities.map(activity=>{
    const message=student.messages.find(message=>message.activity===activity.id && message.kind==='activity');
    return '<article class="record"><div class="record-head"><h3>'+esc(activity.title)+'</h3>'+(activity.due?badge('Due '+dateText(activity.due),'sand'):'')+'</div><p>'+br(activity.instructions)+'</p>'+renderFiles(activity.files)+
      (role==='parent' && message?button('Reply to activity','message','messages-square','secondary',attrs({student:student.id,to:message.counselor,activity:activity.id})):'')+'</article>';
  }).join('')+'</div>':empty('No activities yet','Practice activities will appear here when a counselor sends them.','clipboard-list'),
    role==='counselor'?button('New activity','activity','plus','secondary',attrs({student:student.id})):'','clipboard-list');
}

const kindNames={daily:'Daily update',activity:'Activity','activity reply':'Activity reply',message:'Message'};
function messagesPanel(student,state) {
  const role=state.user.role;
  const messageRows=student.messages.length?'<div class="stack">'+student.messages.map(message=>'<article class="record message"><div class="record-head"><div class="cell-person">'+avatar(message.author_name,message.author===state.user.id?0:2)+'<div><strong>'+esc(message.author_name)+'</strong><small>'+esc(kindNames[message.kind]||'Message')+' · '+esc(dateText(message.sent))+'</small></div></div>'+
    (message.author!==state.user.id?button('Reply','message','arrow-right','text',attrs({student:student.id,to:role==='counselor'?message.author:message.counselor,activity:message.activity||''})):'')+
    '</div><p>'+br(message.body)+'</p>'+renderFiles(message.files)+'</article>').join('')+'</div>':empty('No messages yet','Questions, replies, and daily updates will appear here.','messages-square');
  return panel('Messages','Private communication about this student.',messageRows,
    '<div class="inline-actions">'+button('New message','message','plus','secondary',attrs({student:student.id}))+(role==='parent'?button('Daily update','daily','clipboard-list','primary',attrs({student:student.id})):'')+'</div>','messages-square');
}

function filesPanel(student) {
  const files=[...new Map([...student.messages.flatMap(message=>message.files),...student.plans.flatMap(plan=>plan.files)].map(file=>[file.id,file])).values()];
  return panel('Shared files','Files shared through messages, activities, and crisis plans.',files.length?'<div class="stack">'+renderFiles(files)+'</div>':empty('No shared files yet','Attach a file when sending a message or activity.','folder-open'),'','folder-open');
}
function crisis(student,state) {
  const isParent=state.user.role==='parent';
  const plan=student.plans.find(plan=>plan.status==='published');
  const drafts=student.plans.filter(plan=>plan.status==='draft');
  const approved=plan?'<article class="record crisis-plan"><div class="record-head"><div><h3>Individualized support plan</h3><p class="muted">'+esc(plan.author_name)+' · Updated '+esc(dateText(plan.updated))+'</p></div>'+badge('Published')+'</div><div class="plan-section"><h4>Early signs to notice</h4><p>'+br(plan.signs)+'</p></div><div class="plan-section"><h4>Steps to try</h4><ol>'+plan.steps.split('\n').filter(line=>line.trim()).map(line=>'<li>'+esc(line)+'</li>').join('')+'</ol></div><div class="plan-section"><h4>What to avoid</h4><p>'+br(plan.avoid)+'</p></div><div class="plan-section"><h4>When to seek additional help</h4><p>'+br(plan.help)+'</p></div>'+renderFiles(plan.files)+'</article>'
    :empty('No published plan yet','An assigned counselor can publish an individualized support plan.','shield-heart');
  const draftList=!isParent && drafts.length?'<div class="stack">'+drafts.map(draft=>'<article class="record"><div class="record-head"><div><strong>Plan draft '+draft.version+'</strong><p class="muted">Updated '+esc(dateText(draft.updated))+'</p></div>'+button('Continue editing','plan','pencil','secondary',attrs({student:student.id,item:draft.id}))+'</div></article>').join('')+'</div>':'';
  const contacts=activeLinks(student,'counselor');
  const contact=contacts.find(link=>link.id===plan?.author) || contacts[0];
  const help='<div class="help-note"><span class="tile sand">'+icon('circle-alert',22)+'</span><div><strong>Urgent help</strong><p>'+br(state.school.urgent)+'</p><p>Messages are not monitored for emergencies.</p>'+(isParent&&contact?button('Message counselor','message','messages-square','primary',attrs({student:student.id,to:contact.id})):'')+'</div></div>';
  return panel('Crisis support & regulation','Strategies and contact information for this student.',help+draftList+'<div class="stack">'+approved+'</div>',isParent?'':button('New plan version','plan','plus','secondary',attrs({student:student.id})),'shield-heart');
}

function studentDetail(student,state,section) {
  const {role}=state.user;
  const isAdmin=role==='admin';
  const isParent=role==='parent';
  const key=student.id;
  const controls=isAdmin?'<div class="inline-actions">'+button('Edit student','student','pencil','secondary',attrs({student:key}))+(student.active?iconButton('Archive student','archive','archive',attrs({student:key})):'')+'</div>':
    isParent?button('Daily update','daily','clipboard-list','primary',attrs({student:key})):'';
  const head='<a class="back-link" href="'+route('students')+'">'+icon('arrow-left',17)+' '+(isAdmin?'Students':'My students')+'</a><div class="student-heading">'+avatar(student.name,0,'large')+pageTitle(student.name,'Grade '+student.grade+(student.active?'':' · Archived'),controls)+'</div>'+
    '<nav class="tabs" aria-label="Student sections">'+tabs[role].map(([title,tab])=>'<a href="'+route('students',key,tab)+'"'+(section===tab?' class="selected" aria-current="page"':'')+'>'+esc(title)+'</a>').join('')+'</nav>';
  const scheduleBlock=panel('Student schedule','Times shown in '+state.school.timezone.replaceAll('_',' ')+'.',scheduleRows(student.sessions,state,isAdmin),isAdmin&&student.active?button('Add session','session','plus','secondary',attrs({student:key})):'','calendar-days');
  const views={
    summary:()=> (isParent?'<a class="crisis-banner" href="'+route('students',key,'crisis')+'"><span class="tile sage">'+icon('shield-heart',22)+'</span><div><strong>Crisis support & regulation</strong><p>Open the support plan and contact the counselor.</p></div>'+icon('chevron-right',20)+'</a>':'')+
      '<div class="dashboard-grid">'+linksPanel(student,role)+scheduleBlock+'</div>'+(isParent?sharedProgress(student):''),
    assignments:()=>linksPanel(student,role),
    schedule:()=>scheduleBlock,
    goals:()=>goalsFor(student,state),
    progress:()=>sharedProgress(student),
    activities:()=>activities(student,role),
    messages:()=>messagesPanel(student,state),
    files:()=>filesPanel(student),
    crisis:()=>crisis(student,state)
  };
  const allowed=tabs[role].some(([,tab])=>tab===section);
  return head+(allowed?views[section]():empty('Section unavailable','Open a section from your student record.','shield-heart'));
}
function inbox(state) {
  const students=state.students.filter(student=>student.messages.length);
  return pageTitle('Inbox','Open a student’s conversation or shared activity.')+
    (students.length?students.map(student=>panel(student.name,'Latest communication about this student.',
      '<div class="simple-rows">'+student.messages.slice(0,4).map(message=>'<a class="simple-row" href="'+route('students',student.id,'messages')+'">'+avatar(message.author_name,2)+'<span class="item-main"><strong>'+esc(message.author_name)+'</strong><span>'+esc(kindNames[message.kind])+' · '+esc(dateText(message.sent))+'</span></span>'+icon('chevron-right',17)+'</a>').join('')+'</div>',linkButton('Open conversation',route('students',student.id,'messages'),'arrow-up-right','text'),'messages-square')).join('')
      :panel('Conversations','',empty('No conversations yet','Messages appear when a family or counselor contacts you.','messages-square')));
}
function schoolSettings(state) {
  return pageTitle('School settings','Configure how this school uses Stillwell.')+
    panel(state.school.name,'Scheduling, daily updates, and urgent help.','<div class="stack"><div class="record"><h3>School time zone</h3><p>'+esc(state.school.timezone)+'</p></div><div class="record"><h3>Urgent-help instructions</h3><p>'+br(state.school.urgent)+'</p></div><div class="record"><h3>Daily update questions</h3><ul>'+state.school.questions.map(question=>'<li>'+esc(question)+'</li>').join('')+'</ul></div><div class="record"><h3>Audit retention</h3><p>'+state.school.retention_days+' days</p></div></div>',button('Edit settings','settings','pencil','secondary'),'settings');
}

export function view(state,location,query) {
  const [name,key,section='summary']=location;
  const admin=state.user.role==='admin';
  if (name==='overview') return overview(state);
  if (name==='students' && !key) return studentList(state,query);
  if (name==='students' && key) {
    const student=state.students.find(student=>student.id===key);
    return student?studentDetail(student,state,section):pageTitle('Student unavailable','This student record is unavailable to your account.',linkButton('View students',route('students'),'arrow-left'));
  }
  if (name==='schedule') return schedule(state);
  if (name==='goals' && state.user.role!=='parent') return goalLibrary(state);
  if (name==='counselors' && admin) return staffList(state);
  if (name==='assignments' && admin) return assignments(state,key==='unassigned');
  if (name==='registrations' && admin) return registrations(state);
  if (name==='settings' && admin) return schoolSettings(state);
  if (name==='inbox' && !admin) return inbox(state);
  return pageTitle('Page unavailable','Choose an available page in your workspace.',linkButton('Go to overview',route('overview'),'arrow-left'));
}
