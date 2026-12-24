// requests.mjs - wallpaper requests (issues made with the request form).
//
//   node tools/requests.mjs add 12 --livewall C:\path\livewall.exe
//       On the maintainer's PC: takes request 12, shows it, gets its file,
//       runs the gallery's checks, shows the picture, and commits it after
//       a yes. Then: git push, and tools\sign.ps1 once it is published.
//       For a wallpaper someone else made, once its maker has said yes:
//       --file <path> --author <maker> --license <license> [--name <name>]
//
//   node tools/requests.mjs answer
//       In GitHub Actions (requests.yml): answers a new request.
//
// Everything in a request was written by a stranger. It is only compared and
// shown: never run, and never put into a command.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'manndevani/livewall-gallery';
const SITE = 'https://manndevani.github.io/livewall-gallery/';
const LICENSES = ['MIT', 'CC0-1.0', 'CC-BY-4.0'];
const MB = 1024 * 1024;
const LIMIT = { png: 10 * MB, jpg: 10 * MB, gif: 15 * MB, mp4: 50 * MB }; // as in check.ps1

// ---- reading a request ---------------------------------------------------

// The form's answers, by the start of their headings. null: not our form.
export function readForm(body) {
  const fields = {
    link: 'Link to the wallpaper', name: 'Its name', yours: 'Did you make it?', file: 'Only if you made it - the file',
    license: 'Only if you made it - how', more: 'Anything else?',
  };
  const parts = String(body || '').replace(/\r\n/g, '\n').split(/^### /m).slice(1);
  const form = {};
  for (const [key, heading] of Object.entries(fields)) {
    const part = parts.find((p) => p.startsWith(heading));
    const text = part ? part.slice(part.indexOf('\n') + 1).trim() : '';
    form[key] = part && part.includes('\n') && text !== '_No response_' && text !== 'None' ? text : '';
  }
  if (!parts.some((p) => p.startsWith(fields.link)) || !form.yours) return null;
  form.yours = form.yours.startsWith('Yes');
  form.license = LICENSES.find((l) => form.license.startsWith(l)) || '';
  return form;
}

// What a link is about, so two links to the same wallpaper compare equal:
// a Workshop number, a wallpaper of this gallery, or the address itself.
export function linkKey(link) {
  const text = String(link || '').trim();
  if (/^\d{6,12}$/.test(text)) return 'steam:' + text;
  let u;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text); } catch { return ''; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (!host.includes('.')) return '';
  if (host === 'steamcommunity.com' && /^\/(sharedfiles|workshop)\/filedetails\/?$/i.test(u.pathname)) {
    const id = u.searchParams.get('id') || '';
    return /^\d{6,12}$/.test(id) ? 'steam:' + id : '';
  }
  const own = /^#w\/([a-z0-9-]{3,40})$/.exec(u.hash);
  if (u.href.toLowerCase().startsWith(SITE) && own) return 'gallery:' + own[1];
  if (u.pathname.length < 2 && !u.search) return ''; // only a site, not a wallpaper on it
  u.searchParams.sort();
  return host + u.pathname.replace(/\/+$/, '') + (u.search || '');
}

const plainName = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function readGallery(root = ROOT) {
  const dir = path.join(root, 'wallpapers');
  return fs.readdirSync(dir).flatMap((id) => {
    try {
      const info = JSON.parse(fs.readFileSync(path.join(dir, id, 'info.json'), 'utf8'));
      return [{ id, name: String(info.name), author: String(info.author), key: linkKey(info.source) }];
    } catch { return []; }
  });
}

