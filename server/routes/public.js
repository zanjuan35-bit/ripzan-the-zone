import express from 'express';
import {db} from '../db.js';
import {optionalAuth,requireAuth,isStaff,isJudge,parsePositiveInt} from '../security.js';
import {readStored,safeBasename} from '../uploads.js';

const router=express.Router();

const matchupSelect=`
  SELECT m.id,m.round_id roundId,m.status,m.scheduled_at scheduledAt,
    m.submission_a_id aSubmissionId,m.submission_b_id bSubmissionId,
    m.winner_submission_id winnerSubmissionId,m.created_at createdAt,m.completed_at completedAt,
    r.name roundName,r.theme,
    sa.title aTitle,ua.artist_name aArtist,ua.id aUserId,
    sb.title bTitle,ub.artist_name bArtist,ub.id bUserId,
    (SELECT COALESCE(SUM(lyrics+flow+production+originality+impact),0) FROM scores WHERE matchup_id=m.id AND submission_id=m.submission_a_id) aTotal,
    (SELECT COALESCE(SUM(lyrics+flow+production+originality+impact),0) FROM scores WHERE matchup_id=m.id AND submission_id=m.submission_b_id) bTotal,
    (SELECT COUNT(DISTINCT judge_id) FROM scores WHERE matchup_id=m.id) judgeCount
  FROM matchups m
  JOIN rounds r ON r.id=m.round_id
  JOIN submissions sa ON sa.id=m.submission_a_id
  JOIN users ua ON ua.id=sa.user_id
  JOIN submissions sb ON sb.id=m.submission_b_id
  JOIN users ub ON ub.id=sb.user_id`;

function publicMatchup(row){
  const completed=row.status==='completed';
  return {
    id:Number(row.id),
    roundId:Number(row.roundId),
    roundName:row.roundName,
    theme:row.theme,
    status:row.status,
    scheduledAt:row.scheduledAt,
    completedAt:row.completedAt,
    judgeCount:Number(row.judgeCount)||0,
    a:{submissionId:Number(row.aSubmissionId),artistId:Number(row.aUserId),artistName:row.aArtist,title:row.aTitle},
    b:{submissionId:Number(row.bSubmissionId),artistId:Number(row.bUserId),artistName:row.bArtist,title:row.bTitle},
    winner:completed&&row.winnerSubmissionId?Number(row.winnerSubmissionId):null,
    scoreA:completed?Number(row.aTotal):null,
    scoreB:completed?Number(row.bTotal):null
  };
}

router.get('/stats',async(req,res)=>{
  const open=await db.prepare("SELECT id,name,theme,deadline FROM rounds WHERE status='open' ORDER BY id LIMIT 1").get();
  const artists=await db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM submissions').get();
  const entries=await db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status='approved'").get();
  const battles=await db.prepare("SELECT COUNT(*) AS n FROM matchups WHERE status='completed'").get();
  const pending=await db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status='pending'").get();
  res.json({openRound:open?{id:Number(open.id),name:open.name,theme:open.theme,deadline:open.deadline}:null,
    artists:Number(artists?.n)||0,entries:Number(entries?.n)||0,battles:Number(battles?.n)||0,pendingEntries:Number(pending?.n)||0});
});

router.get('/rounds',async(req,res)=>{
  const rounds=await db.prepare(`SELECT r.id,r.name,r.theme,r.status,r.deadline,r.rules,r.created_at createdAt,
      (SELECT COUNT(*) FROM submissions s WHERE s.round_id=r.id AND s.status='approved') entryCount,
      (SELECT COUNT(*) FROM matchups m WHERE m.round_id=r.id) matchupCount
    FROM rounds r ORDER BY r.id`).all();
  res.json({rounds:rounds.map(r=>({...r,id:Number(r.id),entryCount:Number(r.entryCount),matchupCount:Number(r.matchupCount)}))});
});

