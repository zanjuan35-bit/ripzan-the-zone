#!/usr/bin/env node
/**
 * Copy an existing SQLite database into Neon/PostgreSQL without deleting anything.
 * Safe to re-run: rows are upserted by primary key and sequences are advanced.
 *
 * Usage:
 *   DATABASE_URL='postgresql://...' npm run db:migrate
 * Optional: SQLITE_FILE=/path/to/songwars.sqlite
 */
import '../env.js';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {POSTGRES_SCHEMA,MIGRATION_TABLES} from '../schema.js';

const serverDir=path.dirname(fileURLToPath(import.meta.url));
const projectRoot=path.resolve(serverDir,'..','..');
const dataDir=path.resolve(projectRoot,process.env.DATA_DIR||'data');
const sourceFile=process.env.SQLITE_FILE
  ?path.resolve(process.env.SQLITE_FILE)
  :process.env.DB_FILE
    ?path.resolve(projectRoot,process.env.DB_FILE)
    :path.join(dataDir,'songwars.sqlite');

const targetUrl=String(process.env.DATABASE_URL||'').trim();
if(!/^postgres(?:ql)?:\/\//i.test(targetUrl)){
  console.error('FATAL: set DATABASE_URL to your Neon PostgreSQL connection string.');
  process.exit(1);
}
if(!fs.existsSync(sourceFile)){
  console.error(`FATAL: SQLite source not found at ${sourceFile}`);
  process.exit(1);
}

const {DatabaseSync}=await import('node:sqlite');
const {Pool}=await import('pg');
const source=new DatabaseSync(sourceFile);
const ssl=String(process.env.DB_SSLMODE||'require').toLowerCase()==='disable'?false:{rejectUnauthorized:true};
const target=new Pool({connectionString:targetUrl,ssl,max:2,connectionTimeoutMillis:10000});

function normalize(value){
  if(typeof value==='bigint')return Number(value);
  if(typeof value==='boolean')return value?1:0;
  return value;
}

try{
  await target.query('BEGIN');
  await target.query(POSTGRES_SCHEMA);
  console.log(`PostgreSQL schema ready. Source: ${sourceFile}`);

  for(const table of MIGRATION_TABLES){
    const exists=source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table.name);
    if(!exists){
      console.log(`  SKIP  ${table.name} (not present in source database)`);
      continue;
    }
    const columns=table.columns;
    const rows=source.prepare(`SELECT ${columns.join(',')} FROM ${table.name}`).all();
    const update=columns.filter(c=>c!==table.primaryKey).map(c=>`${c}=EXCLUDED.${c}`).join(',');
    const sql=`INSERT INTO ${table.name}(${columns.join(',')})
      VALUES(${columns.map((_,i)=>`$${i+1}`).join(',')})
      ON CONFLICT (${table.primaryKey}) DO UPDATE SET ${update}`;
    for(const row of rows)await target.query(sql,columns.map(c=>normalize(row[c])));
    if(table.serial&&rows.length){
      await target.query(`SELECT setval(pg_get_serial_sequence('${table.name}','id'),(SELECT MAX(id) FROM ${table.name}),true)`);
    }
    console.log(`  OK    ${table.name}: ${rows.length} row(s)`);
  }

  await target.query('COMMIT');
  console.log('\nMigration complete. No SQLite data was deleted.');
}catch(err){
  try{await target.query('ROLLBACK');}catch{}
  console.error('\nMigration failed:',err.message);
  process.exitCode=1;
}finally{
  source.close();
  await target.end();
}
