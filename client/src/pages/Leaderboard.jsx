import React,{useEffect,useState} from 'react';
import {Trophy, ArrowRight, Flame} from 'lucide-react';
import {api} from '../api.js';
import {navigate} from '../router.js';
import {PageHead,Intro,Loading,ErrorNote,EmptyState,UserAvatar} from '../ui.jsx';

export default function LeaderboardPage(){
  const [artists,setArtists]=useState([]);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    api.get('/leaderboard').then(d=>setArtists(d.artists)).catch(e=>setError(e.message)).finally(()=>setLoading(false));
  },[]);
  return <section className="page-section">
    <PageHead eyebrow="THE SCOREBOARD / LIVE DATA" title="EARN YOUR" accent="PLACE.">
      <Intro>Standings are calculated from completed, judge-decided matchups — never from votes or demo data. Win = 3 points, loss = 1 point. “Judge points” shows the total score earned from the five judging categories.</Intro>
    </PageHead>
    <ErrorNote error={error}/>
    {loading?<Loading/>:artists.length===0?<EmptyState icon={<Trophy size={34}/>} title="THE BOARD IS EMPTY.">Standings appear after the first judged matchup is finalized.</EmptyState>:
    <div className="leaderboard">
      {artists.map(a=><button className="leader-row" key={a.id} onClick={()=>navigate(`artist/${a.id}`)}>
        <span className="rank">{String(a.rank).padStart(2,'0')}</span>
        <UserAvatar src={a.avatarUrl} name={a.artistName} size={44}/>
        <div className="leader-name"><b>{a.artistName}</b><span>{a.wins} WINS · {a.losses} LOSSES · {a.submissions} ENTR{a.submissions===1?'Y':'IES'}</span></div>
        <div className="streak">{a.wins}<small>WINS</small></div>
        <div className="judge-points">{a.judgePoints.toLocaleString()}<small>JUDGE PTS</small></div>
        <strong className="points">{a.points.toLocaleString()} <small>PTS</small></strong>
      </button>)}
    </div>}
    <div className="score-note"><Trophy size={19}/> Only approved entries in completed matchups count. Ties are broken by overall-impact score, then lyrics, then the earliest entry. Full rules are on the How it works page.</div>
    {artists.length>0&&<div className="center-cta"><button className="secondary" onClick={()=>navigate('results')}><Flame size={15}/> SEE PAST RESULTS <ArrowRight size={15}/></button></div>}
  </section>;
}
