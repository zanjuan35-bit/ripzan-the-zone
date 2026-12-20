import express from 'express';
import {z} from 'zod';
import {db,notify,safeUser} from '../db.js';
import {requireAuth,requireStaff,requireAdmin,parsePositiveInt,isStaff} from '../security.js';
import {removeStored} from '../uploads.js';

const router=express.Router();
router.use('/admin',requireAuth);

const ROLES=['artist','judge','moderator','admin'];

function normalizeDate(value){
  if(!value)return null;
  const d=new Date(value);
  return Number.isNaN(d.getTime())?null:d.toISOString();
}

async function roundCounts(id){
  const approved=await db.prepare("SELECT COUNT(*) n FROM submissions WHERE round_id=? AND status='approved'").get(id);
  const pending=await db.prepare("SELECT COUNT(*) n FROM submissions WHERE round_id=? AND status='pending'").get(id);
  return {
    approved:Number(approved?.n)||0,
    pending:Number(pending?.n)||0
  };
}

router.get('/admin/queue',requireStaff,async(req,res)=>{
  const submissions=await db.prepare(`SELECT s.id,s.title,s.notes,s.status,s.audio_path audioPath,s.audio_url audioUrl,
      s.created_at createdAt,u.id artistId,u.artist_name artistName,u.email,r.id roundId,r.name roundName
    FROM submissions s JOIN users u ON u.id=s.user_id LEFT JOIN rounds r ON r.id=s.round_id
    WHERE s.status='pending' ORDER BY s.created_at`).all();
  const reviews=await db.prepare(`SELECT r.id,r.artist_name artistName,r.genre,r.feedback_request feedbackRequest,r.status,
      r.audio_path audioPath,r.audio_url audioUrl,r.created_at createdAt,u.id userId,u.email
    FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.status='pending' ORDER BY r.created_at`).all();
  res.json({
    submissions:submissions.map(s=>({id:Number(s.id),title:s.title,notes:s.notes||'',status:s.status,
      artistId:Number(s.artistId),artistName:s.artistName,email:s.email,roundId:Number(s.roundId),roundName:s.roundName,
      hasAudio:!!s.audioPath,audioUrl:s.audioPath?`/api/audio/submission/${s.id}`:(s.audioUrl||null),external:!s.audioPath,
      createdAt:s.createdAt})),
    reviews:reviews.map(r=>({id:Number(r.id),artistName:r.artistName,genre:r.genre,feedbackRequest:r.feedbackRequest,
      status:r.status,userId:Number(r.userId),email:r.email,
      hasAudio:!!r.audioPath,audioUrl:r.audioPath?`/api/audio/review/${r.id}`:(r.audioUrl||null),external:!r.audioPath,
      createdAt:r.createdAt}))
  });
});

router.patch('/admin/submissions/:id',requireStaff,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid entry.'});
  const parsed=z.object({status:z.enum(['approved','rejected'])}).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Status must be approved or rejected.'});
  const sub=await db.prepare(`SELECT s.*,u.artist_name artistName,r.name roundName FROM submissions s
    JOIN users u ON u.id=s.user_id JOIN rounds r ON r.id=s.round_id WHERE s.id=?`).get(id);
  if(!sub)return res.status(404).json({error:'Entry not found.'});
  await db.prepare('UPDATE submissions SET status=? WHERE id=?').run(parsed.data.status,id);
  await notify(parsed.data.status==='approved'?'submission.approved':'submission.rejected',{
    submissionId:id,artistName:sub.artistName,title:sub.title,roundName:sub.roundName
  });
  res.json({updated:1,status:parsed.data.status});
});

router.patch('/admin/reviews/:id',requireStaff,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid review.'});
  const parsed=z.object({status:z.enum(['pending','open','closed','rejected'])}).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Invalid review status.'});
  const review=await db.prepare('SELECT * FROM reviews WHERE id=?').get(id);
  if(!review)return res.status(404).json({error:'Review request not found.'});
  await db.prepare('UPDATE reviews SET status=? WHERE id=?').run(parsed.data.status,id);
  if(parsed.data.status==='open')await notify('review.opened',{reviewId:id,artistName:review.artist_name,genre:review.genre});
  res.json({updated:1,status:parsed.data.status});
});

