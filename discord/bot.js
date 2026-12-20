import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import {
  Client,GatewayIntentBits,REST,Routes,SlashCommandBuilder,
  PermissionFlagsBits,EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,
  ActivityType
} from 'discord.js';
import {botApi} from './api.js';
import {ensureStructure,syncMemberRoles} from './setup.js';
import {startNotifier} from './notify.js';

const dir=path.dirname(fileURLToPath(import.meta.url));
dotenv.config({path:path.join(dir,'.env')});

const WEBSITE=(process.env.WEBSITE_URL||'http://localhost:5173').replace(/\/$/,'');
const isPlaceholder=v=>!v||/^your_|^changeme|_here$|^<.+>$/i.test(String(v).trim());
const autoSetup=String(process.env.AUTO_SETUP??'true').toLowerCase()!=='false';

const commands=[
  new SlashCommandBuilder()
    .setName('submit')
    .setDescription('Submit a Song Wars entry from Discord (moderator approval required)')
    .addStringOption(o=>o.setName('title').setDescription('Track title').setRequired(true).setMaxLength(100))
    .addStringOption(o=>o.setName('link').setDescription('Public http(s) audio or streaming link').setRequired(true).setMaxLength(1000))
    .addStringOption(o=>o.setName('round').setDescription('Round name (defaults to the open round)').setAutocomplete(true).setMaxLength(80))
    .addStringOption(o=>o.setName('notes').setDescription('Short note for the judges').setMaxLength(500)),
  new SlashCommandBuilder()
    .setName('review')
    .setDescription('Request community feedback on a track (separate from Song Wars)')
    .addStringOption(o=>o.setName('link').setDescription('Public http(s) audio or streaming link').setRequired(true).setMaxLength(1000))
    .addStringOption(o=>o.setName('genre').setDescription('Genre').setMaxLength(50))
    .addStringOption(o=>o.setName('feedback').setDescription('What feedback would help?').setMaxLength(500))
    .addStringOption(o=>o.setName('artist').setDescription('Artist name (defaults to your linked artist)').setMaxLength(50)),
  new SlashCommandBuilder()
    .setName('link')
    .setDescription('Link your Discord identity to your Song Wars website account')
    .addStringOption(o=>o.setName('code').setDescription('One-time code from your website profile').setRequired(true).setMinLength(6).setMaxLength(12)),
  new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Show your linked Song Wars artist profile'),
  new SlashCommandBuilder()
    .setName('help-songwars')
    .setDescription('How Song Wars works, commands, and rules'),
  new SlashCommandBuilder()
    .setName('setup-songwars')
    .setDescription('Create the Song Wars roles and channels (administrators only)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
];

if(process.argv.includes('--check')){
  const checks={
    token:!isPlaceholder(process.env.DISCORD_TOKEN),
    clientId:!isPlaceholder(process.env.DISCORD_CLIENT_ID),
    guildId:!isPlaceholder(process.env.GUILD_ID),
    botToken:!!process.env.BOT_API_TOKEN&&process.env.BOT_API_TOKEN.length>=16,
    api:!!process.env.API_BASE,
    autoSetup
  };
  console.log('Song Wars bot configuration check');
  for(const [key,ok] of Object.entries(checks))console.log(`${ok?'OK  ':'MISS'} ${key}`);
  try{
    const context=await botApi.context();
    console.log(`OK   API reachable — ${context.rounds.length} active/upcoming round(s)`);
  }catch(err){
    console.log(`MISS API — ${err.message}`);
  }
  const missing=Object.entries(checks).filter(([,ok])=>!ok).map(([k])=>k);
  process.exit(missing.length?1:0);
}

if(isPlaceholder(process.env.DISCORD_TOKEN)||isPlaceholder(process.env.DISCORD_CLIENT_ID)){
  console.error('Discord is not configured yet.');
  console.error('Edit discord/.env and set DISCORD_TOKEN and DISCORD_CLIENT_ID from the Discord Developer Portal.');
  console.error('Then invite the bot with the "bot" and "applications.commands" scopes, set GUILD_ID, and run /setup-songwars.');
  process.exit(1);
}
if(!process.env.BOT_API_TOKEN||process.env.BOT_API_TOKEN.length<16){
  console.error('BOT_API_TOKEN must match the value in server/.env.');
  process.exit(1);
}

const client=new Client({
  intents:[GatewayIntentBits.Guilds]
});

let contextCache={at:0,rounds:[]};
async function rounds(){
  if(Date.now()-contextCache.at<60000)return contextCache.rounds;
  try{
    const data=await botApi.context();
    contextCache={at:Date.now(),rounds:data.rounds||[]};
  }catch{}
  return contextCache.rounds;
}

async function reply(interaction,payload){
  try{
    if(interaction.deferred||interaction.replied)return await interaction.followUp({...payload,ephemeral:true});
    return await interaction.reply({...payload,ephemeral:true});
  }catch(err){
    console.warn('[bot] reply failed:',err.message);
  }
}

function linkInstructions(){
  return `Link your account first:\n1. Sign in at ${WEBSITE}\n2. Open **My profile**\n3. Generate a Discord link code\n4. Run \`/link code:YOURCODE\``;
}

async function handleLink(interaction){
  const code=interaction.options.getString('code',true);
  try{
    const data=await botApi.link(interaction.user.id,code);
    let rolesNote='';
    try{
      if(!interaction.guild)throw new Error('not in a guild');
      const member=await interaction.guild.members.fetch(interaction.user.id);
      const changed=await syncMemberRoles(member,data.user);
      const parts=[];
      if(changed.added.length)parts.push(`added ${changed.added.join(', ')}`);
      if(changed.removed.length)parts.push(`removed ${changed.removed.join(', ')}`);
      if(parts.length)rolesNote=`\nDiscord roles updated: ${parts.join('; ')}.`;
    }catch(err){
      rolesNote='\nYour account is linked, but roles could not be updated automatically. Ask staff to check role permissions.';
      console.warn('[bot] role sync after link:',err.message);
    }
    return reply(interaction,{embeds:[new EmbedBuilder()
      .setColor(0x74e3a4).setTitle('DISCORD LINKED')
      .setDescription(`This Discord account is now linked to **${data.user.artistName}** (${data.user.role}).${rolesNote}`)
      .addFields(
        {name:'Artist',value:data.user.artistName,inline:true},
        {name:'Role',value:data.user.role,inline:true},
        {name:'Website',value:WEBSITE,inline:false}
      )
      .setFooter({text:'You can now use /submit, /review, and /profile'}).setTimestamp()]});
  }catch(err){
    return reply(interaction,{embeds:[new EmbedBuilder().setColor(0xf04a61).setTitle('LINK FAILED')
      .setDescription(err.data?.message||err.message)
      .addFields({name:'How to link',value:linkInstructions()})]});
  }
}

async function handleSubmit(interaction){
  const title=interaction.options.getString('title',true).trim();
  const link=interaction.options.getString('link',true).trim();
  const round=interaction.options.getString('round')?.trim()||undefined;
  const notes=interaction.options.getString('notes')?.trim()||'';
  let parsed;
  try{parsed=new URL(link);}catch{return reply(interaction,{content:'That link is not a valid URL.'});}
  if(!['http:','https:'].includes(parsed.protocol))return reply(interaction,{content:'Only public http(s) links are accepted.'});
  try{
    const data=await botApi.submit({discordId:interaction.user.id,title,audioUrl:link,roundName:round,notes});
    return reply(interaction,{embeds:[new EmbedBuilder()
      .setColor(0x74e3a4).setTitle('ENTRY SUBMITTED')
      .setDescription(`**${data.submission.title}** was sent to moderators for **${data.submission.roundName}**.`)
      .addFields(
        {name:'Status',value:'Pending moderator review',inline:true},
        {name:'Entry ID',value:String(data.submission.id),inline:true},
        {name:'Website',value:`${WEBSITE}\nTrack your entries on your profile.`,inline:false}
      )
      .setFooter({text:'Approved entries appear publicly. Pending entries stay private.'}).setTimestamp()]});
  }catch(err){
    if(err.data?.error==='LINK_REQUIRED'||err.status===403){
      return reply(interaction,{embeds:[new EmbedBuilder().setColor(0xf04a61).setTitle('ACCOUNT LINK REQUIRED')
        .setDescription(linkInstructions())]});
    }
    return reply(interaction,{embeds:[new EmbedBuilder().setColor(0xf04a61).setTitle('ENTRY NOT ACCEPTED')
      .setDescription(err.data?.message||err.message)]});
  }
}

async function handleReview(interaction){
  const link=interaction.options.getString('link',true).trim();
  let parsed;
  try{parsed=new URL(link);}catch{return reply(interaction,{content:'That link is not a valid URL.'});}
  if(!['http:','https:'].includes(parsed.protocol))return reply(interaction,{content:'Only public http(s) links are accepted.'});
  const payload={
    discordId:interaction.user.id,
    audioUrl:link,
    genre:interaction.options.getString('genre')?.trim()||'',
    feedbackRequest:interaction.options.getString('feedback')?.trim()||'',
    artistName:interaction.options.getString('artist')?.trim()||undefined
  };
  try{
    const data=await botApi.review(payload);
    return reply(interaction,{embeds:[new EmbedBuilder()
      .setColor(0x74e3a4).setTitle('REVIEW REQUEST SENT')
      .setDescription('Your request is pending moderator review. Once opened, the community can listen and leave feedback.')
      .addFields({name:'Request ID',value:String(data.review.id),inline:true},{name:'Website',value:WEBSITE,inline:false})
      .setFooter({text:'Review requests never affect Song Wars scores'}).setTimestamp()]});
  }catch(err){
    if(err.data?.error==='LINK_REQUIRED'||err.status===403){
      return reply(interaction,{embeds:[new EmbedBuilder().setColor(0xf04a61).setTitle('ACCOUNT LINK REQUIRED')
        .setDescription(linkInstructions())]});
    }
    return reply(interaction,{embeds:[new EmbedBuilder().setColor(0xf04a61).setTitle('REVIEW NOT ACCEPTED')
      .setDescription(err.data?.message||err.message)]});
  }
}

async function handleProfile(interaction){
  try{
    const data=await botApi.linked(interaction.user.id);
    const u=data.user,s=data.stats||{};
    const row=new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Open my profile').setStyle(ButtonStyle.Link).setURL(`${WEBSITE}/#/artist/${u.id}`),
      new ButtonBuilder().setLabel('Song Wars website').setStyle(ButtonStyle.Link).setURL(WEBSITE)
    );
    return interaction.reply({ephemeral:true,embeds:[new EmbedBuilder()
      .setColor(0xa77aff).setTitle(u.artistName)
      .setDescription(u.bio?u.bio.slice(0,300):'Independent artist on The Zone.')
      .addFields(
        {name:'Role',value:u.role,inline:true},
        {name:'Judge access',value:u.canJudge?'Yes':'No',inline:true},
        {name:'Record',value:`${s.wins||0} wins · ${s.losses||0} losses · ${s.battles||0} battles`,inline:true},
        {name:'Discord',value:`<@${interaction.user.id}>`,inline:true},
        {name:'Member since',value:u.createdAt?`<t:${Math.floor(new Date(u.createdAt).getTime()/1000)}:D>`:'—',inline:true}
      )
      .setFooter({text:'Artist identity is always visible to judges'}).setTimestamp()],components:[row]});
  }catch(err){
    return reply(interaction,{embeds:[new EmbedBuilder().setColor(0xf04a61).setTitle('NO LINKED ACCOUNT')
      .setDescription(err.status===404?'No website account is linked to this Discord user.':(err.data?.message||err.message))
      .addFields({name:'How to link',value:linkInstructions()})]});
  }
}

