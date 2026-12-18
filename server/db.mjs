import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const now = () => new Date().toISOString();
export const id = () => randomBytes(12).toString('hex');

export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + '.' + scryptSync(password, salt, 64).toString('hex');
}

export function verifyPassword(password, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split('.');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
}

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000; CREATE TABLE IF NOT EXISTS migrations (file TEXT PRIMARY KEY)');
  const folder = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(folder).filter(file => file.endsWith('.sql')).sort()) {
    transaction(db, () => {
      if (db.prepare('SELECT 1 FROM migrations WHERE file=?').get(file)) return;
      db.exec(readFileSync(new URL(file, folder), 'utf8'));
      db.prepare('INSERT INTO migrations VALUES (?)').run(file);
    });
  }
  return db;
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = work();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function seed(db) {
  if (db.prepare('SELECT 1 FROM schools').get()) return;
  transaction(db, () => {
    const run = (sql, ...args) => db.prepare(sql).run(...args);
    const school = 'willow';
    const today = now().slice(0, 10);
    const date = (offset, hour = 0) => {
      const day = new Date();
      day.setUTCDate(day.getUTCDate() + offset);
      day.setUTCHours(hour, 0, 0, 0);
      return day.toISOString();
    };
    run('INSERT INTO schools VALUES (?,?,?,?,?,?)', school, 'Willow Creek School', 'America/New_York',
      'Follow your school’s urgent-help instructions. If someone is in immediate danger, contact local emergency services.',
      JSON.stringify(['How did the day go?', 'What helped today?', 'Is there anything you would like the counselor to know?']), 365);
    const users = [
      ['admin','Emma Mitchell','admin','active'], ['maya','Maya Patel','counselor','active'],
      ['jordan','Jordan Lee','counselor','active'], ['noah','Noah Williams','counselor','active'],
      ['sofia','Sofia Rivera','counselor','active'], ['daniel','Daniel Carter','parent','active'],
      ['rachel','Rachel Brooks','parent','pending'], ['lena','Lena Kim','counselor','pending'],
      ['jamie','Jamie Ortiz','parent','pending']
    ];
    for (const [key,name,role,status] of users) {
      run('INSERT INTO users (id,school,name,contact,role,status,verified) VALUES (?,?,?,?,?,?,?)',key,school,name,key+'@example.test',role,status,key==='jamie'?0:1);
    }
    for (const [key,name,grade] of [
      ['olivia','Olivia Carter','7'], ['ethan','Ethan Brooks','6'], ['amelia','Amelia Reed','8'],
      ['liam','Liam Bennett','7'], ['ava','Ava Kim','6'], ['milo','Milo Thompson','8'],
      ['nina','Nina Diaz','7'], ['sam','Sam Morgan','6'], ['iso','Isabel Ortiz','8'],
      ['kai','Kai Chen','8'], ['ella','Ella Scott','7'], ['lucas','Lucas Nguyen','6']
    ]) run('INSERT INTO students (id,school,name,grade) VALUES (?,?,?,?)',key,school,name,grade);
    for (const [student,user,kind] of [
      ['olivia','maya','counselor'], ['olivia','jordan','counselor'], ['olivia','daniel','parent'],
      ['ethan','jordan','counselor'], ['amelia','maya','counselor'], ['ava','noah','counselor'],
      ['milo','sofia','counselor'], ['nina','maya','counselor'], ['sam','jordan','counselor'],
      ['iso','sofia','counselor'], ['kai','noah','counselor'], ['ella','jordan','counselor']
    ]) run('INSERT INTO links (id,student,user_id,kind,started) VALUES (?,?,?,?,?)',id(),student,user,kind,date(-20));
    for (const [key,student,counselor,title,start,duration,type] of [
      ['s1','olivia','maya','Individual check-in',date(1,14),30,'Check-in'],
      ['s2','ethan','jordan','Weekly counseling',date(2,15),45,'Counseling'],
      ['s3','amelia','maya','Goal progress review',date(3,16),30,'Progress review']
    ]) run('INSERT INTO sessions (id,student,counselor,title,start,duration,type) VALUES (?,?,?,?,?,?,?)',key,student,counselor,title,start,duration,type);
    run('INSERT INTO categories VALUES (?,?,?)','regulation',school,'Emotional regulation');
    run('INSERT INTO categories VALUES (?,?,?)','skills',school,'Communication skills');
    run('INSERT INTO templates VALUES (?,?,?,?)','template','regulation','Build a calming routine','Choose and reflect on two preferred strategies across three check-ins.');
    run('INSERT INTO templates VALUES (?,?,?,?)','template2','regulation','Recognize early signs','Name two signs and match each one to an agreed next step.');
    run('INSERT INTO goals (id,student,category,title,criteria,start,target) VALUES (?,?,?,?,?,?,?)','goal','olivia','regulation','Build a calming routine','Choose and reflect on two preferred strategies across three check-ins.',date(-15).slice(0,10),date(30).slice(0,10));
    run('INSERT INTO progress VALUES (?,?,?,?,?,?,?)','progress','olivia','goal','maya',today,'Practiced choosing a comfortable pause during the check-in.','Olivia explored two ways to take a short pause and chose one to practice this week.');
    run('INSERT INTO activities VALUES (?,?,?,?,?,?,?)','practice','olivia','maya','A moment to pause','Try a brief pause together after school. Let Olivia choose whether to spend that time quietly or talk about the day.',date(7).slice(0,10),date(-1));
    run('INSERT INTO conversations VALUES (?,?,?)','thread','olivia','maya');
    run('INSERT INTO messages (id,conversation,author,kind,body,activity,sent) VALUES (?,?,?,?,?,?,?)','message','thread','maya','activity','New activity: A moment to pause','practice',date(-1));
    run('INSERT INTO plans VALUES (?,?,?,?,?,?,?,?,?,?)','plan','olivia','maya',1,'Olivia may get quiet or ask for a break.','Offer a quiet place and ask if Olivia would like space or company.\nGive her time to choose the next step.\nCheck in together when she is ready.','Give one choice at a time and allow time for a response.','Use the school contact plan for additional support.', 'published',date(-2));
    run('INSERT INTO notifications (id,user_id,student,title,created) VALUES (?,?,?,?,?)','notification','admin',null,'A registration is ready for review.',date(-1));
    for (const [action,record,offset] of [['Counselor linked to student','olivia',-1],['Student added','ethan',-2],['School workspace created',school,-4]]) run('INSERT INTO audit VALUES (?,?,?,?,?,?)',id(),school,'admin',action,record,date(offset));
  });
}
