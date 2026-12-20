import express from 'express';
import rateLimit from 'express-rate-limit';
import {z} from 'zod';
import {db,notify} from '../db.js';
import {requireAuth,isStaff,isJudge,parsePositiveInt} from '../security.js';
import {audioUpload,storeAudio,removeStored,externalUrl} from '../uploads.js';

const router=express.Router();

function visibleReview(row,user){
  if(!user)return false;
  if(isStaff(user)||isJudge(user))return true;
  if(Number(row.user_id)===Number(user.id))return true;
  return row.status==='open'||row.status==='closed';
}

router.post('/reviews',requireAuth,rateLimit({windowMs:60*60*1000,limit:20}),audioUpload.single('audio'),async(req,res)=>{
  const parsed=z.object({
    artistName:z.string().trim().min(2).max(50).optional(),
    genre:z.string().trim().max(50).optional().default(''),
    feedbackRequest:z.string().trim().max(500).optional().default('')
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Check the artist name, genre, and feedback request.'});
  const url=req.body?.audioUrl?externalUrl(req.body.audioUrl):null;
  if(req.body?.audioUrl&&!url)return res.status(400).json({error:'The track link must be a valid public http(s) URL.'});
  if(!req.file&&!url)return res.status(400).json({error:'Upload an audio file or provide a public track link.'});
  let stored=null;
  try{
    if(req.file)stored=await storeAudio(req.file);
    const artistName=parsed.data.artistName||req.user.artist_name;
    const result=await db.prepare(`INSERT INTO reviews(user_id,artist_name,audio_path,audio_mime,audio_url,genre,feedback_request)
      VALUES(?,?,?,?,?,?,?)`).run(req.user.id,artistName,stored?.filename||null,stored?.mime||null,url,parsed.data.genre||'',parsed.data.feedbackRequest||'');
    await notify('review.created',{reviewId:Number(result.lastInsertRowid),artistName,genre:parsed.data.genre||''});
    res.status(201).json({review:{id:Number(result.lastInsertRowid),status:'pending'}});
  }catch(err){
    if(stored)await removeStored('audio',stored.filename);
    throw err;
  }
});

router.get('/reviews',requireAuth,async(req,res)=>{
  const reviewer=isStaff(req.user)||isJudge(req.user);
  const rows=await db.prepare(`SELECT r.id,r.user_id userId,r.artist_name artistName,r.genre,r.feedback_request feedbackRequest,
      r.status,r.audio_path audioPath,r.audio_url audioUrl,r.created_at createdAt,u.avatar_path avatarPath,
      (SELECT COUNT(*) FROM review_feedback f WHERE f.review_id=r.id) feedbackCount
    FROM reviews r JOIN users u ON u.id=r.user_id
    WHERE ${reviewer?'1=1':"r.status IN ('open','closed') OR r.user_id=?"}
    ORDER BY CASE r.status WHEN 'open' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,r.created_at DESC LIMIT 100`)
    .all(...(reviewer?[]:[req.user.id]));
  res.json({reviews:rows.map(r=>({
    id:Number(r.id),artistName:r.artistName,genre:r.genre,feedbackRequest:r.feedbackRequest,
    status:r.status,createdAt:r.createdAt,
    hasAudio:!!r.audioPath,audioUrl:r.audioPath?`/api/audio/review/${r.id}`:(r.audioUrl||null),
    external:!r.audioPath,avatarUrl:r.avatarPath?`/api/avatars/${r.avatarPath}`:null,
    feedbackCount:Number(r.feedbackCount),mine:Number(r.userId)===Number(req.user.id)
  }))});
});

router.get('/reviews/:id',requireAuth,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid review.'});
  const row=await db.prepare(`SELECT r.*,u.avatar_path avatarPath FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.id=?`).get(id);
  if(!row)return res.status(404).json({error:'Review request not found.'});
  if(!visibleReview(row,req.user))return res.status(403).json({error:'This review request is not available.'});
  const feedback=await db.prepare(`SELECT f.id,f.body,f.created_at createdAt,u.id userId,u.artist_name artistName,u.avatar_path avatarPath
    FROM review_feedback f JOIN users u ON u.id=f.user_id WHERE f.review_id=? ORDER BY f.created_at`).all(id);
  res.json({review:{
    id:Number(row.id),artistName:row.artist_name,genre:row.genre,feedbackRequest:row.feedback_request,
    status:row.status,createdAt:row.created_at,
    hasAudio:!!row.audio_path,audioUrl:row.audio_path?`/api/audio/review/${row.id}`:(row.audio_url||null),
    external:!row.audio_path,mine:Number(row.user_id)===Number(req.user.id),
    feedback:feedback.map(f=>({id:Number(f.id),body:f.body,createdAt:f.createdAt,userId:Number(f.userId),
      artistName:f.artistName,avatarUrl:f.avatarPath?`/api/avatars/${f.avatarPath}`:null}))
  }});
});

router.post('/reviews/:id/feedback',requireAuth,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid review.'});
  const review=await db.prepare('SELECT * FROM reviews WHERE id=?').get(id);
  if(!review)return res.status(404).json({error:'Review request not found.'});
  if(!visibleReview(review,req.user))return res.status(403).json({error:'This review request is not available.'});
  if(review.status!=='open')return res.status(409).json({error:'This review request is not open for feedback.'});
  if(Number(review.user_id)===Number(req.user.id))return res.status(400).json({error:'Ask another artist for feedback instead of reviewing your own request.'});
  const parsed=z.object({body:z.string().trim().min(1).max(1000)}).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Feedback must be 1-1000 characters.'});
  const r=await db.prepare('INSERT INTO review_feedback(review_id,user_id,body) VALUES(?,?,?)').run(id,req.user.id,parsed.data.body);
  res.status(201).json({id:Number(r.lastInsertRowid)});
});

router.delete('/reviews/:id',requireAuth,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid review.'});
  const review=await db.prepare('SELECT * FROM reviews WHERE id=? AND user_id=?').get(id,req.user.id);
  if(!review)return res.status(404).json({error:'Review request not found.'});
  if(review.status!=='pending')return res.status(409).json({error:'Only pending review requests can be withdrawn. Contact a moderator.'});
  await db.prepare('DELETE FROM reviews WHERE id=?').run(id);
  if(review.audio_path)await removeStored('audio',review.audio_path);
  res.json({ok:true});
});

export default router;