async function handleHelp(interaction){
  const open=await rounds();
  const roundLines=open.length?open.map(r=>`• **${r.name} — ${r.theme}** (${r.status}${r.deadline?`, deadline <t:${Math.floor(new Date(r.deadline).getTime()/1000)}:R>`:''})`).join('\n'):'No rounds are open right now.';
  return reply(interaction,{embeds:[new EmbedBuilder()
    .setColor(0xa77aff).setTitle('THE ZONE · SONG WARS — FIELD GUIDE')
    .setDescription('Head-to-head music competition. Real entries, verified judges, recorded results. Music review requests are a separate lane and never affect competition scores.')
    .addFields(
      {name:'Commands',value:'`/link code:XXXX` — connect Discord to your website account\n`/submit` — enter the open round\n`/review` — request community feedback\n`/profile` — show your linked artist profile\n`/help-songwars` — this guide'},
      {name:'How a round runs',value:'1. Submit one original track\n2. A moderator approves the entry\n3. Approved entries are paired head-to-head\n4. Verified judges score five categories out of 10\n5. The highest combined total wins'},
      {name:'Active rounds',value:roundLines},
      {name:'Judging',value:'Lyrics & creativity · Flow & delivery · Production & mixing · Originality · Overall impact. Maximum 50 points per entry per judge. Judges see artist names and entries — judging is never anonymous.'},
      {name:'House rules',value:'Only submit music you own or are authorized to share. One account and one entry per artist per round. Respect deadlines. Critique the record, not the person. Never share private pending entries or judge audio.'},
      {name:'Website',value:WEBSITE}
    )
    .setFooter({text:'Questions? Ask a moderator in the staff channels'}).setTimestamp()]});
}

