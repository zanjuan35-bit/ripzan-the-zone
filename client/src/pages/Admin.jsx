import React,{useEffect,useState} from 'react';
import {ShieldCheck, Users, Music2, MessageCircle, Swords, Check, X, Plus, Save, Gavel, Trophy, Eye, RefreshCw, Trash2, AlertTriangle, Radio, CalendarDays} from 'lucide-react';
import {api,fmtDate,statusLabel} from '../api.js';
import {navigate} from '../router.js';
import {useAuth} from '../auth.jsx';
import {PageHead,Intro,Loading,ErrorNote,Pill,EmptyState,AudioPlayer,Modal,useToast,ConfirmButton,UserAvatar} from '../ui.jsx';

export default function AdminPage(){
  const {user,loading}=useAuth();
  if(loading)return <section className="page-section"><Loading/></section>;
  if(!user)return <section className="page-section narrow"><PageHead eyebrow="STAFF ONLY" title="SIGN IN" accent="TO MANAGE."/><button className="primary" onClick={()=>navigate('login')}>SIGN IN</button></section>;
  if(user.role!=='admin'&&user.role!=='moderator')return <section className="page-section narrow"><PageHead eyebrow="PRIVATE AREA" title="STAFF" accent="ONLY."/><Intro>This area is limited to moderators and administrators.</Intro><button className="secondary" onClick={()=>navigate('home')}>BACK HOME</button></section>;
  return <AdminInner user={user}/>;
}

const TABS=['queue','rounds','matchups','users'];

function AdminInner({user}){
  const notify=useToast();
  const [tab,setTab]=useState('queue');
  const [overview,setOverview]=useState(null);
  const [queue,setQueue]=useState({submissions:[],reviews:[]});
  const [rounds,setRounds]=useState([]);
  const [matchups,setMatchups]=useState([]);
  const [users,setUsers]=useState([]);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState('');
  const [detail,setDetail]=useState(null);
  const [detailError,setDetailError]=useState('');

  function load(){
    setLoading(true);setError('');
    const calls=[api.get('/admin/overview'),api.get('/admin/queue'),api.get('/admin/rounds'),api.get('/admin/matchups'),api.get('/admin/users')];
    Promise.all(calls).then(([o,q,r,m,u])=>{
      setOverview(o.stats);setQueue(q);setRounds(r.rounds);setMatchups(m.matchups);setUsers(u.users);
    }).catch(e=>setError(e.message)).finally(()=>setLoading(false));
  }
  useEffect(load,[]);

  async function act(key,fn,msg){
    setBusy(key);setError('');
    try{await fn();notify(msg);load();}
    catch(err){notify(err.message,{type:'error'});}
    finally{setBusy('');}
  }

  async function openMatchup(id){
    setDetail({loading:true,id});setDetailError('');
    try{const d=await api.get(`/judge/matchups/${id}`);setDetail(d.matchup);}
    catch(e){setDetailError(e.message);}
  }

  async function finalize(id){
    setBusy(`finalize:${id}`);
    try{
      const r=await api.post(`/admin/matchups/${id}/finalize`);
      notify(`Winner recorded. ${r.scoreA} – ${r.scoreB} across ${r.judgeCount} judge${r.judgeCount===1?'':'s'}.${r.tieBreak?` Tie broken by ${r.tieBreak}.`:''}`);
      load();
      if(detail?.id===id)openMatchup(id);
    }catch(err){notify(err.message,{type:'error'});}
    finally{setBusy('');}
  }

  if(loading)return <section className="page-section"><Loading label="Loading staff data…"/></section>;
  if(error&&!overview)return <section className="page-section"><ErrorNote error={error}/><button className="secondary" onClick={load}>RETRY</button></section>;

  return <section className="page-section">
    <div className="admin-head">
      <PageHead eyebrow={`STAFF CONTROL ROOM / ${user.role.toUpperCase()}`} title="RUN THE" accent="WARS."/>
      <button className="secondary small" onClick={load}><RefreshCw size={14}/> REFRESH</button>
    </div>
    {overview&&<div className="admin-stats">
      <button onClick={()=>setTab('queue')}><strong>{overview.pendingSubmissions}</strong><span>PENDING ENTRIES</span></button>
      <button onClick={()=>setTab('queue')}><strong>{overview.pendingReviews}</strong><span>PENDING REVIEWS</span></button>
      <button onClick={()=>setTab('rounds')}><strong>{overview.artists}</strong><span>ARTIST ACCOUNTS</span></button>
      <button onClick={()=>setTab('matchups')}><strong>{overview.activeMatchups}</strong><span>ACTIVE MATCHUPS</span></button>
    </div>}
    <div className="admin-tabs">{TABS.map(t=><button key={t} className={tab===t?'active':''} onClick={()=>setTab(t)}>{t.toUpperCase()}</button>)}</div>
    <ErrorNote error={error}/>
    {tab==='queue'&&<QueueTab queue={queue} act={act} busy={busy}/>}
    {tab==='rounds'&&<RoundsTab rounds={rounds} act={act} busy={busy}/>}
    {tab==='matchups'&&<MatchupsTab matchups={matchups} rounds={rounds} act={act} busy={busy} finalize={finalize} openMatchup={openMatchup}/>}
    {tab==='users'&&<UsersTab users={users} user={user} act={act} busy={busy}/>}

    <Modal open={!!detail} onClose={()=>setDetail(null)} title={`MATCHUP #${detail?.id||''} — JUDGE SCORECARDS`} wide>
      {detailError&&<ErrorNote error={detailError}/>}
      {!detail||detail.loading?<Loading/>:<MatchupDetail detail={detail} finalize={finalize} busy={busy}/>}
    </Modal>
  </section>;
}

