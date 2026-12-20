#!/usr/bin/env node
/**
 * The Zone — end-to-end API smoke test.
 *
 * Starts its own API instance on a random port with a throwaway database and
 * upload directory, exercises registration, uploads, moderation, judging,
 * results, reviews, Discord linking, and authorization, then cleans up.
 *
 * Run from the project root:
 *   npm test --prefix server
 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const serverDir=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT=Number(process.env.SMOKE_PORT||4123);
const BASE=`http://127.0.0.1:${PORT}/api`;
const ADMIN_EMAIL='admin@smoke.local';
const ADMIN_PASS='SmokeAdminPass!2026';
const BOT_TOKEN='smoke-bot-token-0123456789abcdef';
const PASS='SmokeArtistPass!2026';
const NEW_PASS='SmokeArtistNewPass!2026';
const suffix=Date.now().toString(36).slice(-6);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'songwars-smoke-'));

let pass=0;
const failures=[];

function ok(cond,message){
  if(!cond)throw new Error(message||'Expected a truthy value.');
}
function eq(actual,expected,label){
  if(actual!==expected)throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
async function test(name,fn){
  try{
    await fn();
    pass++;
    console.log(`  PASS  ${name}`);
  }catch(err){
    failures.push({name,error:err.message});
    console.log(`  FAIL  ${name}`);
    console.log(`        ${err.message}`);
  }
}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

function makeSession(){
  return {cookies:{},get cookie(){
    return Object.entries(this.cookies).map(([k,v])=>`${k}=${v}`).join('; ');
  }};
}
function absorb(session,res){
  if(!session)return;
  const list=typeof res.headers.getSetCookie==='function'?res.headers.getSetCookie():[];
  for(const raw of list){
    const [pair]=raw.split(';');
    const idx=pair.indexOf('=');
    if(idx<0)continue;
    const name=pair.slice(0,idx).trim();
    const value=pair.slice(idx+1).trim();
    const expired=/max-age=0/i.test(raw)||/expires=thu, 01 jan 1970/i.test(raw);
    if(!value||expired)delete session.cookies[name];
    else session.cookies[name]=value;
  }
}

async function api(session,route,{method='GET',json,form,headers={}}={}){
  const init={method,headers:{...headers},redirect:'manual'};
  if(form){
    init.body=form;
  }else if(json!==undefined){
    init.headers['Content-Type']='application/json';
    init.body=JSON.stringify(json);
  }
  if(session?.cookie)init.headers.Cookie=session.cookie;
  const res=await fetch(`${BASE}${route}`,init);
  absorb(session,res);
  const type=res.headers.get('content-type')||'';
  let data;
  if(type.includes('application/json')){
    data=await res.json().catch(()=>null);
  }else{
    data=Buffer.from(await res.arrayBuffer());
  }
  return {status:res.status,data,headers:res.headers};
}

function expectStatus(res,expected,label){
  if(res.status!==expected){
    const detail=Buffer.isBuffer(res.data)?`<binary ${res.data.length} bytes>`:JSON.stringify(res.data);
    throw new Error(`${label}: expected HTTP ${expected}, got ${res.status} — ${detail}`);
  }
  return res.data;
}

function wavBuffer(seed=0){
  const samples=Buffer.alloc(1600);
  for(let i=0;i<samples.length;i++)samples[i]=(i*7+seed*13)&0xff;
  const header=Buffer.alloc(44);
  header.write('RIFF',0);
  header.writeUInt32LE(36+samples.length,4);
  header.write('WAVE',8);
  header.write('fmt ',12);
  header.writeUInt32LE(16,16);
  header.writeUInt16LE(1,20);
  header.writeUInt16LE(1,22);
  header.writeUInt32LE(8000,24);
  header.writeUInt32LE(8000,28);
  header.writeUInt16LE(1,32);
  header.writeUInt16LE(8,34);
  header.write('data',36);
  header.writeUInt32LE(samples.length,40);
  return Buffer.concat([header,samples]);
}

const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=','base64');

function audioForm(fields,{name='track.wav',type='audio/wav',bytes=wavBuffer()}={}){
  const form=new FormData();
  for(const [key,value] of Object.entries(fields))form.append(key,String(value));
  form.append('audio',new Blob([bytes],{type}),name);
  return form;
}

const sessions={admin:makeSession(),a:makeSession(),b:makeSession(),c:makeSession(),d:makeSession()};
const ids={};
let roundId,matchupId,reviewId,botSubmissionId,botReviewId,discordId,linkCode;

const env={
  ...process.env,
  PORT:String(PORT),
  NODE_ENV:'test',
  ADMIN_EMAIL,
  ADMIN_PASSWORD:ADMIN_PASS,
  ADMIN_NAME:'Smoke Admin',
  JWT_SECRET:'smoke-test-jwt-secret-'+'x'.repeat(32),
  BOT_API_TOKEN:BOT_TOKEN,
  DATA_DIR:path.join(tmp,'data'),
  UPLOAD_DIR:path.join(tmp,'uploads'),
  DB_FILE:path.join(tmp,'data','smoke.sqlite'),
  CLIENT_ORIGIN:'http://localhost:5173',
  // Force the local driver and storage so the smoke test never touches prod services.
  DATABASE_URL:'',
  R2_ACCOUNT_ID:'',
  R2_ACCESS_KEY_ID:'',
  R2_SECRET_ACCESS_KEY:'',
  R2_BUCKET:''
};

let server=null;
let serverLogs='';

async function startServer(){
  server=spawn(process.execPath,['index.js'],{cwd:serverDir,env,stdio:['ignore','pipe','pipe']});
  server.stdout.on('data',d=>{serverLogs+=d.toString();});
  server.stderr.on('data',d=>{serverLogs+=d.toString();});
  const started=Date.now();
  while(Date.now()-started<20000){
    if(server.exitCode!==null)throw new Error(`Server exited early (${server.exitCode}).\n${serverLogs}`);
    try{
      const res=await fetch(`${BASE}/health`);
      if(res.ok)return;
    }catch{}
    await sleep(150);
  }
  throw new Error(`Server did not become ready.\n${serverLogs}`);
}

async function stopServer(){
  if(!server)return;
  try{server.kill('SIGTERM');}catch{}
  await sleep(500);
  try{server.kill('SIGKILL');}catch{}
}

async function run(){
  console.log('\nRIPZAN SONG WARS — END-TO-END SMOKE TEST');
  console.log(`Isolated data: ${tmp}`);
  console.log(`API: ${BASE}\n`);

  await startServer();
  expectStatus(await api(null,'/health'),200,'health check');

  console.log('AUTH & PROFILES');

  await test('admin can sign in',async()=>{
    const data=expectStatus(await api(sessions.admin,'/auth/login',{method:'POST',json:{email:ADMIN_EMAIL,password:ADMIN_PASS}}),200,'admin login');
    eq(data.user.role,'admin','admin role');
    ok(data.user.canJudge,'admin should have judge capability');
  });

  for(const key of ['a','b','c','d']){
    await test(`artist ${key.toUpperCase()} can register`,async()=>{
      const email=`${key}.${suffix}@example.test`;
      const data=expectStatus(await api(sessions[key],'/auth/register',{method:'POST',json:{email,password:PASS,artistName:`SMOKE-${key.toUpperCase()}-${suffix}`}}),201,`register ${key}`);
      ids[key]=data.user.id;
      eq(data.user.role,'artist',`${key} role`);
      ok(!data.user.email.includes('password'),'password must never be returned');
      const me=expectStatus(await api(sessions[key],'/me'),200,`me ${key}`);
      eq(me.user.id,data.user.id,`${key} session`);
    });
  }

  await test('duplicate registration is rejected',async()=>{
    const r=await api(null,'/auth/register',{method:'POST',json:{email:`a.${suffix}@example.test`,password:PASS,artistName:`DUP-${suffix}`}});
    expectStatus(r,409,'duplicate email');
  });

  await test('weak passwords are rejected',async()=>{
    const r=await api(null,'/auth/register',{method:'POST',json:{email:`weak.${suffix}@example.test`,password:'short',artistName:`WEAK-${suffix}`}});
    expectStatus(r,400,'weak password');
  });

  await test('profile bio updates and is returned',async()=>{
    const bio='Smoke test bio — independent sound.';
    const data=expectStatus(await api(sessions.a,'/me',{method:'PATCH',json:{bio}}),200,'profile patch');
    eq(data.user.bio,bio,'bio');
    const me=expectStatus(await api(sessions.a,'/me'),200,'me');
    eq(me.user.bio,bio,'bio persisted');
  });

  await test('duplicate artist names are rejected',async()=>{
    const r=await api(sessions.d,'/me',{method:'PATCH',json:{artistName:`SMOKE-B-${suffix}`}});
    expectStatus(r,409,'duplicate artist name');
  });

  await test('invalid avatar magic bytes are rejected',async()=>{
    const form=new FormData();
    form.append('avatar',new Blob([Buffer.from('not an image')],{type:'image/png'}),'fake.png');
    const r=await api(sessions.a,'/me/avatar',{method:'POST',form});
    expectStatus(r,400,'invalid avatar');
    ok(/image|png|jpeg|webp/i.test(r.data.error),'clear avatar error');
  });

  await test('valid avatar is stored and served',async()=>{
    const form=new FormData();
    form.append('avatar',new Blob([PNG],{type:'image/png'}),'avatar.png');
    expectStatus(await api(sessions.a,'/me/avatar',{method:'POST',form}),200,'avatar upload');
    const me=expectStatus(await api(sessions.a,'/me'),200,'me after avatar');
    ok(me.user.avatarUrl?.startsWith('/api/avatars/'),'avatar URL');
    const img=await api(null,me.user.avatarUrl.replace(/^\/api/,''));
    expectStatus(img,200,'avatar fetch');
    eq(img.data.subarray(0,4).toString('hex'),'89504e47','avatar magic bytes');
  });

  await test('artist profile is publicly readable',async()=>{
    const data=expectStatus(await api(null,`/users/${ids.a}/profile`),200,'artist profile');
    eq(data.artist.id,ids.a,'profile id');
    ok(Array.isArray(data.entries),'profile entries array');
  });

  console.log('\nSUBMISSIONS & UPLOADS');

  await test('open round is available',async()=>{
    const data=expectStatus(await api(null,'/rounds'),200,'rounds');
    const open=data.rounds.find(r=>r.status==='open');
    ok(open,'an open round should exist');
    roundId=open.id;
  });

  await test('invalid audio magic bytes are rejected with 400',async()=>{
    const form=audioForm({title:'Bad audio',roundId},{bytes:Buffer.from('definitely not audio'),name:'fake.mp3',type:'audio/mpeg'});
    const r=await api(sessions.a,'/submissions',{method:'POST',form});
    expectStatus(r,400,'invalid audio');
    ok(/audio|mp3|wav|flac|ogg|m4a|aac/i.test(r.data.error),'clear audio error');
  });

  await test('artist A uploads a real WAV entry',async()=>{
    const form=audioForm({title:`A Track ${suffix}`,roundId,notes:'Judges: this is the A-side note.'});
    const data=expectStatus(await api(sessions.a,'/submissions',{method:'POST',form}),201,'A submission');
    ids.subA=data.submission.id;
    eq(data.submission.status,'pending','A pending');
  });

  await test('one entry per artist per round is enforced',async()=>{
    const form=audioForm({title:'A duplicate',roundId});
    expectStatus(await api(sessions.a,'/submissions',{method:'POST',form}),409,'duplicate entry');
  });

  await test('artist B uploads a real WAV entry',async()=>{
    const form=audioForm({title:`B Track ${suffix}`,roundId,notes:'Judges: this is the B-side note.'},{bytes:wavBuffer(3)});
    const data=expectStatus(await api(sessions.b,'/submissions',{method:'POST',form}),201,'B submission');
    ids.subB=data.submission.id;
  });

  await test('pending entries stay out of the public lineup',async()=>{
    const data=expectStatus(await api(null,`/submissions?roundId=${roundId}`),200,'public submissions');
    ok(!data.submissions.some(s=>s.id===ids.subA),'pending A must not be public');
    ok(!data.submissions.some(s=>s.id===ids.subB),'pending B must not be public');
  });

  await test('owner can see their pending entry',async()=>{
    const data=expectStatus(await api(sessions.a,'/submissions/mine'),200,'my submissions');
    const mine=data.submissions.find(s=>s.id===ids.subA);
    ok(mine,'pending entry should be listed for owner');
    eq(mine.status,'pending','pending status');
  });

  await test('pending audio requires sign-in and owner/staff/judge access',async()=>{
    expectStatus(await api(null,`/audio/submission/${ids.subA}`),401,'anonymous audio');
    expectStatus(await api(sessions.d,`/audio/submission/${ids.subA}`),403,'other artist pending audio');
    const own=await api(sessions.a,`/audio/submission/${ids.subA}`);
    expectStatus(own,200,'owner pending audio');
    eq(own.data.subarray(0,4).toString('ascii'),'RIFF','WAV bytes');
  });

  await test('non-staff cannot approve entries',async()=>{
    expectStatus(await api(sessions.a,`/admin/submissions/${ids.subA}`,{method:'PATCH',json:{status:'approved'}}),403,'artist approve');
    expectStatus(await api(sessions.c,'/admin/queue'),403,'artist queue');
  });

  await test('moderator queue lists pending entries',async()=>{
    const data=expectStatus(await api(sessions.admin,'/admin/queue'),200,'admin queue');
    ok(data.submissions.some(s=>s.id===ids.subA),'A in queue');
    ok(data.submissions.some(s=>s.id===ids.subB),'B in queue');
  });

  await test('admin approves both entries',async()=>{
    expectStatus(await api(sessions.admin,`/admin/submissions/${ids.subA}`,{method:'PATCH',json:{status:'approved'}}),200,'approve A');
    expectStatus(await api(sessions.admin,`/admin/submissions/${ids.subB}`,{method:'PATCH',json:{status:'approved'}}),200,'approve B');
    const pub=expectStatus(await api(null,`/submissions?roundId=${roundId}`),200,'public lineup');
    ok(pub.submissions.some(s=>s.id===ids.subA),'A now public');
    ok(pub.submissions.some(s=>s.id===ids.subB),'B now public');
  });

  await test('approved audio streams to signed-in members',async()=>{
    expectStatus(await api(null,`/audio/submission/${ids.subA}`),401,'anonymous');
    const r=await api(sessions.d,`/audio/submission/${ids.subA}`);
    expectStatus(r,200,'member audio');
    eq(r.data.subarray(0,4).toString('ascii'),'RIFF','audio bytes');
    ok(String(r.headers.get('content-type')).includes('audio'),'audio content type');
  });

  await test('round detail includes entries',async()=>{
    const data=expectStatus(await api(sessions.a,`/rounds/${roundId}`),200,'round detail');
    ok(data.entries.some(e=>e.id===ids.subA),'A entry in round');
    ok(data.entries.some(e=>e.id===ids.subB),'B entry in round');
  });

  console.log('\nMATCHUPS, JUDGING & RESULTS');

  await test('admin creates a live head-to-head matchup',async()=>{
    const data=expectStatus(await api(sessions.admin,'/admin/matchups',{method:'POST',json:{
      roundId,submissionAId:ids.subA,submissionBId:ids.subB,status:'live'
    }}),201,'create matchup');
    matchupId=data.id;
    const pub=expectStatus(await api(null,'/matchups'),200,'matchups');
    const m=pub.matchups.find(x=>x.id===matchupId);
    ok(m,'matchup public');
    eq(m.a.artistName,`SMOKE-A-${suffix}`,'A artist');
    eq(m.b.artistName,`SMOKE-B-${suffix}`,'B artist');
  });

  await test('regular artists cannot access judge tools',async()=>{
    expectStatus(await api(sessions.b,'/judge/matchups'),403,'artist judge list');
  });

  await test('judge view shows identity, title, notes, and audio',async()=>{
    const data=expectStatus(await api(sessions.admin,`/judge/matchups/${matchupId}`),200,'judge detail');
    const a=data.matchup.submissions.find(s=>s.id===ids.subA);
    ok(a,'A side present');
    eq(a.artistName,`SMOKE-A-${suffix}`,'artist identity visible');
    eq(a.notes,'Judges: this is the A-side note.','notes visible');
    eq(a.audioUrl,`/api/audio/submission/${ids.subA}`,'audio URL');
  });

  await test('admin grants judge capability to artist A',async()=>{
    const data=expectStatus(await api(sessions.admin,`/admin/users/${ids.a}/role`,{method:'PATCH',json:{role:'artist',canJudge:true}}),200,'grant judge');
    ok(data.user.canJudge,'canJudge set');
    const me=expectStatus(await api(sessions.a,'/me'),200,'me judge');
    ok(me.user.canJudge,'session sees judge capability');
  });

  await test('a judge cannot score their own entry',async()=>{
    const r=await api(sessions.a,`/judge/matchups/${matchupId}/scores`,{method:'POST',json:{
      submissionId:ids.subA,lyrics:10,flow:10,production:10,originality:10,impact:10
    }});
    expectStatus(r,403,'self score');
  });

  await test('admin promotes artist C to judge',async()=>{
    const data=expectStatus(await api(sessions.admin,`/admin/users/${ids.c}/role`,{method:'PATCH',json:{role:'judge'}}),200,'promote C');
    eq(data.user.role,'judge','C role');
    ok(data.user.canJudge,'C can judge');
    expectStatus(await api(sessions.c,'/judge/matchups'),200,'C judge list');
  });

  await test('scores outside 0-10 are rejected',async()=>{
    const r=await api(sessions.c,`/judge/matchups/${matchupId}/scores`,{method:'POST',json:{
      submissionId:ids.subA,lyrics:11,flow:5,production:5,originality:5,impact:5
    }});
    expectStatus(r,400,'invalid score');
  });

  await test('non-judge cannot submit scores',async()=>{
    const r=await api(sessions.b,`/judge/matchups/${matchupId}/scores`,{method:'POST',json:{
      submissionId:ids.subA,lyrics:5,flow:5,production:5,originality:5,impact:5
    }});
    expectStatus(r,403,'non-judge score');
  });

  await test('matchup cannot be finalized before any scores',async()=>{
    expectStatus(await api(sessions.admin,`/admin/matchups/${matchupId}/finalize`,{method:'POST'}),409,'empty finalize');
  });

  await test('judge scores A and totals are calculated',async()=>{
    const data=expectStatus(await api(sessions.admin,`/judge/matchups/${matchupId}/scores`,{method:'POST',json:{
      submissionId:ids.subA,lyrics:9,flow:8,production:8,originality:9,impact:9,comment:'Strong A side.'
    }}),200,'admin scores A');
    const a=data.matchup.submissions.find(s=>s.id===ids.subA);
    eq(a.myScore.total,43,'A total');
  });

  await test('finalize fails while the other side is unscored',async()=>{
    expectStatus(await api(sessions.admin,`/admin/matchups/${matchupId}/finalize`,{method:'POST'}),409,'one-sided finalize');
  });

  await test('judge scores B',async()=>{
    const data=expectStatus(await api(sessions.admin,`/judge/matchups/${matchupId}/scores`,{method:'POST',json:{
      submissionId:ids.subB,lyrics:7,flow:7,production:7,originality:8,impact:7,comment:'Solid B side.'
    }}),200,'admin scores B');
    const b=data.matchup.submissions.find(s=>s.id===ids.subB);
    eq(b.myScore.total,36,'B total');
  });

  await test('judge C scores A',async()=>{
    expectStatus(await api(sessions.c,`/judge/matchups/${matchupId}/scores`,{method:'POST',json:{
      submissionId:ids.subA,lyrics:7,flow:6,production:6,originality:7,impact:7
    }}),200,'C scores A');
  });

  await test('finalize fails when a judge has only scored one side',async()=>{
    expectStatus(await api(sessions.admin,`/admin/matchups/${matchupId}/finalize`,{method:'POST'}),409,'incomplete judge finalize');
  });

  await test('judge C scores B',async()=>{
    expectStatus(await api(sessions.c,`/judge/matchups/${matchupId}/scores`,{method:'POST',json:{
      submissionId:ids.subB,lyrics:8,flow:8,production:8,originality:8,impact:8
    }}),200,'C scores B');
  });

  await test('judges cannot finalize results',async()=>{
    expectStatus(await api(sessions.c,`/admin/matchups/${matchupId}/finalize`,{method:'POST'}),403,'judge finalize');
  });

  await test('admin finalizes the matchup and tie-break is applied',async()=>{
    const data=expectStatus(await api(sessions.admin,`/admin/matchups/${matchupId}/finalize`,{method:'POST'}),200,'finalize');
    eq(data.winnerSubmissionId,ids.subA,'winner');
    eq(data.scoreA,76,'A total');
    eq(data.scoreB,76,'B total');
    eq(data.tieBreak,'overall impact','tie-break reason');
    eq(data.judgeCount,2,'judge count');
  });

  await test('completed matchup is publicly recorded',async()=>{
    const pub=expectStatus(await api(null,'/matchups?status=completed'),200,'completed matchups');
    const m=pub.matchups.find(x=>x.id===matchupId);
    ok(m,'completed matchup public');
    eq(m.winner,ids.subA,'public winner');
    eq(m.scoreA,76,'public A score');
    eq(m.scoreB,76,'public B score');
  });

  await test('completed matchup is immutable',async()=>{
    expectStatus(await api(sessions.admin,`/admin/matchups/${matchupId}`,{method:'PATCH',json:{status:'live'}}),409,'patch completed');
    expectStatus(await api(sessions.admin,`/admin/matchups/${matchupId}`,{method:'DELETE'}),409,'delete completed');
  });

  await test('winners feed contains the verified result',async()=>{
    const data=expectStatus(await api(null,'/winners'),200,'winners');
    const w=data.winners.find(x=>x.matchupId===matchupId);
    ok(w,'winner entry');
    eq(w.artistName,`SMOKE-A-${suffix}`,'winner artist');
    eq(w.total,76,'winner total');
  });

  await test('leaderboard reflects real wins, losses, and judge points',async()=>{
    const data=expectStatus(await api(null,'/leaderboard'),200,'leaderboard');
    const a=data.artists.find(x=>x.id===ids.a);
    const b=data.artists.find(x=>x.id===ids.b);
    ok(a&&b,'both artists ranked');
    eq(a.wins,1,'A wins');
    eq(a.losses,0,'A losses');
    eq(a.points,3,'A points');
    eq(a.judgePoints,76,'A judge points');
    eq(b.wins,0,'B wins');
    eq(b.losses,1,'B losses');
    eq(b.points,1,'B points');
  });

  await test('judge can review a completed scorecard',async()=>{
    const data=expectStatus(await api(sessions.admin,`/judge/matchups/${matchupId}`),200,'completed scorecard');
    eq(data.matchup.status,'completed','status');
    for(const side of data.matchup.submissions){
      eq(side.scores.length,2,'two scorecards per side');
      eq(side.total,76,'side total');
    }
  });

  console.log('\nMUSIC REVIEWS (SEPARATE LANE)');

  await test('artist B requests a music review with audio',async()=>{
    const form=audioForm({genre:'Hip-hop / Rap',feedbackRequest:'How is the mix and vocal delivery?'},{bytes:wavBuffer(9)});
    const data=expectStatus(await api(sessions.b,'/reviews',{method:'POST',form}),201,'review request');
    reviewId=data.review.id;
    eq(data.review.status,'pending','review pending');
  });

  await test('pending reviews are private to owner and staff',async()=>{
    const list=expectStatus(await api(sessions.d,'/reviews'),200,'D review list');
    ok(!list.reviews.some(r=>r.id===reviewId),'pending review hidden');
    expectStatus(await api(sessions.d,`/reviews/${reviewId}`),403,'pending review detail');
    expectStatus(await api(sessions.d,`/audio/review/${reviewId}`),403,'pending review audio');
  });

  await test('judges may inspect a pending review audio',async()=>{
    expectStatus(await api(sessions.a,`/reviews/${reviewId}`),200,'judge review detail');
    expectStatus(await api(sessions.a,`/audio/review/${reviewId}`),200,'judge review audio');
  });

  await test('admin opens the review for community feedback',async()=>{
    expectStatus(await api(sessions.admin,`/admin/reviews/${reviewId}`,{method:'PATCH',json:{status:'open'}}),200,'open review');
  });

  await test('open review is visible and streamable to members',async()=>{
    const list=expectStatus(await api(sessions.d,'/reviews'),200,'review list');
    ok(list.reviews.some(r=>r.id===reviewId),'open review visible');
    expectStatus(await api(sessions.d,`/reviews/${reviewId}`),200,'open review detail');
    const audio=await api(sessions.d,`/audio/review/${reviewId}`);
    expectStatus(audio,200,'open review audio');
    eq(audio.data.subarray(0,4).toString('ascii'),'RIFF','review audio bytes');
  });

  await test('another member leaves feedback',async()=>{
    expectStatus(await api(sessions.d,`/reviews/${reviewId}/feedback`,{method:'POST',json:{body:'The vocal sits well; try widening the stereo field.'}}),201,'feedback');
    const detail=expectStatus(await api(sessions.b,`/reviews/${reviewId}`),200,'owner detail');
    eq(detail.review.feedback.length,1,'feedback count');
    eq(detail.review.feedback[0].artistName,`SMOKE-D-${suffix}`,'feedback author');
  });

  await test('owners cannot review their own request',async()=>{
    expectStatus(await api(sessions.b,`/reviews/${reviewId}/feedback`,{method:'POST',json:{body:'Self review'}}),400,'self feedback');
  });

  console.log('\nDISCORD LINK & BOT API');

  await test('bot API requires the shared token',async()=>{
    expectStatus(await api(null,'/bot/context'),401,'no bot token');
    expectStatus(await api(null,'/bot/context',{headers:{'X-Bot-Token':'wrong-token-wrong-token'}}),401,'wrong bot token');
  });

  await test('artist A generates a Discord link code',async()=>{
    const data=expectStatus(await api(sessions.a,'/me/discord/code',{method:'POST'}),200,'link code');
    ok(/^[A-Z2-9]{8}$/.test(data.code),'code format');
    linkCode=data.code;
  });

  await test('bot links the Discord identity to the website account',async()=>{
    discordId='9'+String(Date.now())+'0001';
    const data=expectStatus(await api(null,'/bot/link',{method:'POST',headers:{'X-Bot-Token':BOT_TOKEN},json:{discordId,code:linkCode}}),200,'bot link');
    eq(data.user.id,ids.a,'linked user');
    eq(data.user.discordId,discordId,'discord id');
    ok(data.stats,'stats returned');
  });

  await test('used link codes cannot be reused',async()=>{
    const r=await api(null,'/bot/link',{method:'POST',headers:{'X-Bot-Token':BOT_TOKEN},json:{discordId,code:linkCode}});
    expectStatus(r,404,'reused code');
  });

  await test('bot can read linked identity and member list',async()=>{
    const one=expectStatus(await api(null,`/bot/linked/${discordId}`,{headers:{'X-Bot-Token':BOT_TOKEN}}),200,'bot linked');
    eq(one.user.id,ids.a,'linked user id');
    const all=expectStatus(await api(null,'/bot/members',{headers:{'X-Bot-Token':BOT_TOKEN}}),200,'bot members');
    ok(all.members.some(m=>m.discordId===discordId),'member listed');
  });

  await test('admin opens a new round for bot submissions',async()=>{
    const name=`ROUND SMOKE ${suffix}`;
    const data=expectStatus(await api(sessions.admin,'/admin/rounds',{method:'POST',json:{
      name,theme:'BOT TEST',status:'open',deadline:new Date(Date.now()+86400000).toISOString(),rules:'Automated smoke-test round.'
    }}),201,'new round');
    ids.botRound=data.id;
    const context=expectStatus(await api(null,'/bot/context',{headers:{'X-Bot-Token':BOT_TOKEN}}),200,'bot context');
    ok(context.rounds.some(r=>r.id===ids.botRound),'bot sees round');
  });

  await test('bot submits an entry for the linked artist',async()=>{
    const data=expectStatus(await api(null,'/bot/submit',{method:'POST',headers:{'X-Bot-Token':BOT_TOKEN},json:{
      discordId,title:`Bot Entry ${suffix}`,audioUrl:'https://example.com/track.mp3',roundName:`ROUND SMOKE ${suffix}`,notes:'From Discord'
    }}),201,'bot submit');
    botSubmissionId=data.submission.id;
    eq(data.submission.status,'pending','bot entry pending');
    expectStatus(await api(null,'/bot/submit',{method:'POST',headers:{'X-Bot-Token':BOT_TOKEN},json:{
      discordId,title:'Duplicate bot entry',audioUrl:'https://example.com/track2.mp3',roundName:`ROUND SMOKE ${suffix}`
    }}),409,'duplicate bot entry');
  });

  await test('bot rejects non-public link schemes',async()=>{
    const r=await api(null,'/bot/submit',{method:'POST',headers:{'X-Bot-Token':BOT_TOKEN},json:{
      discordId,title:'Bad scheme',audioUrl:'javascript:alert(1)',roundName:`ROUND SMOKE ${suffix}`
    }});
    expectStatus(r,400,'bad scheme');
  });

  await test('bot creates a review request for the linked artist',async()=>{
    const data=expectStatus(await api(null,'/bot/reviews',{method:'POST',headers:{'X-Bot-Token':BOT_TOKEN},json:{
      discordId,audioUrl:'https://example.com/review.mp3',genre:'Electronic',feedbackRequest:'Arrangement feedback'
    }}),201,'bot review');
    botReviewId=data.review.id;
    eq(data.review.status,'pending','bot review pending');
  });

  await test('bot notification queue contains real events',async()=>{
    const data=expectStatus(await api(null,'/bot/notifications?limit=50',{headers:{'X-Bot-Token':BOT_TOKEN}}),200,'notifications');
    const types=new Set(data.notifications.map(n=>n.type));
    for(const type of ['submission.created','submission.approved','matchup.announced','matchup.result','review.created','review.opened','round.opened']){
      ok(types.has(type),`missing notification type ${type}`);
    }
    ids.notificationIds=data.notifications.map(n=>n.id);
  });

  await test('bot can acknowledge delivered notifications',async()=>{
    expectStatus(await api(null,'/bot/notifications/ack',{method:'POST',headers:{'X-Bot-Token':BOT_TOKEN},json:{ids:ids.notificationIds}}),200,'ack');
    const data=expectStatus(await api(null,'/bot/notifications',{headers:{'X-Bot-Token':BOT_TOKEN}}),200,'empty queue');
    eq(data.notifications.length,0,'queue drained');
  });

  await test('moderator rejects a pending bot entry and notifies',async()=>{
    expectStatus(await api(sessions.admin,`/admin/submissions/${botSubmissionId}`,{method:'PATCH',json:{status:'rejected'}}),200,'reject bot entry');
    const pub=expectStatus(await api(null,`/submissions?roundId=${ids.botRound}`),200,'bot round lineup');
    ok(!pub.submissions.some(s=>s.id===botSubmissionId),'rejected entry hidden');
    const queue=expectStatus(await api(null,'/bot/notifications?limit=50',{headers:{'X-Bot-Token':BOT_TOKEN}}),200,'reject notification');
    ok(queue.notifications.some(n=>n.type==='submission.rejected'),'rejection notification');
    expectStatus(await api(null,'/bot/notifications/ack',{method:'POST',headers:{'X-Bot-Token':BOT_TOKEN},json:{ids:queue.notifications.map(n=>n.id)}}),200,'ack rejection');
  });

  await test('website can unlink Discord',async()=>{
    expectStatus(await api(sessions.a,'/me/discord',{method:'DELETE'}),200,'unlink');
    expectStatus(await api(null,`/bot/linked/${discordId}`,{headers:{'X-Bot-Token':BOT_TOKEN}}),404,'unlinked');
  });

  console.log('\nAUTHORIZATION & INPUT SAFETY');

  await test('admin areas are closed to regular users and judges',async()=>{
    expectStatus(await api(sessions.d,'/admin/overview'),403,'artist admin');
    expectStatus(await api(sessions.d,'/admin/queue'),403,'artist queue');
    expectStatus(await api(sessions.c,'/admin/queue'),403,'judge queue');
  });

  await test('admin user list is available to staff',async()=>{
    const data=expectStatus(await api(sessions.admin,'/admin/users'),200,'admin users');
    ok(data.users.some(u=>u.id===ids.a),'A listed');
    ok(data.users.every(u=>!('password_hash' in u)),'no password hashes exposed');
  });

  await test('avatar path traversal is blocked',async()=>{
    const r=await api(null,'/avatars/'+encodeURIComponent('../../server/.env'));
    ok(r.status===400||r.status===404,`expected 400/404, got ${r.status}`);
  });

  await test('invalid ids return clean client errors',async()=>{
    expectStatus(await api(null,'/rounds/not-a-number'),400,'bad round id');
    expectStatus(await api(sessions.d,'/audio/submission/not-a-number'),400,'bad audio id');
    expectStatus(await api(sessions.d,'/audio/submission/99999999'),404,'missing audio');
  });

  await test('artist cannot change their own role',async()=>{
    expectStatus(await api(sessions.d,`/admin/users/${ids.d}/role`,{method:'PATCH',json:{role:'admin',canJudge:true}}),403,'self promote');
  });

  await test('wrong current password is rejected',async()=>{
    expectStatus(await api(sessions.a,'/me/password',{method:'POST',json:{currentPassword:'wrong-password',newPassword:NEW_PASS}}),401,'wrong current password');
  });

  await test('password can be changed and used to sign in',async()=>{
    expectStatus(await api(sessions.a,'/me/password',{method:'POST',json:{currentPassword:PASS,newPassword:NEW_PASS}}),200,'password change');
    expectStatus(await api(sessions.a,'/auth/logout',{method:'POST'}),200,'logout');
    const fresh=makeSession();
    expectStatus(await api(fresh,'/auth/login',{method:'POST',json:{email:`a.${suffix}@example.test`,password:PASS}}),401,'old password');
    const data=expectStatus(await api(fresh,'/auth/login',{method:'POST',json:{email:`a.${suffix}@example.test`,password:NEW_PASS}}),200,'new password');
    eq(data.user.id,ids.a,'new session user');
  });

  await test('signed-out session cannot read private data',async()=>{
    expectStatus(await api(null,'/me'),401,'signed out me');
    expectStatus(await api(null,'/submissions/mine'),401,'signed out submissions');
    expectStatus(await api(null,'/reviews'),401,'signed out reviews');
  });
}

let failedBeforeTests=false;

try{
  await run();
}catch(err){
  failedBeforeTests=true;
  console.error('\nFATAL:',err.message);
  if(serverLogs)console.error('\n--- server log ---\n'+serverLogs.slice(-4000));
}finally{
  await stopServer();
  try{
    fs.rmSync(tmp,{recursive:true,force:true,maxRetries:6,retryDelay:150});
  }catch(err){
    console.warn(`Could not remove temporary test data: ${err.message}`);
  }
}

console.log('\n────────────────────────────────────────');
console.log(`${pass} passed, ${failures.length} failed`);
if(failures.length){
  console.log('\nFailures:');
  for(const f of failures)console.log(`  • ${f.name}: ${f.error}`);
}
console.log('────────────────────────────────────────\n');

if(failedBeforeTests||failures.length)process.exit(1);
