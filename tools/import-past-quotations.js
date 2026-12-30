#!/usr/bin/env node
// Reads a folder of quotation .docx files and writes past-quotations.js,
// which the maker loads for "Find past quotation". The documents are only read.
//
//   node tools/import-past-quotations.js "C:\path\to\quotations"
//
// The output holds client names and prices. It is listed in .gitignore: keep it there.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const COMPANY = /saif/i; // only documents that mention the company are imported
const MAX_AMOUNT = 5e6; // larger "amounts" are account or tax numbers
const OUT = path.join(__dirname, '..', 'past-quotations.js');

function unzip(buf, wanted) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a .docx file');
  const files = {};
  let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (wanted.test(name)) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      files[name] = (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
    }
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return files;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function toText(xml) {
  return xml
    .replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '')
    .replace(/<\/w:p>(?=<\/w:tc>)/g, '')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<\/w:tr>|<\/w:p>|<w:br[^>]*>/g, '\n')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ENTITIES[e]);
}

function amount(s) {
  const m = s.replace(/\([^)]*\)/g, ' ').match(/\d[\d,]*(\.\d+)?/);
  return m ? +m[0].replace(/,/g, '') : null;
}

// Returns a key of the T table in "Quotation Maker.html", or '' when unknown.
function kindOf(text) {
  const t = text.toLowerCase();
  if (/visa|file opening|labou?r file/.test(t)) {
    if (/file/.test(t) && /open/.test(t)) return 'fileopen';
    return /renew/.test(t) && !/new visa|new employ/.test(t) ? 'visarenew' : 'visa';
  }
  if (/permit/.test(t)) return 'permit';
  if (/cancel/.test(t)) return 'cancel';
  const renew = /renew/.test(t);
  const amend = /amend|adding|change/.test(t);
  if (renew && amend) return 'renewamend';
  if (renew) return 'renewal';
  if (amend) return 'amendment';
  if (/branch/.test(t)) return 'branch';
  return /new|open/.test(t) ? 'new' : '';
}

function readTable(lines, header) {
  const items = [];
  let total = null;
  let multi = false;
  for (const line of lines.slice(header + 1)) {
    if (!line.includes('|')) continue;
    if (/description|particulars/i.test(line)) { multi = true; break; }
    const cells = line.split('|').map((c) => c.trim());
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    if (!cells.length) continue;
    if (/total/i.test(line)) { total = amount(cells[cells.length - 1]) || null; continue; }
    if (total !== null) continue;
    const first = /^\d{0,2}\.?$/.test(cells[0]) ? 1 : 0;
    const desc = cells[first];
    if (!desc) continue;
    const raw = cells.length > first + 1 ? cells[cells.length - 1] : '';
    items.push([desc, raw && !/^\(.*\)$/.test(raw) ? amount(raw) : null]);
  }
  return { items, total, multi };
}

function parse(file, text, modified) {
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const header = lines.findIndex((l) => l.includes('|') && /description|particulars/i.test(l));
  if (header < 0) return null;
  const { items, total, multi } = readTable(lines, header);
  if (items.length < 2 || items.some((i) => i[1] > MAX_AMOUNT)) return null;

  const si = lines.findIndex((l) => /^\W*subject\b/i.test(l));
  const subject = si < 0 ? '' : lines[si].replace(/^\W*subject\W*/i, '').trim();

  let date = modified.toISOString().slice(0, 10);
  const d = text.slice(0, 600).match(/(\d{1,2})[-./](\d{1,2})[-./](20\d\d)/);
  if (d && +d[2] <= 12 && +d[1] <= 31) date = `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;

  let client = '';
  const to = lines.findIndex((l) => /^to\b/i.test(l));
  if (to >= 0) {
    client = lines.slice(to, si > to ? si : to + 4)
      .map((l) => l.replace(/^to\b\W*/i, '').replace(/date\W.*$/i, '').replace(/^m(\/|r\/m)?s\.?\s*/i, '').trim())
      .find((l) => /\p{L}{2}/u.test(l)) || '';
  }

  const boiler = /thanks for|thanking|inquiry|quotation|note|following|activit|fujairah munic|licen[sc]e|approx/i;
  const activities = si < 0 ? [] : lines.slice(si + 1, header).filter((l) => l.length <= 130 && !boiler.test(l));

  return {
    f: file, dt: date, c: client.slice(0, 120), s: subject.slice(0, 160),
    k: kindOf(subject.length > 14 ? subject : file), ac: activities.slice(0, 12),
    i: items, t: multi ? null : total, m: multi ? 1 : undefined,
  };
}

function* docxFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* docxFiles(full);
    else if (/\.docx$/i.test(e.name) && !e.name.startsWith('~$')) yield full;
  }
}

function main() {
  const root = process.argv[2];
  if (!root || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.error('Usage: node tools/import-past-quotations.js "<folder with .docx quotations>"');
    process.exit(1);
  }
  const found = [];
  let read = 0;
  let failed = 0;
  for (const file of docxFiles(root)) {
    read++;
    try {
      const parts = unzip(fs.readFileSync(file), /^word\/(document|header\d*|footer\d*)\.xml$/);
      const all = Object.values(parts).map(toText).join('\n');
      if (!COMPANY.test(all)) continue;
      const q = parse(path.basename(file, path.extname(file)), toText(parts['word/document.xml'] || ''), fs.statSync(file).mtime);
      if (q) found.push(q);
    } catch (err) {
      failed++;
      console.warn(`Skipped ${path.basename(file)}: ${err.message}`);
    }
  }
  if (!found.length) {
    console.error(`No quotations found in ${read} documents. ${path.basename(OUT)} was not changed.`);
    process.exit(1);
  }
  found.sort((a, b) => (a.dt < b.dt ? 1 : a.dt > b.dt ? -1 : 0));
  fs.writeFileSync(OUT, `window.PAST_QUOTATIONS=${JSON.stringify(found)};`);
  console.log(`${read} documents read, ${found.length} quotations imported, ${failed} unreadable.`);
}

main();
