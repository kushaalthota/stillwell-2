import { createServer } from 'node:http';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { chmodSync, createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, seed, transaction, now, id, passwordHash, verifyPassword } from './db.mjs';
import { portal, demand, clean, required, notFound } from './portal.mjs';

const root = fileURLToPath(new URL('../public/',import.meta.url));
const hash = value => createHash('sha256').update(value).digest('hex');
const CONTENT = { '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2' };
const COOKIE = 'stillwell_session';
const WEEK = 7*86400;
const UPLOAD_REQUEST_MAX = 34*1024*1024;

function keyFor(path, provided) {
  if (provided) {
    demand(/^[a-fA-F0-9]{64}$/.test(provided),'FILE_KEY must contain 64 hexadecimal characters.',500);
    return Buffer.from(provided,'hex');
  }
  if (path===':memory:') return randomBytes(32);
  const location = path+'.key';
  try { writeFileSync(location,randomBytes(32),{flag:'wx',mode:0o600}); } catch (error) {
    if (error.code!=='EEXIST') throw error;
  }
  return readFileSync(location);
}

function contactValue(value) {
  const contact = required(value,'Email address or phone number',160).toLowerCase().replace(/^\+.*$/, number=>number.replace(/[\s()-]/g,''));
  demand(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact) || /^\+[1-9]\d{7,14}$/.test(contact),'Enter an email address or a phone number with country code.',400);
  return contact;
}
const makePassword = value => {
  demand(typeof value==='string' && value.length>=12 && value.length<=128,'Use a password with 12 to 128 characters.',400);
  return passwordHash(value);
};
const splitCookie = header => (header||'').split(';').map(cookie=>cookie.trim()).find(cookie=>cookie.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
const channelFor = req => req.headers['x-stillwell-client']==='mobile' || req.headers.origin==='capacitor://localhost' || req.headers.origin==='https://localhost' ? 'mobile' : 'web';

async function json(req) {
  demand((req.headers['content-type']||'').split(';')[0]==='application/json','Send JSON with this request.',415);
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size>UPLOAD_REQUEST_MAX) {
      req.resume();
      demand(false,'The request exceeded the upload limit.',413);
    }
    parts.push(part);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { demand(false,'The request could not be read.',400); }
  demand(data && typeof data==='object' && !Array.isArray(data),'Send a JSON object.',400);
  return data;
}