function QueueTab({queue,act,busy}){
  const pendingSubs=queue.submissions,pendingReviews=queue.reviews;
  return <div className="admin-panel">
    <div className="panel-head"><h3>SUBMISSION APPROVAL QUEUE</h3><span className="count-badge">{pendingSubs.length}</span></div>
    {pendingSubs.length===0?<EmptyState icon={<Music2 size={30}/>} title="NO PENDING ENTRIES.">Approved and rejected entries leave this queue.</EmptyState>:
    pendingSubs.map(s=><div className="queue-card" key={s.id}>
      <div className="queue-main">
        <div className="queue-title"><b>{s.title}</b><Pill status={s.status}>{statusLabel[s.status]}</Pill></div>
        <span className="queue-meta">Artist: <b>{s.artistName}</b> · {s.email} · {s.roundName} · {fmtDate(s.createdAt)}</span>
        {s.notes&&<p className="queue-notes">“{s.notes}”</p>}
        <AudioPlayer src={s.hasAudio?`/api/audio/submission/${s.id}`:s.audioUrl} title={`${s.artistName} — ${s.title}`}/>
        {s.external&&<a className="text-link" href={s.audioUrl} target="_blank" rel="noreferrer">OPEN ORIGINAL LINK</a>}
      </div>
      <div className="queue-actions">
        <button className="approve-btn" disabled={!!busy} onClick={()=>act(`sub:${s.id}`,()=>api.patch(`/admin/submissions/${s.id}`,{status:'approved'}),'Entry approved.')}><Check size={14}/> APPROVE</button>
        <ConfirmButton className="danger-btn" onConfirm={()=>act(`sub:${s.id}`,()=>api.patch(`/admin/submissions/${s.id}`,{status:'rejected'}),'Entry rejected.')}><X size={14}/> REJECT</ConfirmButton>
      </div>
    </div>)}

    <div className="panel-head queue-second"><h3>REVIEW REQUEST QUEUE</h3><span className="count-badge">{pendingReviews.length}</span></div>
    {pendingReviews.length===0?<EmptyState icon={<MessageCircle size={30}/>} title="NO PENDING REVIEWS.">Review requests appear here until opened or rejected.</EmptyState>:
    pendingReviews.map(r=><div className="queue-card" key={r.id}>
      <div className="queue-main">
        <div className="queue-title"><b>{r.artistName}</b><Pill status={r.status}>{statusLabel[r.status]}</Pill></div>
        <span className="queue-meta">{r.email} · {r.genre||'Genre not specified'} · {fmtDate(r.createdAt)}</span>
        {r.feedbackRequest&&<p className="queue-notes">“{r.feedbackRequest}”</p>}
        <AudioPlayer src={r.hasAudio?`/api/audio/review/${r.id}`:r.audioUrl} title={`${r.artistName} — review request`}/>
      </div>
      <div className="queue-actions">
        <button className="approve-btn" disabled={!!busy} onClick={()=>act(`rev:${r.id}`,()=>api.patch(`/admin/reviews/${r.id}`,{status:'open'}),'Review request opened.')}><Check size={14}/> OPEN FOR FEEDBACK</button>
        <ConfirmButton className="danger-btn" onConfirm={()=>act(`rev:${r.id}`,()=>api.patch(`/admin/reviews/${r.id}`,{status:'rejected'}),'Review request rejected.')}><X size={14}/> REJECT</ConfirmButton>
      </div>
    </div>)}
  </div>;
}

