import React,{useEffect,useState} from 'react';
import {AudioLines, ArrowRight, ChevronRight, Menu, X, ShieldCheck, Gavel, LogOut, UserRound} from 'lucide-react';
import {useAuth} from './auth.jsx';
import {useToast,UserAvatar} from './ui.jsx';
import {useRoute,navigate} from './router.js';
import {SITE_TAGLINE, FEATURED_ARTIST, SOCIAL_LINKS} from './site.js';
import Home from './pages/Home.jsx';
import {WarsPage,RoundPage} from './pages/Wars.jsx';
import SubmitPage from './pages/Submit.jsx';
import ReviewsPage from './pages/Reviews.jsx';
import LeaderboardPage from './pages/Leaderboard.jsx';
import ResultsPage from './pages/Results.jsx';
import {LoginPage,RegisterPage} from './pages/AuthPages.jsx';
import {ProfilePage,ArtistPage} from './pages/Profile.jsx';
import JudgePage from './pages/Judge.jsx';
import AdminPage from './pages/Admin.jsx';
import RulesPage from './pages/Rules.jsx';

const navItems=[['home','Home'],['wars','Song Wars'],['reviews','Music Reviews'],['leaderboard','Leaderboard'],['results','Results'],['rules','How it works']];

export default function App(){
  const {route}=useRoute();
  const {user,loading,logout}=useAuth();
  const notify=useToast();
  const [mobile,setMobile]=useState(false);
  const [menu,setMenu]=useState(false);
  const go=(path)=>{navigate(path);setMobile(false);setMenu(false);};

  useEffect(()=>{setMobile(false);setMenu(false);},[route.name,route.id]);

  async function signOut(){
    await logout();
    notify('Signed out.');
    go('home');
  }

  let page;
  switch(route.name){
    case 'home':page=<Home/>;break;
    case 'wars':page=<WarsPage/>;break;
    case 'round':page=<RoundPage id={route.id}/>;break;
    case 'submit':page=<SubmitPage/>;break;
    case 'reviews':page=<ReviewsPage/>;break;
    case 'leaderboard':page=<LeaderboardPage/>;break;
    case 'results':page=<ResultsPage/>;break;
    case 'rules':page=<RulesPage/>;break;
    case 'login':page=<LoginPage/>;break;
    case 'register':page=<RegisterPage/>;break;
    case 'profile':page=<ProfilePage/>;break;
    case 'artist':page=<ArtistPage id={route.id}/>;break;
    case 'judge':page=<JudgePage/>;break;
    case 'admin':page=<AdminPage/>;break;
    default:page=<section className="page-section"><div className="eyebrow">404</div><h1 className="page-title">LOST IN<br/><em>THE MIX.</em></h1><p className="page-intro">That page does not exist.</p><button className="primary" onClick={()=>go('home')}>BACK HOME</button></section>;
  }

  const staff=user&&(user.role==='admin'||user.role==='moderator');
  const judge=user&&(user.role==='judge'||user.canJudge);

  return <div className="app-shell">
    <div className="grain"/>
    <header className="topbar">
      <a className="brand" onClick={()=>go('home')}>
        <span className="brand-mark"><AudioLines size={21}/></span>
        <span>THE <span className="accent">ZONE</span><small>{SITE_TAGLINE}</small></span>
      </a>
      <nav className="desktop-nav">
        {navItems.map(([id,label])=><button key={id} className={route.name===id?'nav-link active':'nav-link'} onClick={()=>go(id)}>{label}</button>)}
      </nav>
      <div className="top-actions">
        {loading?null:user?<>
          {staff&&<button className="admin-link" onClick={()=>go('admin')}><ShieldCheck size={15}/> Admin</button>}
          {judge&&!staff&&<button className="admin-link" onClick={()=>go('judge')}><Gavel size={15}/> Judge Desk</button>}
          <button className="user-chip" onClick={()=>setMenu(v=>!v)}>
            <UserAvatar src={user.avatarUrl} name={user.artistName} size={27}/>
            <span>{user.artistName}</span>
          </button>
          {menu&&<div className="user-menu">
            <button onClick={()=>go('profile')}><UserRound size={14}/> My profile</button>
            {staff&&<button onClick={()=>go('admin')}><ShieldCheck size={14}/> Admin panel</button>}
            {judge&&<button onClick={()=>go('judge')}><Gavel size={14}/> Judge desk</button>}
            <button onClick={signOut}><LogOut size={14}/> Sign out</button>
          </div>}
        </>:<>
          <button className="admin-link" onClick={()=>go('login')}>Sign in</button>
          <button className="primary small" onClick={()=>go('submit')}>ENTER THE WAR <ArrowRight size={15}/></button>
        </>}
        <button className="mobile-menu" onClick={()=>setMobile(!mobile)} aria-label="Menu">{mobile?<X/>:<Menu/>}</button>
      </div>
    </header>

    {mobile&&<div className="mobile-nav">
      {navItems.map(([id,label])=><button key={id} onClick={()=>go(id)}>{label}</button>)}
      {user?<>
        <button onClick={()=>go('profile')}>My profile</button>
        {staff&&<button onClick={()=>go('admin')}>Admin panel</button>}
        {judge&&<button onClick={()=>go('judge')}>Judge desk</button>}
        <button onClick={signOut}>Sign out</button>
      </>:<button onClick={()=>go('login')}>Sign in / register</button>}
      <button onClick={()=>go('submit')}>Submit a track</button>
    </div>}

    <main>{page}</main>

    <footer>
      <div className="footer-brand"><AudioLines size={23}/><b>THE <span className="accent">ZONE</span></b></div>
      <span>{SITE_TAGLINE}</span>
      {SOCIAL_LINKS.length>0&&<div className="footer-socials">
        {SOCIAL_LINKS.map(link=><a key={link.key} href={link.href} target="_blank" rel="noopener noreferrer" title={`${FEATURED_ARTIST} on ${link.label}`}>{link.label}</a>)}
      </div>}
      <span>© 2026 THE ZONE · SONG WARS</span>
      <button onClick={()=>go('rules')}>COMMUNITY CODE <ChevronRight size={14}/></button>
    </footer>
  </div>;
}
