import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { id, now } from './db.mjs';

export function demand(condition, message = 'This record is unavailable to your account.', status = 403) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
export const notFound = () => demand(false, 'This record is unavailable to your account.', 404);
export const clean = (value, max = 250) => typeof value === 'string' ? value.trim().slice(0,max) : '';
export function required(value, label, max) {
  const text = clean(value, max);
  demand(text, label + ' is required.', 400);
  return text;
}
export const calendarDay = value => {
  demand(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value, 'Enter a valid date.', 400);
  return value;
};

export function zonedStart(value, timezone) {
  demand(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value), 'Choose a session date and time.', 400);
  const wall = Date.parse(value+'Z');
  const parts = new Intl.DateTimeFormat('sv-SE',{timeZone:timezone,dateStyle:'short',timeStyle:'short'});
  const localAt = instant => parts.format(new Date(instant)).replace(' ','T');
  demand(Number.isFinite(wall), 'Choose a valid session date and time.', 400);
  const offsets = new Set([-1,0,1].map(day => {
    const sample = wall + day * 86400000;
    return Date.parse(localAt(sample)+'Z') - sample;
  }));
  const instants = [...offsets].map(offset => wall-offset).filter(instant => localAt(instant) === value);
  demand(instants.length === 1, 'This time is skipped or repeated by a clock change. Choose another time.', 400);
  return new Date(instants[0]).toISOString();
}

const media = {
  'image/jpeg': b => b[0]===255 && b[1]===216 && b[2]===255,
  'image/png': b => b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
  'image/webp': b => b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP',
  'application/pdf': b => b.toString('ascii',0,5)==='%PDF-',
  'video/mp4': b => b.toString('ascii',4,8)==='ftyp',
  'video/webm': b => b.subarray(0,4).equals(Buffer.from([26,69,223,163])),
  'audio/mpeg': b => b.toString('ascii',0,3)==='ID3' || (b[0]===255 && (b[1]&224)===224),
  'audio/wav': b => b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WAVE',
  'audio/mp4': b => b.toString('ascii',4,8)==='ftyp'
};
const MAX_FILE = 8 * 1024 * 1024;
const fileColumns = 'id,student,target_type,target_id,name,mime';

