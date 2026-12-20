import {useEffect,useState} from 'react';

export function navigate(path){
  const clean=String(path||'').replace(/^#?\/?/,'');
  window.location.hash=clean?'/'+clean:'/';
}

function parseRoute(){
  const raw=window.location.hash.replace(/^#\/?/,'');
  const parts=raw.split('/').filter(Boolean);
  return {name:parts[0]||'home',id:parts[1]||null,parts};
}

export function useRoute(){
  const [route,setRoute]=useState(parseRoute);
  useEffect(()=>{
    const onHash=()=>{setRoute(parseRoute());window.scrollTo({top:0,behavior:'smooth'});};
    window.addEventListener('hashchange',onHash);
    return ()=>window.removeEventListener('hashchange',onHash);
  },[]);
  return {route,navigate};
}
