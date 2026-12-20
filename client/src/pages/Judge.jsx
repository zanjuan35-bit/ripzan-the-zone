import React,{useEffect,useState} from 'react';
import {Gavel, Music2, Save, AlertTriangle, Check, Trophy, Clock} from 'lucide-react';
import {api,fmtDate,statusLabel} from '../api.js';
import {navigate} from '../router.js';
import {useAuth} from '../auth.jsx';
import {PageHead,Intro,Loading,ErrorNote,Pill,EmptyState,AudioPlayer,useToast} from '../ui.jsx';

const CATEGORIES=[
  ['lyrics','Lyrics & creativity'],
  ['flow','Flow & delivery'],
  ['production','Production & mixing'],
  ['originality','Originality'],
  ['impact','Overall impact']
];

export default function JudgePage(){
  const {user,loading}=useAuth();
  if(loading)return <section className="page-section"><Loading/></section>;
  if(!user)return <section className="page-section narrow"><PageHead eyebrow="JUDGES ONLY" title="SIGN IN" accent="TO JUDGE."/><button className="primary" onClick={()=>navigate('login')}>SIGN IN</button></section>;
  const allowed=user.role==='judge'||user.canJudge||user.role==='admin'||user.role==='moderator';
  if(!allowed)return <section className="page-section narrow"><PageHead eyebrow="PRIVATE AREA" title="JUDGES" accent="ONLY."/><Intro>This area is restricted to verified judges and competition staff. Artist names are visible to judges — Song Wars judging is not anonymous.</Intro><button className="secondary" onClick={()=>navigate('home')}>BACK HOME</button></section>;
  return <JudgeInner user={user}/>;
}

function JudgeInner({user}){
  const notify=useToast();
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const canScore=data?.canScore&&(user.role==='judge'||user.canJudge);

  function load(){
    api.get('/judge/matchups').then(setData).catch(e=>setError(e.message));
  }
  useEffect(load,[]);

  function onScored(updated){
    setData(d=>({...d,matchups:d.matchups.map(m=>m.id===updated.id?updated:m)}));
    notify('Scorecard saved.');
  }

  return <section className="page-section">
    <PageHead eyebrow="JUDGE DESK / PRIVATE" title="SCORE THE" accent="BATTLES.">
      <Intro>Every matchup shows the artist identity, track, notes, and audio. Five categories are worth 10 points each, for a maximum of 50 per entry per judge. Only judges determine winners.</Intro>
    </PageHead>
    <div className="judge-warning"><AlertTriangle size={16}/> Do not share pending entry audio or links outside the judge team. You cannot score a matchup that includes your own entry.</div>
    <ErrorNote error={error}/>
    {!data?<Loading/>:data.matchups.length===0?<EmptyState icon={<Gavel size={34}/>} title="NO ACTIVE MATCHUPS.">When a moderator starts a matchup, it appears here with both entries.</EmptyState>:
    <div className="judge-list">{data.matchups.map(m=><article className="judge-matchup" key={m.id}>
      <div className="judge-matchup-head">
        <div><div className="eyebrow">{m.roundName} / {m.theme}</div><h3>MATCHUP #{String(m.id).padStart(3,'0')}</h3>
          <span className="field-help"><Clock size={12}/> {m.status==='scheduled'?`Scheduled ${m.scheduledAt?fmtDate(m.scheduledAt):'—'}`:m.status==='judging'?'Judging in progress':'Live now'}</span></div>
        <Pill status={m.status}>{statusLabel[m.status]}</Pill>
      </div>
      {m.status==='scheduled'?<div className="judge-closed">This matchup has not started. A moderator must set it live before scoring opens.</div>:
      <div className="judge-sides">
        {m.submissions.map(s=><ScorePanel key={s.id} matchup={m} sub={s} canScore={canScore} onScored={onScored}/>)}
      </div>}
    </article>)}</div>}
    {data&&!data.canScore&&<div className="score-note">You have staff view access. Only users with the Judge role (or judge permission) can submit scores.</div>}
  </section>;
}

