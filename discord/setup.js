import {ChannelType,PermissionFlagsBits} from 'discord.js';
import {saveConfig,loadConfig} from './config.js';

const P=PermissionFlagsBits;

export const ROLE_DEFS={
  admin:{name:'Song Wars Admin',color:0xe8c170,hoist:true},
  moderator:{name:'Song Wars Moderator',color:0x6fa8dc,hoist:true},
  judge:{name:'Song Wars Judge',color:0xa77aff,hoist:true},
  artist:{name:'Song Wars Artist',color:0x74e3a4,hoist:false}
};

const CHANNEL_DEFS=[
  {key:'announcements',name:'song-wars-announcements',topic:'Official Song Wars announcements, rounds, and deadlines.',kind:'announcements'},
  {key:'submissions',name:'song-wars-submissions',topic:'Approved entries and submission updates.',kind:'community'},
  {key:'reviews',name:'song-wars-reviews',topic:'Music review requests and community feedback.',kind:'community'},
  {key:'matchups',name:'song-wars-matchups',topic:'Head-to-head matchup announcements.',kind:'community'},
  {key:'results',name:'song-wars-results',topic:'Verified matchup results and winners.',kind:'community'},
  {key:'judgeDesk',name:'song-wars-judge-desk',topic:'Private judge coordination and scorecards.',kind:'judges'},
  {key:'staff',name:'song-wars-staff',topic:'Private moderator and admin coordination.',kind:'staff'}
];

const CATEGORY_NAME='SONG WARS';

const READ=[P.ViewChannel,P.ReadMessageHistory];
const CHAT=[P.SendMessages,P.AddReactions,P.EmbedLinks,P.AttachFiles,P.UseExternalEmojis];
const MOD=[...CHAT,P.ManageMessages];

function roleMap(guild){
  const map={};
  for(const [key,def] of Object.entries(ROLE_DEFS)){
    map[key]=guild.roles.cache.find(r=>r.name===def.name)||null;
  }
  return map;
}

async function ensureRoles(guild){
  const roles={};
  const existing=roleMap(guild);
  for(const [key,def] of Object.entries(ROLE_DEFS)){
    let role=existing[key];
    if(!role){
      try{
        role=await guild.roles.create({
          name:def.name,
          colors:{primaryColor:def.color},
          hoist:def.hoist,
          mentionable:false,
          reason:'The Zone Song Wars automatic setup'
        });
        console.log(`[setup] created role ${def.name}`);
      }catch(err){
        console.error(`[setup] could not create role ${def.name}:`,err.message);
        continue;
      }
    }
    roles[key]=role;
  }
  const desired=[['artist',roles.artist],['judge',roles.judge],['moderator',roles.moderator],['admin',roles.admin]];
  for(const [key,role] of desired){
    if(!role)continue;
    try{await role.setColor(ROLE_DEFS[key].color);}catch{}
  }
  return roles;
}

async function ensureCategory(guild,roles){
  let category=guild.channels.cache.find(c=>c.type===ChannelType.GuildCategory&&c.name===CATEGORY_NAME);
  if(!category){
    category=await guild.channels.create({
      name:CATEGORY_NAME,
      type:ChannelType.GuildCategory,
      reason:'The Zone Song Wars automatic setup'
    });
    console.log(`[setup] created category ${CATEGORY_NAME}`);
  }
  const overwrites=[
    {id:guild.roles.everyone.id,allow:READ,deny:[P.SendMessages]},
    roles.artist&&{id:roles.artist.id,allow:[P.ViewChannel,...CHAT]},
    roles.judge&&{id:roles.judge.id,allow:[P.ViewChannel,...CHAT]},
    roles.moderator&&{id:roles.moderator.id,allow:[P.ViewChannel,...MOD]},
    roles.admin&&{id:roles.admin.id,allow:[P.ViewChannel,...MOD]}
  ].filter(Boolean);
  try{await category.permissionOverwrites.set(overwrites);}catch(err){console.warn('[setup] category overwrites:',err.message);}
  return category;
}

