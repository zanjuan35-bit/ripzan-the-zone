#!/usr/bin/env node
/**
 * Upload existing local audio/avatar files into Cloudflare R2.
 * Safe to re-run: existing objects with the same key are replaced.
 *
 * Usage: set the R2_* variables then run: npm run uploads:migrate
 */
import '../env.js';
import fs from 'node:fs';
import path from 'node:path';
import {PutObjectCommand} from '@aws-sdk/client-s3';
import {r2Client,r2Enabled,r2Bucket,r2Key,uploadRoot} from '../uploads.js';

if(!r2Enabled){
  console.error('FATAL: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET.');
  process.exit(1);
}

const mimeByExt={
  '.mp3':'audio/mpeg','.wav':'audio/wav','.flac':'audio/flac','.ogg':'audio/ogg',
  '.m4a':'audio/mp4','.aac':'audio/aac','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'
};

let uploaded=0;
let failed=0;

for(const folder of ['audio','avatars']){
  const dir=path.join(uploadRoot,folder);
  if(!fs.existsSync(dir)){
    console.log(`  SKIP  ${folder}: no local directory`);
    continue;
  }
  const files=fs.readdirSync(dir).filter(name=>/^[a-zA-Z0-9._-]+$/.test(name));
  for(const name of files){
    const file=path.join(dir,name);
    if(!fs.statSync(file).isFile())continue;
    try{
      const body=await fs.promises.readFile(file);
      await r2Client.send(new PutObjectCommand({
        Bucket:r2Bucket,
        Key:r2Key(folder,name),
        Body:body,
        ContentType:mimeByExt[path.extname(name).toLowerCase()]||'application/octet-stream',
        CacheControl:folder==='avatars'?'public, max-age=86400':'private, max-age=3600'
      }));
      uploaded++;
    }catch(err){
      failed++;
      console.error(`  FAIL  ${folder}/${name}: ${err.message}`);
    }
  }
  console.log(`  DONE  ${folder}: ${files.length} local file(s)`);
}

console.log(`\nUploaded ${uploaded} file(s) to R2 bucket ${r2Bucket}; ${failed} failure(s).`);
if(failed)process.exitCode=1;