function RoundsTab({rounds,act,busy}){
  const [form,setForm]=useState({name:'',theme:'',status:'upcoming',deadline:'',rules:''});
  const [error,setError]=useState('');
  async function create(e){
    e.preventDefault();setError('');
    try{
      await api.post('/admin/rounds',{...form,deadline:form.deadline?new Date(form.deadline).toISOString():null});
      setForm({name:'',theme:'',status:'upcoming',deadline:'',rules:''});
      act('rounds-refresh',()=>Promise.resolve(),'Round created.');
    }catch(err){setError(err.message);}
  }
  return <div className="admin-panel">
    <div className="panel-head"><h3>ROUND MANAGEMENT</h3><CalendarDays size={16}/></div>
    <div className="round-admin-grid">{rounds.map(r=><article className="round-admin-card" key={r.id}>
      <div className="round-top"><span>{r.name}</span><Pill status={r.status}>{statusLabel[r.status]}</Pill></div>
      <h3>{r.theme}</h3>
      <p className="field-help">{r.deadline?`Deadline ${fmtDate(r.deadline)}`:'No deadline'} · {r.approved} approved · {r.pending} pending</p>
      <p className="round-rules">{r.rules}</p>
      <div className="inline-actions">
        <select value={r.status} onChange={e=>act(`round:${r.id}`,()=>api.patch(`/admin/rounds/${r.id}`,{status:e.target.value}),'Round status updated.')}>
          {['upcoming','open','judging','completed'].map(s=><option key={s} value={s}>{statusLabel[s]}</option>)}
        </select>
        <button className="secondary small" onClick={()=>navigate(`round/${r.id}`)}>VIEW <Eye size={13}/></button>
      </div>
    </article>)}</div>

    <div className="panel-head queue-second"><h3>CREATE A ROUND</h3><Plus size={16}/></div>
    <ErrorNote error={error}/>
    <form className="admin-form" onSubmit={create}>
      <label>ROUND NAME<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="ROUND 03" required maxLength={40}/></label>
      <label>THEME<input value={form.theme} onChange={e=>setForm({...form,theme:e.target.value})} placeholder="FLIP THE SCRIPT" required maxLength={80}/></label>
      <label>STATUS<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{['upcoming','open','judging','completed'].map(s=><option key={s} value={s}>{statusLabel[s]}</option>)}</select></label>
      <label>DEADLINE <span className="optional">OPTIONAL</span><input type="datetime-local" value={form.deadline} onChange={e=>setForm({...form,deadline:e.target.value})}/></label>
      <label className="span-2">RULES / DESCRIPTION<textarea value={form.rules} onChange={e=>setForm({...form,rules:e.target.value})} maxLength={2000} placeholder="Entry rules, theme notes, deadlines, tie-breakers..."/></label>
      <button className="primary small" type="submit" disabled={busy==='rounds-refresh'}><Plus size={14}/> CREATE ROUND</button>
    </form>
    <p className="field-help">Setting a round to OPEN announces it to Discord. Only OPEN rounds accept submissions; an expired deadline also blocks entries.</p>
  </div>;
}