// A stranger's text inside our answer: no links, no @names, no formatting.
export function quote(text) {
  return String(text).replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[\\`*_{}[\]()#+!|<>~&:]/g, '\\$&').replace(/@/g, '@\u200b');
}

// ---- the answer ------------------------------------------------------------

// others: the open requests, [{number, key}]. steam: {title} from Steam, or null.
export function decide({ form, number, gallery, others, steam }) {
  const key = linkKey(form.link);
  const where = (w) => `**[${quote(w.name)}](${SITE}#w/${w.id})** by ${quote(w.author)}`;
  const inside = 'In livewall, open **Settings**, choose **Community** and click it.';
  const have = key && gallery.find((w) => w.key === key || 'gallery:' + w.id === key);
  if (have) return { close: 'completed', labels: ['in the gallery'], say: `Good news: it's already in the gallery, as ${where(have)}. ${inside}` };

  const twin = key && others.filter((o) => o.number < number && o.key === key).sort((a, b) => a.number - b.number)[0];
  if (twin) {
    return { close: 'not_planned', labels: ['asked before'],
      say: `Someone asked for this one before you, in #${twin.number}. Follow that page to hear when there's news; a 👍 there shows you want it too.` };
  }

  const names = [form.name, steam && steam.title].map(plainName).filter((n) => n.length > 2);
  const alike = gallery.filter((w) => names.includes(plainName(w.name)));
  const maybe = alike.length ? `\n\nThe gallery has one with the same name: ${where(alike[0])}. If that's the one, you can use it right away.` : '';
  const found = steam && steam.title ? `Found on Steam: **${quote(steam.title)}**.\n\n` : '';

  if (form.yours) {
    const missing = [!attachments(form.file).length && 'the file (drop it into a comment here, or see [how to share a shader](https://github.com/' + REPO + '/blob/main/SHARING.md))',
                     !form.license && 'how others may use it: CC-BY-4.0, CC0-1.0 or MIT'].filter(Boolean);
    return { labels: ['from its maker'],
      say: 'Thank you for sharing your own work! ' + (missing.length ? `Still needed: ${missing.join(', and ')}.` :
        'A person looks at it next, and it is checked and scanned for viruses. This page tells you when it\'s in.') + maybe };
  }
  return { labels: ['needs its maker\'s yes'],
    say: `${found}Thanks, this one isn't in the gallery yet.\n\n` +
      'It belongs to the person who made it, so we need their yes before we can add it. **You can help:** ask them whether livewall may share it for free, ' +
      'and paste a link to their answer here. If their page already says it may be shared, a link to that is enough.\n\n' +
      'Wallpapers with characters, art or music from a game, film or show usually can\'t be added, because the person who made the wallpaper doesn\'t own those.' + maybe };
}

// ---- GitHub and Steam ------------------------------------------------------

async function github(method, route, body) {
  const token = process.env.GITHUB_TOKEN;
  const r = await fetch(`https://api.github.com/repos/${REPO}/${route}`, {
    method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'livewall-gallery', ...(token && { authorization: `Bearer ${token}` }) },
  });
  if (!r.ok) throw new Error(`GitHub: ${method} ${route}: ${r.status}`);
  return r.json();
}

// The name on Steam's public details page. Not needed for an answer, so any trouble is "don't know".
async function steamDetails(key) {
  if (!key.startsWith('steam:')) return null;
  try {
    const r = await fetch('https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/', {
      method: 'POST', signal: AbortSignal.timeout(10000), body: new URLSearchParams({ itemcount: '1', 'publishedfileids[0]': key.slice(6) }),
    });
    const d = (await r.json()).response.publishedfiledetails[0];
    return d.result === 1 && typeof d.title === 'string' ? { title: d.title } : null;
  } catch { return null; }
}

async function openRequests() {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const some = await github('GET', `issues?state=open&per_page=100&page=${page}`);
    for (const i of some) {
      const form = !i.pull_request && readForm(i.body);
      if (form) all.push({ number: i.number, key: linkKey(form.link) });
    }
    if (some.length < 100) break;
  }
  return all;
}

async function answer() {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const issue = event.issue, form = readForm(issue.body), gallery = readGallery();
  if (!form) return console.log('Not a wallpaper request.');
  const say = (text) => github('POST', `issues/${issue.number}/comments`, { body: text });
  if (event.action === 'closed') {
    // Added by "add" below: its info.json names the link asked for, or this very page.
    const added = gallery.find((w) => w.key && (w.key === linkKey(form.link) || w.key === linkKey(issue.html_url)));
    const told = (issue.labels || []).some((l) => l.name === 'in the gallery');
    if (issue.state_reason !== 'completed' || !added || told) return;
    await github('POST', `issues/${issue.number}/labels`, { labels: ['in the gallery'] });
    await say(`It's in! **[${quote(added.name)}](${SITE}#w/${added.id})** shows up in livewall's **Community** tab soon, usually the same day.`);
    return;
  }
  const key = linkKey(form.link);
  const a = decide({ form, number: issue.number, gallery, others: await openRequests(), steam: await steamDetails(key) });
  await github('POST', `issues/${issue.number}/labels`, { labels: a.labels });
  await say(a.say);
  if (a.close) await github('PATCH', `issues/${issue.number}`, { state: 'closed', state_reason: a.close });
}

// ---- adding one, on the maintainer's PC -------------------------------------

// Files dropped into the form. Only GitHub's own storage counts.
export function attachments(text) {
  return [...new Set(String(text || '').match(/https:\/\/github\.com\/user-attachments\/(?:assets|files)\/[A-Za-z0-9._\/-]+/g) || [])];
}

// By what the file holds, never by its name.
export function fileType(b) {
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))) return 'png';
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && /^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return 'gif';
  if (b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp') return 'mp4';
  return '';
}

export function folderName(name) {
  return String(name).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f']/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
}

