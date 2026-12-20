import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import multer from 'multer';
import {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';

const serverDir=path.dirname(fileURLToPath(import.meta.url));
const projectRoot=path.resolve(serverDir,'..');
export const uploadRoot=path.resolve(projectRoot,process.env.UPLOAD_DIR||'uploads');
export const audioDir=path.join(uploadRoot,'audio');
export const avatarDir=path.join(uploadRoot,'avatars');

const r2Config={
  accountId:process.env.R2_ACCOUNT_ID||'',
  accessKeyId:process.env.R2_ACCESS_KEY_ID||'',
  secretAccessKey:process.env.R2_SECRET_ACCESS_KEY||'',
  bucket:process.env.R2_BUCKET||'',
  region:process.env.R2_REGION||'auto'
};
export const r2Bucket=r2Config.bucket;
export const r2Enabled=Boolean(
  r2Config.accountId&&r2Config.accessKeyId&&r2Config.secretAccessKey&&r2Config.bucket
);
export const r2Client=r2Enabled?new S3Client({
  region:r2Config.region,
  endpoint:`https://${r2Config.accountId}.r2.cloudflarestorage.com`,
  forcePathStyle:true,
  credentials:{accessKeyId:r2Config.accessKeyId,secretAccessKey:r2Config.secretAccessKey}
}):null;

if(!r2Enabled){
  fs.mkdirSync(audioDir,{recursive:true});
  fs.mkdirSync(avatarDir,{recursive:true});
}

export function r2Key(folder,filename){
  return `${folder}/${filename}`;
}

const audioSignatures=[
  {ext:'mp3',mime:'audio/mpeg',test:b=>b.length>3&&b[0]===0x49&&b[1]===0x44&&b[2]===0x33},
  {ext:'mp3',mime:'audio/mpeg',test:b=>b.length>1&&b[0]===0xff&&(b[1]&0xe0)===0xe0&&(b[1]&0x06)!==0},
  {ext:'wav',mime:'audio/wav',test:b=>b.length>11&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE'},
  {ext:'flac',mime:'audio/flac',test:b=>b.length>3&&b.toString('ascii',0,4)==='fLaC'},
  {ext:'ogg',mime:'audio/ogg',test:b=>b.length>3&&b.toString('ascii',0,4)==='OggS'},
  {ext:'m4a',mime:'audio/mp4',test:b=>b.length>11&&b.toString('ascii',4,8)==='ftyp'&&['M4A ','mp42','mp41','isom','dash'].includes(b.toString('ascii',8,12))},
  {ext:'aac',mime:'audio/aac',test:b=>b.length>1&&b[0]===0xff&&(b[1]===0xf1||b[1]===0xf9)}
];

const imageSignatures=[
  {ext:'png',mime:'image/png',test:b=>b.length>7&&b[0]===0x89&&b.toString('ascii',1,4)==='PNG'},
  {ext:'jpg',mime:'image/jpeg',test:b=>b.length>2&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff},
  {ext:'webp',mime:'image/webp',test:b=>b.length>11&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'}
];

function detect(buffer,signatures){
  for(const sig of signatures){
    try{if(sig.test(buffer))return sig;}catch{}
  }
  return null;
}

const maxAudioBytes=()=>Math.max(1,Number(process.env.MAX_UPLOAD_MB||25))*1024*1024;
const maxImageBytes=()=>3*1024*1024;

export const audioUpload=multer({
  storage:multer.memoryStorage(),
  limits:{fileSize:maxAudioBytes(),files:1},
  fileFilter:(req,file,cb)=>cb(null,true)
});

export const imageUpload=multer({
  storage:multer.memoryStorage(),
  limits:{fileSize:maxImageBytes(),files:1},
  fileFilter:(req,file,cb)=>cb(null,true)
});

async function putStored(folder,filename,buffer,mime){
  if(r2Enabled){
    await r2Client.send(new PutObjectCommand({
      Bucket:r2Config.bucket,
      Key:r2Key(folder,filename),
      Body:buffer,
      ContentType:mime,
      CacheControl:folder==='avatars'?'public, max-age=86400':'private, max-age=3600'
    }));
    return;
  }
  const dir=folder==='avatars'?avatarDir:audioDir;
  fs.mkdirSync(dir,{recursive:true});
  await fs.promises.writeFile(path.join(dir,filename),buffer,{flag:'wx'});
}

/** Validate magic bytes, then persist to R2 (when configured) or local disk. */
export async function storeAudio(file){
  const sig=detect(file.buffer,audioSignatures);
  if(!sig)throw Object.assign(new Error('That file is not a valid MP3, WAV, FLAC, OGG, M4A, or AAC audio file.'),{status:400});
  const filename=`${crypto.randomUUID()}.${sig.ext}`;
  await putStored('audio',filename,file.buffer,sig.mime);
  return {filename,mime:sig.mime,size:file.size};
}

export async function storeAvatar(file){
  const sig=detect(file.buffer,imageSignatures);
  if(!sig)throw Object.assign(new Error('Profile pictures must be a PNG, JPEG, or WebP image.'),{status:400});
  const filename=`${crypto.randomUUID()}.${sig.ext}`;
  await putStored('avatars',filename,file.buffer,sig.mime);
  return {filename,mime:sig.mime,size:file.size};
}

export async function removeStored(folder,filename){
  if(!filename)return;
  const safe=safeBasename(filename);
  if(!safe)return;
  try{
    if(r2Enabled)await r2Client.send(new DeleteObjectCommand({Bucket:r2Config.bucket,Key:r2Key(folder,safe)}));
    else await fs.promises.unlink(path.join(uploadRoot,folder,safe));
  }catch{}
}

export async function readStored(folder,filename){
  const safe=safeBasename(filename);
  if(!safe)return null;
  if(r2Enabled){
    try{
      const object=await r2Client.send(new GetObjectCommand({Bucket:r2Config.bucket,Key:r2Key(folder,safe)}));
      const chunks=[];
      for await(const chunk of object.Body)chunks.push(typeof chunk==='string'?Buffer.from(chunk):chunk);
      return {buffer:Buffer.concat(chunks),contentType:object.ContentType||null};
    }catch{return null;}
  }
  try{
    const buffer=await fs.promises.readFile(path.join(uploadRoot,folder,safe));
    return {buffer,contentType:null};
  }catch{return null;}
}

export function safeBasename(filename){
  const base=path.basename(String(filename||''));
  return base===String(filename||'')&&/^[a-zA-Z0-9._-]+$/.test(base)?base:null;
}

export function externalUrl(value){
  if(!value)return null;
  try{
    const url=new URL(String(value));
    if(!['http:','https:'].includes(url.protocol))return null;
    if(url.username||url.password)return null;
    return url.toString();
  }catch{return null;}
}
