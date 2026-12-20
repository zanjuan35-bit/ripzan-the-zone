import express from 'express';
import {z} from 'zod';
import {db} from '../db.js';
import {requireAuth,requireJudgeAccess,requireJudge,canScore,parsePositiveInt} from '../security.js';

const router=express.Router();
export const CATEGORIES=['lyrics','flow','production','originality','impact'];
export const CATEGORY_MAX=10;

async function matchupDetail(id,viewerId){
  const m=await db.prepare(`SELECT m.*,r.name roundName,r.theme,r.status roundStatus
    FROM matchups m JOIN rounds r ON r.id=m.round_id WHERE m.id=?`).get(id);
  if(!m)return null;
  const subs=await db.prepare(`SELECT s.id,s.title,s.notes,s.status,s.audio_path,s.audio_url,s.created_at createdAt,
      u.id artistId,u.artist_name artistName,u.avatar_path avatarPath
    FROM submissions s JOIN users u ON u.id=s.user_id WHERE s.id IN (?,?)`).all(m.submission_a_id,m.submission_b_id);
  const scores=await db.prepare(`SELECT sc.id,sc.judge_id judgeId,u.artist_name judgeName,sc.submission_id submissionId,
      sc.lyrics,sc.flow,sc.production,sc.originality,sc.impact,sc.comment,sc.updated_at updatedAt
    FROM scores sc JOIN users u ON u.id=sc.judge_id WHERE sc.matchup_id=? ORDER BY sc.submission_id,sc.id`).all(id);
  const mappedSubs=subs.map(s=>({
    id:Number(s.id),title:s.title,notes:s.notes||'',status:s.status,
    artistId:Number(s.artistId),artistName:s.artistName,
    avatarUrl:s.avatarPath?`/api/avatars/${s.avatarPath}`:null,
    audioUrl:`/api/audio/submission/${s.id}`
  }));
  const bySide={};
  for(const s of mappedSubs){
    const mine=scores.filter(x=>Number(x.judgeId)===Number(viewerId)&&Number(x.submissionId)===s.id)[0]||null;
    const total=scores.filter(x=>Number(x.submissionId)===s.id).reduce((n,x)=>n+x.lyrics+x.flow+x.production+x.originality+x.impact,0);
    bySide[s.id]={...s,myScore:mine?{
      lyrics:mine.lyrics,flow:mine.flow,production:mine.production,originality:mine.originality,impact:mine.impact,
      comment:mine.comment,total:mine.lyrics+mine.flow+mine.production+mine.originality+mine.impact
    }:null,scored:!!mine,total};
  }
  return {
    id:Number(m.id),roundId:Number(m.round_id),roundName:m.roundName,theme:m.theme,status:m.status,
    scheduledAt:m.scheduled_at,completedAt:m.completed_at,winnerSubmissionId:m.winner_submission_id?Number(m.winner_submission_id):null,
    submissions:mappedSubs.map(s=>({...bySide[s.id],scores:scores.filter(x=>Number(x.submissionId)===s.id).map(x=>({
      judgeId:Number(x.judgeId),judgeName:x.judgeName,lyrics:x.lyrics,flow:x.flow,production:x.production,
      originality:x.originality,impact:x.impact,comment:x.comment,updatedAt:x.updatedAt,
      total:x.lyrics+x.flow+x.production+x.originality+x.impact
    }))}))
  };
}

router.get('/judge/matchups',requireAuth,requireJudgeAccess,async(req,res)=>{
  const rows=await db.prepare(`SELECT id,status FROM matchups WHERE status IN ('scheduled','live','judging') ORDER BY
    CASE status WHEN 'judging' THEN 0 WHEN 'live' THEN 1 ELSE 2 END,id`).all();
  const matchups=[];
  for(const r of rows){
    const detail=await matchupDetail(Number(r.id),req.user.id);
    if(detail)matchups.push(detail);
  }
  res.json({matchups,canScore:canScore(req.user)});
});

router.get('/judge/matchups/:id',requireAuth,requireJudgeAccess,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid matchup.'});
  const detail=await matchupDetail(id,req.user.id);
  if(!detail)return res.status(404).json({error:'Matchup not found.'});
  res.json({matchup:detail,canScore:canScore(req.user)});
});

router.post('/judge/matchups/:id/scores',requireAuth,requireJudge,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid matchup.'});
  const schema=z.object({
    submissionId:z.coerce.number().int().positive(),
    lyrics:z.coerce.number().int().min(0).max(CATEGORY_MAX),
    flow:z.coerce.number().int().min(0).max(CATEGORY_MAX),
    production:z.coerce.number().int().min(0).max(CATEGORY_MAX),
    originality:z.coerce.number().int().min(0).max(CATEGORY_MAX),
    impact:z.coerce.number().int().min(0).max(CATEGORY_MAX),
    comment:z.string().trim().max(1000).optional().default('')
  });
  const parsed=schema.safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Every category must be a whole number from 0 to 10.'});
  const m=await db.prepare(`SELECT m.*,sa.user_id aUser,sb.user_id bUser FROM matchups m
    JOIN submissions sa ON sa.id=m.submission_a_id JOIN submissions sb ON sb.id=m.submission_b_id WHERE m.id=?`).get(id);
  if(!m)return res.status(404).json({error:'Matchup not found.'});
  if(m.status==='completed')return res.status(409).json({error:'This matchup is already complete.'});
  if(m.status==='scheduled')return res.status(409).json({error:'This matchup has not started yet.'});
  const submissionId=parsed.data.submissionId;
  if(submissionId!==Number(m.submission_a_id)&&submissionId!==Number(m.submission_b_id))return res.status(400).json({error:'That submission is not part of this matchup.'});
  if(Number(req.user.id)===Number(m.aUser)||Number(req.user.id)===Number(m.bUser))return res.status(403).json({error:'You cannot judge a matchup that includes your own entry.'});
  const now=new Date().toISOString();
  await db.prepare(`INSERT INTO scores(matchup_id,judge_id,submission_id,lyrics,flow,production,originality,impact,comment,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(matchup_id,judge_id,submission_id) DO UPDATE SET
      lyrics=excluded.lyrics,flow=excluded.flow,production=excluded.production,originality=excluded.originality,
      impact=excluded.impact,comment=excluded.comment,updated_at=excluded.updated_at`)
    .run(id,req.user.id,submissionId,parsed.data.lyrics,parsed.data.flow,parsed.data.production,parsed.data.originality,parsed.data.impact,parsed.data.comment||'',now);
  const detail=await matchupDetail(id,req.user.id);
  res.json({ok:true,matchup:detail});
});

export default router;
