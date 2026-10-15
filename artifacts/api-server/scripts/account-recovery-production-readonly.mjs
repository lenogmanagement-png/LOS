// Production inspection only: never falls back to workspace/development bindings.
// Supply named secrets through the host's secure secret manager, not shell arguments.
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const databaseUrl=process.env.LOS_READONLY_DATABASE_URL;
const clerkKey=process.env.LOS_READONLY_CLERK_SECRET_KEY;
if(!databaseUrl||!clerkKey?.startsWith('sk_live_')){
 console.log('BLOCKED: explicit authorized production read-only database and live Clerk bindings are required. No connection attempted.');
 process.exit(2);
}
if(databaseUrl===process.env.DATABASE_URL||clerkKey===process.env.CLERK_SECRET_KEY&&process.env.CLERK_SECRET_KEY?.startsWith('sk_test_'))throw new Error('Workspace bindings cannot stand in for production');
const require=createRequire(new URL('../../../lib/db/package.json',import.meta.url));
const {Client}=require('pg');
const client=new Client({connectionString:databaseUrl,options:'-c default_transaction_read_only=on -c statement_timeout=15000 -c lock_timeout=2000 -c search_path=public',application_name:'los-recovery-readonly-assessment'});
const report={checkedAt:new Date().toISOString(),productionMutations:false,backupVerified:false,hostedRollbackVerified:false};
const email='redzuan@lenog.com.my';
async function provider(path){
 const res=await fetch(`https://api.clerk.com/v1/${path}`,{headers:{authorization:`Bearer ${clerkKey}`},signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw new Error(`Clerk read-only inspection unavailable (HTTP ${res.status})`);
 return res.json();
}
try{
 await client.connect();await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
 report.transactionReadOnly=(await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only==='on';
 if(!report.transactionReadOnly)throw new Error('Read-only transaction required');
 const binding=new URL(databaseUrl);
 report.databaseBindingFingerprint=createHash('sha256').update(`${binding.hostname}:${binding.port||5432}${binding.pathname}`).digest('hex');
 report.serverVersion=(await client.query('SHOW server_version')).rows[0].server_version;
 const columns=(await client.query("SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('accounts','oidc_codes','sign_in_tickets','login_sessions') ORDER BY table_name,ordinal_position")).rows;
 report.schema=columns;
 report.constraints=(await client.query("SELECT c.relname AS table_name,con.contype,pg_get_constraintdef(con.oid) AS definition FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('accounts','oidc_codes','sign_in_tickets') ORDER BY c.relname,con.contype")).rows;
 const has=name=>columns.some(c=>c.table_name==='accounts'&&c.column_name===name);
 // Allowlisted profile and restriction metadata only; no password/challenge hashes.
 const extras=['deleted_at','deleted_by','password_reset_required','auth_version','sessions_invalid_before'].filter(has);
 const profiles=(await client.query(`SELECT id,email,full_name,role,created_at${extras.map(c=>`,${c}`).join('')} FROM accounts WHERE lower(btrim(email))=$1 ORDER BY created_at`,[email])).rows;
 report.targetAccounts=profiles;
 report.emailCaseCollisions=(await client.query('SELECT count(*)::int AS groups FROM (SELECT lower(btrim(email)) FROM accounts GROUP BY lower(btrim(email)) HAVING count(*)>1) conflicts')).rows[0].groups;
 report.accountCounts=(await client.query(`SELECT count(*)::int AS total${has('deleted_at')?',count(*) FILTER(WHERE deleted_at IS NOT NULL)::int AS deleted':''}${has('password_reset_required')?',count(*) FILTER(WHERE password_reset_required)::int AS recovery_pending':''} FROM accounts`)).rows[0];
 report.targetReferences=[];
 for(const profile of profiles){
  const counts={accountId:profile.id};
  for(const [table,column] of [['system_access','account_id'],['system_visits','account_id'],['login_sessions','account_id'],['audit_log','target_id']]){
   const exists=(await client.query('SELECT to_regclass($1) AS name',[`public.${table}`])).rows[0].name;
   if(exists)counts[table]=(await client.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column}=$1`,[profile.id])).rows[0].n;
  }
  report.targetReferences.push(counts);
 }
 await client.query('ROLLBACK');
 const response=await provider(`users?email_address=${encodeURIComponent(email)}&limit=100`);
 const users=Array.isArray(response)?response:response.data;
 if(!Array.isArray(users))throw new Error('Unexpected Clerk user-list response');
 report.providerEmailMatches=users.map(u=>({id:u.id,emails:u.email_addresses.map(e=>({email:e.email_address,verification:e.verification?.status})),banned:u.banned,locked:u.locked}));
 report.identityMappings=[];
 for(const profile of profiles){
  // Read original ID independently. Never choose a replacement identity by email.
  let user;try{user=await provider(`users/${encodeURIComponent(profile.id)}`);}catch{report.identityMappings.push({accountId:profile.id,status:'unavailable_operator_review_required'});continue;}
  report.identityMappings.push({accountId:profile.id,idMatches:user.id===profile.id,emailMatches:user.email_addresses.some(e=>e.email_address.toLowerCase()===profile.email.toLowerCase()),banned:user.banned,locked:user.locked});
 }
 report.reactivationAssessment=profiles.length===1&&profiles[0].deleted_at&&report.providerEmailMatches.length===1&&report.providerEmailMatches[0].id===profiles[0].id&&report.identityMappings[0]?.emailMatches&&!report.identityMappings[0]?.banned&&!report.identityMappings[0]?.locked
  ?'Original identity appears eligible for separately approved Superadmin reactivation; migration, backup and deployment gates still apply.'
  :'NO-GO for automatic reactivation. Review missing, active, duplicate, mismatched or blocked identity without creating or relinking accounts.';
 const directory=fileURLToPath(new URL('../../../.local/readiness/',import.meta.url));await mkdir(directory,{recursive:true});
 await writeFile(`${directory}/production-readonly.json`,JSON.stringify(report,null,2)+'\n',{mode:0o600});
 console.log('Read-only inspection complete. Private report saved to .local/readiness/production-readonly.json. No production data changed.');
}catch(error){console.log(error?.message?.startsWith('Clerk read-only')?error.message:'Read-only inspection failed; connection and provider details suppressed.');process.exitCode=1;}
finally{await client.end();}
