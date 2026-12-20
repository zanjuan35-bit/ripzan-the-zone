import express from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import {z} from 'zod';
import {db,safeUser,userStats} from '../db.js';
import {requireAuth,setSessionCookie,clearSessionCookie,parsePositiveInt} from '../security.js';
import {imageUpload,storeAvatar,removeStored,readStored,safeBasename} from '../uploads.js';

const router=express.Router();

const authLimiter=rateLimit({windowMs:15*60*1000,limit:15,standardHeaders:true,legacyHeaders:false,message:{error:'Too many attempts. Try again later.'}});
const isUniqueError=err=>err?.code==='23505'||/unique|duplicate/i.test(String(err?.message||''));

const registerSchema=z.object({
  email:z.string().email().max(254),
  password:z.string().min(12).max(100),
  artistName:z.string().trim().min(2).max(50)
});

router.post('/auth/register',rateLimit({windowMs:60*60*1000,limit:8,standardHeaders:true,legacyHeaders:false}),async(req,res)=>{
  const parsed=registerSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Use a valid email, an artist name of 2-50 characters, and a password of at least 12 characters.'});
  const email=parsed.data.email.toLowerCase();
  try{
    const hash=await bcrypt.hash(parsed.data.password,12);
    const result=await db.prepare('INSERT INTO users(email,password_hash,artist_name) VALUES(?,?,?)')
      .run(email,hash,parsed.data.artistName);
    const user=await db.prepare('SELECT * FROM users WHERE id=?').get(Number(result.lastInsertRowid));
    setSessionCookie(res,user.id);
    res.status(201).json({user:safeUser(user)});
  }catch(err){
    if(isUniqueError(err))return res.status(409).json({error:'That email or artist name is already taken.'});
    console.error('register',err);
    res.status(500).json({error:'Could not create the account.'});
  }
});

router.post('/auth/login',authLimiter,async(req,res)=>{
  const email=String(req.body?.email||'').trim().toLowerCase();
  const password=String(req.body?.password||'');
  if(!email||!password)return res.status(400).json({error:'Email and password are required.'});
  const user=await db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const ok=user?await bcrypt.compare(password,user.password_hash):false;
  if(!ok)return res.status(401).json({error:'Email or password is incorrect.'});
  setSessionCookie(res,user.id);
  res.json({user:safeUser(user)});
});

router.post('/auth/logout',(req,res)=>{
  clearSessionCookie(res);
  res.json({ok:true});
});

router.get('/me',requireAuth,async(req,res)=>{
  const user=await db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if(!user)return res.status(404).json({error:'Account not found.'});
  res.json({user:safeUser(user),stats:await userStats(user.id)});
});

router.patch('/me',requireAuth,async(req,res)=>{
  const parsed=z.object({
    artistName:z.string().trim().min(2).max(50).optional(),
    bio:z.string().trim().max(500).optional()
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Artist name must be 2-50 characters and bio at most 500 characters.'});
  try{
    if(parsed.data.artistName!==undefined)await db.prepare('UPDATE users SET artist_name=? WHERE id=?').run(parsed.data.artistName,req.user.id);
    if(parsed.data.bio!==undefined)await db.prepare('UPDATE users SET bio=? WHERE id=?').run(parsed.data.bio,req.user.id);
    const user=await db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
    res.json({user:safeUser(user)});
  }catch(err){
    if(isUniqueError(err))return res.status(409).json({error:'That artist name is already taken.'});
    throw err;
  }
});

router.post('/me/avatar',requireAuth,imageUpload.single('avatar'),async(req,res)=>{
  if(!req.file)return res.status(400).json({error:'Choose an image file.'});
  let stored;
  try{stored=await storeAvatar(req.file);}catch(err){return res.status(err.status||400).json({error:err.message});}
  try{
    const old=(await db.prepare('SELECT avatar_path FROM users WHERE id=?').get(req.user.id))?.avatar_path;
    await db.prepare('UPDATE users SET avatar_path=? WHERE id=?').run(stored.filename,req.user.id);
    if(old)await removeStored('avatars',old);
    res.json({avatarUrl:`/api/avatars/${stored.filename}`});
  }catch(err){
    await removeStored('avatars',stored.filename);
    throw err;
  }
});

router.post('/me/password',requireAuth,async(req,res)=>{
  const parsed=z.object({currentPassword:z.string().min(1),newPassword:z.string().min(12).max(100)}).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'New password must be at least 12 characters.'});
  const user=await db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if(!user||!(await bcrypt.compare(parsed.data.currentPassword,user.password_hash)))return res.status(401).json({error:'Current password is incorrect.'});
  const hash=await bcrypt.hash(parsed.data.newPassword,12);
  await db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash,user.id);
  res.json({ok:true});
});

router.post('/me/discord/code',requireAuth,async(req,res)=>{
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code='';
  for(let i=0;i<8;i++)code+=alphabet[crypto.randomInt(alphabet.length)];
  const expires=new Date(Date.now()+15*60*1000).toISOString();
  await db.prepare('DELETE FROM discord_links WHERE user_id=? AND used_at IS NULL').run(req.user.id);
  await db.prepare('INSERT INTO discord_links(code,user_id,expires_at) VALUES(?,?,?)').run(code,req.user.id,expires);
  res.json({code,expiresAt:expires});
});

router.delete('/me/discord',requireAuth,async(req,res)=>{
  await db.prepare('UPDATE users SET discord_id=NULL WHERE id=?').run(req.user.id);
  res.json({ok:true});
});

router.get('/users/:id/profile',async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid artist.'});
  const user=await db.prepare('SELECT id,artist_name,bio,avatar_path,role,created_at FROM users WHERE id=?').get(id);
  if(!user)return res.status(404).json({error:'Artist not found.'});
  const entries=await db.prepare(`SELECT s.id,s.title,s.status,s.created_at,r.name AS round
    FROM submissions s LEFT JOIN rounds r ON r.id=s.round_id
    WHERE s.user_id=? AND s.status='approved' ORDER BY s.created_at DESC LIMIT 25`).all(id);
  res.json({
    artist:{
      id:Number(user.id),
      artistName:user.artist_name,
      bio:user.bio||'',
      avatarUrl:user.avatar_path?`/api/avatars/${user.avatar_path}`:null,
      memberSince:user.created_at
    },
    stats:await userStats(id),
    entries:entries.map(e=>({id:Number(e.id),title:e.title,round:e.round,createdAt:e.created_at}))
  });
});

router.get('/avatars/:filename',async(req,res)=>{
  const filename=safeBasename(req.params.filename);
  if(!filename)return res.status(404).end();
  const stored=await readStored('avatars',filename);
  if(!stored)return res.status(404).end();
  res.setHeader('Content-Type',stored.contentType||'image/png');
  res.setHeader('Cache-Control','public, max-age=86400');
  res.send(stored.buffer);
});

export default router;
