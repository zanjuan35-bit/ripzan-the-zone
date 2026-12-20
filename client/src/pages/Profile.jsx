import React,{useEffect,useRef,useState} from 'react';
import {ArrowRight, Camera, Copy, Link2, LogOut, Save, ShieldCheck, Trophy, Upload, UserRound, X} from 'lucide-react';
import {api,fmtDate,statusLabel} from '../api.js';
import {navigate} from '../router.js';
import {useAuth} from '../auth.jsx';
import {PageHead,Intro,Loading,ErrorNote,Pill,EmptyState,AudioPlayer,UserAvatar,useToast} from '../ui.jsx';

export function ProfilePage(){
  const {user,stats,loading,refresh,logout}=useAuth();
  if(loading)return <section className="page-section"><Loading/></section>;
  if(!user)return <section className="page-section narrow"><PageHead eyebrow="MEMBER PROFILE" title="SIGN IN" accent="TO CONTINUE."/><button className="primary" onClick={()=>navigate('login')}>SIGN IN</button></section>;
  return <ProfileInner user={user} stats={stats} refresh={refresh} logout={logout}/>;
}

function ProfileInner({user,stats,refresh,logout}){
  const notify=useToast();
  const [form,setForm]=useState({artistName:user.artistName,bio:user.bio||''});
  const [pw,setPw]=useState({currentPassword:'',newPassword:''});
  const [error,setError]=useState('');
  const [pwError,setPwError]=useState('');
  const [busy,setBusy]=useState(false);
  const [mine,setMine]=useState(null);
  const [code,setCode]=useState(null);
  const [copied,setCopied]=useState(false);
  const fileRef=useRef(null);

  useEffect(()=>{api.get('/submissions/mine').then(d=>setMine(d.submissions)).catch(()=>setMine([]));},[]);
  useEffect(()=>{setForm({artistName:user.artistName,bio:user.bio||''});},[user.artistName,user.bio]);

  async function saveProfile(e){
    e.preventDefault();setError('');setBusy(true);
    try{
      await api.patch('/me',{artistName:form.artistName.trim(),bio:form.bio.trim()});
      await refresh();
      notify('Profile updated.');
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }

  async function uploadAvatar(e){
    const file=e.target.files?.[0];
    if(!file)return;
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)&&!file.name.match(/\.(png|jpe?g|webp)$/i))return notify('Use a PNG, JPEG, or WebP image.',{type:'error'});
    const fd=new FormData();fd.append('avatar',file);
    try{
      await api.postForm('/me/avatar',fd);
      await refresh();
      notify('Profile picture updated.');
    }catch(err){notify(err.message,{type:'error'});}
    finally{if(fileRef.current)fileRef.current.value='';}
  }

  async function changePassword(e){
    e.preventDefault();setPwError('');
    try{
      await api.post('/me/password',pw);
      setPw({currentPassword:'',newPassword:''});
      notify('Password changed.');
    }catch(err){setPwError(err.message);}
  }

  async function makeCode(){
    try{const d=await api.post('/me/discord/code');setCode(d);notify('Discord link code created. It expires in 15 minutes.');}
    catch(err){notify(err.message,{type:'error'});}
  }

  async function copyCode(){
    try{await navigator.clipboard.writeText(code.code);setCopied(true);setTimeout(()=>setCopied(false),2000);}catch{}
  }

  async function unlink(){
    try{await api.del('/me/discord');await refresh();notify('Discord account unlinked.');}
    catch(err){notify(err.message,{type:'error'});}
  }

  async function withdraw(id){
    try{await api.del(`/submissions/${id}`);notify('Pending entry withdrawn.');const d=await api.get('/submissions/mine');setMine(d.submissions);}
    catch(err){notify(err.message,{type:'error'});}
  }

  return <section className="page-section">
    <div className="profile-head">
      <div className="profile-avatar-wrap">
        <UserAvatar src={user.avatarUrl} name={user.artistName} size={96}/>
        <button className="avatar-upload" onClick={()=>fileRef.current?.click()} aria-label="Change profile picture"><Camera size={15}/></button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={uploadAvatar}/>
      </div>
      <div className="profile-title">
        <div className="eyebrow">ARTIST PROFILE / {user.role.toUpperCase()}</div>
        <h1>{user.artistName}</h1>
        <span>Member since {fmtDate(user.createdAt,{withTime:false})}{user.canJudge?' · Verified judge':''}</span>
      </div>
      <div className="profile-stats">
        <div><strong>{stats?.wins??0}</strong><span>WINS</span></div>
        <div><strong>{stats?.losses??0}</strong><span>LOSSES</span></div>
        <div><strong>{stats?.battles??0}</strong><span>BATTLES</span></div>
      </div>
    </div>

    <div className="profile-grid">
      <div>
        <div className="panel">
          <div className="panel-head"><h3>ACCOUNT DETAILS</h3><UserRound size={16}/></div>
          <ErrorNote error={error}/>
          <form className="stack" onSubmit={saveProfile}>
            <label>ARTIST / DISPLAY NAME<input value={form.artistName} onChange={e=>setForm({...form,artistName:e.target.value})} minLength={2} maxLength={50} required/></label>
            <label>BIO <span className="optional">OPTIONAL</span><textarea value={form.bio} onChange={e=>setForm({...form,bio:e.target.value})} maxLength={500} placeholder="Tell the community about your sound."/></label>
            <label>EMAIL<input value={user.email} disabled/><small className="field-help">Email is never shown publicly.</small></label>
            <button className="primary small" type="submit" disabled={busy}><Save size={14}/> SAVE PROFILE</button>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head"><h3>CHANGE PASSWORD</h3><ShieldCheck size={16}/></div>
          <ErrorNote error={pwError}/>
          <form className="stack" onSubmit={changePassword}>
            <label>CURRENT PASSWORD<input type="password" autoComplete="current-password" value={pw.currentPassword} onChange={e=>setPw({...pw,currentPassword:e.target.value})} required/></label>
            <label>NEW PASSWORD (12+ CHARACTERS)<input type="password" autoComplete="new-password" value={pw.newPassword} onChange={e=>setPw({...pw,newPassword:e.target.value})} minLength={12} required/></label>
            <button className="secondary small" type="submit">UPDATE PASSWORD</button>
          </form>
        </div>

        <div className="panel">
          <div className="panel-head"><h3>DISCORD ACCOUNT</h3><Link2 size={16}/></div>
          {user.discordId?<div className="discord-linked">
            <p>Linked Discord ID: <code>{user.discordId}</code></p>
            <p className="field-help">The bot uses this link for /submit, /review, and role assignment.</p>
            <button className="text-btn danger" onClick={unlink}><X size={13}/> UNLINK DISCORD</button>
          </div>:<div>
            <p className="field-help">Generate a one-time code, then run <code>/link code:YOURCODE</code> in Discord. This connects your Discord identity to this website account.</p>
            {code?<div className="link-code-box"><div><small>YOUR CODE</small><b>{code.code}</b><span>Expires {fmtDate(code.expiresAt)}</span></div>
              <button className="secondary small" onClick={copyCode}>{copied?'COPIED':'COPY'} <Copy size={14}/></button></div>
            :<button className="primary small" onClick={makeCode}><Link2 size={14}/> GENERATE LINK CODE</button>}
          </div>}
        </div>
      </div>

      <div>
        <div className="panel">
          <div className="panel-head"><h3>MY ENTRIES</h3><Trophy size={16}/></div>
          {mine===null?<Loading/>:mine.length===0?<EmptyState title="NO ENTRIES YET.">Submit your first track to enter a round.</EmptyState>:
          <div className="my-entries">{mine.map(s=><div className="my-entry" key={s.id}>
            <div className="entry-info"><b>{s.title}</b><span>{s.roundName} · {fmtDate(s.createdAt)}</span></div>
            <Pill status={s.status}>{statusLabel[s.status]}</Pill>
            {s.status==='approved'&&<AudioPlayer src={s.hasAudio?`/api/audio/submission/${s.id}`:s.audioUrl} title={s.title}/>}
            {s.status==='pending'&&<button className="text-btn danger" onClick={()=>withdraw(s.id)}><X size={13}/> WITHDRAW</button>}
            <button className="text-link" onClick={()=>navigate(`round/${s.roundId}`)}>ROUND <ArrowRight size={13}/></button>
          </div>)}</div>}
        </div>
        <div className="panel">
          <div className="panel-head"><h3>ACCOUNT</h3><ShieldCheck size={16}/></div>
          <p className="field-help">Signed in as {user.email}. Roles and judging access are managed by administrators.</p>
          <button className="secondary small" onClick={async()=>{await logout();notify('Signed out.');navigate('home');}}><LogOut size={14}/> SIGN OUT</button>
        </div>
      </div>
    </div>
  </section>;
}