export function portal(db, config) {
  const run = (sql,...args) => db.prepare(sql).run(...args);
  const all = (sql,...args) => db.prepare(sql).all(...args);
  const get = (sql,...args) => db.prepare(sql).get(...args);
  const schoolOf = user => get('SELECT * FROM schools WHERE id=?',user.school);
  const admin = user => demand(user.role==='admin' && user.channel==='web', 'Administration is available in the web workspace.');
  const staff = user => demand(user.role==='admin' && user.channel==='web' || user.role==='counselor');
  const counselor = user => demand(user.role==='counselor');
  const studentList = user => user.role==='admin' && user.channel==='web'
    ? all('SELECT * FROM students WHERE school=? ORDER BY rowid DESC',user.school)
    : all(`SELECT s.* FROM students s WHERE school=? AND active=1 AND EXISTS
      (SELECT 1 FROM links WHERE student=s.id AND user_id=? AND kind=? AND ended IS NULL) ORDER BY name`,user.school,user.id,user.role);
  const student = (user,key) => {
    const row = get('SELECT * FROM students WHERE id=? AND school=?',key,user.school);
    if (!row) return notFound();
    if (user.role==='admin' && user.channel==='web') return row;
    if (!row.active || !get('SELECT 1 FROM links WHERE student=? AND user_id=? AND kind=? AND ended IS NULL',key,user.id,user.role)) return notFound();
    return row;
  };
  const activeCounselor = (key,person,school) => get(`SELECT u.id FROM links l JOIN users u ON u.id=l.user_id
    WHERE l.student=? AND l.user_id=? AND l.ended IS NULL AND l.kind='counselor' AND u.school=? AND u.status='active'`,key,person,school);
  const participants = (key,kind) => all(`SELECT u.id FROM links l JOIN users u ON u.id=l.user_id
    WHERE l.student=? AND l.kind=? AND l.ended IS NULL AND u.status='active'`,key,kind);
  const log = (user,action,record) => run('INSERT INTO audit VALUES (?,?,?,?,?,?)',id(),user.school,user.id,action,record,now());
  function notify(userId,key,message=null) {
    run('INSERT INTO notifications (id,user_id,student,title,created,message) VALUES (?,?,?,?,?,?)',id(),userId,key,'You have a new portal update.',now(),message);
  }
  function messageScope(user,row,key) {
    if (!row || user.role==='admin') return false;
    if (!activeCounselor(key,row.counselor,user.school)) return false;
    return user.role==='counselor' ? row.counselor===user.id
      : row.author===user.id || row.author===row.counselor && (!row.recipient || row.recipient===user.id);
  }
  const messagesFor = (user,key) => user.role==='admin' ? [] : all(`SELECT m.*,c.counselor,u.name AS author_name
    FROM messages m JOIN conversations c ON m.conversation=c.id JOIN users u ON m.author=u.id
    WHERE c.student=? ORDER BY m.sent DESC,m.rowid DESC`,key).filter(row=>messageScope(user,row,key));
  const fileMeta = (type,key) => all('SELECT '+fileColumns+' FROM attachments WHERE target_type=? AND target_id=? ORDER BY rowid',type,key);
  const latestPlan = key => get("SELECT * FROM plans WHERE student=? AND status='published' ORDER BY updated DESC,version DESC LIMIT 1",key);
  function visiblePlan(user, plan) {
    if (!plan || user.role==='admin') return false;
    if (user.role==='parent') return latestPlan(plan.student)?.id===plan.id;
    return plan.status==='published' || plan.author===user.id;
  }
  function file(user, key) {
    const row = get('SELECT * FROM attachments WHERE id=?',key);
    if (!row) return notFound();
    student(user,row.student);
    if (row.target_type==='plan' && !visiblePlan(user,get('SELECT * FROM plans WHERE id=?',row.target_id))) return notFound();
    if (row.target_type==='message' && !messagesFor(user,row.student).some(message=>message.id===row.target_id)) return notFound();
    const data = Buffer.from(row.content);
    const decipher = createDecipheriv('aes-256-gcm',config.fileKey,data.subarray(0,12));
    decipher.setAuthTag(data.subarray(12,28));
    return { ...row, content: Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]) };
  }

  function saveFiles(key,type,target,files) {
    if (files===undefined) return;
    demand(Array.isArray(files) && files.length<=3,'Choose up to three files.',400);
    for (const file of files) {
      const name = required(file?.name,'File name',120).replace(/[\x00-\x1f\x7f/\\"]/g,'_');
      const mime = clean(file.mime,40);
      demand(typeof file.data==='string' && file.data.length<=Math.ceil(MAX_FILE/3)*4 && /^[\w+/]+={0,2}$/.test(file.data),'Each attachment must be 8 MB or smaller.',400);
      const bytes = Buffer.from(file.data,'base64');
      demand(bytes.length<=MAX_FILE && bytes.length>=8 && Object.hasOwn(media,mime) && media[mime](bytes),'Use a supported photo, video, PDF or plan audio file.',400);
      demand(!mime.startsWith('audio/') || type==='plan','Audio attachments are available for crisis support plans.',400);
      demand(!bytes.includes(Buffer.from('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')),'The attachment was rejected by the file safety check.',400);
      if (config.scanCommand) {
        const scan = spawnSync(config.scanCommand,['--no-summary','-'],{input:bytes,timeout:12000,maxBuffer:4096});
        demand(scan.status!==1,'The attachment was rejected by the file safety scan.',400);
        demand(scan.status===0,'File scanning is temporarily unavailable. Please retry.',503);
      }
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm',config.fileKey,iv);
      const ciphertext = Buffer.concat([cipher.update(bytes),cipher.final()]);
      run('INSERT INTO attachments VALUES (?,?,?,?,?,?,?)',id(),key,type,target,name,mime,Buffer.concat([iv,cipher.getAuthTag(),ciphertext]));
    }
  }

  function detail(user,key) {
    const record = student(user,key);
    const isAdmin = user.role==='admin';
    const isParent = user.role==='parent';
    const contacts = all(`SELECT l.id AS link,l.ended,l.started,u.id,u.name,u.role,u.status,u.verified
      FROM links l JOIN users u ON u.id=l.user_id WHERE l.student=? ORDER BY l.rowid DESC`,key);
    const messages = messagesFor(user,key).map(message=>({...message,files:fileMeta('message',message.id)}));
    const activityIds = new Set(messages.map(message=>message.activity).filter(Boolean));
    const plans = isAdmin ? [] : isParent ? [latestPlan(key)].filter(Boolean)
      : all('SELECT * FROM plans WHERE student=? ORDER BY updated DESC,version DESC',key).filter(plan=>visiblePlan(user,plan));
    return {
      ...record,
      links: isAdmin ? contacts : contacts.filter(link=>!link.ended && link.status==='active' && (link.role==='counselor' || !isParent)),
      sessions: all(`SELECT s.*,u.name AS counselor_name FROM sessions s JOIN users u ON u.id=s.counselor
        WHERE s.student=? ORDER BY s.start`,key).filter(session=>isAdmin || !session.canceled && activeCounselor(key,session.counselor,user.school) && (isParent || session.counselor===user.id)),
      goals: isParent ? [] : all(`SELECT g.*,c.title AS category_title FROM goals g JOIN categories c ON c.id=g.category WHERE g.student=? ORDER BY g.rowid DESC`,key),
      progress: isParent
        ? all(`SELECT p.id,p.day,p.summary,u.name AS author_name FROM progress p JOIN users u ON p.author=u.id
          WHERE p.student=? AND p.summary<>'' ORDER BY p.day DESC,p.rowid DESC`,key)
        : all(`SELECT p.*,u.name AS author_name FROM progress p JOIN users u ON p.author=u.id
          WHERE p.student=? ORDER BY p.day DESC,p.rowid DESC`,key),
      activities: isAdmin ? [] : all('SELECT * FROM activities WHERE student=? ORDER BY created DESC',key).filter(item=>activityIds.has(item.id)).map(item=>({
        ...item, files:messages.find(message=>message.activity===item.id)?.files || []
      })),
      messages,
      plans: plans.map(plan=>({...plan,author_name:get('SELECT name FROM users WHERE id=?',plan.author)?.name,files:fileMeta('plan',plan.id)}))
    };
  }
  function state(user) {
    const school = schoolOf(user);
    const { id:userId, name, role, channel } = user;
    const records = studentList(user).map(row=>detail(user,row.id));
    const notifications = all('SELECT * FROM notifications WHERE user_id=? ORDER BY created DESC,rowid DESC LIMIT 50',user.id)
      .filter(note=>!note.student || records.some(record=>record.id===note.student && (!note.message || record.messages.some(message=>message.id===note.message))));
    const response = { user:{id:userId,name,role,channel}, school:{...school,questions:JSON.parse(school.questions)},
      students:records, notifications, demo:config.demo, download:config.demo && Boolean(config.demoZip) };
    if (role!=='parent') response.categories = all('SELECT * FROM categories WHERE school=? ORDER BY title',user.school)
      .map(category=>({...category,templates:all('SELECT * FROM templates WHERE category=? ORDER BY title',category.id)}));
    if (role==='admin') {
      const users = all('SELECT id,name,contact,role,status,verified FROM users WHERE school=? ORDER BY rowid',user.school);
      const active = records.filter(record=>record.active);
      response.users = users;
      response.stats = {
        students:active.length,
        counselors:users.filter(person=>person.role==='counselor' && person.status==='active').length,
        unassigned:active.filter(record=>!record.links.some(link=>!link.ended && link.role==='counselor' && link.status==='active')).length,
        pending:users.filter(person=>person.status==='pending').length
      };
      response.audit = all(`SELECT a.id,a.action,a.created,u.name AS actor FROM audit a JOIN users u ON u.id=a.actor
        WHERE a.school=? ORDER BY a.created DESC,a.rowid DESC LIMIT 30`,user.school);
    }
    return response;
  }

  function postMessage(user,key,to,kind,body,activity=null,upload) {
    const senderIsParent = user.role==='parent';
    const assigned = senderIsParent ? to : user.id;
    demand(activeCounselor(key,assigned,user.school),'Choose an active assigned counselor.',400);
    const recipient = senderIsParent ? null : to || null;
    if (recipient) demand(participants(key,'parent').some(person=>person.id===recipient),'Choose a verified guardian.',400);
    run('INSERT INTO conversations VALUES (?,?,?) ON CONFLICT (student,counselor) DO NOTHING',id(),key,assigned);
    const thread = get('SELECT id FROM conversations WHERE student=? AND counselor=?',key,assigned).id;
    const message = id();
    run('INSERT INTO messages VALUES (?,?,?,?,?,?,?,?)',message,thread,user.id,kind,body,activity,now(),recipient);
    saveFiles(key,'message',message,upload);
    const readers = senderIsParent ? [{id:assigned}] : recipient ? [{id:recipient}] : participants(key,'parent');
    for (const person of readers) notify(person.id,key,message);
    return { id:message };
  }

  function action(user,route,body) {
    const [area,key,item] = route.split('/').filter(Boolean);
    if (area==='students') {
      admin(user);
      const studentId = key || id();
      if (key) student(user,key);
      if (key && body.archive===true) {
        run('UPDATE students SET active=0 WHERE id=?',key);
        run('UPDATE links SET ended=? WHERE student=? AND ended IS NULL',now(),key);
        run('UPDATE sessions SET canceled=1 WHERE student=? AND start>=?',key,now());
        log(user,'Student archived',key);
        return { id:key };
      }
      const name = required(body.name,'Student name');
      const grade = required(body.grade,'Year or grade',35);
      if (key) run('UPDATE students SET name=?,grade=? WHERE id=?',name,grade,key);
      else run('INSERT INTO students (id,school,name,grade) VALUES (?,?,?,?)',studentId,user.school,name,grade);
      log(user,key?'Student details updated':'Student added',studentId);
      return { id:studentId };
    }
    if (area==='accounts' && key) {
      admin(user);
      const target = get('SELECT * FROM users WHERE id=? AND school=?',key,user.school);
      if (!target) return notFound();
      demand(target.id!==user.id,'Choose an account other than your own.',400);
      const status = body.status;
      demand(status==='disabled' || status==='active' && target.verified,'Contact verification is required before approval.',400);
      run('UPDATE users SET status=? WHERE id=?',status,key);
      if (status==='disabled') {
        run('DELETE FROM auth WHERE user_id=?',key);
        run('UPDATE links SET ended=? WHERE user_id=? AND ended IS NULL',now(),key);
        run('UPDATE sessions SET canceled=1 WHERE counselor=? AND start>=?',key,now());
      }
      log(user,status==='active'?'Account approved':'Account disabled',key);
      return { id:key };
    }
    if (area==='links') {
      admin(user);
      const record = student(user,key);
      demand(record.active,'Archived students cannot receive new assignments.',400);
      if (item) {
        const link = get('SELECT * FROM links WHERE id=? AND student=? AND ended IS NULL',item,key);
        if (!link) return notFound();
        run('UPDATE links SET ended=? WHERE id=?',now(),item);
        if (link.kind==='counselor') run('UPDATE sessions SET canceled=1 WHERE student=? AND counselor=? AND start>=?',key,link.user_id,now());
        log(user,link.kind==='parent'?'Guardian link ended':'Counselor assignment ended',key);
        return { id:item };
      }
      const person = get("SELECT * FROM users WHERE id=? AND school=? AND status='active' AND verified=1",clean(body.user),user.school);
      demand(person && ['counselor','parent'].includes(person.role),'Choose a verified, active counselor or guardian.',400);
      demand(!get('SELECT 1 FROM links WHERE student=? AND user_id=? AND ended IS NULL',key,person.id),'This person already has an active link.',409);
      const link = id();
      run('INSERT INTO links (id,student,user_id,kind,started) VALUES (?,?,?,?,?)',link,key,person.id,person.role,now());
      log(user,person.role==='parent'?'Guardian linked to student':'Counselor linked to student',key);
      return { id:link };
    }
    if (area==='sessions') {
      admin(user);
      const school = schoolOf(user);
      const record = student(user,key);
      const previous = item ? get('SELECT * FROM sessions WHERE id=? AND student=?',item,key) : null;
      if (item && !previous) return notFound();
      if (body.cancel===true && previous) {
        run('UPDATE sessions SET canceled=1 WHERE id=?',item);
        log(user,'Session canceled',item);
        return { id:item };
      }
      const assigned = clean(body.counselor);
      demand(record.active && activeCounselor(key,assigned,user.school),'Choose a counselor assigned to this active student.',400);
      const start = zonedStart(body.start,school.timezone);
      const duration = Number(body.duration);
      demand(Number.isInteger(duration) && duration>=5 && duration<=240,'Choose a duration from 5 to 240 minutes.',400);
      const end = new Date(Date.parse(start)+duration*60000).toISOString();
      const conflict = get(`SELECT 1 FROM sessions WHERE canceled=0 AND id<>? AND (student=? OR counselor=?)
        AND start<? AND julianday(start)+duration/1440.0>julianday(?)`,item||'',key,assigned,end,start);
      demand(!conflict,'This overlaps another session for the student or counselor.',409);
      const title = required(body.title,'Session title');
      const type = required(body.type,'Session type',60);
      if (item) run('UPDATE sessions SET counselor=?,title=?,start=?,duration=?,type=?,canceled=0 WHERE id=?',assigned,title,start,duration,type,item);
      else run('INSERT INTO sessions (id,student,counselor,title,start,duration,type) VALUES (?,?,?,?,?,?,?)',body.newId,key,assigned,title,start,duration,type);
      log(user,item?'Session updated':'Session scheduled',item||body.newId);
      for (const person of [...participants(key,'parent'),{id:assigned}]) notify(person.id,key);
      return { id:item||body.newId };
    }
    if (area==='categories') {
      staff(user);
      const title = required(body.title,'Category name');
      demand(!get('SELECT 1 FROM categories WHERE school=? AND title=? AND id<>?',user.school,title,key||''),'This category already exists.',409);
      if (key) {
        demand(get('SELECT 1 FROM categories WHERE id=? AND school=?',key,user.school));
        run('UPDATE categories SET title=? WHERE id=?',title,key);
      } else run('INSERT INTO categories VALUES (?,?,?)',body.newId,user.school,title);
      return { id:key||body.newId };
    }
    if (area==='templates') {
      staff(user);
      demand(get('SELECT 1 FROM categories WHERE id=? AND school=?',key,user.school));
      const fields = [required(body.title,'Template title'),required(body.criteria,'Completion criteria',3000)];
      if (item) {
        if (!get('SELECT 1 FROM templates WHERE id=? AND category=?',item,key)) return notFound();
        run('UPDATE templates SET title=?,criteria=? WHERE id=?',...fields,item);
      } else run('INSERT INTO templates VALUES (?,?,?,?)',body.newId,key,...fields);
      return { id:item||body.newId };
    }
    if (area==='goals') {
      staff(user);
      demand(student(user,key).active);
      const category = clean(body.category);
      demand(get('SELECT 1 FROM categories WHERE id=? AND school=?',category,user.school),'Choose a goal category.',400);
      const start = calendarDay(body.start);
      const target = calendarDay(body.target);
      demand(target>=start,'The target date must be on or after the start date.',400);
      const fields = [category,required(body.title,'Goal title'),required(body.criteria,'Completion criteria',3000),start,target];
      if (item) {
        if (!get('SELECT 1 FROM goals WHERE id=? AND student=?',item,key)) return notFound();
        run('UPDATE goals SET category=?,title=?,criteria=?,start=?,target=? WHERE id=?',...fields,item);
      } else run('INSERT INTO goals (id,student,category,title,criteria,start,target) VALUES (?,?,?,?,?,?,?)',body.newId,key,...fields);
      log(user,item?'Goal updated':'Goal added',item||body.newId);
      return { id:item||body.newId };
    }
    if (area==='progress') {
      counselor(user);
      student(user,key);
      if (!get('SELECT 1 FROM goals WHERE id=? AND student=?',item,key)) return notFound();
      const summary = body.share===true ? required(body.summary,'Parent-facing summary',3000) : '';
      run('INSERT INTO progress VALUES (?,?,?,?,?,?,?)',body.newId,key,item,user.id,calendarDay(body.day),required(body.notes,'Progress notes',3000),summary);
      if (body.achieved===true) run('UPDATE goals SET achieved=1 WHERE id=?',item);
      if (summary) for (const person of participants(key,'parent')) notify(person.id,key);
      log(user,'Goal progress recorded',item);
      return { id:body.newId };
    }
    if (area==='activities') {
      counselor(user);
      student(user,key);
      const title = required(body.title,'Activity title');
      run('INSERT INTO activities VALUES (?,?,?,?,?,?,?)',body.newId,key,user.id,title,required(body.instructions,'Instructions',4000),body.due?calendarDay(body.due):null,now());
      postMessage(user,key,null,'activity','New activity: '+title,body.newId,body.files);
      log(user,'Activity sent',body.newId);
      return { id:body.newId };
    }
    if (area==='messages' || area==='daily') {
      demand(user.role==='parent' || user.role==='counselor' && area==='messages');
      student(user,key);
      let content;
      if (area==='daily') {
        const questions = JSON.parse(schoolOf(user).questions);
        demand(Array.isArray(body.answers) && body.answers.length===questions.length,'Review the daily update questions.',400);
        const answers = body.answers.map(answer=>clean(answer,1500));
        demand(answers.some(Boolean),'Enter at least one answer.',400);
        content = questions.map((question,index)=>[question,answers[index]]).filter(([,answer])=>answer).map(([question,answer])=>question+'\n'+answer).join('\n\n');
      } else {
        content = clean(body.body,4000);
        demand(content || Array.isArray(body.files) && body.files.length,'Enter a message or attach a file.',400);
      }
      const reference = clean(body.activity) || null;
      if (reference) demand(messagesFor(user,key).some(message=>message.activity===reference && (user.role==='counselor' || message.counselor===body.to)),'Choose an activity from this conversation.',400);
      const result = postMessage(user,key,clean(body.to),area==='daily'?'daily':reference?'activity reply':'message',content,reference,body.files);
      log(user,area==='daily'?'Daily update submitted':'Message sent',result.id);
      return result;
    }
    if (area==='plans') {
      counselor(user);
      student(user,key);
      const version = get('SELECT coalesce(max(version),0)+1 AS next FROM plans WHERE student=?',key).next;
      const draft = item ? get("SELECT * FROM plans WHERE id=? AND student=? AND status='draft' AND author=?",item,key,user.id) : null;
      if (item && !draft) return notFound();
      const status = body.publish===true?'published':'draft';
      const fields = [required(body.signs,'Early signs',3000),required(body.steps,'Support steps',4000),required(body.avoid,'What to avoid',3000),required(body.help,'When to seek help',3000),status,now()];
      if (draft) run('UPDATE plans SET signs=?,steps=?,avoid=?,help=?,status=?,updated=? WHERE id=?',...fields,item);
      else run('INSERT INTO plans VALUES (?,?,?,?,?,?,?,?,?,?)',body.newId,key,user.id,version,...fields);
      saveFiles(key,'plan',item||body.newId,body.files);
      if (status==='published') for (const person of participants(key,'parent')) notify(person.id,key);
      log(user,status==='published'?'Crisis plan published':'Crisis plan draft saved',item||body.newId);
      return { id:item||body.newId };
    }
    if (area==='settings') {
      admin(user);
      const timezone = required(body.timezone,'School time zone',80);
      try { new Intl.DateTimeFormat('en',{timeZone:timezone}).format(); } catch { demand(false,'Enter a valid IANA time zone, such as America/New_York.',400); }
      const questions = required(body.questions,'Daily update questions',1200).split('\n').map(question=>clean(question,160)).filter(Boolean);
      demand(questions.length<=6,'Enter up to six daily update questions.',400);
      const retention = Number(body.retention);
      demand(Number.isInteger(retention) && retention>=30 && retention<=3650,'Choose audit retention between 30 and 3650 days.',400);
      run('UPDATE schools SET urgent=?,questions=?,timezone=?,retention_days=? WHERE id=?',required(body.urgent,'Urgent-help instructions',4000),JSON.stringify(questions),timezone,retention,user.school);
      log(user,'School settings updated',user.school);
      return { id:user.school };
    }
    if (area==='notifications') {
      run('UPDATE notifications SET seen=1 WHERE user_id=?',user.id);
      return {};
    }
    return notFound();
  }

  return { state, student, detail, file, action, messagesFor, studentList };
}
