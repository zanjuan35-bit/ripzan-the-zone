import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import {db,safeUser} from './db.js';

export const COOKIE_NAME='sw_session';
const isProduction=()=>process.env.NODE_ENV==='production';

function cookieOptions(){
  const raw=String(process.env.COOKIE_SAMESITE||(isProduction()?'none':'lax')).toLowerCase();
  const sameSite=['lax','strict','none'].includes(raw)?raw:(isProduction()?'none':'lax');
  const options={
    httpOnly:true,
    sameSite,
    secure:sameSite==='none'||isProduction()||String(process.env.COOKIE_SECURE||'').toLowerCase()==='true',
    maxAge:7*24*60*60*1000,
    path:'/'
  };
  if(process.env.COOKIE_DOMAIN)options.domain=process.env.COOKIE_DOMAIN;
  return options;
}

export function signToken(userId){
  return jwt.sign({sub:String(userId)},process.env.JWT_SECRET,{expiresIn:'7d'});
}

export function setSessionCookie(res,userId){
  res.cookie(COOKIE_NAME,signToken(userId),cookieOptions());
}

export function clearSessionCookie(res){
  res.clearCookie(COOKIE_NAME,{...cookieOptions(),maxAge:undefined});
}

function tokenFrom(req){
  const header=req.headers.authorization||'';
  if(header.startsWith('Bearer '))return header.slice(7).trim();
  return req.cookies?.[COOKIE_NAME]||null;
}

export async function optionalAuth(req,res,next){
  const token=tokenFrom(req);
  if(!token)return next();
  try{
    const payload=jwt.verify(token,process.env.JWT_SECRET);
    const user=await db.prepare('SELECT * FROM users WHERE id=?').get(Number(payload.sub));
    if(user)req.user=user;
  }catch{}
  next();
}

export function requireAuth(req,res,next){
  if(!req.user)return res.status(401).json({error:'Sign in required.'});
  next();
}

export function isStaff(user){return !!user&&(user.role==='moderator'||user.role==='admin');}
export function isJudge(user){return !!user&&(user.role==='judge'||!!user.can_judge);}
export function canScore(user){return isJudge(user);}

export function requireStaff(req,res,next){
  if(!isStaff(req.user))return res.status(403).json({error:'Moderator access required.'});
  next();
}

export function requireAdmin(req,res,next){
  if(req.user?.role!=='admin')return res.status(403).json({error:'Administrator access required.'});
  next();
}

export function requireJudgeAccess(req,res,next){
  if(!isJudge(req.user)&&!isStaff(req.user))return res.status(403).json({error:'Judges only.'});
  next();
}

export function requireJudge(req,res,next){
  if(!canScore(req.user))return res.status(403).json({error:'Only judges can score matchups.'});
  next();
}

export function meResponse(user){
  return safeUser(user);
}

export function botAuth(req,res,next){
  const configured=process.env.BOT_API_TOKEN||'';
  const supplied=String(req.headers['x-bot-token']||'');
  if(!configured||configured.length<16)return res.status(503).json({error:'Bot API is not configured.'});
  const a=Buffer.from(configured);
  const b=Buffer.from(supplied);
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return res.status(401).json({error:'Invalid bot token.'});
  next();
}

export function parsePositiveInt(value){
  const n=Number(value);
  return Number.isInteger(n)&&n>0?n:null;
}
