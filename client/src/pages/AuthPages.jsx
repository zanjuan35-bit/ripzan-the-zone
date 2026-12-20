import React,{useEffect,useState} from 'react';
import {ArrowRight, ShieldCheck, KeyRound} from 'lucide-react';
import {useAuth} from '../auth.jsx';
import {navigate} from '../router.js';
import {PageHead,Intro,ErrorNote,useToast} from '../ui.jsx';

function AuthShell({title,accent,eyebrow,children}){
  return <section className="page-section narrow auth-page">
    <PageHead eyebrow={eyebrow} title={title} accent={accent}>
      <Intro>Your account is used for submissions, reviews, judging access, and Discord linking. Passwords are hashed with bcrypt and never returned by the API.</Intro>
    </PageHead>
    {children}
    <div className="form-note"><ShieldCheck size={17}/> Use a unique password of at least 12 characters. Never share your login with a moderator — staff never need your password.</div>
  </section>;
}

export function LoginPage(){
  const {login,user}=useAuth();
  const notify=useToast();
  const [form,setForm]=useState({email:'',password:''});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{if(user)navigate('profile');},[user]);
  async function submit(e){
    e.preventDefault();setError('');setBusy(true);
    try{await login(form.email.trim(),form.password);notify('Welcome back.');navigate('profile');}
    catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return <AuthShell title="WELCOME" accent="BACK." eyebrow="ARTIST ACCESS / SIGN IN">
    <form className="form-card" onSubmit={submit}>
      <div className="form-title"><span>ACCOUNT SIGN IN</span><KeyRound size={15}/></div>
      <ErrorNote error={error}/>
      <label>EMAIL<input type="email" autoComplete="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} required/></label>
      <label>PASSWORD<input type="password" autoComplete="current-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} required/></label>
      <button className="primary full" type="submit" disabled={busy}>{busy?'SIGNING IN…':<>SIGN IN <ArrowRight size={15}/></>}</button>
      <p className="auth-switch">New here? <button type="button" onClick={()=>navigate('register')}>Create an artist account</button></p>
    </form>
  </AuthShell>;
}

export function RegisterPage(){
  const {register,user}=useAuth();
  const notify=useToast();
  const [form,setForm]=useState({artistName:'',email:'',password:'',confirm:''});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{if(user)navigate('profile');},[user]);
  async function submit(e){
    e.preventDefault();setError('');
    if(form.password.length<12)return setError('Password must be at least 12 characters.');
    if(form.password!==form.confirm)return setError('Passwords do not match.');
    setBusy(true);
    try{await register(form.email.trim(),form.password,form.artistName.trim());notify('Account created. Complete your profile next.');navigate('profile');}
    catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return <AuthShell title="JOIN THE" accent="WARS." eyebrow="ARTIST REGISTRATION">
    <form className="form-card" onSubmit={submit}>
      <div className="form-title"><span>NEW ARTIST ACCOUNT</span><span className="required">* REQUIRED</span></div>
      <ErrorNote error={error}/>
      <label>ARTIST / DISPLAY NAME<input value={form.artistName} onChange={e=>setForm({...form,artistName:e.target.value})} minLength={2} maxLength={50} required/><small className="field-help">This name is visible to judges and on public lineups.</small></label>
      <label>EMAIL<input type="email" autoComplete="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} required/></label>
      <label>PASSWORD (12+ CHARACTERS)<input type="password" autoComplete="new-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} minLength={12} required/></label>
      <label>CONFIRM PASSWORD<input type="password" autoComplete="new-password" value={form.confirm} onChange={e=>setForm({...form,confirm:e.target.value})} minLength={12} required/></label>
      <button className="primary full" type="submit" disabled={busy}>{busy?'CREATING…':<>CREATE ACCOUNT <ArrowRight size={15}/></>}</button>
      <p className="auth-switch">Already registered? <button type="button" onClick={()=>navigate('login')}>Sign in</button></p>
    </form>
  </AuthShell>;
}