function MatchupsTab({matchups,rounds,act,busy,finalize,openMatchup}){
  const [roundId,setRoundId]=useState('');
  const [entries,setEntries]=useState([]);
  const [form,setForm]=useState({submissionAId:'',submissionBId:'',scheduledAt:'',status:'scheduled'});
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!roundId){setEntries([]);return;}
    api.get(`/submissions?roundId=${roundId}`).then(d=>setEntries(d.submissions)).catch(e=>setError(e.message));
  },[roundId]);
  async function create(e){
    e.preventDefault();setError('');
    if(!roundId||!form.submissionAId||!form.submissionBId)return setError('Choose a round and two different entries.');
    try{
      await api.post('/admin/matchups',{roundId:Number(roundId),submissionAId:Number(form.submissionAId),submissionBId:Number(form.submissionBId),
        scheduledAt:form.scheduledAt?new Date(form.scheduledAt).toISOString():null,status:form.status});
      setForm({submissionAId:'',submissionBId:'',scheduledAt:'',status:'scheduled'});
      act('matchups-refresh',()=>Promise.resolve(),'Matchup created and announced.');
    }catch(err){setError(err.message);}
  }
  return <div className="admin-panel">
    <div className="panel-head"><h3>MATCHUP CONTROL</h3><Swords size={16}/></div>
    {matchups.length===0?<EmptyState icon={<Swords size={30}/>} title="NO MATCHUPS YET.">Approve at least two entries in a round, then draw a matchup below.</EmptyState>:
    <div className="admin-matchup-list">{matchups.map(m=><div className="admin-matchup" key={m.id}>
      <div className="am-top"><b>#{String(m.id).padStart(3,'0')} · {m.roundName}</b><Pill status={m.status}>{statusLabel[m.status]}</Pill></div>
      <div className="am-sides"><span>{m.a.artistName} <small>{m.a.title}</small></span><em>VS</em><span>{m.b.artistName} <small>{m.b.title}</small></span></div>
      <div className="am-meta"><span>{m.scoreCount} scorecard{m.scoreCount===1?'':'s'} · {fmtDate(m.createdAt)}</span>
        {m.winnerId&&<span className="winner-tag"><Trophy size={12}/> WINNER RECORDED</span>}</div>
      <div className="am-actions">
        <button className="secondary small" onClick={()=>openMatchup(m.id)}><Eye size={13}/> SCORES</button>
        {m.status==='scheduled'&&<button className="approve-btn" disabled={!!busy} onClick={()=>act(`m:${m.id}`,()=>api.patch(`/admin/matchups/${m.id}`,{status:'live'}),'Matchup is live. Judges can score.')}><Radio size={13}/> GO LIVE</button>}
        {m.status==='live'&&<button className="approve-btn" disabled={!!busy} onClick={()=>act(`m:${m.id}`,()=>api.patch(`/admin/matchups/${m.id}`,{status:'judging'}),'Judging in progress.')}><Gavel size={13}/> JUDGING</button>}
        {(m.status==='live'||m.status==='judging')&&<ConfirmButton className="finalize-btn" confirmText="Confirm finalize?" onConfirm={()=>finalize(m.id)}><Trophy size={13}/> FINALIZE WINNER</ConfirmButton>}
        {m.status!=='completed'&&m.scoreCount===0&&<ConfirmButton className="danger-btn" onConfirm={()=>act(`del:${m.id}`,()=>api.del(`/admin/matchups/${m.id}`),'Matchup deleted.')}><Trash2 size={13}/></ConfirmButton>}
      </div>
    </div>)}</div>}

    <div className="panel-head queue-second"><h3>DRAW A NEW MATCHUP</h3><Plus size={16}/></div>
    <ErrorNote error={error}/>
    <form className="admin-form" onSubmit={create}>
      <label>ROUND<select value={roundId} onChange={e=>{setRoundId(e.target.value);setForm(f=>({...f,submissionAId:'',submissionBId:''}));}} required>
        <option value="">Select a round</option>{rounds.map(r=><option key={r.id} value={r.id}>{r.name} — {r.theme} ({r.approved} approved)</option>)}</select></label>
      <label>START STATUS<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="scheduled">SCHEDULED</option><option value="live">LIVE NOW</option></select></label>
      <label>ENTRY A<select value={form.submissionAId} onChange={e=>setForm({...form,submissionAId:e.target.value})} required>
        <option value="">Select entry</option>{entries.map(e=><option key={e.id} value={e.id}>{e.artistName} — {e.title}</option>)}</select></label>
      <label>ENTRY B<select value={form.submissionBId} onChange={e=>setForm({...form,submissionBId:e.target.value})} required>
        <option value="">Select entry</option>{entries.map(e=><option key={e.id} value={e.id}>{e.artistName} — {e.title}</option>)}</select></label>
      <label>SCHEDULED TIME <span className="optional">OPTIONAL</span><input type="datetime-local" value={form.scheduledAt} onChange={e=>setForm({...form,scheduledAt:e.target.value})}/></label>
      <button className="primary small" type="submit" disabled={busy==='matchups-refresh'}><Swords size={14}/> CREATE MATCHUP</button>
    </form>
    <p className="field-help">Both entries must be approved and from the same round. Creating a matchup posts an announcement to Discord if the bot is connected.</p>
  </div>;
}

