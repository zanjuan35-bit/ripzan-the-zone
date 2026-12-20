import './env.js';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import bcrypt from 'bcryptjs';
import {SQLITE_SCHEMA,POSTGRES_SCHEMA,ID_TABLES} from './schema.js';

const serverDir=path.dirname(fileURLToPath(import.meta.url));
const projectRoot=path.resolve(serverDir,'..');
const databaseUrl=String(process.env.DATABASE_URL||'').trim();
export const isPostgres=/^postgres(?:ql)?:\/\//i.test(databaseUrl);

let sqlite=null;
let pool=null;

if(isPostgres){
  const {Pool}=await import('pg');
  const ssl=String(process.env.DB_SSLMODE||'require').toLowerCase()==='disable'?false:{rejectUnauthorized:true};
  pool=new Pool({
    connectionString:databaseUrl,
    ssl,
    max:Number(process.env.PG_POOL_MAX||5),
    connectionTimeoutMillis:10000,
    idleTimeoutMillis:30000
  });
}else{
  const {DatabaseSync}=await import('node:sqlite');
  const dataDir=path.resolve(projectRoot,process.env.DATA_DIR||'data');
  fs.mkdirSync(dataDir,{recursive:true});
  const dbFile=path.resolve(projectRoot,process.env.DB_FILE||path.join(dataDir,'songwars.sqlite'));
  sqlite=new DatabaseSync(dbFile);
}

function normalizeParam(value){
  if(typeof value==='bigint')return Number(value);
  if(typeof value==='boolean')return value?1:0;
  return value;
}

function normalizeValue(value){
  if(value instanceof Date)return value.toISOString();
  if(typeof value==='bigint')return Number(value);
  if(typeof value==='boolean')return value?1:0;
  return value;
}

function normalizeRow(row){
  if(row===null||row===undefined)return row;
  if(Array.isArray(row))return row.map(normalizeRow);
  if(typeof row!=='object')return row;
  const out={};
  for(const [key,value] of Object.entries(row))out[key]=normalizeValue(value);
  return out;
}

function toPostgresSql(sql){
  let out='';
  let quote=null;
  let index=1;
  for(let i=0;i<sql.length;){
    const ch=sql[i];
    if(quote){
      out+=ch;
      if(ch==='\\'&&quote==="'"&&i+1<sql.length){out+=sql[i+1];i+=2;continue;}
      if(ch===quote){
        if(sql[i+1]===quote){out+=sql[i+1];i+=2;continue;}
        quote=null;
      }
      i++;
      continue;
    }
    if(ch==="'"||ch==='"'||ch==='`'){quote=ch;out+=ch;i++;continue;}
    if(ch==='?'){out+=`$${index++}`;i++;continue;}
    out+=ch;
    i++;
  }
  out=out.replace(/\bINSERT\s+OR\s+REPLACE\s+INTO\b/gi,'INSERT INTO');
  out=out.replace(/(\b[a-zA-Z_][\w.]*)\s+COLLATE\s+NOCASE/gi,'LOWER($1)');
  const table=(out.match(/^\s*INSERT\s+INTO\s+([a-z_]+)\b/i)||[])[1]?.toLowerCase();
  if(table&&ID_TABLES.has(table)&&!/\bRETURNING\b/i.test(out))out+=' RETURNING id';
  return out;
}

function statement(sql){
  if(!isPostgres){
    const stmt=sqlite.prepare(sql);
    return {
      get:(...params)=>Promise.resolve(normalizeRow(stmt.get(...params.map(normalizeParam)))),
      all:(...params)=>Promise.resolve(normalizeRow(stmt.all(...params.map(normalizeParam)))),
      run:(...params)=>{
        const result=stmt.run(...params.map(normalizeParam));
        return Promise.resolve({lastInsertRowid:result.lastInsertRowid??null,changes:Number(result.changes)||0});
      }
    };
  }
  const query=toPostgresSql(sql);
  return {
    async get(...params){
      const result=await pool.query(query,params.map(normalizeParam));
      return normalizeRow(result.rows[0]);
    },
    async all(...params){
      const result=await pool.query(query,params.map(normalizeParam));
      return normalizeRow(result.rows);
    },
    async run(...params){
      const result=await pool.query(query,params.map(normalizeParam));
      return {
        lastInsertRowid:result.rows?.[0]?.id!=null?Number(result.rows[0].id):null,
        changes:Number(result.rowCount)||0
      };
    }
  };
}