export function makeServer(options = {}) {
  const config = {
    demo: options.demo ?? process.env.DEMO_MODE!=='0',
    path: options.path ?? process.env.DB_PATH ?? './data/stillwell.sqlite',
    baseUrl: options.baseUrl ?? process.env.PUBLIC_ORIGIN ?? '',
    setup: options.setup ?? process.env.SETUP_TOKEN,
    delivery: options.delivery ?? process.env.VERIFICATION_WEBHOOK,
    webhookSecret: process.env.VERIFICATION_WEBHOOK_SECRET,
    scanCommand: options.scanCommand ?? process.env.SCAN_COMMAND,
    demoZip: options.demoZip ?? process.env.DEMO_ZIP,
    allowedOrigins: (process.env.NATIVE_ORIGINS || 'capacitor://localhost,https://localhost').split(',')
  };
  if (!config.demo) {
    demand(config.baseUrl.startsWith('https://') && process.env.FILE_KEY && config.delivery?.startsWith('https://') && config.scanCommand,
      'Set an HTTPS PUBLIC_ORIGIN and VERIFICATION_WEBHOOK, FILE_KEY and SCAN_COMMAND before running with DEMO_MODE=0.',500);
    demand(resolve(dirname(config.path))!==root && !resolve(config.path).startsWith(root),'Store the database outside public assets.',500);
  }
  const db = openDatabase(config.path);
  if (config.path!==':memory:') chmodSync(config.path,0o600);
  if (config.demo) seed(db);
  config.fileKey = keyFor(config.path,process.env.FILE_KEY);
  const service = portal(db,config);
  const get = (sql,...args) => db.prepare(sql).get(...args);
  const run = (sql,...args) => db.prepare(sql).run(...args);
  const initialSetup = () => !get('SELECT 1 FROM schools');
  const loginAttempts = new Map();
  const webhookCode = (user,code) => createHmac('sha256',config.fileKey).update(user+'-'+code).digest('hex');

  function limit(req, route) {
    const minute = Math.floor(Date.now()/60000);
    if (loginAttempts.size>600) for (const [key, entry] of loginAttempts) if (entry.minute!==minute) loginAttempts.delete(key);
    const key = req.socket.remoteAddress+':'+route;
    const entry = loginAttempts.get(key);
    const count = entry?.minute===minute ? entry.count+1 : 1;
    loginAttempts.set(key,{minute,count});
    demand(count<=45,'Too many attempts. Please wait a minute and try again.',429);
  }
  function cookie(res,token,maxAge,req) {
    const secure = config.baseUrl.startsWith('https://') || req.headers['x-forwarded-proto']==='https';
    res.setHeader('Set-Cookie',COOKIE+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(secure?'; Secure':''));
  }
  function startSession(user,channel,req,res) {
    demand(user.role!=='admin' || channel==='web','Administrator accounts use the web workspace.');
    const token = randomBytes(32).toString('base64url');
    run('DELETE FROM auth WHERE expires<=?',Date.now());
    run('INSERT INTO auth VALUES (?,?,?,?)',hash(token),user.id,channel,Date.now()+WEEK*1000);
    if (channel==='web') cookie(res,token,WEEK,req);
    return channel==='mobile' ? { token } : {};
  }
  function getSession(req) {
    const channel = channelFor(req);
    const token = channel==='mobile'
      ? (req.headers.authorization||'').match(/^Bearer ([\w-]{43})$/)?.[1] : splitCookie(req.headers.cookie);
    if (!token) return null;
    return get(`SELECT u.id,u.school,u.name,u.role,a.channel,a.token FROM auth a JOIN users u ON u.id=a.user_id
      WHERE a.token=? AND a.channel=? AND a.expires>? AND u.status='active' AND u.verified=1`,hash(token),channel,Date.now());
  }
  const api = async(req,res,url,route) => {
    const isPost = req.method==='POST';
    const channel = channelFor(req);
    const parts = route.split('/').filter(Boolean);
    const actor = getSession(req);
    if (req.method==='GET' && route==='bootstrap') return { demo:config.demo, setup:!config.demo && initialSetup(), signedIn:!!actor, channel };
    if (isPost && ['register','verify','login','demo','setup','accept-invite'].includes(route)) {
      limit(req,route);
      const body = await json(req);
      if (route==='setup') {
        demand(!config.demo && channel==='web' && initialSetup() && config.setup,'Setup is unavailable.');
        demand(timingSafeEqual(Buffer.from(hash(clean(body.setup,200)),'hex'),Buffer.from(hash(config.setup),'hex')),'The setup token is invalid.');
        const school = id();
        const adminId = id();
        const timezone = required(body.timezone,'Time zone',80);
        try { new Intl.DateTimeFormat('en',{timeZone:timezone}).format(); } catch { demand(false,'Enter a valid IANA time zone.',400); }
        transaction(db,()=>{
          demand(initialSetup(),'Setup has already completed.',409);
          run('INSERT INTO schools VALUES (?,?,?,?,?,365)',school,required(body.school,'School name'),timezone,
            required(body.urgent,'Urgent-help instructions',4000),JSON.stringify(['How did the day go?','What helped today?']));
          run('INSERT INTO users (id,school,name,contact,role,status,verified,password) VALUES (?,?,?,?,?,?,?,?)',
            adminId,school,required(body.name,'Your name'),contactValue(body.contact),'admin','active',1,makePassword(body.password));
          run('INSERT INTO audit VALUES (?,?,?,?,?,?)',id(),school,adminId,'Administrator setup completed',adminId,now());
        });
        return startSession({ id:adminId,role:'admin' },channel,req,res);
      }
      if (route==='demo') {
        demand(config.demo,'Demo access is unavailable.',404);
        const person = get("SELECT * FROM users WHERE id=? AND school='willow' AND status='active'",clean(body.user,30));
        demand(person && ['admin','maya','jordan','noah','sofia','daniel'].includes(person.id),'Choose a demo account.',400);
        return startSession(person,channel,req,res);
      }
      const contact = contactValue(body.contact);
      const school = get('SELECT id FROM schools ORDER BY rowid LIMIT 1')?.id;
      demand(school,'The school has not finished setup.',503);
      const account = get('SELECT * FROM users WHERE school=? AND contact=?',school,contact);
      if (route==='login') {
        demand(account && typeof body.password==='string' && body.password.length<=128 && verifyPassword(body.password,account.password),'Check your contact details and password.',401);
        demand(account.verified,'Verify your contact method before signing in.',403);
        demand(account.status==='active',account.status==='pending'?'Your registration is waiting for school approval.':'This account is disabled.',403);
        return startSession(account,channel,req,res);
      }
      if (route==='verify' || route==='accept-invite') {
        const code = clean(body.code,12);
        demand(account && account.verification && account.verification_expires>Date.now() &&
          timingSafeEqual(Buffer.from(account.verification,'hex'),Buffer.from(webhookCode(account.id,code),'hex')),'The code is invalid or has expired.',400);
        const invite = account.password===null;
        demand(invite===(route==='accept-invite'),invite?'Use the invitation form to set your password.':'Use the registration verification form.',400);
        const password = invite?makePassword(body.password):account.password;
        transaction(db,()=>{
          const result = run('UPDATE users SET password=?,verified=1,verification=NULL,verification_expires=NULL WHERE id=? AND verification=?',password,account.id,account.verification);
          demand(result.changes===1,'This verification code has already been used.',409);
          run('INSERT INTO audit VALUES (?,?,?,?,?,?)',id(),school,account.id,'Contact verified',account.id,now());
          for (const admin of db.prepare("SELECT id FROM users WHERE school=? AND role='admin' AND status='active'").all(school))
            run('INSERT INTO notifications (id,user_id,title,created) VALUES (?,?,?,?)',id(),admin.id,'A registration is ready for review.',now());
        });
        return { status:'pending' };
      }
      demand(['parent','counselor'].includes(body.role),'Choose Parent or Counselor.',400);
      if (account) {
        demand(!account.verified && account.password && account.status==='pending','This contact already has an account.',409);
        demand(typeof body.password==='string' && body.password.length<=128 && verifyPassword(body.password,account.password),'Use the original password to request a new code.',401);
      }
      return issueVerification({ school,contact,name:required(body.name,'Name'),role:body.role,
        account,password:account?.password || makePassword(body.password),type:'registration',actor:null });
    }

    demand(actor,'Sign in to continue.',401);
    if (isPost && route==='logout') {
      run('DELETE FROM auth WHERE token=?',actor.token);
      if (channel==='web') cookie(res,'',0,req);
      return {};
    }
    if (req.method==='GET' && route==='state') return service.state(actor);
    if (req.method==='GET' && route==='students') {
      const query = clean(url.searchParams.get('q')||'').toLocaleLowerCase();
      return service.studentList(actor).filter(student=>student.name.toLocaleLowerCase().includes(query));
    }
    if (req.method==='GET' && parts[0]==='students' && parts.length===2) return service.detail(actor,parts[1]);
    if (req.method==='GET' && parts[0]==='messages' && parts.length===3) {
      service.student(actor,parts[1]);
      const message = service.messagesFor(actor,parts[1]).find(message=>message.id===parts[2]);
      return message || notFound();
    }
    if (req.method==='GET' && parts[0]==='files' && parts.length===2) {
      const file = service.file(actor,parts[1]);
      res.setHeader('Content-Type',file.mime);
      res.setHeader('Content-Disposition',(file.mime==='application/pdf'?'attachment':'inline')+"; filename*=UTF-8''"+encodeURIComponent(file.name));
      res.setHeader('Content-Length',file.content.length);
      res.end(file.content);
      return null;
    }
    if (!isPost) return notFound();
    const body = await json(req);
    if (route==='accounts') {
      demand(actor.role==='admin' && channel==='web','Administration is available in the web workspace.');
      limit(req,route);
      const contact = contactValue(body.contact);
      const previous = get('SELECT * FROM users WHERE school=? AND contact=?',actor.school,contact);
      demand(!previous || !previous.verified && !previous.password && previous.status==='pending' && previous.role===body.role,'This contact already has an account.',409);
      demand(['parent','counselor','admin'].includes(body.role),'Choose an account role.',400);
      return issueVerification({school:actor.school,contact,name:required(body.name,'Name'),role:body.role,
        account:previous,password:null,type:'invitation',actor});
    }
    const retryKey = clean(req.headers['idempotency-key'],100);
    const signature = hash(JSON.stringify([route,body]));
    return transaction(db,()=>{
      if (retryKey) {
        const saved = get('SELECT signature,result FROM idempotency WHERE actor=? AND key=?',actor.id,retryKey);
        if (saved) {
          demand(saved.signature===signature,'Retry keys must use the original request.',409);
          if (['links','sessions','goals','progress','activities','messages','daily','plans'].includes(parts[0])) service.student(actor,parts[1]);
          return JSON.parse(saved.result);
        }
      }
      const result = service.action(actor,route,{...body,newId:id()});
      if (retryKey) run('INSERT INTO idempotency VALUES (?,?,?,?,?)',actor.id,retryKey,signature,JSON.stringify(result),now());
      return result;
    });
  };

  async function issueVerification({school,contact,name,role,account,password,type,actor}) {
    const code = String(randomInt(100000,1000000));
    const accountId = account?.id || id();
    const verification = webhookCode(accountId,code);
    const expires = Date.now()+20*60000;
    transaction(db,()=>{
      if (account) {
        demand(run('UPDATE users SET verification=?,verification_expires=? WHERE id=? AND verified=0 AND status=?',verification,expires,accountId,'pending').changes===1,'This request is no longer pending.',409);
      } else {
        demand(!get('SELECT 1 FROM users WHERE school=? AND contact=?',school,contact),'This contact already has an account.',409);
        run(`INSERT INTO users (id,school,contact,name,role,status,verified,password,verification,verification_expires)
          VALUES (?,?,?,?,?,'pending',0,?,?,?)`,accountId,school,contact,name,role,password,verification,expires);
      }
      if (actor) run('INSERT INTO audit VALUES (?,?,?,?,?,?)',id(),school,actor.id,'Account invitation issued',accountId,now());
    });
    if (config.delivery) {
      const headers = { 'Content-Type':'application/json' };
      if (config.webhookSecret) headers.Authorization = 'Bearer '+config.webhookSecret;
      const result = await fetch(config.delivery,{method:'POST',headers,body:JSON.stringify({contact,code,type,expiresInMinutes:20}),signal:AbortSignal.timeout(10000)}).catch(()=>null);
      demand(result?.ok,'Code delivery is unavailable. Retry to request another code.',503);
    }
    return { id:accountId,status:'pending',...(config.demo?{demoCode:code}:{}) };
  }

  function removeExpiredMetadata() {
    run("DELETE FROM audit WHERE created<strftime('%Y-%m-%dT%H:%M:%fZ','now','-'||(SELECT retention_days FROM schools WHERE schools.id=audit.school)||' days')");
    run("DELETE FROM idempotency WHERE created<strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')");
    run('DELETE FROM auth WHERE expires<=?',Date.now());
  }
  removeExpiredMetadata();
  const retentionTimer=setInterval(removeExpiredMetadata,60*60*1000).unref();

  const server = createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(), geolocation=(), microphone=(self)');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src 'self'");
    try {
      const url = new URL(req.url,'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        res.setHeader('Cache-Control','no-store');
        const origin = req.headers.origin;
        const host = req.headers.host;
        const native = config.allowedOrigins.includes(origin);
        const same = origin==='https://'+host || origin==='http://'+host || !!config.baseUrl && origin===config.baseUrl;
        demand(!origin || native || same,'This request comes from an unrecognized origin.');
        if (native) {
          res.setHeader('Access-Control-Allow-Origin',origin);
          res.setHeader('Vary','Origin');
          res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization, X-Stillwell-Client, Idempotency-Key');
          res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
        }
        if (req.method==='OPTIONS') { res.writeHead(204).end(); return; }
        const payload = await api(req,res,url,url.pathname.slice(5));
        if (res.writableEnded) return;
        res.setHeader('Content-Type','application/json; charset=utf-8');
        res.end(JSON.stringify(payload));
        return;
      }
      if (req.method!=='GET' && req.method!=='HEAD') return notFound();
      if (url.pathname==='/download/stillwell-demo.zip' && config.demo && config.demoZip) {
        const size = statSync(config.demoZip).size;
        res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="Stillwell-School-Portal-Demo.zip"','Content-Length':size});
        if (req.method==='HEAD') res.end();
        else createReadStream(config.demoZip).pipe(res);
        return;
      }
      const name = ['/', '/mobile','/mobile/'].includes(url.pathname) ? 'index.html' : url.pathname.slice(1);
      demand(/^[a-zA-Z0-9_/.-]+$/.test(name) && !name.split('/').some(part=>part.startsWith('.')),'Page not found.',404);
      const file = resolve(root,name);
      const mime = CONTENT[extname(file)];
      demand(file.startsWith(root) && mime,'Page not found.',404);
      const content = readFileSync(file);
      res.writeHead(200,{'Content-Type':mime,'Content-Length':content.length,'Cache-Control':'no-cache'});
      res.end(req.method==='HEAD'?undefined:content);
    } catch (error) {
      if (res.writableEnded) return;
      const status = error.status || (error.code==='ENOENT'?404:500);
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify({ error:error.status?error.message:status===404?'Page not found.':'Something went wrong. Please try again.' }));
      if (status===500) console.error('Portal request failed',error.code||error.name);
    }
  });
  server.on('close',()=>{clearInterval(retentionTimer);db.close();});
  return server;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const port = Number(process.env.PORT||3000);
  makeServer().listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Stillwell is running on port '+port));
}
