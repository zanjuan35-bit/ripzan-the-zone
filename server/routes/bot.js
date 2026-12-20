import express from 'express';
import {z} from 'zod';
import {db,notify,safeUser,userStats} from '../db.js';
import {botAuth} from '../security.js';
import {externalUrl} from '../uploads.js';

const router=express.Router();
router.use('/bot',botAuth);

async function linkedUser(discordId){
  return db.prepare('SELECT * FROM users WHERE discord_id=?').get(String(discordId));
}

async function findOpenRound({roundId,roundName}){
  if(roundId){
    const round=await db.prepare('SELECT * FROM rounds WHERE id=?').get(Number(roundId));
    return round||null;
  }
  if(roundName){
    return await db.prepare('SELECT * FROM rounds WHERE lower(name)=lower(?) ORDER BY id LIMIT 1').get(String(roundName).trim())
      ||await db.prepare('SELECT * FROM rounds WHERE lower(theme)=lower(?) ORDER BY id LIMIT 1').get(String(roundName).trim())
      ||null;
  }
  return await db.prepare("SELECT * FROM rounds WHERE status='open' ORDER BY id LIMIT 1").get()||null;
}

router.get('/bot/context',async(req,res)=>{
  const rounds=await db.prepare("SELECT id,name,theme,status,deadline FROM rounds WHERE status IN ('open','upcoming','judging') ORDER BY id").all();
  res.json({rounds:rounds.map(r=>({...r,id:Number(r.id)}))});
});

router.post('/bot/link',async(req,res)=>{
  const parsed=z.object({discordId:z.string().regex(/^\d{15,25}$/),code:z.string().trim().toUpperCase().min(6).max(12)}).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Invalid Discord ID or link code.'});
  const link=await db.prepare('SELECT * FROM discord_links WHERE code=?').get(parsed.data.code);
  if(!link||link.used_at)return res.status(404).json({error:'That link code is invalid or has already been used. Generate a new one on your profile page.'});
  if(new Date(link.expires_at).getTime()<Date.now())return res.status(410).json({error:'That link code has expired. Generate a new one on your profile page.'});
  const user=await db.prepare('SELECT * FROM users WHERE id=?').get(Number(link.user_id));
  if(!user)return res.status(404).json({error:'Linked account no longer exists.'});
  if(user.discord_id&&user.discord_id!==parsed.data.discordId)return res.status(409).json({error:'This website account is already linked to another Discord user. Unlink it on the website first.'});
  await db.prepare('UPDATE users SET discord_id=NULL WHERE discord_id=?').run(parsed.data.discordId);
  await db.prepare('UPDATE users SET discord_id=? WHERE id=?').run(parsed.data.discordId,user.id);
  await db.prepare('UPDATE discord_links SET used_at=? WHERE code=?').run(new Date().toISOString(),parsed.data.code);
  const linked=await db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
  res.json({ok:true,user:safeUser(linked),stats:await userStats(linked.id)});
});

router.get('/bot/linked/:discordId',async(req,res)=>{
  if(!/^\d{15,25}$/.test(req.params.discordId))return res.status(400).json({error:'Invalid Discord ID.'});
  const user=await linkedUser(req.params.discordId);
  if(!user)return res.status(404).json({error:'No website account is linked to this Discord user.'});
  res.json({user:safeUser(user),stats:await userStats(user.id)});
});

router.get('/bot/members',async(req,res)=>{
  const rows=await db.prepare('SELECT * FROM users WHERE discord_id IS NOT NULL ORDER BY id').all();
  const members=[];
  for(const u of rows)members.push({...safeUser(u),stats:await userStats(u.id)});
  res.json({members});
});

