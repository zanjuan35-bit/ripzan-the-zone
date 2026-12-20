import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const configFile=path.join(__dirname,'config.json');

const ENV_CHANNELS={
  announcements:'ANNOUNCEMENTS_CHANNEL_ID',
  submissions:'SUBMISSIONS_CHANNEL_ID',
  reviews:'REVIEWS_CHANNEL_ID',
  matchups:'MATCHUPS_CHANNEL_ID',
  results:'RESULTS_CHANNEL_ID',
  staff:'STAFF_CHANNEL_ID',
  judgeDesk:'JUDGE_DESK_CHANNEL_ID'
};

let cache=null;

export function loadConfig(){
  if(cache)return cache;
  try{cache=JSON.parse(fs.readFileSync(configFile,'utf8'));}
  catch{cache={guildId:null,channels:{},roles:{}};}
  cache.channels=cache.channels||{};
  cache.roles=cache.roles||{};
  return cache;
}

export function saveConfig(patch){
  const next={...loadConfig(),...patch,channels:{...loadConfig().channels,...(patch.channels||{})},roles:{...loadConfig().roles,...(patch.roles||{})}};
  fs.writeFileSync(configFile,JSON.stringify(next,null,2));
  cache=next;
  return next;
}

export function channelId(key){
  const envName=ENV_CHANNELS[key];
  const envValue=envName?process.env[envName]:'';
  return envValue||loadConfig().channels[key]||null;
}

export function roleId(key){
  const envName={admin:'ADMIN_ROLE_ID',moderator:'MODERATOR_ROLE_ID',judge:'JUDGE_ROLE_ID',artist:'ARTIST_ROLE_ID',listener:'LISTENER_ROLE_ID'}[key];
  const envValue=envName?process.env[envName]:'';
  return envValue||loadConfig().roles[key]||null;
}

export function getChannelMap(){
  const c=loadConfig().channels;
  return {
    announcements:channelId('announcements'),
    submissions:channelId('submissions'),
    reviews:channelId('reviews'),
    matchups:channelId('matchups'),
    results:channelId('results'),
    staff:channelId('staff'),
    judgeDesk:c.judgeDesk||null
  };
}