async function handleSetup(interaction){
  if(!interaction.guild)return reply(interaction,{content:'Run this command inside your Discord server.'});
  if(!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)){
    return reply(interaction,{embeds:[new EmbedBuilder().setColor(0xf04a61)
      .setTitle('ADMINISTRATOR ONLY')
      .setDescription('Only a Discord administrator can create the Song Wars structure.')]});
  }
  await interaction.deferReply({ephemeral:true});
  try{
    const result=await ensureStructure(interaction.guild);
    const channelList=Object.entries(result.channels).map(([key,id])=>`<#${id}>`).join(' · ');
    await interaction.editReply({embeds:[new EmbedBuilder()
      .setColor(0x74e3a4).setTitle('SONG WARS SETUP COMPLETE')
      .setDescription('Roles and channels are ready. The bot will now route submission, matchup, and result notifications automatically.')
      .addFields(
        {name:'Channels',value:channelList||'—'},
        {name:'Roles',value:'Song Wars Artist · Song Wars Judge · Song Wars Moderator · Song Wars Admin'},
        {name:'Next step',value:'Members run `/link` from their website profile. Roles sync automatically.'}
      ).setTimestamp()]});
  }catch(err){
    console.error('[setup] failed:',err);
    await interaction.editReply({embeds:[new EmbedBuilder().setColor(0xf04a61).setTitle('SETUP FAILED')
      .setDescription(`I could not create the structure. Check that I have **Manage Channels** and **Manage Roles**, and that my role is above the Song Wars roles.\n\n\`${err.message}\``)]});
  }
}

