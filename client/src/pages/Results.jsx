import React,{useEffect,useState} from 'react';
import {Trophy, Swords, ArrowRight, Gavel} from 'lucide-react';
import {api,fmtDate} from '../api.js';
import {navigate} from '../router.js';
import {PageHead,Intro,Loading,ErrorNote,EmptyState} from '../ui.jsx';

export default function ResultsPage(){
  const [winners,setWinners]=useState([]);
  const [matchups,setMatchups]=useState([]);
  const [error,setError]=useState('');
  useEffect(()=>{
    Promise.all([api.get('/winners'),api.get('/matchups?status=completed')])
      .then(([w,m])=>{setWinners(w.winners);setMatchups(m.matchups);})
      .catch(e=>setError(e.message));
  },[]);
  return <section className="page-section">
    <PageHead eyebrow="THE RECORD BOOK / VERIFIED RESULTS" title="PAST" accent="WINNERS.">
      <Intro>Every result below comes from a completed matchup scored by verified judges. The five categories are worth 10 points each, for a maximum of 50 per judge.</Intro>
    </PageHead>
    <ErrorNote error={error}/>
    {!winners.length?<EmptyState icon={<Trophy size={34}/>} title="NO RESULTS YET.">The record book opens after the first matchup is finalized.</EmptyState>:
    <>
      <div className="winners-grid">{winners.map(w=><article className="winner-card" key={w.matchupId}>
        <div className="winner-rank"><Trophy size={18}/> WINNER</div>
        <h3>{w.artistName}</h3>
        <b>{w.title}</b>
        <span>{w.roundName} · {w.theme}</span>
        <div className="winner-score"><strong>{w.total}</strong><small>JUDGE POINTS</small></div>
        <div className="winner-opponent">Won against {w.opponentTotal} pts · {fmtDate(w.completedAt)}</div>
        <button className="text-link" onClick={()=>navigate(`artist/${w.artistId}`)}>VIEW ARTIST <ArrowRight size={13}/></button>
      </article>)}</div>

      <div className="submissions">
        <div className="section-head"><div><div className="eyebrow">ALL COMPLETED BATTLES</div><h2>THE <em>SCORECARDS.</em></h2></div></div>
        <div className="results-list">{matchups.map(m=><article className="result-row" key={m.id}>
          <div className="result-meta"><span>{m.roundName} · {m.theme}</span><span><Gavel size={13}/> {m.judgeCount} judges · {fmtDate(m.completedAt)}</span></div>
          <div className="result-sides">
            <div className={m.winner===m.a.submissionId?'result-side won':'result-side'}>
              <b>{m.a.artistName}</b><span>{m.a.title}</span><strong>{m.scoreA} pts</strong>
              {m.winner===m.a.submissionId&&<em><Trophy size={12}/> WINNER</em>}
            </div>
            <div className="vs">VS</div>
            <div className={m.winner===m.b.submissionId?'result-side won':'result-side'}>
              <b>{m.b.artistName}</b><span>{m.b.title}</span><strong>{m.scoreB} pts</strong>
              {m.winner===m.b.submissionId&&<em><Trophy size={12}/> WINNER</em>}
            </div>
          </div>
        </article>)}</div>
      </div>
      <div className="score-note"><Swords size={19}/> Winner calculation: highest combined judge total wins. Ties go to overall impact, then lyrics, then the earliest submitted entry. Moderators finalize results only after judges have scored both sides.</div>
    </>}
  </section>;
}