function UsersTab({users,user,act,busy}){
  const isAdmin=user.role==='admin';
  const [edits,setEdits]=useState({});
  useEffect(()=>{
    const o={};for(const u of users)o[u.id]={role:u.role,canJudge:u.canJudge};setEdits(o);
  },[users]);
  return <div className="admin-panel">
    <div className="panel-head"><h3>USER & ROLE MANAGEMENT</h3><Users size={16}/></div>
    {!isAdmin&&<div className="judge-warning"><AlertTriangle size={15}/> Only administrators can change roles.</div>}
    <div className="user-table">
      <div className="user-row user-row-head"><span>ARTIST</span><span>EMAIL</span><span>DISCORD</span><span>ROLE</span><span>JUDGE</span><span></span></div>
      {users.map(u=><div className="user-row" key={u.id}>
        <span className="user-cell"><UserAvatar src={null} name={u.artistName} size={26}/>{u.artistName}</span>
        <span className="muted-cell">{u.email}</span>
        <span className="muted-cell">{u.discordId||'—'}</span>
        <span>{isAdmin?<select value={edits[u.id]?.role||u.role} onChange={e=>setEdits({...edits,[u.id]:{...edits[u.id],role:e.target.value}})}>{['artist','judge','moderator','admin'].map(r=><option key={r} value={r}>{r}</option>)}</select>:<Pill status={u.role}>{u.role}</Pill>}</span>
        <span>{isAdmin?<input type="checkbox" checked={!!edits[u.id]?.canJudge} onChange={e=>setEdits({...edits,[u.id]:{...edits[u.id],canJudge:e.target.checked}})}/>:u.canJudge?'Yes':'No'}</span>
        <span>{isAdmin&&<button className="secondary small" disabled={busy===`user:${u.id}`} onClick={()=>act(`user:${u.id}`,()=>api.patch(`/admin/users/${u.id}/role`,edits[u.id]||{role:u.role,canJudge:u.canJudge}),'User updated.')}><Save size={13}/></button>}</span>
      </div>)}
    </div>
    <p className="field-help">Judge capability controls scoring access. Moderators manage rounds, entries, matchups, and reviews. Administrators additionally manage user roles.</p>
  </div>;
}

function MatchupDetail({detail,finalize,busy}){
  return <div>
    <div className="judge-matchup-head"><div><div className="eyebrow">{detail.roundName} / {detail.theme}</div><h3>MATCHUP #{String(detail.id).padStart(3,'0')}</h3></div><Pill status={detail.status}>{statusLabel[detail.status]}</Pill></div>
    <div className="judge-sides">{detail.submissions.map(s=><div className="score-panel" key={s.id}>
      <div className="score-head"><div><span>ARTIST</span><h4>{s.artistName}</h4><b>{s.title}</b></div><span className="my-total">{s.total}<small> PTS</small></span></div>
      <AudioPlayer src={s.audioUrl} title={s.title}/>
      {s.scores.length===0?<p className="field-help">No judge scorecards yet.</p>:<div className="score-summary">{s.scores.map(sc=><span key={sc.judgeId}><small>{sc.judgeName}</small><b>{sc.total}/50</b></span>)}</div>}
      {s.scores.map(sc=><p className="judge-comment" key={`c${sc.judgeId}`}><b>{sc.judgeName}:</b> L{sc.lyrics} · F{sc.flow} · P{sc.production} · O{sc.originality} · I{sc.impact}{sc.comment?` — “${sc.comment}”`:''}</p>)}
    </div>)}</div>
    {(detail.status==='live'||detail.status==='judging')&&<ConfirmButton className="finalize-btn" onConfirm={()=>finalize(detail.id)}><Trophy size={14}/> {busy===`finalize:${detail.id}`?'CALCULATING…':'FINALIZE WINNER'}</ConfirmButton>}
    {detail.status==='completed'&&<div className="score-note"><Trophy size={17}/> Winner recorded. {detail.submissions.map(s=>`${s.artistName}: ${s.total} pts`).join(' · ')}</div>}
  </div>;
}