router.post('/bot/submit',async(req,res)=>{
  const parsed=z.object({
    discordId:z.string().regex(/^\d{15,25}$/),
    title:z.string().trim().min(1).max(100),
    audioUrl:z.string().url().max(1000),
    roundId:z.coerce.number().int().positive().optional(),
    roundName:z.string().trim().max(80).optional(),
    notes:z.string().trim().max(500).optional().default('')
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Provide a track title, a public audio link, and a round.'});
  const user=await linkedUser(parsed.data.discordId);
  if(!user)return res.status(403).json({error:'LINK_REQUIRED',message:'Link your website account first. Open your profile on the website and run /link with the code.'});
  const url=externalUrl(parsed.data.audioUrl);
  if(!url)return res.status(400).json({error:'Only public http(s) audio links are accepted.'});
  const round=await findOpenRound(parsed.data);
  if(!round)return res.status(404).json({error:'Round not found.'});
  if(round.status!=='open')return res.status(409).json({error:`${round.name} is not accepting entries right now.`});
  if(round.deadline&&new Date(round.deadline).getTime()<Date.now())return res.status(409).json({error:`The deadline for ${round.name} has passed.`});
  const dupe=await db.prepare('SELECT id FROM submissions WHERE user_id=? AND round_id=?').get(user.id,round.id);
  if(dupe)return res.status(409).json({error:`You already entered ${round.name}. One entry per artist per round.`});
  const result=await db.prepare(`INSERT INTO submissions(user_id,round_id,title,audio_url,notes) VALUES(?,?,?,?,?)`)
    .run(user.id,round.id,parsed.data.title,url,parsed.data.notes||'');
  await notify('submission.created',{submissionId:Number(result.lastInsertRowid),artistName:user.artist_name,
    title:parsed.data.title,roundName:round.name,hasDirectUpload:false});
  res.status(201).json({submission:{id:Number(result.lastInsertRowid),title:parsed.data.title,roundId:Number(round.id),
    roundName:round.name,status:'pending'}});
});

router.post('/bot/reviews',async(req,res)=>{
  const parsed=z.object({
    discordId:z.string().regex(/^\d{15,25}$/),
    audioUrl:z.string().url().max(1000),
    artistName:z.string().trim().min(2).max(50).optional(),
    genre:z.string().trim().max(50).optional().default(''),
    feedbackRequest:z.string().trim().max(500).optional().default('')
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Provide a public track link.'});
  const user=await linkedUser(parsed.data.discordId);
  if(!user)return res.status(403).json({error:'LINK_REQUIRED',message:'Link your website account first. Open your profile on the website and run /link with the code.'});
  const url=externalUrl(parsed.data.audioUrl);
  if(!url)return res.status(400).json({error:'Only public http(s) audio links are accepted.'});
  const result=await db.prepare(`INSERT INTO reviews(user_id,artist_name,audio_url,genre,feedback_request) VALUES(?,?,?,?,?)`)
    .run(user.id,parsed.data.artistName||user.artist_name,url,parsed.data.genre||'',parsed.data.feedbackRequest||'');
  await notify('review.created',{reviewId:Number(result.lastInsertRowid),artistName:parsed.data.artistName||user.artist_name,
    genre:parsed.data.genre||''});
  res.status(201).json({review:{id:Number(result.lastInsertRowid),status:'pending'}});
});

router.get('/bot/notifications',async(req,res)=>{
  const limit=Math.min(50,Math.max(1,Number(req.query.limit)||20));
  const rows=await db.prepare('SELECT id,type,payload,created_at createdAt FROM notifications WHERE sent_at IS NULL ORDER BY id LIMIT ?').all(limit);
  res.json({notifications:rows.map(n=>({id:Number(n.id),type:n.type,payload:JSON.parse(n.payload),createdAt:n.createdAt}))});
});

router.post('/bot/notifications/ack',async(req,res)=>{
  const parsed=z.object({ids:z.array(z.coerce.number().int().positive()).max(100)}).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Provide notification ids.'});
  const now=new Date().toISOString();
  const stmt=db.prepare('UPDATE notifications SET sent_at=? WHERE id=?');
  for(const id of parsed.data.ids)await stmt.run(now,id);
  res.json({ok:true,acked:parsed.data.ids.length});
});

export default router;
