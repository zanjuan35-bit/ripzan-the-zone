import React,{createContext,useContext,useEffect,useState} from 'react';
import {api} from './api.js';

const AuthContext=createContext(null);

export function AuthProvider({children}){
  const [user,setUser]=useState(null);
  const [stats,setStats]=useState(null);
  const [loading,setLoading]=useState(true);

  async function refresh(){
    try{
      const data=await api.get('/me');
      setUser(data.user);
      setStats(data.stats);
      return data.user;
    }catch{
      setUser(null);
      setStats(null);
      return null;
    }
  }

  useEffect(()=>{refresh().finally(()=>setLoading(false));},[]);

  async function login(email,password){
    const data=await api.post('/auth/login',{email,password});
    setUser(data.user);
    refresh();
    return data.user;
  }

  async function register(email,password,artistName){
    const data=await api.post('/auth/register',{email,password,artistName});
    setUser(data.user);
    refresh();
    return data.user;
  }

  async function logout(){
    try{await api.post('/auth/logout');}catch{}
    setUser(null);
    setStats(null);
  }

  return <AuthContext.Provider value={{user,stats,loading,refresh,login,register,logout,setUser}}>{children}</AuthContext.Provider>;
}

export function useAuth(){return useContext(AuthContext);}

export function RequireAuth({children,onNavigate}){
  const {user,loading}=useAuth();
  if(loading)return <div className="page-section"><div className="loading-block">Checking your session…</div></div>;
  if(!user){
    return <section className="page-section narrow">
      <div className="eyebrow">MEMBERS ONLY</div>
      <h1 className="page-title">SIGN IN<br/><em>TO ENTER.</em></h1>
      <p className="page-intro">You need an account to submit music, listen to entries, request reviews, or judge.</p>
      <button className="primary" onClick={()=>onNavigate?.('login')}>SIGN IN / REGISTER</button>
    </section>;
  }
  return children;
}