async function syncAllRoles(guild){
  if(!guild)return;
  try{
    const data=await botApi.members();
    let updated=0;
    for(const user of data.members||[]){
      if(!user.discordId)continue;
      const member=await guild.members.fetch(user.discordId).catch(()=>null);
      if(!member)continue;
      const changed=await syncMemberRoles(member,user);
      if(changed.added.length||changed.removed.length)updated++;
    }
    if(updated)console.log(`[roles] synced ${updated} linked member(s).`);
  }catch(err){
    console.warn('[roles] sync failed:',err.message);
  }
}

client.once('clientReady',async()=>{
  console.log(`Song Wars bot online as ${client.user.tag}`);
  client.user.setPresence({activities:[{name:'the Song Wars arena',type:ActivityType.Watching}],status:'online'});

  const guildId=process.env.GUILD_ID;
  const rest=new REST({version:'10'}).setToken(process.env.DISCORD_TOKEN);
  try{
    const body=commands.map(c=>c.toJSON());
    if(guildId&&!isPlaceholder(guildId)){
      await rest.put(Routes.applicationGuildCommands(process.env.DISCORD_CLIENT_ID,guildId),{body});
      console.log(`[commands] registered ${body.length} guild command(s).`);
    }else{
      await rest.put(Routes.applicationCommands(process.env.DISCORD_CLIENT_ID),{body});
      console.log(`[commands] registered ${body.length} global command(s).`);
    }
  }catch(err){
    console.error('[commands] registration failed:',err.message);
  }

  let guild=null;
  if(guildId&&!isPlaceholder(guildId))guild=await client.guilds.fetch(guildId).catch(()=>null);
  if(!guild)guild=client.guilds.cache.first()||null;

  if(guild&&autoSetup){
    try{
      await ensureStructure(guild);
      console.log('[setup] Song Wars roles and channels are ready.');
    }catch(err){
      console.warn('[setup] automatic setup failed:',err.message);
      console.warn('[setup] Invite the bot with Manage Channels/Manage Roles, or run /setup-songwars as an administrator.');
    }
  }
  if(guild)setTimeout(()=>syncAllRoles(guild),20000);

  startNotifier(client);
});

