#!/usr/bin/env node
// Builds the one-file page (crafty-rN.html) from the parts in this folder, and the folder of files an upload to the
// website adds or changes (upload-rN/). Node only, no packages to install.
//   node src-r26/build.js           write ../crafty-rN.html and ../upload-rN/, where rN comes from VERSION in js/00-version.js
//   node src-r26/build.js --check   change nothing; exit 1 if either isn't exactly a fresh build
//   node src-r26/build.js --force   also replace a build that's already listed on the site (see README.md)
// page.html is the outline. A line that is exactly "@include <file>" is replaced by that file's text;
// "@include js/*.js" takes every .js file in js/, in name order, so a new part only needs a numbered file name.
// web/ holds the page's companions on the website. They are copied as they are, except sw.js, which gets the build
// number and the page's SHA-256 filled in, so every new page also means a new sw.js (that is what tells installed
// apps there's an update).
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const SRC = __dirname, NAME = path.basename(SRC);
const INCLUDE = /^@include (\S+)\n/gm;

// The files a spec names, in the order they go into the page
function filesFor(src, spec) {
  const star = spec.indexOf('*');
  if (star < 0) {
    const f = path.join(src, spec);
    if (!fs.existsSync(f)) throw new Error(`page.html includes ${spec}, but there's no such file in ${NAME}/`);
    return [f];
  }
  const dir = path.join(src, path.dirname(spec)), pat = path.basename(spec);
  if (!/^\*\.[a-z]+$/.test(pat)) throw new Error(`Only "folder/*.ext" patterns are supported, not ${spec}`);
  const ext = pat.slice(1);
  const found = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.endsWith(ext)).sort() : [];
  if (!found.length) throw new Error(`page.html includes ${spec}, but that matches no files`);
  return found.map(n => path.join(dir, n));
}

// Every part file the outline pulls in, in page order
function parts(src = SRC) {
  const tpl = fs.readFileSync(path.join(src, 'page.html'), 'utf8');
  return [...tpl.matchAll(INCLUDE)].flatMap(m => filesFor(src, m[1]));
}

function readPart(f) {
  let text = fs.readFileSync(f, 'utf8');
  if (!text.endsWith('\n')) text += '\n'; // an editor that drops the last newline shouldn't glue two parts together
  // These would end the page's <script> or <style> early and break the page in a confusing way
  const closer = f.endsWith('.js') ? /<\/script/i : f.endsWith('.css') ? /<\/style/i : null;
  if (closer && closer.test(text)) throw new Error(`${path.basename(f)} contains "${closer.source.replace('\\', '')}", which would cut the page short`);
  return text;
}

function build(src = SRC) {
  const tpl = fs.readFileSync(path.join(src, 'page.html'), 'utf8');
  const html = tpl.replace(INCLUDE, (m, spec) => filesFor(src, spec).map(readPart).join(''));
  return finish(html.replace("@@FONT@@", () => fs.readFileSync(path.join(src, FONT)).toString("base64")));
}
// Some shared folders stamp every PNG they keep with an extra chunk. The picture is the same; only its bytes grow. So
// PNGs go out, and are compared, without any chunk a picture doesn't need (those have a lowercase first letter).
function bare(name, data) {
  if (!name.endsWith('.png') || data.length < 8 || data.readUInt32BE(0) !== 0x89504e47) return data;
  const keep = [data.subarray(0, 8)];
  for (let p = 8; p + 12 <= data.length;) { const end = p + 12 + data.readUInt32BE(p); if (!(data[p + 4] & 0x20)) keep.push(data.subarray(p, end)); p = end; }
  return Buffer.concat(keep);
}
const FONT = 'font/national-park-subset.woff2'; // goes inside the page as text, so nothing is loaded from anywhere
function finish(html) {
  if (html.includes('@@')) throw new Error('A placeholder (@@...@@) was left in the page');
  const left = html.match(/^@include .*$/m);
  if (left) throw new Error(`An include was left in the page: "${left[0]}" (it must be on a line of its own)`);
  versionOf(html); // fails early if VERSION is missing
  return html;
}

function versionOf(html) {
  const m = html.match(/^const VERSION = "([^"]+)";/m);
  if (!m) throw new Error('No line starting `const VERSION = "...";` was found');
  if (!/ r\d+$/.test(m[1])) throw new Error(`VERSION "${m[1]}" should end in a build number like " r10"`);
  return m[1];
}

const buildOf = version => version.split(' ').pop();
const outName = version => `crafty-${buildOf(version)}.html`;
const uploadName = version => `upload-${buildOf(version)}`;
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

