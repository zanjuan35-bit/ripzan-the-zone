import React,{useEffect,useState} from 'react';
import {MessageCircle, ArrowRight, UploadCloud, Link2, Send, Headphones, Check} from 'lucide-react';
import {api,fmtDate,statusLabel} from '../api.js';
import {navigate} from '../router.js';
import {useAuth} from '../auth.jsx';
import {PageHead,Intro,Loading,ErrorNote,Pill,EmptyState,AudioPlayer,Modal,useToast} from '../ui.jsx';

export default function ReviewsPage(){
  const {user,loading}=useAuth();
  if(loading)return <section className="page-section"><Loading/></section>;
  if(!user)return <section className="page-section narrow">
    <PageHead eyebrow="COMMUNITY / FEEDBACK EXCHANGE" title="GET REAL" accent="FEEDBACK."/>
    <Intro>Music Reviews are separate from Song Wars. Request a thoughtful listen from the community, or give feedback on someone else's record.</Intro>
    <div className="hero-buttons"><button className="primary" onClick={()=>navigate('login')}>SIGN IN</button><button className="secondary" onClick={()=>navigate('register')}>CREATE ACCOUNT</button></div>
  </section>;
  return <ReviewsInner user={user}/>;
}

function ReviewsInner({user}){
  const notify=useToast();
  const [reviews,setReviews]=useState([]);
  const [mode,setMode]=useState('file');
  const [form,setForm]=useState({artistName:user.artistName,genre:'',feedbackRequest:'',audioUrl:''});
  const [file,setFile]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [loadingData,setLoadingData]=useState(true);
  const [selected,setSelected]=useState(null);
  const [detail,setDetail]=useState(null);
  const [feedback,setFeedback]=useState('');
  const [detailError,setDetailError]=useState('');

  function load(){
    api.get('/reviews').then(d=>setReviews(d.reviews)).catch(e=>setError(e.message)).finally(()=>setLoadingData(false));
  }
  useEffect(load,[]);

  useEffect(()=>{
    if(!selected)return;
    setDetail(null);setDetailError('');
    api.get(`/reviews/${selected.id}`).then(d=>setDetail(d.review)).catch(e=>setDetailError(e.message));
  },[selected]);

  async function submit(e){
    e.preventDefault();setError('');
    if(!form.artistName.trim())return setError('Add your artist name.');
    if(mode==='file'&&!file)return setError('Choose an audio file.');
    if(mode==='link'&&!form.audioUrl.trim())return setError('Paste a public track link.');
    if(file&&file.size>25*1024*1024)return setError('Audio files must be 25 MB or smaller.');
    const fd=new FormData();
    fd.append('artistName',form.artistName.trim());
    fd.append('genre',form.genre);
    fd.append('feedbackRequest',form.feedbackRequest);
    if(mode==='file'&&file)fd.append('audio',file);
    if(mode==='link')fd.append('audioUrl',form.audioUrl.trim());
    setBusy(true);
    try{
      await api.postForm('/reviews',fd);
      notify('Review request submitted. A moderator will open it for community feedback.');
      setForm({artistName:user.artistName,genre:'',feedbackRequest:'',audioUrl:''});
      setFile(null);
      load();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }

  async function sendFeedback(e){
    e.preventDefault();
    if(!feedback.trim())return;
    try{
      await api.post(`/reviews/${selected.id}/feedback`,{body:feedback.trim()});
      setFeedback('');
      notify('Feedback posted.');
      const d=await api.get(`/reviews/${selected.id}`);
      setDetail(d.review);
      load();
    }catch(err){setDetailError(err.message);}
  }

  if(loadingData)return <section className="page-section"><Loading/></section>;

  return <section className="page-section narrow">
    <PageHead eyebrow="COMMUNITY / FEEDBACK EXCHANGE" title="GET REAL" accent="FEEDBACK.">
      <Intro>These requests never affect Song Wars scores. Ask for specific feedback, listen to other artists, and keep it constructive.</Intro>
    </PageHead>
    <ErrorNote error={error}/>
    <form className="form-card" onSubmit={submit}>
      <div className="form-title"><span>02 / MUSIC REVIEW REQUEST</span><span className="required">* REQUIRED</span></div>
      <label>ARTIST NAME<input value={form.artistName} onChange={e=>setForm({...form,artistName:e.target.value})} maxLength={50} required/></label>
      <div className="mode-tabs">
        <button type="button" className={mode==='file'?'active':''} onClick={()=>setMode('file')}><UploadCloud size={15}/> Upload audio</button>
        <button type="button" className={mode==='link'?'active':''} onClick={()=>setMode('link')}><Link2 size={15}/> Paste link</button>
      </div>
      {mode==='file'
        ?<label>AUDIO FILE (MAX 25 MB)<input type="file" accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac" onChange={e=>setFile(e.target.files?.[0]||null)}/>{file&&<small className="field-help">{file.name} · {(file.size/1024/1024).toFixed(1)} MB</small>}</label>
        :<label>TRACK / PROJECT LINK<input type="url" value={form.audioUrl} onChange={e=>setForm({...form,audioUrl:e.target.value})} placeholder="https://..."/></label>}
      <label>GENRE<select value={form.genre} onChange={e=>setForm({...form,genre:e.target.value})}><option value="">Choose a genre</option>{['Hip-hop / Rap','R&B / Soul','Pop','Electronic','Rock / Alternative','Other'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label>WHAT FEEDBACK WOULD HELP? <span className="optional">OPTIONAL</span><textarea value={form.feedbackRequest} onChange={e=>setForm({...form,feedbackRequest:e.target.value})} placeholder="Lyrics, mix, vocal delivery, arrangement, overall direction..." maxLength={500}/></label>
      <div className="form-note"><MessageCircle size={17}/> Respectful, constructive feedback only. No harassment, spam, or unsolicited promotion. Your request is private until a moderator opens it.</div>
      <button className="primary full" type="submit" disabled={busy}>{busy?'SENDING…':<>REQUEST A REVIEW <Send size={16}/></>}</button>
    </form>

    <div className="review-queue">
      <h3>COMMUNITY REVIEW QUEUE <span>{reviews.filter(r=>r.status==='open').length} OPEN</span></h3>
      {reviews.length===0?<EmptyState icon={<Headphones size={32}/>} title="NO REVIEW REQUESTS YET.">Be the first to ask for feedback.</EmptyState>:
      reviews.map(r=><button className="review-card" key={r.id} onClick={()=>setSelected(r)}>
        <div className="review-main"><b>{r.artistName}</b><span>{r.genre||'Genre not specified'} · {fmtDate(r.createdAt)}</span>
          {r.feedbackRequest&&<p>{r.feedbackRequest}</p>}</div>
        <div className="review-side"><Pill status={r.status}>{statusLabel[r.status]}</Pill>
          <span className="review-count"><MessageCircle size={13}/> {r.feedbackCount}</span>
          <em>OPEN <ArrowRight size={13}/></em></div>
      </button>)}
    </div>

    <Modal open={!!selected} onClose={()=>setSelected(null)} title="MUSIC REVIEW REQUEST" wide>
      {detailError&&<ErrorNote error={detailError}/>}
      {!detail?<Loading/>:<>
        <div className="review-detail-head">
          <div><div className="eyebrow">{detail.genre||'GENRE NOT SPECIFIED'} / {statusLabel[detail.status]}</div><h3>{detail.artistName}</h3>
          <span className="field-help">Requested {fmtDate(detail.createdAt)}</span></div>
          <Pill status={detail.status}>{statusLabel[detail.status]}</Pill>
        </div>
        {detail.feedbackRequest&&<div className="review-ask"><b>ASKED FOR</b><p>{detail.feedbackRequest}</p></div>}
        <AudioPlayer src={detail.audioUrl} title={`${detail.artistName} — review request`}/>
        {detail.external&&<a className="text-link" href={detail.audioUrl} target="_blank" rel="noreferrer">OPEN ORIGINAL LINK <ArrowRight size={13}/></a>}
        <div className="feedback-list">
          <h4>COMMUNITY FEEDBACK <span>{detail.feedback.length}</span></h4>
          {detail.feedback.length===0?<p className="field-help">No feedback yet.</p>:detail.feedback.map(f=><div className="feedback-item" key={f.id}><b>{f.artistName}</b><span>{fmtDate(f.createdAt)}</span><p>{f.body}</p></div>)}
        </div>
        {detail.status==='open'&&!detail.mine&&<form className="feedback-form" onSubmit={sendFeedback}>
          <label>LEAVE FEEDBACK<textarea value={feedback} onChange={e=>setFeedback(e.target.value)} maxLength={1000} placeholder="Be specific, honest, and constructive."/></label>
          <button className="primary small" type="submit"><Send size={14}/> POST FEEDBACK</button>
        </form>}
        {detail.mine&&<p className="field-help"><Check size={13}/> This is your request. Another member will leave feedback here.</p>}
      </>}
    </Modal>
  </section>;
}
