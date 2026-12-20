import React,{createContext,useContext,useEffect,useState} from 'react';
import {Check, X, Music2, Disc3, AlertTriangle, Loader2} from 'lucide-react';
import {apiUrl,API_ORIGIN} from './api.js';

const ToastContext=createContext(null);

export function ToastProvider({children}){
  const [toast,setToast]=useState(null);
  function notify(message,{type='ok'}={}){
    setToast({message,type,id:Date.now()});
  }
  useEffect(()=>{
    if(!toast)return;
    const t=setTimeout(()=>setToast(null),4200);
    return ()=>clearTimeout(t);
  },[toast]);
  return <ToastContext.Provider value={notify}>
    {children}
    {toast&&<div className={`toast ${toast.type==='error'?'toast-error':''}`}>
      {toast.type==='error'?<AlertTriangle size={17}/>:<Check size={17}/>}
      <span>{toast.message}</span>
      <button className="toast-close" onClick={()=>setToast(null)} aria-label="Dismiss"><X size={14}/></button>
    </div>}
  </ToastContext.Provider>;
}

export function useToast(){return useContext(ToastContext);}

export function PageHead({eyebrow,title,accent,children}){
  return <>
    <div className="eyebrow">{eyebrow}</div>
    <h1 className="page-title">{title}{accent&&<><br/><em>{accent}</em></>}</h1>
    {children}
  </>;
}

export function Intro({children}){return <p className="page-intro">{children}</p>;}

export function Pill({status,children}){
  const s=String(status||'').toLowerCase();
  return <span className={`pill ${s}`}>{children||status}</span>;
}

export function EmptyState({icon,title,children,action}){
  return <div className="empty-state">
    {icon||<Disc3 size={34}/>}
    <h3>{title}</h3>
    {children&&<p>{children}</p>}
    {action}
  </div>;
}

export function Loading({label='Loading…'}){
  return <div className="loading-block"><Loader2 className="spin" size={18}/> {label}</div>;
}

export function ErrorNote({error}){
  if(!error)return null;
  return <div className="error-note"><AlertTriangle size={16}/><span>{error}</span></div>;
}

export function AudioPlayer({src,title}){
  if(!src)return <div className="audio-missing"><Music2 size={15}/> No playable audio.</div>;
  const internal=!/^https?:\/\//i.test(String(src))||Boolean(API_ORIGIN&&String(src).startsWith(API_ORIGIN));
  return <div className="audio-player">
    <div className="audio-meta"><Music2 size={15}/><span>{title||'Audio'}</span></div>
    <audio controls preload="none" crossOrigin={internal?'use-credentials':undefined} src={apiUrl(src)}>Your browser does not support audio playback.</audio>
  </div>;
}

export function Modal({open,onClose,title,children,wide}){
  useEffect(()=>{
    if(!open)return;
    function onKey(e){if(e.key==='Escape')onClose();}
    window.addEventListener('keydown',onKey);
    document.body.style.overflow='hidden';
    return ()=>{window.removeEventListener('keydown',onKey);document.body.style.overflow='';};
  },[open,onClose]);
  if(!open)return null;
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div className={`modal ${wide?'modal-wide':''}`} role="dialog" aria-modal="true">
      <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18}/></button></div>
      <div className="modal-body">{children}</div>
    </div>
  </div>;
}

export function UserAvatar({src,name,size=40}){
  if(src)return <img className="user-avatar" style={{width:size,height:size}} src={apiUrl(src)} alt=""/>;
  return <span className="user-avatar user-avatar-fallback" style={{width:size,height:size,fontSize:size*.42}}>{(name||'?')[0].toUpperCase()}</span>;
}

export function ConfirmButton({onConfirm,children,className='danger-btn',confirmText='Click again to confirm'}){
  const [armed,setArmed]=useState(false);
  useEffect(()=>{if(!armed)return;const t=setTimeout(()=>setArmed(false),4000);return ()=>clearTimeout(t);},[armed]);
  return <button type="button" className={className} onClick={()=>{
    if(armed){setArmed(false);onConfirm();}
    else setArmed(true);
  }}>{armed?confirmText:children}</button>;
}