function channelOverwrites(guild,roles,kind){
  const everyone={id:guild.roles.everyone.id,allow:READ,deny:[]};
  if(kind==='judges'){
    const list=[
      {id:guild.roles.everyone.id,deny:[P.ViewChannel]},
      roles.judge&&{id:roles.judge.id,allow:[P.ViewChannel,...CHAT]},
      roles.moderator&&{id:roles.moderator.id,allow:[P.ViewChannel,...MOD]},
      roles.admin&&{id:roles.admin.id,allow:[P.ViewChannel,...MOD]}
    ].filter(Boolean);
    return list;
  }
  if(kind==='staff'){
    const list=[
      {id:guild.roles.everyone.id,deny:[P.ViewChannel]},
      roles.moderator&&{id:roles.moderator.id,allow:[P.ViewChannel,...MOD]},
      roles.admin&&{id:roles.admin.id,allow:[P.ViewChannel,...MOD]}
    ].filter(Boolean);
    return list;
  }
  if(kind==='announcements'){
    return [
      {...everyone,deny:[P.SendMessages]},
      roles.judge&&{id:roles.judge.id,allow:[P.ViewChannel]},
      roles.artist&&{id:roles.artist.id,allow:[P.ViewChannel]},
      roles.moderator&&{id:roles.moderator.id,allow:[P.ViewChannel,...MOD]},
      roles.admin&&{id:roles.admin.id,allow:[P.ViewChannel,...MOD]}
    ].filter(Boolean);
  }
  return [
    {...everyone,deny:[P.SendMessages]},
    roles.artist&&{id:roles.artist.id,allow:[P.ViewChannel,...CHAT]},
    roles.judge&&{id:roles.judge.id,allow:[P.ViewChannel,...CHAT]},
    roles.moderator&&{id:roles.moderator.id,allow:[P.ViewChannel,...MOD]},
    roles.admin&&{id:roles.admin.id,allow:[P.ViewChannel,...MOD]}
  ].filter(Boolean);
}

async function ensureChannels(guild,category,roles,config){
  const channels={};
  const current=loadConfig().channels||{};
  for(const def of CHANNEL_DEFS){
    let channel=guild.channels.cache.get(current[def.key]||'');
    if(!channel||channel.type!==ChannelType.GuildText||channel.guildId!==guild.id){
      channel=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&c.name===def.name)||null;
    }
    if(!channel){
      try{
        channel=await guild.channels.create({
          name:def.name,
          type:ChannelType.GuildText,
          parent:category.id,
          topic:def.topic,
          reason:'The Zone Song Wars automatic setup'
        });
        console.log(`[setup] created channel #${def.name}`);
      }catch(err){
        console.error(`[setup] could not create channel ${def.name}:`,err.message);
        continue;
      }
    }
    try{
      await channel.setParent(category.id,{lockPermissions:false});
      await channel.permissionOverwrites.set(channelOverwrites(guild,roles,def.kind));
    }catch(err){console.warn(`[setup] overwrites for #${def.name}:`,err.message);}
    channels[def.key]=channel.id;
    config.channels[def.key]=channel.id;
  }
  return channels;
}

export async function ensureStructure(guild){
  const config={channels:{...loadConfig().channels},roles:{...loadConfig().roles},guildId:guild.id};
  const roles=await ensureRoles(guild);
  const category=await ensureCategory(guild,roles);
  const channels=await ensureChannels(guild,category,roles,config);
  for(const [key,role] of Object.entries(roles)){
    if(role)config.roles[key]=role.id;
  }
  saveConfig({guildId:guild.id,channels,roles:config.roles});
  return {roles,channels};
}

export async function syncMemberRoles(member,user){
  if(!member||!user)return {added:[],removed:[]};
  const roles=roleMap(member.guild);
  const desired=[];
  if(roles.artist)desired.push(roles.artist);
  if((user.canJudge||user.role==='judge')&&roles.judge)desired.push(roles.judge);
  if(user.role==='moderator'&&roles.moderator)desired.push(roles.moderator);
  if(user.role==='admin'&&roles.admin)desired.push(roles.admin);
  const managed=Object.values(roles).filter(Boolean);
  const add=desired.filter(r=>!member.roles.cache.has(r.id));
  const remove=managed.filter(r=>!desired.some(d=>d.id===r.id)&&member.roles.cache.has(r.id));
  try{
    if(add.length)await member.roles.add(add,'Song Wars role sync');
    if(remove.length)await member.roles.remove(remove,'Song Wars role sync');
  }catch(err){
    console.warn(`[roles] cannot update ${member.user.tag}:`,err.message);
  }
  return {added:add.map(r=>r.name),removed:remove.map(r=>r.name)};
}
