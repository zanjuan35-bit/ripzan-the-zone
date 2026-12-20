import './env.js';
import express from 'express';
import 'express-async-errors';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {db,seed,closeDb,isPostgres} from './db.js';
import {optionalAuth} from './security.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import submissionRoutes from './routes/submissions.js';
import reviewRoutes from './routes/reviews.js';
import judgingRoutes from './routes/judging.js';
import adminRoutes from './routes/admin.js';
import botRoutes from './routes/bot.js';

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT||4000);

if(!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32){
  console.error('FATAL: JWT_SECRET must be set to a random value of at least 32 characters. Copy server/.env.example to server/.env and edit it.');
  process.exit(1);
}

const app=express();
app.disable('x-powered-by');
if(process.env.TRUST_PROXY==='1')app.set('trust proxy',1);

const allowedOrigins=(process.env.CLIENT_ORIGIN||'http://localhost:5173,http://localhost:4000')
  .split(',').map(s=>s.trim()).filter(Boolean);

app.use(helmet({contentSecurityPolicy:false,crossOriginResourcePolicy:{policy:'cross-origin'}}));
app.use(cors({
  origin(origin,cb){
    if(!origin)return cb(null,true);
    if(allowedOrigins.includes(origin))return cb(null,true);
    return cb(new Error('Origin not allowed.'));
  },
  credentials:true,
  methods:['GET','POST','PATCH','DELETE','OPTIONS'],
  allowedHeaders:['Content-Type','Authorization','X-Bot-Token']
}));
app.use(express.json({limit:'100kb'}));
app.use(cookieParser());
app.use(optionalAuth);
app.use('/api',rateLimit({windowMs:15*60*1000,limit:600,standardHeaders:true,legacyHeaders:false}));

app.get('/api/health',async(req,res)=>{
  await db.prepare('SELECT 1 AS ok').get();
  res.json({ok:true,service:'the-zone-api',database:isPostgres?'postgres':'sqlite',time:new Date().toISOString()});
});

app.use('/api',authRoutes);
app.use('/api',publicRoutes);
app.use('/api',submissionRoutes);
app.use('/api',reviewRoutes);
app.use('/api',judgingRoutes);
app.use('/api',adminRoutes);
app.use('/api',botRoutes);
app.use('/api',(req,res)=>res.status(404).json({error:'API route not found.'}));

const clientDist=path.resolve(__dirname,'..','client','dist');
if(fs.existsSync(path.join(clientDist,'index.html'))){
  app.use(express.static(clientDist,{index:false,maxAge:'1h'}));
  app.get('*',(req,res,next)=>{
    if(req.path.startsWith('/api/'))return next();
    res.sendFile(path.join(clientDist,'index.html'));
  });
}else{
  app.get('/',(req,res)=>res.type('text/plain').send(
    'The Zone API is running. Start the website with "npm run dev --prefix client" or build it with "npm run build".'
  ));
}

app.use((err,req,res,next)=>{
  if(res.headersSent)return next(err);
  if(err?.type==='entity.too.large')return res.status(413).json({error:'Request body is too large.'});
  if(err?.code==='LIMIT_FILE_SIZE')return res.status(413).json({error:'That file is too large. Audio is limited to the MAX_UPLOAD_MB setting and pictures to 3 MB.'});
  if(err?.code==='LIMIT_UNEXPECTED_FILE')return res.status(400).json({error:'Unexpected file field.'});
  if(String(err?.message||'').includes('Origin not allowed'))return res.status(403).json({error:'Origin not allowed.'});
  const status=Number(err?.status);
  if(status>=400&&status<500)return res.status(status).json({error:err.message||'That request could not be completed.'});
  console.error(err);
  res.status(500).json({error:'Something went wrong. Please try again.'});
});

await seed();
const server=app.listen(port,()=>{
  console.log(`The Zone API listening on http://localhost:${port}`);
  console.log(`Database driver: ${isPostgres?'PostgreSQL (Neon)':'SQLite (local fallback)'}`);
  console.log(`Allowed website origin(s): ${allowedOrigins.join(', ')}`);
});

let shuttingDown=false;
async function shutdown(signal){
  if(shuttingDown)return;
  shuttingDown=true;
  console.log(`Received ${signal}; closing server.`);
  server.close(async()=>{
    try{await closeDb();}catch(err){console.error('Database shutdown error',err);}
    process.exit(0);
  });
  setTimeout(()=>process.exit(0),5000).unref();
}
process.on('SIGTERM',()=>shutdown('SIGTERM'));
process.on('SIGINT',()=>shutdown('SIGINT'));