router.get('/rounds/:id',async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid round.'});
  const round=await db.prepare('SELECT id,name,theme,status,deadline,rules,created_at createdAt FROM rounds WHERE id=?').get(id);
  if(!round)return res.status(404).json({error:'Round not found.'});
  const entries=await db.prepare(`SELECT s.id,s.title,s.notes,u.id artistId,u.artist_name artistName,u.avatar_path avatarPath,s.created_at createdAt
    FROM submissions s JOIN users u ON u.id=s.user_id WHERE s.round_id=? AND s.status='approved' ORDER BY s.created_at`).all(id);
  const matchups=await db.prepare(`${matchupSelect} WHERE m.round_id=? ORDER BY m.id`).all(id);
  res.json({
    round:{...round,id:Number(round.id)},
    entries:entries.map(e=>({id:Number(e.id),title:e.title,notes:e.notes,artistId:Number(e.artistId),artistName:e.artistName,
      avatarUrl:e.avatarPath?`/api/avatars/${e.avatarPath}`:null,createdAt:e.createdAt})),
    matchups:matchups.map(publicMatchup)
  });
});

router.get('/submissions',async(req,res)=>{
  const roundId=req.query.roundId?parsePositiveInt(req.query.roundId):null;
  const rows=roundId
    ?await db.prepare(`SELECT s.id,s.title,s.created_at createdAt,u.artist_name artistName,u.id artistId,r.name roundName,r.id roundId
        FROM submissions s JOIN users u ON u.id=s.user_id JOIN rounds r ON r.id=s.round_id
        WHERE s.status='approved' AND s.round_id=? ORDER BY s.created_at DESC`).all(roundId)
    :await db.prepare(`SELECT s.id,s.title,s.created_at createdAt,u.artist_name artistName,u.id artistId,r.name roundName,r.id roundId
        FROM submissions s JOIN users u ON u.id=s.user_id JOIN rounds r ON r.id=s.round_id
        WHERE s.status='approved' ORDER BY s.created_at DESC LIMIT 100`).all();
  res.json({submissions:rows.map(r=>({id:Number(r.id),title:r.title,artistId:Number(r.artistId),artistName:r.artistName,
    roundId:Number(r.roundId),roundName:r.roundName,createdAt:r.createdAt}))});
});

router.get('/matchups',async(req,res)=>{
  const status=String(req.query.status||'');
  const allowed=['scheduled','live','judging','completed'];
  const rows=allowed.includes(status)
    ?await db.prepare(`${matchupSelect} WHERE m.status=? ORDER BY m.id DESC`).all(status)
    :await db.prepare(`${matchupSelect} ORDER BY m.id DESC`).all();
  res.json({matchups:rows.map(publicMatchup)});
});

router.get('/leaderboard',async(req,res)=>{
  const rows=await db.prepare(`SELECT u.id,u.artist_name artistName,u.avatar_path avatarPath,
      COUNT(DISTINCT s.id) submissions,
      COUNT(DISTINCT CASE WHEN m.status='completed' THEN m.id END) battles,
      COALESCE(SUM(CASE WHEN m.status='completed' AND m.winner_submission_id=s.id THEN 1 ELSE 0 END),0) wins,
      COALESCE(SUM(CASE WHEN m.status='completed' AND m.winner_submission_id IS NOT NULL AND m.winner_submission_id<>s.id THEN 1 ELSE 0 END),0) losses,
      (SELECT COALESCE(SUM(sc.lyrics+sc.flow+sc.production+sc.originality+sc.impact),0)
        FROM scores sc JOIN matchups m2 ON m2.id=sc.matchup_id
        WHERE sc.submission_id=s.id AND m2.status='completed') judgePoints
    FROM users u
    JOIN submissions s ON s.user_id=u.id
    LEFT JOIN matchups m ON (m.submission_a_id=s.id OR m.submission_b_id=s.id)
    GROUP BY u.id
    ORDER BY wins DESC, (wins*3 + losses) DESC, judgePoints DESC, LOWER(u.artist_name)`).all();
  const artists=rows.map((r,i)=>({
    rank:i+1,id:Number(r.id),artistName:r.artistName,
    avatarUrl:r.avatarPath?`/api/avatars/${r.avatarPath}`:null,
    submissions:Number(r.submissions),battles:Number(r.battles),
    wins:Number(r.wins),losses:Number(r.losses),
    points:Number(r.wins)*3+Number(r.losses),
    judgePoints:Number(r.judgePoints)
  }));
  res.json({artists});
});

