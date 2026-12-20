import React,{useEffect,useState} from 'react';
import {Send, ShieldCheck, UploadCloud, Link2, Music2, ArrowRight, X, Clock} from 'lucide-react';
import {api,fmtDate,statusLabel} from '../api.js';
import {navigate} from '../router.js';
import {useAuth} from '../auth.jsx';
import {PageHead,Intro,Loading,ErrorNote,Pill,EmptyState,AudioPlayer,useToast,ConfirmButton} from '../ui.jsx';

export default function SubmitPage(){
  const {user,loading}=useAuth();
  if(loading)return <section className="page-section"><Loading/></section>;
  if(!user)return <section className="page-section narrow">
    <PageHead eyebrow="YOUR MOMENT / SUBMISSION PORTAL" title="PUT YOUR" accent="SOUND OUT."/>
    <Intro>Sign in or create an artist account to submit a track. One original entry per artist per round.</Intro>
    <div className="hero-buttons"><button className="primary" onClick={()=>navigate('login')}>SIGN IN</button><button className="secondary" onClick={()=>navigate('register')}>CREATE ACCOUNT</button></div>
  </section>;
  return <SubmitInner user={user}/>;
}

function SubmitInner({user}){
  const notify=useToast();
  const [rounds,setRounds]=useState([]);
  const [mine,setMine]=useState([]);
  const [mode,setMode]=useState('file');
  const [form,setForm]=useState({roundId:'',title:'',notes:'',audioUrl:''});
  const [file,setFile]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [loadingData,setLoadingData]=useState(true);

  function load(){
    Promise.all([api.get('/rounds'),api.get('/submissions/mine')])
      .then(([r,m])=>{setRounds(r.rounds);setMine(m.submissions);
        const open=r.rounds.find(x=>x.status==='open');
        setForm(f=>({...f,roundId:f.roundId||(open?String(open.id):'')}));})
      .catch(e=>setError(e.message)).finally(()=>setLoadingData(false));
  }
  useEffect(load,[]);

  const openRounds=rounds.filter(r=>r.status==='open');
  const selected=rounds.find(r=>String(r.id)===String(form.roundId));

  async function submit(e){
    e.preventDefault();
    setError('');
    if(!form.roundId)return setError('Choose an open round.');
    if(!form.title.trim())return setError('Add a track title.');
    if(mode==='file'&&!file)return setError('Choose an audio file to upload.');
    if(mode==='link'&&!form.audioUrl.trim())return setError('Paste a public track link.');
    if(file&&file.size>25*1024*1024)return setError('Audio files must be 25 MB or smaller.');
    const fd=new FormData();
    fd.append('title',form.title.trim());
    fd.append('roundId',form.roundId);
    fd.append('notes',form.notes.trim());
    if(mode==='file'&&file)fd.append('audio',file);
    if(mode==='link')fd.append('audioUrl',form.audioUrl.trim());
    setBusy(true);
    try{
      await api.postForm('/submissions',fd);
      notify('Entry submitted. A moderator will review it before it enters a matchup.');
      setForm({roundId:form.roundId,title:'',notes:'',audioUrl:''});
      setFile(null);
      load();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }

  async function withdraw(id){
    try{await api.del(`/submissions/${id}`);notify('Pending entry withdrawn.');load();}
    catch(err){notify(err.message,{type:'error'});}
  }

  if(loadingData)return <section className="page-section"><Loading/></section>;

  return <section className="page-section narrow">
    <PageHead eyebrow="YOUR MOMENT / SUBMISSION PORTAL" title="PUT YOUR" accent="SOUND OUT.">
      <Intro>One track. One entry per round. Upload a direct audio file or paste a public streaming link. Your artist identity is shown to moderators and judges — judging is never anonymous.</Intro>
    </PageHead>
    <ErrorNote error={error}/>
    {openRounds.length===0?<EmptyState icon={<Clock size={34}/>} title="NO ROUND IS OPEN RIGHT NOW.">Follow the rounds page for the next submission window.</EmptyState>:
    <form className="form-card" onSubmit={submit}>
      <div className="form-title"><span>01 / SONG WARS ENTRY</span><span className="required">* REQUIRED</span></div>
      <label>ARTIST / DISPLAY NAME<input value={user.artistName} disabled/><small className="field-help">Change this on your profile.</small></label>
      <label>TRACK TITLE<input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Name of your record" required maxLength={100}/></label>
      <label>CHOOSE A ROUND
        <select value={form.roundId} onChange={e=>setForm({...form,roundId:e.target.value})} required>
          <option value="">Select an open round</option>
          {openRounds.map(r=><option key={r.id} value={r.id}>{r.name} — {r.theme}{r.deadline?` (closes ${fmtDate(r.deadline)})`:''}</option>)}
        </select>
        {selected?.deadline&&<small className="field-help">Deadline: {fmtDate(selected.deadline)}</small>}
      </label>
      <div className="mode-tabs">
        <button type="button" className={mode==='file'?'active':''} onClick={()=>setMode('file')}><UploadCloud size={15}/> Upload audio file</button>
        <button type="button" className={mode==='link'?'active':''} onClick={()=>setMode('link')}><Link2 size={15}/> Paste track link</button>
      </div>
      {mode==='file'
        ?<label>AUDIO FILE (MP3, WAV, FLAC, OGG, M4A, AAC — MAX 25 MB)
            <input type="file" accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac" onChange={e=>setFile(e.target.files?.[0]||null)}/>
            {file&&<small className="field-help">{file.name} · {(file.size/1024/1024).toFixed(1)} MB</small>}
          </label>
        :<label>PUBLIC TRACK LINK<input type="url" value={form.audioUrl} onChange={e=>setForm({...form,audioUrl:e.target.value})} placeholder="https://soundcloud.com/..."/></label>}
      <label>NOTES FOR THE JUDGES <span className="optional">OPTIONAL</span><textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="Tell the judges what inspired this one..." maxLength={500}/></label>
      <div className="form-note"><ShieldCheck size={17}/> Only submit music you own or have permission to share. Approved entries and your artist name appear publicly in the round lineup. Pending files are private.</div>
      <button className="primary full" type="submit" disabled={busy}>{busy?'SENDING…':<>SEND MY ENTRY <Send size={16}/></>}</button>
    </form>}

    <div className="review-queue">
      <h3>MY SUBMISSIONS <span>{mine.length}</span></h3>
      {mine.length===0?<p>No entries yet. Your submitted tracks and statuses will appear here.</p>:
      mine.map(s=><div className="my-sub-row" key={s.id}>
        <div className="entry-info"><b>{s.title}</b><span>{s.roundName} · {fmtDate(s.createdAt)}</span></div>
        <Pill status={s.status}>{statusLabel[s.status]}</Pill>
        {s.status==='approved'&&<AudioPlayer src={s.hasAudio?`/api/audio/submission/${s.id}`:s.audioUrl} title={s.title}/>}
        {s.matchupId&&<button className="text-link" onClick={()=>navigate(`round/${s.roundId}`)}>VIEW ROUND <ArrowRight size={13}/></button>}
        {s.status==='pending'&&<ConfirmButton className="text-btn danger" onConfirm={()=>withdraw(s.id)}><X size={13}/> WITHDRAW</ConfirmButton>}
      </div>)}
      {mine.some(s=>s.status==='rejected')&&<p className="field-help">Rejected entries do not appear in the public lineup. Ask a moderator in Discord if you need details.</p>}
    </div>
  </section>;
}