function ScorePanel({matchup,sub,canScore,onScored}){
  const notify=useToast();
  const init=s=>s.myScore?{lyrics:s.myScore.lyrics,flow:s.myScore.flow,production:s.myScore.production,originality:s.myScore.originality,impact:s.myScore.impact,comment:s.myScore.comment||''}:{lyrics:5,flow:5,production:5,originality:5,impact:5,comment:''};
  const [form,setForm]=useState(()=>init(sub));
  const [open,setOpen]=useState(!sub.myScore);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{setForm(init(sub));setOpen(!sub.myScore);},[sub.id,sub.myScore]);
  const total=CATEGORIES.reduce((n,[k])=>n+Number(form[k]||0),0);
  const locked=matchup.status==='completed';

  async function save(e){
    e.preventDefault();setError('');
    if(CATEGORIES.some(([k])=>Number(form[k])<0||Number(form[k])>10))return setError('Scores must be between 0 and 10.');
    setBusy(true);
    try{
      const d=await api.post(`/judge/matchups/${matchup.id}/scores`,{
        submissionId:sub.id,lyrics:Number(form.lyrics),flow:Number(form.flow),production:Number(form.production),
        originality:Number(form.originality),impact:Number(form.impact),comment:form.comment
      });
      const updated=d.matchup.submissions.find(s=>s.id===sub.id);
      onScored({...d.matchup,submissions:d.matchup.submissions});
      setOpen(false);
      if(updated)notify(`${sub.artistName} scored: ${updated.myScore?.total??total}/50`);
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }

  return <div className={`score-panel ${sub.myScore?'scored':''}`}>
    <div className="score-head"><div><span>ARTIST</span><h4>{sub.artistName}</h4><b>{sub.title}</b></div>
      {sub.myScore?<span className="my-total">{sub.myScore.total}<small>/50</small></span>:<span className="my-total pending">—</span>}
    </div>
    <AudioPlayer src={sub.audioUrl} title={`${sub.artistName} — ${sub.title}`}/>
    {sub.notes&&<p className="sub-notes">“{sub.notes}”</p>}
    {sub.myScore&&!open&&<div className="score-summary">
      {CATEGORIES.map(([k,label])=><span key={k}><small>{label}</small><b>{sub.myScore[k]}</b></span>)}
    </div>}
    {sub.myScore?.comment&&!open&&<p className="judge-comment">“{sub.myScore.comment}”</p>}
    {canScore&&!locked&&<>
      {!open?<button className="secondary small" onClick={()=>setOpen(true)}><Gavel size={14}/> {sub.myScore?'EDIT SCORECARD':'SCORE THIS ENTRY'}</button>:
      <form className="score-form" onSubmit={save}>
        <ErrorNote error={error}/>
        {CATEGORIES.map(([k,label])=><label className="score-row" key={k}><span>{label}</span>
          <input type="range" min="0" max="10" step="1" value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/>
          <input className="score-number" type="number" min="0" max="10" step="1" value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})} required/>
        </label>)}
        <div className="score-total">TOTAL <strong>{total}</strong> / 50</div>
        <label>JUDGE COMMENT <span className="optional">OPTIONAL</span><textarea value={form.comment} onChange={e=>setForm({...form,comment:e.target.value})} maxLength={1000} placeholder="A short note for the record. Kept out of public results."/></label>
        <div className="form-actions"><button className="primary small" type="submit" disabled={busy}><Save size={14}/> {busy?'SAVING…':'SAVE SCORECARD'}</button>
          {sub.myScore&&<button type="button" className="text-btn" onClick={()=>setOpen(false)}>CANCEL</button>}</div>
      </form>}
    </>}
    {locked&&<div className="judge-closed"><Check size={13}/> Matchup complete. {sub.scores.length} judge scorecard{sub.scores.length===1?'':'s'} recorded.</div>}
    {sub.scores?.length>0&&!sub.myScore&&!locked&&<div className="other-scores">Other judges: {sub.scores.map(s=>`${s.judgeName} ${s.total}/50`).join(' · ')}</div>}
  </div>;
}