// Everything an upload puts in the top folder of the website, as { file name: bytes }.
function siteFiles(src = SRC, html = build(src)) {
  const version = versionOf(html), n = buildOf(version), web = path.join(src, 'web'), page = Buffer.from(html);
  const out = { 'app.html': page, [outName(version)]: page }; // the app's fixed address, and this build kept under its own name
  for (const f of fs.readdirSync(web).sort()) {
    let data = fs.readFileSync(path.join(web, f));
    if (f === 'sw.js') {
      const text = data.toString('utf8');
      for (const mark of ['__BUILD__', '__HASH__']) if (text.split(mark).length !== 2) throw new Error(`web/sw.js should contain ${mark} exactly once`);
      data = Buffer.from(text.replace('__BUILD__', n).replace('__HASH__', sha256(page)));
    }
    out[f] = bare(f, data);
  }
  // Checks that stop a half-made upload: the helper saves only files that exist, the name card points at real icons,
  // and the build list offers both the app and this build.
  const sw = out['sw.js'] ? out['sw.js'].toString('utf8') : '';
  const shell = (sw.match(/const SHELL = \[([^\]]*)\]/) || [, ''])[1].replace(/\bPAGE\b/, '"app.html"').match(/"[^"]+"/g) || [];
  if (!shell.length) throw new Error('web/sw.js has no SHELL list');
  for (const q of shell) if (!out[q.slice(1, -1)]) throw new Error(`web/sw.js saves ${q}, but no such file is built`);
  const man = JSON.parse((out['manifest.webmanifest'] || Buffer.from('{}')).toString('utf8'));
  if (!out[man.start_url]) throw new Error('web/manifest.webmanifest: start_url is not a built file');
  for (const i of man.icons || []) if (!out[i.src]) throw new Error(`web/manifest.webmanifest names ${i.src}, but no such file is built`);
  const index = (out['index.html'] || Buffer.alloc(0)).toString('utf8');
  for (const h of ['app.html', outName(version)]) if (!index.includes(`href="${h}"`)) throw new Error(`web/index.html doesn't link to ${h}`);
  // An earlier build the list links to that never went up to the website (it isn't in ../site/, the copy of what's
  // live) goes up with this one, so no link on the list is dead.
  const root = path.join(src, '..'), live = path.join(root, 'site');
  if (fs.existsSync(live)) for (const m of index.matchAll(/href="(crafty-r\d+\.html)"/g)) {
    const f = m[1];
    if (out[f] || fs.existsSync(path.join(live, f))) continue;
    if (!fs.existsSync(path.join(root, f))) throw new Error(`web/index.html links to ${f}, which is neither on the site nor built`);
    out[f] = fs.readFileSync(path.join(root, f));
  }
  return out;
}

// Which line two texts first differ on, for a readable message
function firstDiff(a, b) {
  const x = a.split('\n'), y = b.split('\n');
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return { line: i + 1, built: x[i], file: y[i] };
  return null;
}

function main(argv) {
  const check = argv.includes('--check'), force = argv.includes('--force');
  const html = build(), version = versionOf(html), name = outName(version), up = uploadName(version);
  const root = path.join(SRC, '..'), out = path.join(root, name), upDir = path.join(root, up);
  const old = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
  const files = siteFiles(SRC, html);
  const stale = Object.keys(files).filter(f => { const p = path.join(upDir, f); return !fs.existsSync(p) || !bare(f, fs.readFileSync(p)).equals(files[f]); });
  const extra = fs.existsSync(upDir) ? fs.readdirSync(upDir).filter(f => !files[f]) : [];
  if (check) {
    if (old === null) { console.log(`${name} doesn't exist yet. Run node ${NAME}/build.js`); return 1; }
    if (old !== html) { console.log(`${name} doesn't match the source (first difference at line ${firstDiff(html, old).line}). Run node ${NAME}/build.js`); return 1; }
    if (stale.length || extra.length) { console.log(`${up}/ doesn't match the source (${[...stale, ...extra.map(f => f + ' (not built)')].join(', ')}). Run node ${NAME}/build.js`); return 1; }
    console.log(`${name} and ${up}/ (${Object.keys(files).length} files) match the source.`);
    return 0;
  }
  if (old === html && !stale.length && !extra.length) { console.log(`${name} and ${up}/ are already up to date.`); return 0; }
  // A build that's on the site has been handed to the user: never change it in place
  const index = path.join(root, 'site', 'index.html');
  if (old !== null && old !== html && !force && fs.existsSync(index) && fs.readFileSync(index, 'utf8').includes(`href="${name}"`)) {
    console.log(`${name} is already listed on the site, so it wasn't replaced. Bump VERSION in ${NAME}/js/00-version.js for a new build, or pass --force if it hasn't been uploaded yet.`);
    return 1;
  }
  if (old !== html) { fs.writeFileSync(out, html); console.log(`Wrote ${name} (${Buffer.byteLength(html)} bytes, ${version}).`); }
  fs.mkdirSync(upDir, { recursive: true });
  for (const f of stale) fs.writeFileSync(path.join(upDir, f), files[f]);
  if (stale.length) console.log(`Wrote ${up}/: ${stale.join(', ')}`);
  if (extra.length) console.log(`Note: ${up}/ also holds ${extra.join(', ')}, which the build doesn't make. Remove them by hand if they're left over.`);
  return 0;
}

module.exports = { bare, build, parts, versionOf, outName, uploadName, siteFiles, sha256, firstDiff };
if (require.main === module) {
  try { process.exit(main(process.argv.slice(2))); }
  catch (e) { console.error('Build failed: ' + e.message); process.exit(1); }
}