router.get('/admin/rounds',requireStaff,async(req,res)=>{
  const rounds=await db.prepare('SELECT * FROM rounds ORDER BY id').all();
  const out=[];
  for(const r of rounds)out.push({id:Number(r.id),name:r.name,theme:r.theme,status:r.status,deadline:r.deadline,
    rules:r.rules,createdAt:r.created_at,...await roundCounts(r.id)});
  res.json({rounds:out});
});

router.post('/admin/rounds',requireStaff,async(req,res)=>{
  const parsed=z.object({
    name:z.string().trim().min(2).max(40),
    theme:z.string().trim().min(2).max(80),
    status:z.enum(['upcoming','open','judging','completed']).default('upcoming'),
    deadline:z.string().optional().nullable(),
    rules:z.string().trim().max(2000).optional().default('')
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Round name, theme, status, deadline, and rules are invalid.'});
  const deadline=parsed.data.deadline==null?null:normalizeDate(parsed.data.deadline);
  if(parsed.data.deadline!=null&&!deadline)return res.status(400).json({error:'Deadline must be a valid date/time.'});
  const result=await db.prepare('INSERT INTO rounds(name,theme,status,deadline,rules) VALUES(?,?,?,?,?)')
    .run(parsed.data.name,parsed.data.theme,parsed.data.status,deadline,parsed.data.rules||'');
  if(parsed.data.status==='open')await notify('round.opened',{roundId:Number(result.lastInsertRowid),name:parsed.data.name,theme:parsed.data.theme,deadline});
  res.status(201).json({id:Number(result.lastInsertRowid)});
});

router.patch('/admin/rounds/:id',requireStaff,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid round.'});
  const existing=await db.prepare('SELECT * FROM rounds WHERE id=?').get(id);
  if(!existing)return res.status(404).json({error:'Round not found.'});
  const parsed=z.object({
    name:z.string().trim().min(2).max(40).optional(),
    theme:z.string().trim().min(2).max(80).optional(),
    status:z.enum(['upcoming','open','judging','completed']).optional(),
    deadline:z.string().nullable().optional(),
    rules:z.string().trim().max(2000).optional()
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Invalid round update.'});
  let deadline=existing.deadline;
  if(parsed.data.deadline!==undefined){
    deadline=parsed.data.deadline==null?null:normalizeDate(parsed.data.deadline);
    if(parsed.data.deadline!=null&&!deadline)return res.status(400).json({error:'Deadline must be a valid date/time.'});
  }
  const next={
    name:parsed.data.name??existing.name,
    theme:parsed.data.theme??existing.theme,
    status:parsed.data.status??existing.status,
    deadline,
    rules:parsed.data.rules??existing.rules
  };
  await db.prepare('UPDATE rounds SET name=?,theme=?,status=?,deadline=?,rules=? WHERE id=?')
    .run(next.name,next.theme,next.status,next.deadline,next.rules,id);
  if(next.status==='open'&&existing.status!=='open')await notify('round.opened',{roundId:id,name:next.name,theme:next.theme,deadline:next.deadline});
  res.json({ok:true});
});

router.get('/admin/matchups',requireStaff,async(req,res)=>{
  const rows=await db.prepare(`SELECT m.id,m.round_id roundId,r.name roundName,m.status,m.scheduled_at scheduledAt,m.created_at createdAt,
      m.winner_submission_id winnerId,
      sa.title aTitle,ua.artist_name aArtist,sb.title bTitle,ub.artist_name bArtist,
      (SELECT COUNT(*) FROM scores WHERE matchup_id=m.id) scoreCount
    FROM matchups m JOIN rounds r ON r.id=m.round_id
    JOIN submissions sa ON sa.id=m.submission_a_id JOIN users ua ON ua.id=sa.user_id
    JOIN submissions sb ON sb.id=m.submission_b_id JOIN users ub ON ub.id=sb.user_id
    ORDER BY m.id DESC`).all();
  res.json({matchups:rows.map(m=>({id:Number(m.id),roundId:Number(m.roundId),roundName:m.roundName,status:m.status,
    scheduledAt:m.scheduledAt,createdAt:m.createdAt,winnerId:m.winnerId?Number(m.winnerId):null,
    a:{artistName:m.aArtist,title:m.aTitle},b:{artistName:m.bArtist,title:m.bTitle},scoreCount:Number(m.scoreCount)}))});
});

router.post('/admin/matchups',requireStaff,async(req,res)=>{
  const parsed=z.object({
    roundId:z.coerce.number().int().positive(),
    submissionAId:z.coerce.number().int().positive(),
    submissionBId:z.coerce.number().int().positive(),
    scheduledAt:z.string().optional().nullable(),
    status:z.enum(['scheduled','live']).default('scheduled')
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Choose two approved entries from the same round.'});
  const {roundId,submissionAId,submissionBId}=parsed.data;
  if(submissionAId===submissionBId)return res.status(400).json({error:'A matchup needs two different entries.'});
  const round=await db.prepare('SELECT * FROM rounds WHERE id=?').get(roundId);
  if(!round)return res.status(404).json({error:'Round not found.'});
  const a=await db.prepare(`SELECT s.*,u.artist_name artistName FROM submissions s JOIN users u ON u.id=s.user_id WHERE s.id=?`).get(submissionAId);
  const b=await db.prepare(`SELECT s.*,u.artist_name artistName FROM submissions s JOIN users u ON u.id=s.user_id WHERE s.id=?`).get(submissionBId);
  if(!a||!b)return res.status(404).json({error:'One of the entries was not found.'});
  if(a.status!=='approved'||b.status!=='approved')return res.status(409).json({error:'Both entries must be approved first.'});
  if(Number(a.round_id)!==roundId||Number(b.round_id)!==roundId)return res.status(400).json({error:'Both entries must belong to the selected round.'});
  const schedule=parsed.data.scheduledAt?normalizeDate(parsed.data.scheduledAt):null;
  if(parsed.data.scheduledAt&&!schedule)return res.status(400).json({error:'Scheduled time must be a valid date/time.'});
  const result=await db.prepare('INSERT INTO matchups(round_id,submission_a_id,submission_b_id,status,scheduled_at) VALUES(?,?,?,?,?)')
    .run(roundId,submissionAId,submissionBId,parsed.data.status,schedule);
  const id=Number(result.lastInsertRowid);
  await notify('matchup.announced',{
    matchupId:id,roundName:round.name,artistA:a.artistName,titleA:a.title,artistB:b.artistName,titleB:b.title,
    scheduledAt:schedule,status:parsed.data.status
  });
  res.status(201).json({id});
});

router.patch('/admin/matchups/:id',requireStaff,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid matchup.'});
  const m=await db.prepare('SELECT * FROM matchups WHERE id=?').get(id);
  if(!m)return res.status(404).json({error:'Matchup not found.'});
  if(m.status==='completed')return res.status(409).json({error:'Completed matchups cannot be changed.'});
  const parsed=z.object({
    status:z.enum(['scheduled','live','judging']).optional(),
    scheduledAt:z.string().nullable().optional()
  }).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Invalid matchup update.'});
  let schedule=m.scheduled_at;
  if(parsed.data.scheduledAt!==undefined){
    schedule=parsed.data.scheduledAt==null?null:normalizeDate(parsed.data.scheduledAt);
    if(parsed.data.scheduledAt!=null&&!schedule)return res.status(400).json({error:'Scheduled time must be a valid date/time.'});
  }
  const status=parsed.data.status??m.status;
  await db.prepare('UPDATE matchups SET status=?,scheduled_at=? WHERE id=?').run(status,schedule,id);
  if(parsed.data.status&&parsed.data.status!==m.status&&(status==='live'||status==='judging')){
    const info=await db.prepare(`SELECT r.name roundName,sa.title aTitle,ua.artist_name aArtist,sb.title bTitle,ub.artist_name bArtist
      FROM matchups m JOIN rounds r ON r.id=m.round_id
      JOIN submissions sa ON sa.id=m.submission_a_id JOIN users ua ON ua.id=sa.user_id
      JOIN submissions sb ON sb.id=m.submission_b_id JOIN users ub ON ub.id=sb.user_id WHERE m.id=?`).get(id);
    await notify('matchup.announced',{matchupId:id,roundName:info.roundName,artistA:info.aArtist,titleA:info.aTitle,
      artistB:info.bArtist,titleB:info.bTitle,scheduledAt:schedule,status});
  }
  res.json({ok:true});
});

router.post('/admin/matchups/:id/finalize',requireStaff,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid matchup.'});
  const m=await db.prepare('SELECT * FROM matchups WHERE id=?').get(id);
  if(!m)return res.status(404).json({error:'Matchup not found.'});
  if(m.status==='completed')return res.status(409).json({error:'This matchup is already complete.'});
  if(m.status!=='live'&&m.status!=='judging')return res.status(409).json({error:'Start judging before finalizing the matchup.'});
  const scoreRows=await db.prepare(`SELECT submission_id submissionId,judge_id judgeId,
      SUM(lyrics+flow+production+originality+impact) total,SUM(impact) impact,SUM(lyrics) lyrics
    FROM scores WHERE matchup_id=? GROUP BY submission_id,judge_id`).all(id);
  const sideA=scoreRows.filter(r=>Number(r.submissionId)===Number(m.submission_a_id));
  const sideB=scoreRows.filter(r=>Number(r.submissionId)===Number(m.submission_b_id));
  if(!sideA.length||!sideB.length)return res.status(409).json({error:'At least one judge must score both entries before the winner can be calculated.'});
  const judges=new Set(scoreRows.map(r=>Number(r.judgeId)));
  for(const judgeId of judges){
    const sides=new Set(scoreRows.filter(r=>Number(r.judgeId)===judgeId).map(r=>Number(r.submissionId)));
    if(sides.size!==2)return res.status(409).json({error:'Every judge must score both entries before finalizing.'});
  }
  const sum=(rows,key)=>rows.reduce((n,r)=>n+Number(r[key]),0);
  const a={total:sum(sideA,'total'),impact:sum(sideA,'impact'),lyrics:sum(sideA,'lyrics')};
  const b={total:sum(sideB,'total'),impact:sum(sideB,'impact'),lyrics:sum(sideB,'lyrics')};
  let winnerSubmissionId;
  let tieBreak='';
  if(a.total>b.total)winnerSubmissionId=Number(m.submission_a_id);
  else if(b.total>a.total)winnerSubmissionId=Number(m.submission_b_id);
  else if(a.impact>b.impact){winnerSubmissionId=Number(m.submission_a_id);tieBreak='overall impact';}
  else if(b.impact>a.impact){winnerSubmissionId=Number(m.submission_b_id);tieBreak='overall impact';}
  else if(a.lyrics>b.lyrics){winnerSubmissionId=Number(m.submission_a_id);tieBreak='lyrics';}
  else if(b.lyrics>a.lyrics){winnerSubmissionId=Number(m.submission_b_id);tieBreak='lyrics';}
  else {winnerSubmissionId=Math.min(Number(m.submission_a_id),Number(m.submission_b_id));tieBreak='earliest entry';}
  const now=new Date().toISOString();
  await db.prepare("UPDATE matchups SET status='completed',winner_submission_id=?,completed_at=? WHERE id=?").run(winnerSubmissionId,now,id);
  const info=await db.prepare(`SELECT r.name roundName,sa.title aTitle,ua.artist_name aArtist,sb.title bTitle,ub.artist_name bArtist,
      w.title winnerTitle,wu.artist_name winnerArtist
    FROM matchups m JOIN rounds r ON r.id=m.round_id
    JOIN submissions sa ON sa.id=m.submission_a_id JOIN users ua ON ua.id=sa.user_id
    JOIN submissions sb ON sb.id=m.submission_b_id JOIN users ub ON ub.id=sb.user_id
    JOIN submissions w ON w.id=? JOIN users wu ON wu.id=w.user_id WHERE m.id=?`).get(winnerSubmissionId,id);
  await notify('matchup.result',{matchupId:id,roundName:info.roundName,artistA:info.aArtist,titleA:info.aTitle,scoreA:a.total,
    artistB:info.bArtist,titleB:info.bTitle,scoreB:b.total,winnerArtist:info.winnerArtist,winnerTitle:info.winnerTitle,
    winnerScore:Math.max(a.total,b.total),tieBreak});
  res.json({winnerSubmissionId,scoreA:a.total,scoreB:b.total,tieBreak,judgeCount:judges.size});
});

router.delete('/admin/matchups/:id',requireStaff,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid matchup.'});
  const m=await db.prepare('SELECT * FROM matchups WHERE id=?').get(id);
  if(!m)return res.status(404).json({error:'Matchup not found.'});
  if(m.status==='completed')return res.status(409).json({error:'Completed matchups are part of the record and cannot be deleted.'});
  const scores=await db.prepare('SELECT COUNT(*) n FROM scores WHERE matchup_id=?').get(id);
  if(Number(scores?.n)>0)return res.status(409).json({error:'Remove judging scores before deleting this matchup.'});
  await db.prepare('DELETE FROM matchups WHERE id=?').run(id);
  res.json({ok:true});
});

router.delete('/admin/submissions/:id',requireStaff,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid entry.'});
  const sub=await db.prepare('SELECT * FROM submissions WHERE id=?').get(id);
  if(!sub)return res.status(404).json({error:'Entry not found.'});
  const used=await db.prepare('SELECT COUNT(*) n FROM matchups WHERE submission_a_id=? OR submission_b_id=?').get(id,id);
  if(Number(used?.n)>0)return res.status(409).json({error:'This entry is part of a matchup and cannot be deleted.'});
  await db.prepare('DELETE FROM submissions WHERE id=?').run(id);
  if(sub.audio_path)await removeStored('audio',sub.audio_path);
  res.json({ok:true});
});

router.get('/admin/users',requireStaff,async(req,res)=>{
  const rows=await db.prepare(`SELECT u.id,u.email,u.artist_name artistName,u.role,u.can_judge canJudge,u.discord_id discordId,
      u.created_at createdAt,(SELECT COUNT(*) FROM submissions s WHERE s.user_id=u.id) submissions
    FROM users u ORDER BY u.id`).all();
  res.json({users:rows.map(u=>({...u,id:Number(u.id),canJudge:!!u.canJudge,submissions:Number(u.submissions)}))});
});

router.patch('/admin/users/:id/role',requireAdmin,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid user.'});
  const parsed=z.object({role:z.enum(ROLES),canJudge:z.coerce.boolean().optional()}).safeParse(req.body||{});
  if(!parsed.success)return res.status(400).json({error:'Invalid role.'});
  const user=await db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if(!user)return res.status(404).json({error:'User not found.'});
  if(user.role==='admin'&&parsed.data.role!=='admin'){
    const admins=await db.prepare("SELECT COUNT(*) n FROM users WHERE role='admin'").get();
    if(Number(admins?.n)<=1)return res.status(409).json({error:'You cannot demote the last administrator.'});
  }
  const canJudge=parsed.data.role==='judge'?1:(parsed.data.canJudge===undefined?(user.can_judge?1:0):(parsed.data.canJudge?1:0));
  await db.prepare('UPDATE users SET role=?,can_judge=? WHERE id=?').run(parsed.data.role,canJudge,id);
  const updated=await db.prepare('SELECT * FROM users WHERE id=?').get(id);
  res.json({user:safeUser(updated)});
});

router.get('/admin/overview',requireStaff,async(req,res)=>{
  const stats=await db.prepare(`SELECT
    (SELECT COUNT(*) FROM users) users,
    (SELECT COUNT(*) FROM users WHERE role='artist') artists,
    (SELECT COUNT(*) FROM submissions) submissions,
    (SELECT COUNT(*) FROM submissions WHERE status='pending') pendingSubmissions,
    (SELECT COUNT(*) FROM reviews WHERE status='pending') pendingReviews,
    (SELECT COUNT(*) FROM matchups) matchups,
    (SELECT COUNT(*) FROM matchups WHERE status IN ('live','judging')) activeMatchups`).get();
  res.json({stats:Object.fromEntries(Object.entries(stats||{}).map(([k,v])=>[k,Number(v)]))});
});

export default router;
