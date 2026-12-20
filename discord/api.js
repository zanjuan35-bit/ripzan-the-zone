const API_BASE=(process.env.API_BASE||'http://localhost:4000').replace(/\/$/,'');

export class BotApiError extends Error{
  constructor(message,status,data){super(message);this.status=status;this.data=data;}
}

async function call(path,{method='GET',body}={}){
  const headers={'X-Bot-Token':process.env.BOT_API_TOKEN||''};
  if(body!==undefined)headers['Content-Type']='application/json';
  let res;
  try{res=await fetch(`${API_BASE}/api${path}`,{method,headers,body:body!==undefined?JSON.stringify(body):undefined});}
  catch(err){throw new BotApiError(`Cannot reach the Song Wars API at ${API_BASE}. Is the server running?`,0,{cause:err.message});}
  const text=await res.text();
  let data=null;
  try{data=text?JSON.parse(text):null;}catch{data={error:text};}
  if(!res.ok)throw new BotApiError(data?.error||data?.message||`API request failed (${res.status}).`,res.status,data);
  return data;
}

export const botApi={
  context:()=>call('/bot/context'),
  link:(discordId,code)=>call('/bot/link',{method:'POST',body:{discordId,code}}),
  linked:(discordId)=>call(`/bot/linked/${encodeURIComponent(discordId)}`),
  members:()=>call('/bot/members'),
  submit:(payload)=>call('/bot/submit',{method:'POST',body:payload}),
  review:(payload)=>call('/bot/reviews',{method:'POST',body:payload}),
  notifications:()=>call('/bot/notifications?limit=20'),
  ack:(ids)=>call('/bot/notifications/ack',{method:'POST',body:{ids}})
};
