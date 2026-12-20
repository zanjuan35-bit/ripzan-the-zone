import React from 'react';
import {Mic2, CalendarDays, Award, MessageCircle, ShieldCheck, Users, Gavel, Upload, Swords, Trophy, CheckCircle2} from 'lucide-react';
import {PageHead,Intro} from '../ui.jsx';
import {navigate} from '../router.js';

export default function RulesPage(){
  return <section className="page-section">
    <PageHead eyebrow="READ THIS BEFORE YOU ENTER" title="THE CODE" accent="OF THE WARS.">
      <Intro>Competition is the spark. Community is the point. These are the rules that keep Song Wars fair and useful for independent artists.</Intro>
    </PageHead>

    <div className="rules-grid">
      {[[<Mic2/>,'01','ONE TRACK PER ROUND','Submit one original track per artist per round. Only submit music you own or are authorized to share. One account per artist.'],[
        <CalendarDays/>,'02','RESPECT THE DEADLINE','Entries close at the published deadline. The server blocks late submissions automatically. Moderators do not accept entries after the cutoff.'],[
        <Award/>,'03','FIVE JUDGING CATEGORIES','Lyrics & creativity, flow & delivery, production & mixing, originality, and overall impact. Each is worth 10 points, for 50 per judge.'],[
        <Gavel/>,'04','JUDGES DECIDE WINNERS','Only verified judges determine competition winners. Public votes, likes, and comments never decide a matchup. Judges see artist names and entries.'],[
        <MessageCircle/>,'05','CRITIQUE THE MUSIC','Feedback should be specific, honest, and constructive. Attack the record, not the person. Harassment, hate speech, and doxxing are removed.'],[
        <ShieldCheck/>,'06','KEEP IT SAFE','Never post private information, stolen work, or suspicious downloads. Uploads are validated server-side, and pending files stay private.']].map(([ic,n,t,d])=>
        <article className="rule-card" key={n}><div className="rule-icon">{ic}</div><span>{n} / COMMUNITY STANDARD</span><h3>{t}</h3><p>{d}</p></article>)}
    </div>

    <div className="rules-detail">
      <div className="rules-block">
        <div className="eyebrow">HOW A ROUND RUNS</div>
        <h2>FROM UPLOAD TO <em>WINNER.</em></h2>
        <ol className="steps">
          <li><span>01</span><div><b>Enter the open round</b><p>Sign in, choose the open round, upload an audio file (MP3, WAV, FLAC, OGG, M4A, AAC) or paste a public link, and add a short note for the judges.</p></div></li>
          <li><span>02</span><div><b>Moderator review</b><p>Every entry starts pending and is private. A moderator checks eligibility and either approves it for the lineup or rejects it with the reason available through staff.</p></div></li>
          <li><span>03</span><div><b>Matchups are drawn</b><p>Approved entries are paired head-to-head by moderators. The matchup appears on the site and is announced in Discord.</p></div></li>
          <li><span>04</span><div><b>Judges score both entries</b><p>Each judge scores both artists in the five categories. Judges cannot score their own entry. Multiple judges may score one matchup.</p></div></li>
          <li><span>05</span><div><b>Winner is calculated and recorded</b><p>A moderator finalizes the matchup after both sides have scores. The totals, winner, leaderboard, and past results are saved permanently.</p></div></li>
        </ol>
      </div>

      <aside className="rules-side">
        <div className="panel">
          <div className="panel-head"><h3>SCORING</h3><Award size={16}/></div>
          <div className="score-legend">
            {['Lyrics & creativity','Flow & delivery','Production & mixing','Originality','Overall impact'].map((c,i)=><div key={c}><span>0{i+1}</span><b>{c}</b><strong>0–10</strong></div>)}
          </div>
          <p className="field-help">Maximum 50 points per entry from each judge. Judge comments stay in the staff record; public results show totals and the winner.</p>
        </div>
        <div className="panel">
          <div className="panel-head"><h3>WINNER RULES</h3><Trophy size={16}/></div>
          <ul className="plain-list">
            <li><CheckCircle2 size={14}/> Highest combined judge total wins.</li>
            <li><CheckCircle2 size={14}/> Tie: higher combined overall-impact score.</li>
            <li><CheckCircle2 size={14}/> Still tied: higher combined lyrics score.</li>
            <li><CheckCircle2 size={14}/> Still tied: the earliest submitted entry wins.</li>
            <li><CheckCircle2 size={14}/> Every judge must score both entries before finalizing.</li>
          </ul>
        </div>
        <div className="panel">
          <div className="panel-head"><h3>LEADERBOARD</h3><Users size={16}/></div>
          <p className="field-help">Win = 3 points, loss = 1 point. Judge points show the total scored across completed battles. Only approved entries in completed matchups count.</p>
        </div>
      </aside>
    </div>

    <div className="rules-detail">
      <div className="rules-block">
        <div className="eyebrow">MUSIC REVIEWS / SEPARATE LANE</div>
        <h2>FEEDBACK WITHOUT <em>COMPETITION.</em></h2>
        <p>Music review requests are not Song Wars entries. They never receive competition scores and never affect the leaderboard. Members upload a track or link, ask for specific feedback, and other members respond. Moderators open requests for community feedback and remove abusive responses.</p>
        <div className="inline-cta"><button className="secondary" onClick={()=>navigate('reviews')}><MessageCircle size={15}/> MUSIC REVIEWS</button><button className="primary" onClick={()=>navigate('submit')}><Upload size={15}/> SONG WARS ENTRY</button></div>
      </div>
      <div className="rules-block">
        <div className="eyebrow">ACCOUNTS & DISCORD</div>
        <h2>ONE IDENTITY, <em>CONNECTED.</em></h2>
        <p>The website is the source of truth for accounts, entries, scores, and results. Discord is the community layer: use <code>/submit</code> and <code>/review</code> after linking your account, <code>/link code:XXXX</code> to connect Discord to the website, and <code>/help-songwars</code> for instructions. Staff roles determine who can score and moderate.</p>
        <div className="inline-cta"><button className="secondary" onClick={()=>navigate('profile')}>LINK DISCORD</button><button className="secondary" onClick={()=>navigate('wars')}><Swords size={15}/> VIEW ROUNDS</button></div>
      </div>
    </div>
  </section>;
}
