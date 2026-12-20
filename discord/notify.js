import {EmbedBuilder} from 'discord.js';
import {botApi} from './api.js';
import {getChannelMap} from './config.js';

const COLORS={red:0xf04a61,purple:0xa77aff,green:0x74e3a4,gold:0xe1c47d,blue:0x6fa8dc,slate:0x5a6470};

function value(text,fallback='—'){
  const clean=String(text??'').trim();
  return clean?clean.slice(0,1024):fallback;
}

function when(value){
  if(!value)return null;
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))return null;
  return `<t:${Math.floor(date.getTime()/1000)}:F>`;
}

function embedFor(type,payload={}){
  switch(type){
    case 'submission.created':{
      return new EmbedBuilder()
        .setColor(COLORS.purple)
        .setTitle('NEW ENTRY PENDING REVIEW')
        .setDescription('A new Song Wars entry is waiting for moderator approval.')
        .addFields(
          {name:'Artist',value:value(payload.artistName),inline:true},
          {name:'Track',value:value(payload.title),inline:true},
          {name:'Round',value:value(payload.roundName),inline:true},
          {name:'Source',value:payload.hasDirectUpload?'Direct audio upload':'Public track link',inline:true},
          {name:'Entry ID',value:value(payload.submissionId),inline:true}
        )
        .setFooter({text:'Moderators: approve or reject on the website'})
        .setTimestamp();
    }
    case 'submission.approved':
      return new EmbedBuilder().setColor(COLORS.green).setTitle('ENTRY APPROVED')
        .setDescription(`**${value(payload.artistName)}** — *${value(payload.title)}* is officially in **${value(payload.roundName)}**.`)
        .addFields({name:'Entry ID',value:value(payload.submissionId),inline:true})
        .setFooter({text:'The Zone · Song Wars'}).setTimestamp();
    case 'submission.rejected':
      return new EmbedBuilder().setColor(COLORS.red).setTitle('ENTRY REJECTED')
        .setDescription(`**${value(payload.artistName)}** — *${value(payload.title)}* was not approved for **${value(payload.roundName)}**.`)
        .addFields({name:'Entry ID',value:value(payload.submissionId),inline:true})
        .setFooter({text:'Staff only — do not share pending details publicly'}).setTimestamp();
    case 'review.created':
      return new EmbedBuilder().setColor(COLORS.purple).setTitle('NEW REVIEW REQUEST')
        .setDescription('A community music review request is pending moderator approval.')
        .addFields(
          {name:'Artist',value:value(payload.artistName),inline:true},
          {name:'Genre',value:value(payload.genre,'Not specified'),inline:true},
          {name:'Request ID',value:value(payload.reviewId),inline:true}
        )
        .setFooter({text:'Moderators: open the request on the website'}).setTimestamp();
    case 'review.opened':
      return new EmbedBuilder().setColor(COLORS.blue).setTitle('REVIEW REQUEST OPEN')
        .setDescription(`**${value(payload.artistName)}** is asking for community feedback${payload.genre?` on **${value(payload.genre)}**`:''}.`)
        .addFields({name:'Request ID',value:value(payload.reviewId),inline:true})
        .setFooter({text:'Head to the website to listen and leave feedback'}).setTimestamp();
    case 'round.opened':
      return new EmbedBuilder().setColor(COLORS.gold).setTitle('A NEW ROUND IS OPEN')
        .setDescription(`**${value(payload.name)} — ${value(payload.theme)}** is accepting entries.`)
        .addFields(
          {name:'Deadline',value:when(payload.deadline)||'No deadline set',inline:true},
          {name:'Submit',value:'Use `/submit` or the website submission page.',inline:false}
        )
        .setFooter({text:'One original entry per artist'}).setTimestamp();
    case 'matchup.announced':{
      const live=payload.status==='live'||payload.status==='judging';
      return new EmbedBuilder().setColor(live?COLORS.red:COLORS.purple)
        .setTitle(live?'MATCHUP IS LIVE':'MATCHUP ANNOUNCED')
        .setDescription(`**${value(payload.roundName)}**`)
        .addFields(
          {name:'Artist A',value:`**${value(payload.artistA)}**\n*${value(payload.titleA,'')}*`,inline:true},
          {name:'Artist B',value:`**${value(payload.artistB)}**\n*${value(payload.titleB,'')}*`,inline:true},
          ...(payload.scheduledAt?[{name:'Scheduled',value:when(payload.scheduledAt)||'Soon',inline:true}]:[])
        )
        .setFooter({text:`Matchup #${payload.matchupId||'—'} · judges decide the winner`}).setTimestamp();
    }
    case 'matchup.result':
      return new EmbedBuilder().setColor(COLORS.gold).setTitle('MATCHUP RESULT')
        .setDescription(`**WINNER: ${value(payload.winnerArtist)}** — *${value(payload.winnerTitle)}*`)
        .addFields(
          {name:'Artist A',value:`**${value(payload.artistA)}**\n${value(payload.titleA)} · ${value(payload.scoreA)} pts`,inline:true},
          {name:'Artist B',value:`**${value(payload.artistB)}**\n${value(payload.titleB)} · ${value(payload.scoreB)} pts`,inline:true},
          {name:'Round',value:value(payload.roundName),inline:true},
          {name:'Winning total',value:`${value(payload.winnerScore)} points`,inline:true},
          ...(payload.tieBreak?[{name:'Tie-break',value:value(payload.tieBreak),inline:true}]:[])
        )
        .setFooter({text:`Matchup #${payload.matchupId||'—'} · verified by judges`}).setTimestamp();
    default:
      return new EmbedBuilder().setColor(COLORS.slate).setTitle('SONG WARS UPDATE')
        .setDescription(value(payload.message||type)).setTimestamp();
  }
}

