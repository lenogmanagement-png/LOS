import { ReplitConnectors } from '@replit/connectors-sdk';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chmod, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const statePath = path.join(root, '.local/state/google-drive-development-database.json');
const run = promisify(execFile);
// This command has no production mode and accepts no alternate connection string.
if (process.env.NODE_ENV === 'production' || ['1', 'true'].includes(process.env.REPLIT_DEPLOYMENT) || !process.env.CLERK_SECRET_KEY?.startsWith('sk_test_') || !process.env.REPLIT_DEV_DOMAIN?.endsWith('.replit.dev')) {
  throw new Error('This backup command is restricted to the development workspace.');
}
if (!process.env.DATABASE_URL) throw new Error('Development DATABASE_URL is missing.');
const state = JSON.parse(await readFile(statePath, 'utf8'));
const folderId = state.folder?.id;
if (!folderId) throw new Error('Development Drive folder has not been configured.');
const client = new ReplitConnectors();
async function driveJson(endpoint, options = { method: 'GET' }) {
  const response = await client.proxy('google-drive', endpoint, options);
  if (!response.ok) throw new Error(`Drive request failed (HTTP ${response.status}); response details suppressed.`);
  return response.json();
}
const folder = await driveJson(`/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed,permissions(type,role),capabilities(canAddChildren)`);
if (folder.trashed || folder.mimeType !== 'application/vnd.google-apps.folder' || !folder.capabilities?.canAddChildren) throw new Error('The configured Drive folder is not writable.');
if (!folder.permissions?.length || folder.permissions.some(permission => permission.type !== 'user' || permission.role !== 'owner')) throw new Error('The database folder must remain private to its Drive owner.');
const binding = new URL(process.env.DATABASE_URL);
if (!['postgres:', 'postgresql:'].includes(binding.protocol)) throw new Error('Expected the development PostgreSQL binding.');
const childEnv = {
  ...process.env,
  PGHOST: binding.hostname,
  PGPORT: binding.port || '5432',
  PGDATABASE: decodeURIComponent(binding.pathname.slice(1)),
  PGUSER: decodeURIComponent(binding.username),
  PGPASSWORD: decodeURIComponent(binding.password),
  PGSSLMODE: binding.searchParams.get('sslmode') || 'prefer',
  PGOPTIONS: '-c default_transaction_read_only=on',
};
async function postgres(command, args) {
  try { return await run(command, args, { env: childEnv, timeout: 180_000, maxBuffer: 8 * 1024 * 1024 }); }
  catch { throw new Error(`${command} failed; database connection details and output suppressed.`); }
}
async function upload(name, content, mimeType, description) {
  const metadata = { name, parents: [folderId], mimeType, description, appProperties: { environment: 'development', purpose: 'lenog-development-database-snapshot' } };
  const fields = 'id,name,size,md5Checksum,webViewLink';
  let file;
  if (content.length <= 5 * 1024 * 1024) {
    const boundary = `lenog_${randomUUID().replaceAll('-', '')}`;
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
      content,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    file = await driveJson(`/upload/drive/v3/files?uploadType=multipart&fields=${fields}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  } else {
    const start = await client.proxy('google-drive', `/upload/drive/v3/files?uploadType=resumable&fields=${fields}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': mimeType, 'X-Upload-Content-Length': String(content.length) }, body: metadata });
    if (!start.ok || !start.headers.get('location')) throw new Error(`Drive upload initialization failed (HTTP ${start.status}).`);
    const location = new URL(start.headers.get('location'));
    if (location.hostname !== 'www.googleapis.com' || !location.pathname.startsWith('/upload/drive/v3/files')) throw new Error('Drive returned an unexpected upload endpoint.');
    file = await driveJson(location.pathname + location.search, { method: 'PUT', headers: { 'Content-Type': mimeType, 'Content-Length': String(content.length) }, body: content });
  }
  if (Number(file.size) !== content.length || file.md5Checksum !== createHash('md5').update(content).digest('hex')) throw new Error('Uploaded Drive file size or checksum does not match.');
  return file;
}
const directory = await mkdtemp(path.join(tmpdir(), 'lenog-dev-drive-'));
try {
  const createdAt = new Date().toISOString();
  const name = `lenog-development-${createdAt.replaceAll(':', '-')}.dump`;
  const dumpPath = path.join(directory, name);
  await postgres('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--lock-wait-timeout=10s', '--file', dumpPath]);
  await chmod(dumpPath, 0o600);
  const archive = await readFile(dumpPath);
  const { stdout: contents } = await postgres('pg_restore', ['--list', dumpPath]);
  const tableDataEntries = contents.split('\n').filter(line => line.includes(' TABLE DATA ')).length;
  if (!tableDataEntries) throw new Error('The development archive contains no table data entries.');
  const sha256 = createHash('sha256').update(archive).digest('hex');
  const file = await upload(name, archive, 'application/octet-stream', 'Complete development PostgreSQL database snapshot. Stores database schema and data; does not replace the running PostgreSQL server. Production was not accessed.');
  // Read the uploaded bytes back, then validate the actual downloaded archive.
  const download = await client.proxy('google-drive', `/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, { method: 'GET' });
  if (!download.ok) throw new Error('Drive snapshot could not be downloaded for verification.');
  const downloaded = Buffer.from(await download.arrayBuffer());
  if (downloaded.length !== archive.length || createHash('sha256').update(downloaded).digest('hex') !== sha256) throw new Error('Downloaded Drive snapshot failed SHA-256 verification.');
  const downloadedPath = path.join(directory, 'verified-download.dump');
  await writeFile(downloadedPath, downloaded, { mode: 0o600 });
  await postgres('pg_restore', ['--list', downloadedPath]);
  const report = {
    environment: 'development', storageMode: 'snapshot', engine: 'PostgreSQL', createdAt,
    file, folder: state.folder, bytes: archive.length, sha256, tableDataEntries,
    verifiedDownload: true, archiveReadable: true, productionAccessed: false,
    runningDatabaseChanged: false, automaticSynchronization: false,
    restoreFormat: 'pg_restore custom archive; original ownership and privilege grants omitted for portability',
  };
  const manifest = await upload(name + '.manifest.json', Buffer.from(JSON.stringify(report, null, 2) + '\n'), 'application/json', 'Verification manifest for the matching development database snapshot. Contains no database connection credentials.');
  await mkdir(path.join(root, '.local/state'), { recursive: true });
  await writeFile(statePath, JSON.stringify({ ...state, backupUploaded: true, lastBackup: { ...report, manifest } }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ uploaded: file.name, folderUrl: state.folder.webViewLink, fileUrl: file.webViewLink, bytes: archive.length, tableDataEntries, verifiedDownload: true, archiveReadable: true, productionAccessed: false, automaticSynchronization: false }, null, 2));
} finally {
  await rm(directory, { recursive: true, force: true });
}
