import React,{useEffect,useState} from 'react';
import {Users, ArrowRight, Swords, Trophy, ArrowLeft, Mic2, Clock, Gavel} from 'lucide-react';
import {api,fmtDate,statusLabel,timeUntil} from '../api.js';
import {navigate} from '../router.js';
import {PageHead,Intro,Pill,EmptyState,Loading,ErrorNote,AudioPlayer} from '../ui.jsx';
import {useAuth} from '../auth.jsx';

export function WarsPage(){
  const [rounds,setRounds]=useState([]);
  const [matchups,setMatchups]=useState([]);
  const [error,setError]=useState('');
  useEffect(()=>{
    Promise.all([api.get('/rounds'),api.get('/matchups')])
      .then(([r,m])=>{setRounds(r.rounds);setMatchups(m.matchups.filter(x=>x.status!=='completed').slice(0,6));})
      .catch(e=>setError(e.message));
  },[]);
  return <section className="page-section">
    <PageHead eyebrow="THE ARENA / LIVE EVENTS" title="SONG" accent="WARS.">
      <Intro>Every round has a theme, a deadline, and a chance to put your music in front of new ears. Submit once per round. Moderators approve entries, then judges score the head-to-head matchups.</Intro>
    </PageHead>
    <ErrorNote error={error}/>
    {!error&&!rounds.length?<Loading/>:<div className="round-grid">
      {rounds.map(r=><article className={'round-card '+(r.status==='open'?'featured':'')} key={r.id}>
        <div className="round-top"><span>{r.name}</span><Pill status={r.status}>{statusLabel[r.status]}</Pill></div>
        <div className="round-date">{r.deadline?`${fmtDate(r.deadline)} · ${timeUntil(r.deadline).toUpperCase()}`:'NO DEADLINE SET'}</div>
        <h3>{r.theme}</h3>
        <p>{r.rules||'Details announced soon.'}</p>
        <div className="round-foot">
          <span><Users size={14}/> {r.entryCount} ENTRIES · {r.matchupCount} MATCHUPS</span>
          <button onClick={()=>navigate(`round/${r.id}`)} aria-label={`View ${r.name}`}><ArrowRight/></button>
        </div>
        {r.status==='open'&&<button className="round-submit" onClick={()=>navigate('submit')}>SUBMIT TO THIS ROUND</button>}
      </article>)}
    </div>}

    <div className="submissions">
      <div className="section-head"><div><div className="eyebrow">CURRENT BATTLES</div><h2>THE <em>MATCHUPS.</em></h2></div></div>
      {matchups.length===0?<EmptyState icon={<Swords size={34}/>} title="NO MATCHUPS ANNOUNCED YET.">Once entries are approved, moderators pair them into head-to-head battles here.</EmptyState>
      :<div className="matchup-grid">{matchups.map(m=><PublicMatchupCard key={m.id} m={m}/>)}</div>}
    </div>
  </section>;
}

export function PublicMatchupCard({m}){
  const done=m.status==='completed';
  return <article className={`matchup-card ${done?'done':''}`}>
    <div className="matchup-top"><span>{m.roundName} · {m.theme}</span><Pill status={m.status}>{statusLabel[m.status]}</Pill></div>
    <div className="versus">
      <div className={done&&m.winner===m.a.submissionId?'side winner':'side'}>
        <small>ARTIST A</small><b>{m.a.artistName}</b><span>{m.a.title}</span>
        {done&&<strong>{m.scoreA} <small>PTS</small></strong>}
        {done&&m.winner===m.a.submissionId&&<em><Trophy size={12}/> WINNER</em>}
      </div>
      <div className="vs">VS</div>
      <div className={done&&m.winner===m.b.submissionId?'side winner':'side'}>
        <small>ARTIST B</small><b>{m.b.artistName}</b><span>{m.b.title}</span>
        {done&&<strong>{m.scoreB} <small>PTS</small></strong>}
        {done&&m.winner===m.b.submissionId&&<em><Trophy size={12}/> WINNER</em>}
      </div>
    </div>
    <div className="matchup-foot">
      <span><Clock size={13}/> {done?`Judged ${fmtDate(m.completedAt)}`:m.scheduledAt?`Scheduled ${fmtDate(m.scheduledAt)}`:'Awaiting start'}</span>
      <span><Gavel size={13}/> {m.judgeCount} judge{m.judgeCount===1?'':'s'}</span>
    </div>
  </article>;
}

export function RoundPage({id}){
  const {user}=useAuth();
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    setData(null);setError('');
    api.get(`/rounds/${id}`).then(setData).catch(e=>setError(e.message));
  },[id]);
  if(error)return <section className="page-section"><ErrorNote error={error}/><button className="secondary" onClick={()=>navigate('wars')}><ArrowLeft size={15}/> BACK TO ROUNDS</button></section>;
  if(!data)return <section className="page-section"><Loading/></section>;
  const {round,entries,matchups}=data;
  return <section className="page-section">
    <button className="back-link" onClick={()=>navigate('wars')}><ArrowLeft size={14}/> ALL ROUNDS</button>
    <PageHead eyebrow={`${round.name} / ${statusLabel[round.status]}`} title={round.theme}>
      <Intro>{round.rules||'Round details will be announced by the organizers.'}</Intro>
    </PageHead>
    <div className="round-meta">
      <span><Clock size={14}/> {round.deadline?`Deadline ${fmtDate(round.deadline)}`:'No deadline set'}</span>
      <span><Mic2 size={14}/> {entries.length} approved entr{entries.length===1?'y':'ies'}</span>
      <span><Swords size={14}/> {matchups.length} matchup{matchups.length===1?'':'s'}</span>
    </div>

    <div className="submissions">
      <div className="section-head"><div><div className="eyebrow">APPROVED ENTRIES</div><h2>THE <em>LINEUP.</em></h2></div>
        {round.status==='open'&&<button className="primary small" onClick={()=>navigate('submit')}>SUBMIT TRACK <ArrowRight size={15}/></button>}</div>
      {entries.length===0?<EmptyState icon={<Mic2 size={34}/>} title="NO APPROVED ENTRIES YET.">The lineup appears once moderators approve submitted tracks.</EmptyState>
      :entries.map(e=><div className="entry-row" key={e.id}>
        <div className="entry-icon"><Mic2/></div>
        <div className="entry-info"><b>{e.title}</b><span>{e.artistName} · {round.name}</span></div>
        {user?<AudioPlayer src={`/api/audio/submission/${e.id}`} title={`${e.artistName} — ${e.title}`}/>:<button className="text-link" onClick={()=>navigate('login')}>SIGN IN TO LISTEN <ArrowRight size={14}/></button>}
      </div>)}
    </div>

    <div className="submissions">
      <div className="section-head"><div><div className="eyebrow">HEAD TO HEAD</div><h2>THE <em>BATTLES.</em></h2></div></div>
      {matchups.length===0?<EmptyState icon={<Swords size={34}/>} title="NO BATTLES DRAWN YET.">Moderators create matchups after entries are approved.</EmptyState>
      :<div className="matchup-grid">{matchups.map(m=><PublicMatchupCard key={m.id} m={m}/>)}</div>}
    </div>
  </section>;
}
