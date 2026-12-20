import React,{useEffect,useState} from 'react';
import {ArrowRight, ArrowUpRight, Disc3, Play, Swords, Trophy, Users, AudioLines, ArrowDownRight, Mic2, CalendarDays, Award, MessageCircle, ShieldCheck} from 'lucide-react';
import {api,fmtDate,statusLabel,timeUntil} from '../api.js';
import {navigate} from '../router.js';
import {Pill,Loading} from '../ui.jsx';

export default function Home(){
  const [stats,setStats]=useState(null);
  const [rounds,setRounds]=useState([]);
  const [winners,setWinners]=useState([]);
  const [error,setError]=useState('');
  useEffect(()=>{
    Promise.all([api.get('/stats'),api.get('/rounds'),api.get('/winners')])
      .then(([s,r,w])=>{setStats(s);setRounds(r.rounds);setWinners(w.winners.slice(0,3));})
      .catch(e=>setError(e.message));
  },[]);

  const open=stats?.openRound;
  return <>
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow"><span className="live-dot"/> THE NEXT WAVE STARTS HERE</div>
        <h1>MAKE NOISE.<br/><span className="outline">EARN</span> <span className="glow">RESPECT.</span></h1>
        <p className="hero-desc">A stage for independent artists. Submit your record, go head-to-head, and let a panel of judges decide who takes the round. Real entries. Real scores. No popularity contest.</p>
        <div className="hero-buttons">
          <button className="primary" onClick={()=>navigate('submit')}>SUBMIT YOUR TRACK <ArrowRight size={17}/></button>
          <button className="secondary" onClick={()=>navigate('wars')}><Play size={15}/> EXPLORE THE WARS</button>
        </div>
        <div className="hero-proof">
          <div className="avatar-stack"><i>R</i><i>S</i><i>W</i><i>+</i></div>
          <span><b>{stats?`${stats.artists} artist${stats.artists===1?'':'s'} in the mix`:'Loading the roster…'}</b>
          <small>{stats?`${stats.entries} approved entr${stats.entries===1?'y':'ies'} · ${stats.battles} battle${stats.battles===1?'':'s'} judged`:'Live database'}</small></span>
        </div>
      </div>
      <div className="hero-art">
        <div className="orbit orbit-one"/><div className="orbit orbit-two"/>
        <div className="disc"><div className="disc-inner"><AudioLines size={70}/><span>SW / 001</span></div></div>
        <div className="art-label label-top">{open?<><span className="live-dot"/> SUBMISSIONS OPEN <b>{String(open.id).padStart(2,'0')}</b></>:<><span className="live-dot"/> CHECK THE ROUNDS <b>00</b></>}</div>
        <div className="art-label label-bottom"><span>{open?open.name:'SONG WARS'}</span><b>{open?open.theme:'THE ARENA'}</b><small>{open?timeUntil(open.deadline).toUpperCase():'SEASON 01'}</small></div>
        <div className="vertical-type">INDEPENDENT SOUND / 001</div>
      </div>
      <div className="hero-index">01 <span/> 05</div>
    </section>

    <section className="ticker"><div>YOUR SOUND DESERVES A ROOM <span>✳</span> NO GATEKEEPERS <span>✳</span> JUST MUSIC <span>✳</span> YOUR SOUND DESERVES A ROOM <span>✳</span> NO GATEKEEPERS <span>✳</span> JUST MUSIC <span>✳</span></div></section>

    <section className="stats">
      <div><strong>{stats?.openRound?'01':'00'}</strong><span>OPEN ROUND{stats?.openRound?'':'S'}</span></div>
      <div><strong>{stats?stats.entries:'—'}</strong><span>APPROVED ENTRIES</span></div>
      <div><strong>{stats?stats.battles:'—'}</strong><span>BATTLES JUDGED</span></div>
      <div><strong>{stats?stats.artists:'—'}</strong><span>ARTISTS IN THE MIX</span></div>
    </section>

    <section className="section-block">
      <div className="section-head"><div><div className="eyebrow">THE MAIN EVENT / LIVE SEASON</div><h2>STEP INTO THE <em>ARENA.</em></h2></div>
        <button className="text-link" onClick={()=>navigate('wars')}>ALL ROUNDS <ArrowUpRight size={15}/></button></div>
      {error?<div className="error-note">{error}</div>:!stats?<Loading/>:<div className="round-grid">
        {rounds.slice(0,3).map((r,i)=><article className={'round-card '+(r.status==='open'?'featured':'')} key={r.id}>
          <div className="round-top"><span>{r.name}</span><Pill status={r.status}>{statusLabel[r.status]}</Pill></div>
          <div className="round-date">{r.deadline?fmtDate(r.deadline,{withTime:false}):'NO DEADLINE SET'}</div>
          <h3>{r.theme}</h3>
          <p>{r.rules||'Details announced soon.'}</p>
          <div className="round-foot"><span><Users size={14}/> {r.entryCount} ENTRIES</span>
            <button onClick={()=>navigate(r.status==='open'?'submit':`round/${r.id}`)} aria-label={`Open ${r.name}`}><ArrowDownRight/></button></div>
        </article>)}
      </div>}
    </section>

    {winners.length>0&&<section className="section-block winners-block">
      <div className="section-head"><div><div className="eyebrow">HALL OF FAME / VERIFIED RESULTS</div><h2>RECENT <em>WINNERS.</em></h2></div>
        <button className="text-link" onClick={()=>navigate('results')}>ALL RESULTS <ArrowUpRight size={15}/></button></div>
      <div className="winner-strip">{winners.map(w=><button className="winner-mini" key={w.matchupId} onClick={()=>navigate('results')}>
        <Trophy size={18}/><span><b>{w.artistName}</b><small>{w.title} · {w.roundName}</small></span><strong>{w.total} PTS</strong>
      </button>)}</div>
    </section>}

    <section className="manifesto">
      <div className="manifesto-symbol"><Swords size={42}/></div>
      <div><div className="eyebrow">THE POINT OF IT ALL</div><h2>COMPETE WITH<br/><em>RESPECT.</em></h2></div>
      <p>Good music deserves ears. The Zone is built around discovery, honest critique, and healthy competition. Judges score five categories out of ten. The highest total moves on. Bring your best record, support another artist, and leave the ego at the door.</p>
      <button className="secondary" onClick={()=>navigate('rules')}>OUR CODE <ArrowRight size={15}/></button>
    </section>

    <section className="section-block">
      <div className="section-head"><div><div className="eyebrow">TWO LANES / ONE COMMUNITY</div><h2>COMPETE OR <em>GET FEEDBACK.</em></h2></div></div>
      <div className="lane-grid">
        <article className="lane-card"><Swords/><span>LANE 01</span><h3>SONG WARS</h3><p>Direct head-to-head battles. Five judged categories, ten points each. Only judges decide the winner.</p><button className="text-link" onClick={()=>navigate('submit')}>ENTER A ROUND <ArrowRight size={14}/></button></article>
        <article className="lane-card"><MessageCircle/><span>LANE 02</span><h3>MUSIC REVIEWS</h3><p>Not ready to battle? Request structured feedback from the community. Completely separate from competition scores.</p><button className="text-link" onClick={()=>navigate('reviews')}>REQUEST A REVIEW <ArrowRight size={14}/></button></article>
      </div>
    </section>

    <section className="rules-preview">
      {[[<Mic2/>,'01','ONE ENTRY PER ROUND','Bring one original record. Make it count.'],[<Award/>,'02','FIVE CATEGORIES','Lyrics, flow, production, originality, impact.'],[<ShieldCheck/>,'03','JUDGES DECIDE','Only verified judges determine winners.'],[<Trophy/>,'04','REAL RESULTS','Winners and scores are recorded, not simulated.']].map(([ic,n,t,d])=><article key={n}><span>{ic}</span><small>{n}</small><b>{t}</b><p>{d}</p></article>)}
    </section>
  </>;
}