export const db={prepare:statement};

export async function initSchema(){
  if(isPostgres)await pool.query(POSTGRES_SCHEMA);
  else sqlite.exec(SQLITE_SCHEMA);
}

await initSchema();

export async function closeDb(){
  if(pool)await pool.end();
  else if(sqlite)sqlite.close();
}

export async function tx(fn){
  if(isPostgres){
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const result=await fn(client);
      await client.query('COMMIT');
      return result;
    }catch(err){
      try{await client.query('ROLLBACK');}catch{}
      throw err;
    }finally{client.release();}
  }
  sqlite.exec('BEGIN IMMEDIATE');
  try{const result=await fn();sqlite.exec('COMMIT');return result;}
  catch(err){try{sqlite.exec('ROLLBACK');}catch{};throw err;}
}

export async function notify(type,payload){
  await db.prepare('INSERT INTO notifications(type,payload) VALUES(?,?)').run(type,JSON.stringify(payload));
}

export function safeUser(u){
  if(!u)return null;
  return {
    id:Number(u.id),
    email:u.email,
    artistName:u.artist_name,
    bio:u.bio||'',
    avatarUrl:u.avatar_path?`/api/avatars/${u.avatar_path}`:null,
    role:u.role,
    canJudge:!!u.can_judge||u.role==='judge',
    discordId:u.discord_id||null,
    createdAt:u.created_at
  };
}

export async function seed(){
  const bootstrapped=await db.prepare("SELECT value FROM app_meta WHERE key='admin_bootstrapped'").get();

  if(!bootstrapped){
    const existingAdmin=await db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get();
    if(existingAdmin){
      await db.prepare("INSERT INTO app_meta(key,value) VALUES('admin_bootstrapped',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .run(new Date().toISOString());
      console.log('Admin account already exists; environment-based admin seeding is now disabled.');
    }else{
      const email=(process.env.ADMIN_EMAIL||'').trim().toLowerCase();
      const password=process.env.ADMIN_PASSWORD||'';
      if(email&&password){
        if(password.length<12)throw new Error('ADMIN_PASSWORD must be at least 12 characters.');
        const hash=await bcrypt.hash(password,12);
        await db.prepare("INSERT INTO users(email,password_hash,artist_name,role,can_judge) VALUES(?,?,?,'admin',1)")
          .run(email,hash,process.env.ADMIN_NAME||'Zone Admin');
        await db.prepare("INSERT INTO app_meta(key,value) VALUES('admin_bootstrapped',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
          .run(new Date().toISOString());
        console.log(`Initial admin account created for ${email}. Admin seeding is now disabled; remove ADMIN_PASSWORD from the environment.`);
      }else{
        console.warn('No admin account exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD for the first boot.');
      }
    }
  }

  const rounds=await db.prepare('SELECT COUNT(*) AS n FROM rounds').get();
  if(!Number(rounds?.n)){
    const day=24*60*60*1000;
    const now=Date.now();
    const ins=db.prepare('INSERT INTO rounds(name,theme,status,deadline,rules) VALUES(?,?,?,?,?)');
    await ins.run('ROUND 01','NO LIMITS','open',new Date(now+7*day).toISOString(),
      'One original track per artist. Any genre. Entries are reviewed by moderators before they enter a matchup.');
    await ins.run('ROUND 02','AFTER HOURS','upcoming',new Date(now+21*day).toISOString(),
      'Late-night records, midnight thoughts, and atmosphere.');
    console.log('Seeded Round 01 (open) and Round 02 (upcoming).');
  }
}

export async function userStats(userId){
  const row=await db.prepare(`SELECT
      COUNT(DISTINCT m.id) AS battles,
      COALESCE(SUM(CASE WHEN m.winner_submission_id=s.id THEN 1 ELSE 0 END),0) AS wins,
      COALESCE(SUM(CASE WHEN m.winner_submission_id IS NOT NULL AND m.winner_submission_id<>s.id THEN 1 ELSE 0 END),0) AS losses
    FROM submissions s
    LEFT JOIN matchups m ON (m.submission_a_id=s.id OR m.submission_b_id=s.id) AND m.status='completed'
    WHERE s.user_id=?`).get(userId);
  return {battles:Number(row?.battles)||0,wins:Number(row?.wins)||0,losses:Number(row?.losses)||0};
}