export function ArtistPage({id}){
  const {user}=useAuth();
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{setData(null);api.get(`/users/${id}/profile`).then(setData).catch(e=>setError(e.message));},[id]);
  if(error)return <section className="page-section"><ErrorNote error={error}/><button className="secondary" onClick={()=>navigate('leaderboard')}>BACK TO LEADERBOARD</button></section>;
  if(!data)return <section className="page-section"><Loading/></section>;
  const {artist,stats,entries}=data;
  return <section className="page-section">
    <div className="profile-head">
      <UserAvatar src={artist.avatarUrl} name={artist.artistName} size={96}/>
      <div className="profile-title"><div className="eyebrow">ARTIST / ROSTER</div><h1>{artist.artistName}</h1>
        <span>Member since {fmtDate(artist.memberSince,{withTime:false})}</span></div>
      <div className="profile-stats"><div><strong>{stats.wins}</strong><span>WINS</span></div><div><strong>{stats.losses}</strong><span>LOSSES</span></div><div><strong>{stats.battles}</strong><span>BATTLES</span></div></div>
    </div>
    {artist.bio&&<p className="artist-bio">{artist.bio}</p>}
    <div className="submissions">
      <div className="section-head"><div><div className="eyebrow">APPROVED WORK</div><h2>THE <em>RECORDS.</em></h2></div></div>
      {entries.length===0?<EmptyState title="NO APPROVED ENTRIES YET.">This artist has no public entries.</EmptyState>:
      entries.map(e=><div className="entry-row" key={e.id}><div className="entry-icon"><UserRound/></div>
        <div className="entry-info"><b>{e.title}</b><span>{e.round} · {fmtDate(e.createdAt)}</span></div>
        {user?<AudioPlayer src={`/api/audio/submission/${e.id}`} title={e.title}/>:<button className="text-link" onClick={()=>navigate('login')}>SIGN IN TO LISTEN</button>}
      </div>)}
    </div>
  </section>;
}