function targetKeys(type){
  switch(type){
    case 'submission.created':return ['submissions','staff'];
    case 'submission.approved':return ['submissions'];
    case 'submission.rejected':return ['staff'];
    case 'review.created':return ['reviews','staff'];
    case 'review.opened':return ['reviews'];
    case 'round.opened':return ['announcements'];
    case 'matchup.announced':return ['matchups'];
    case 'matchup.result':return ['results'];
    default:return ['staff'];
  }
}

async function resolveChannel(client,key){
  const map=getChannelMap();
  const id=map[key];
  if(!id)return null;
  try{return await client.channels.fetch(id);}
  catch{return null;}
}

const warned=new Set();

export async function deliverNotification(client,notification){
  const {type,payload}=notification;
  const embed=embedFor(type,payload);
  const keys=targetKeys(type);
  let delivered=0;
  for(const key of keys){
    const channel=await resolveChannel(client,key);
    if(!channel?.isTextBased())continue;
    try{
      await channel.send({embeds:[embed],allowedMentions:{parse:[]}});
      delivered++;
    }catch(err){
      console.warn(`[notify] could not send ${type} to #${key}:`,err.message);
    }
  }
  if(!delivered&&!warned.has(type)){
    warned.add(type);
    console.warn(`[notify] no destination for ${type}; leaving it queued. Run /setup-songwars.`);
  }
  return delivered;
}

let running=false;

export async function pollOnce(client){
  if(running)return;
  running=true;
  try{
    const data=await botApi.notifications();
    const list=data?.notifications||[];
    if(!list.length)return;
    const ackIds=[];
    for(const notification of list){
      const delivered=await deliverNotification(client,notification);
      if(delivered>0)ackIds.push(notification.id);
    }
    if(ackIds.length)await botApi.ack(ackIds);
  }catch(err){
    if(err.message?.includes('Cannot reach'))console.warn('[notify] API offline; will retry.');
    else console.warn('[notify] poll failed:',err.message);
  }finally{
    running=false;
  }
}

export function startNotifier(client,{intervalMs=8000}={}){
  pollOnce(client);
  const timer=setInterval(()=>pollOnce(client),intervalMs);
  timer.unref?.();
  return timer;
}
