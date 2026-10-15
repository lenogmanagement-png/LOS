// Source packaging only. Never deploys, connects to a database, or runs merge hooks.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:64*1024*1024});
assert.equal(git('status','--porcelain').toString().trim(),'','Commit all release files before packaging; no untracked implementation may be omitted');
const revision=git('rev-parse','HEAD').toString().trim();
const sourceFiles=git('ls-tree','-r','--name-only',revision).toString().trim().split('\n');
assert.ok(!sourceFiles.some(name=>/(^|\/)(\.local|\.claude-home|node_modules|\.env(?:\..*)?)(\/|$)/.test(name)),'Private/runtime files must never enter the source archive');
const required=[
 'artifacts/api-server/src/lib/account-recovery.ts','artifacts/api-server/src/routes/account-recovery.ts',
 'artifacts/api-server/src/middlewares/auth.ts','artifacts/api-server/src/routes/sign-in.ts',
 'artifacts/lenog/src/components/account-recovery.tsx','artifacts/lenog/src/pages/login.tsx',
 'lib/db/src/schema/sign-in-tickets.ts','lib/db/migrations/20261015_account_recovery.sql',
 'lib/api-client-react/src/generated/api.ts','lib/api-zod/src/generated/api.ts',
 'artifacts/api-server/scripts/test-account-recovery-clerk-live.ts',
 'artifacts/api-server/scripts/test-account-recovery-migration.mjs',
 'artifacts/api-server/scripts/check-account-recovery-build.mjs',
 'artifacts/api-server/scripts/account-recovery-production-readonly.mjs',
 'docs/account-recovery-release-readiness.md',
];
for(const file of required)assert.ok(sourceFiles.includes(file),`Missing tracked release file: ${file}`);
const recovery=(await readFile(new URL('../artifacts/api-server/src/lib/account-recovery.ts',import.meta.url),'utf8'));
for(const marker of ['sign_in_token_cannot_be_revoked_code','LOS_ACCOUNT_RECOVERY_INITIATION_ENABLED','LOS_ACCOUNT_RECOVERY_LEGACY_DRAINED_AT','65_000'])assert.ok(recovery.includes(marker));
const tar=git('archive','--format=tar','--prefix=lenog-los/',revision);
const archive=gzipSync(tar,{level:9});
const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
// A second independent archive proves identical source bytes for this revision.
assert.equal(sha(archive),sha(gzipSync(git('archive','--format=tar','--prefix=lenog-los/',revision),{level:9})));
const directory=new URL(`../.local/releases/account-recovery/${revision}/`,import.meta.url);
await mkdir(directory,{recursive:true});
const filename='lenog-los-account-recovery.tar.gz';
await writeFile(new URL(filename,directory),archive);
const migrations={};for(const file of ['lib/db/migrations/20261015_soft_delete_accounts.sql','lib/db/migrations/20261015_account_recovery.sql'])migrations[file]=sha(await readFile(new URL(`../${file}`,import.meta.url)));
const manifest={revision,sourceTree:git('rev-parse','HEAD^{tree}').toString().trim(),archive:filename,sha256:sha(archive),trackedFiles:sourceFiles.length,requiredFiles:required,nodeVersion:process.version,pnpmVersion:execFileSync('pnpm',['--version']).toString().trim(),lockfileSha256:sha(await readFile(new URL('../pnpm-lock.yaml',import.meta.url))),migrations,buildCommand:'pnpm install --frozen-lockfile && PORT=5000 BASE_PATH=/ pnpm run build',productionGate:{LOS_ACCOUNT_RECOVERY_INITIATION_ENABLED:'false',enableOnlyAfterVerifiedLegacyWorkerDrainSeconds:65},rollback:{sourceRevision:revision,LOS_ACCOUNT_RECOVERY_INITIATION_ENABLED:'false',keepCompletionAndAllAuthenticationGuards:true,restoreDatabase:false,oldPublishedCodeAllowed:false},productionSchemaVerified:false,productionBackupVerified:false,hostedRollbackVerified:false,deploymentAuthorized:false};
await writeFile(new URL('manifest.json',directory),JSON.stringify(manifest,null,2)+'\n');
await writeFile(new URL('SHA256SUMS',directory),`${manifest.sha256}  ${filename}\n`);
console.log(JSON.stringify({revision,archive:fileURLToPath(new URL(filename,directory)),sha256:manifest.sha256,trackedFiles:sourceFiles.length,reproducibleArchive:true,deployed:false},null,2));