router.get('/winners',async(req,res)=>{
  const rows=await db.prepare(`SELECT m.id,m.completed_at completedAt,r.id roundId,r.name roundName,r.theme,
      w.id submissionId,w.title,u.artist_name artistName,u.id artistId,
      (SELECT COALESCE(SUM(lyrics+flow+production+originality+impact),0) FROM scores WHERE matchup_id=m.id AND submission_id=w.id) total,
      (SELECT COALESCE(SUM(lyrics+flow+production+originality+impact),0) FROM scores WHERE matchup_id=m.id AND submission_id<>w.id) opponentTotal
    FROM matchups m
    JOIN rounds r ON r.id=m.round_id
    JOIN submissions w ON w.id=m.winner_submission_id
    JOIN users u ON u.id=w.user_id
    WHERE m.status='completed' ORDER BY m.completed_at DESC,m.id DESC LIMIT 100`).all();
  res.json({winners:rows.map(w=>({matchupId:Number(w.id),roundId:Number(w.roundId),roundName:w.roundName,theme:w.theme,
    submissionId:Number(w.submissionId),title:w.title,artistId:Number(w.artistId),artistName:w.artistName,
    total:Number(w.total),opponentTotal:Number(w.opponentTotal),completedAt:w.completedAt}))});
});

function audioAccess(req,row){
  const staff=isStaff(req.user);
  const judge=isJudge(req.user);
  return {
    submission:staff||judge||Number(row.user_id)===Number(req.user?.id)||row.status==='approved',
    review:staff||judge||Number(row.user_id)===Number(req.user?.id)||row.status==='open'||row.status==='closed'
  };
}

async function sendAudio(res,row){
  if(row.audio_path){
    const filename=safeBasename(row.audio_path);
    if(!filename)return res.status(404).json({error:'Audio file missing.'});
    const stored=await readStored('audio',filename);
    if(!stored)return res.status(404).json({error:'Audio file missing.'});
    res.setHeader('Content-Type',row.audio_mime||stored.contentType||'application/octet-stream');
    res.setHeader('Content-Disposition',`inline; filename="${filename}"`);
    res.setHeader('Cache-Control','private, max-age=3600');
    return res.send(stored.buffer);
  }
  if(row.audio_url)return res.redirect(302,row.audio_url);
  return res.status(404).json({error:'Audio file missing.'});
}

router.get('/audio/submission/:id',optionalAuth,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid entry.'});
  if(!req.user)return res.status(401).json({error:'Sign in to listen.'});
  const row=await db.prepare('SELECT user_id,status,audio_path,audio_mime,audio_url FROM submissions WHERE id=?').get(id);
  if(!row)return res.status(404).json({error:'Entry not found.'});
  if(!audioAccess(req,row).submission)return res.status(403).json({error:'This entry is not public yet.'});
  await sendAudio(res,row);
});

router.get('/audio/review/:id',optionalAuth,async(req,res)=>{
  const id=parsePositiveInt(req.params.id);
  if(!id)return res.status(400).json({error:'Invalid review.'});
  if(!req.user)return res.status(401).json({error:'Sign in to listen.'});
  const row=await db.prepare('SELECT user_id,status,audio_path,audio_mime,audio_url FROM reviews WHERE id=?').get(id);
  if(!row)return res.status(404).json({error:'Review request not found.'});
  if(!audioAccess(req,row).review)return res.status(403).json({error:'This review request is not public.'});
  await sendAudio(res,row);
});

export default router;
