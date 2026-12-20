// Set VITE_API_URL in Cloudflare Pages to the Render backend URL.
// It may be an origin (https://api.example.com) or a full /api URL; both work.
const configured=(import.meta.env.VITE_API_URL||'').trim().replace(/\/$/,'');
const apiOrigin=configured.replace(/\/api\/?$/i,'');
export const API_ORIGIN=apiOrigin;
const BASE=apiOrigin?`${apiOrigin}/api`:'/api';

export function apiUrl(path){
  if(!path)return '';
  const value=String(path);
  if(/^https?:\/\//i.test(value))return value;
  return `${BASE}/${value.replace(/^\/+/,'').replace(/^api\//,'')}`;
}

export class ApiError extends Error{
  constructor(message,status,data){super(message);this.name='ApiError';this.status=status;this.data=data;}
}

async function request(path,{method='GET',body,headers={}}={}){
  const options={method,credentials:'include',headers:{...headers}};
  if(body instanceof FormData){
    options.body=body;
  }else if(body!==undefined){
    options.headers['Content-Type']='application/json';
    options.body=JSON.stringify(body);
  }
  let res;
  try{res=await fetch(`${BASE}${path}`,options);}
  catch{throw new ApiError('Cannot reach The Zone server. Is the API running?',0);}
  let data=null;
  const text=await res.text();
  if(text){
    try{data=JSON.parse(text);}catch{data={error:text};}
  }
  if(!res.ok){
    throw new ApiError(data?.error||data?.message||`Request failed (${res.status}).`,res.status,data);
  }
  return data;
}

export const api={
  get:(path)=>request(path),
  post:(path,body)=>request(path,{method:'POST',body}),
  patch:(path,body)=>request(path,{method:'PATCH',body}),
  del:(path)=>request(path,{method:'DELETE'}),
  postForm:(path,form)=>request(path,{method:'POST',body:form}),
  patchForm:(path,form)=>request(path,{method:'PATCH',body:form})
};

export function fmtDate(value,{withTime=true}={}){
  if(!value)return '—';
  const d=new Date(value);
  if(Number.isNaN(d.getTime()))return '—';
  return d.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric',...(withTime?{hour:'numeric',minute:'2-digit'}:{})});
}

export function timeUntil(value){
  if(!value)return '';
  const ms=new Date(value).getTime()-Date.now();
  if(Number.isNaN(ms))return '';
  if(ms<=0)return 'Deadline passed';
  const d=Math.floor(ms/86400000),h=Math.floor(ms%86400000/3600000),m=Math.floor(ms%3600000/60000);
  if(d>0)return `${d}d ${h}h left`;
  if(h>0)return `${h}h ${m}m left`;
  return `${m}m left`;
}

export const statusLabel={
  open:'OPEN',upcoming:'UPCOMING',judging:'JUDGING',completed:'COMPLETED',
  pending:'PENDING REVIEW',approved:'APPROVED',rejected:'REJECTED',
  scheduled:'SCHEDULED',live:'LIVE',closed:'CLOSED'
};