const roleTimer=setInterval(async()=>{
  const guildId=process.env.GUILD_ID;
  const guild=guildId?client.guilds.cache.get(guildId):client.guilds.cache.first();
  if(guild)await syncAllRoles(guild);
},10*60*1000);
roleTimer.unref?.();

client.on('interactionCreate',async interaction=>{
  try{
    if(interaction.isAutocomplete()){
      if(interaction.commandName!=='submit')return interaction.respond([]);
      const focused=interaction.options.getFocused(true);
      if(focused.name!=='round')return interaction.respond([]);
      const needle=String(focused.value||'').toLowerCase();
      const list=(await rounds())
        .filter(r=>r.status==='open'||r.status==='upcoming')
        .filter(r=>!needle||r.name.toLowerCase().includes(needle)||r.theme.toLowerCase().includes(needle))
        .slice(0,25)
        .map(r=>({name:`${r.name} — ${r.theme} (${r.status})`.slice(0,100),value:r.name}));
      return interaction.respond(list);
    }
    if(!interaction.isChatInputCommand())return;
    switch(interaction.commandName){
      case 'link':return handleLink(interaction);
      case 'submit':return handleSubmit(interaction);
      case 'review':return handleReview(interaction);
      case 'profile':return handleProfile(interaction);
      case 'help-songwars':return handleHelp(interaction);
      case 'setup-songwars':return handleSetup(interaction);
      default:return reply(interaction,{content:'Unknown command.'});
    }
  }catch(err){
    console.error(`[bot] ${interaction.commandName||interaction.type} failed:`,err);
    if(!interaction.replied&&!interaction.deferred)reply(interaction,{content:'Something went wrong. Please try again or contact a moderator.'});
  }
});

process.on('unhandledRejection',err=>console.error('[bot] unhandled rejection:',err));
process.on('SIGINT',()=>{client.destroy();process.exit(0);});
process.on('SIGTERM',()=>{client.destroy();process.exit(0);});

client.login(process.env.DISCORD_TOKEN).catch(err=>{
  console.error('Discord login failed:',err.message);
  console.error('Check DISCORD_TOKEN in discord/.env and that the bot is invited with the bot + applications.commands scopes.');
  process.exit(1);
});
