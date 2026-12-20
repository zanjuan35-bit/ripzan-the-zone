import express from 'express';
import rateLimit from 'express-rate-limit';
import {z} from 'zod';
import {db,notify} from '../db.js';
import {requireAuth,parsePositiveInt} from '../security.js';
import {audioUpload,storeAudio,removeStored,externalUrl} from '../uploads.js';

const router=express.Router();

const submissionLimiter=rateLimit({windowMs:60*60*1000,limit:20,standardHeaders:true,legacyHeaders:false});
const isUniqueError=err=>err?.code==='23505'||/unique|duplicate/i.test(String(err?.message||''));

router.post('/submissions',requireAuth,submissionLimiter,audioUpload.single('audio'),async(req,res)=>{
  const parsed=z.object({
    title:z.string().trim().min(1).max(100),
    roundId:z.coerce.number().int().positive(),
    notes:z.string().trim().max(500).optional().default('')
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Add a track title and choose a round.'});
  const {title,notes}=parsed.data;
  const roundId=parsed.data.roundId;
  const round=await db.prepare('SELECT * FROM rounds WHERE id=?').get(roundId);
  if(!round)return res.status(404).json({error:'Round not found.'});
  if(round.status!=='open')return res.status(409).json({error:'This round is not accepting entries.'});
  if(round.deadline&&new Date(round.deadline).getTime()<Date.now())return res.status(409).json({error:'The deadline for this round has passed.'});
  const dupe=await db.prepare('SELECT id FROM submissions WHERE user_id=? AND round_id=?').get(req.user.id,roundId);
  if(dupe)return res.status(409).json({error:'You already entered this round. One entry per artist per round.'});

  const url=req.body?.audioUrl?externalUrl(req.body.audioUrl):null;
  if(req.body?.audioUrl&&!url)return res.status(400).json({error:'The track link must be a valid public http(s) URL.'});
  if(!req.file&&!url)return res.status(400).json({error:'Upload an audio file or provide a public track link.'});

  let stored=null;
  try{
    if(req.file)stored=await storeAudio(req.file);
    const result=await db.prepare(`INSERT INTO submissions(user_id,round_id,title,audio_path,audio_mime,audio_url,notes)
      VALUES(?,?,?,?,?,?,?)`).run(req.user.id,roundId,title,stored?.filename||null,stored?.mime||null,url,notes||'');
    await notify('submission.created',{
      submissionId:Number(result.lastInsertRowid),artistName:req.user.artist_name,title,
      roundName:round.name,hasDirectUpload:!!stored
    });
    res.status(201).json({submission:{id:Number(result.lastInsertRowid),title,roundId,status:'pending'}});
  }catch(err){
    if(stored)await removeStored('audio',stored.filename);
    if(isUniqueError(err))return res.status(409).json({error:'You already entered this round.'});
    throw err;
  }
});

router.get('/submissions/mine',requireAuth,async(req,res)=>{
  const rows=await db.prepare(`SELECT s.id,s.title,s.status,s.notes,s.audio_path,s.audio_url,s.created_at createdAt,
      r.id roundId,r.name roundName,r.status roundStatus,
      (SELECT COUNT(*) FROM matchups m WHERE m.submission_a_id=s.id OR m.submission_b_id=s.id) matchupCount,
      (SELECT m.id FROM matchups m WHERE m.submission_a_id=s.id OR m.submission_b_id=s.id ORDER BY m.id DESC LIMIT 1) matchupId
    FROM submissions s JOIN rounds r ON r.id=s.round_id
    WHERE s.user_id=? ORDER BY s.created_at DESC`).all(req.user.id);
  res.json({submissions:rows.map(s=>({
    id:Number(s.id),title:s.title,status:s.status,notes:s.notes||'',
    hasAudio:!!s.audio_path,audioUrl:s.audio_path?`/api/audio/submission/${s.id}`:(s.audio_url||null),
    external:!s.audio_path,roundId:Number(s.roundId),roundName:s.roundName,roundStatus:s.roundStatus,
    createdAt:s.createdAt,matchupCount:Number(s.matchupCount),matchupId:s.matchupId?Number(s.matchupId):null
  }))});
});

router.delete('/submissions/:id',requireAuth,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid entry.'});
  const sub=await db.prepare('SELECT * FROM submissions WHERE id=? AND user_id=?').get(id,req.user.id);
  if(!sub)return res.status(404).json({error:'Entry not found.'});
  if(sub.status!=='pending')return res.status(409).json({error:'Only pending entries can be withdrawn. Contact a moderator.'});
  await db.prepare('DELETE FROM submissions WHERE id=?').run(id);
  if(sub.audio_path)await removeStored('audio',sub.audio_path);
  res.json({ok:true});
});

export default router;