async function download(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`The file couldn't be downloaded (${r.status}).`);
  const parts = [];
  let size = 0;
  for await (const chunk of r.body) {
    if ((size += chunk.length) > LIMIT.mp4) throw new Error('The file is larger than 50 MB.');
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

async function add(args) {
  const number = args[0], opt = {};
  for (let i = 1; i < args.length; i += 2) {
    if (!/^--(file|author|license|name|livewall)$/.test(args[i]) || !args[i + 1]) throw new Error(`Not understood: ${args[i]}`);
    opt[args[i].slice(2)] = args[i + 1];
  }
  if (!/^\d+$/.test(number || '') || !opt.livewall) throw new Error('Use: node tools/requests.mjs add <request number> --livewall <path to livewall.exe>');
  const issue = await github('GET', `issues/${number}`);
  const form = readForm(issue.body);
  if (!form) throw new Error(`#${number} wasn't made with the request form.`);
  const key = linkKey(form.link), gallery = readGallery();
  const have = gallery.find((w) => w.key && (w.key === key || w.key === linkKey(issue.html_url)));
  if (have) throw new Error(`It is already in the gallery: ${have.id}`);
  if (!form.yours && !(opt.file && opt.author && opt.license)) {
    throw new Error(`Someone else made this one. Once its maker has said yes, add --file, --author and --license to the command.`);
  }
  const info = {
    name: (opt.name || form.name).replace(/\s+/g, ' ').trim(), author: opt.author || issue.user.login, description: '', tags: [],
    license: opt.license || form.license, source: key ? (key.startsWith('steam:') ? `https://steamcommunity.com/sharedfiles/filedetails/?id=${key.slice(6)}` : new URL(/^https?:/i.test(form.link) ? form.link : 'https://' + form.link).href) : issue.html_url,
  };
  const url = attachments(form.file)[0];
  if (!opt.file && !url) throw new Error('The request has no file. If it is in a comment, save it and pass it with --file.');
  if (!info.license) throw new Error('The request names no license. Ask for one, then pass it with --license.');
  const id = folderName(info.name), dir = path.join(ROOT, 'wallpapers', id);
  if (id.length < 3) throw new Error('That name makes no folder name in English letters: pass one with --name.');
  if (fs.existsSync(dir)) throw new Error(`The gallery already has a folder named ${id}: pass another name with --name.`);

  const clean = (s) => String(s).replace(/[\x00-\x1f\x7f-\x9f]/g, ' '); // nothing that could steer the terminal
  console.log(`\n#${number} from ${clean(issue.user.login)}: ${clean(info.name)}\n  link:    ${clean(form.link) || '(none)'}\n  maker:   ${clean(info.author)}${form.yours ? ' (says it is all their own work)' : ''}`);
  console.log(`  license: ${clean(info.license)}\n  note:    ${clean(form.more) || '(none)'}\n  file:    ${opt.file || url}\n`);
  const data = opt.file ? fs.readFileSync(opt.file) : await download(url);
  const type = fileType(data);
  if (!type) throw new Error('The file is not a PNG, JPG, GIF or MP4.');
  if (data.length > LIMIT[type]) throw new Error(`The file is ${(data.length / MB).toFixed(1)} MB; the limit for ${type} is ${LIMIT[type] / MB} MB.`);

  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  let kept = false;
  try {
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, `wallpaper.${type}`), data);
    fs.writeFileSync(path.join(dir, 'info.json'), JSON.stringify(info, null, 2) + '\n');
    const out = path.join(ROOT, 'out');
    const check = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'tools', 'check.ps1'),
      '-Livewall', path.resolve(opt.livewall), '-Ids', id, '-Out', out], { stdio: ['ignore', 'inherit', 'inherit'] });
    if (check.status !== 0) throw new Error('It did not pass the checks, so it was not added.');
    console.log(`\nLook at it first:\n  ${path.join(out, id + '.png')}\n  ${path.join(dir, `wallpaper.${type}`)}`);
    const yes = await ask.question('Is it fine for everyone, and really the maker\'s own to share? Add it? (y/n) ');
    if (yes.trim().toLowerCase() !== 'y') return console.log('Not added.');
    const git = (...a) => { if (spawnSync('git', a, { cwd: ROOT, stdio: 'inherit' }).status !== 0) throw new Error(`git ${a[0]} failed.`); };
    git('add', '--', `wallpapers/${id}`);
    git('commit', '-q', '-m', `Add ${id} (closes #${number})`, '--', `wallpapers/${id}`);
    kept = true;
    console.log(`\nAdded as ${id}. To put it online:\n  1. git push\n  2. about 10 minutes later: powershell tools\\sign.ps1\n  3. commit signed.txt and git push`);
  } finally {
    ask.close();
    if (!kept) fs.rmSync(dir, { recursive: true, force: true }); // the folder made above
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, ...args] = process.argv.slice(2);
  const run = what === 'answer' ? answer() : what === 'add' ? add(args) : Promise.reject(new Error('Use: node tools/requests.mjs add <number> ..., or answer'));
  run.catch((e) => { console.error(e.message); process.exitCode = 1; });
}
