'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { run, USER_AGENT } = require('../PublishToBrewPage/brewpage');

const ROOT = path.join(__dirname, '..');
const OK_BODY = {
  link: 'https://brewpage.app/abc123',
  manageUrl: 'https://brewpage.app/manage/k3y;x]',
  ownerToken: 'tok-1',
  visibilityNotice: 'Private: unlisted.',
  notices: [{ code: 'format-detected', message: 'Saved as html.' }],
};

async function withServer(status, headers, body, fn) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, ua: req.headers['user-agent'], type: req.headers['content-type'], body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`, seen);
  } finally {
    server.close();
  }
}

const exact = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

function workDir(name, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-ado-'));
  fs.writeFileSync(path.join(dir, name), content);
  return dir;
}

const successSuffix = [
  '##vso[task.setsecret]https://brewpage.app/manage/k3y;x]\n',
  '##vso[task.setsecret]tok-1\n',
  '##vso[task.setvariable variable=link;isOutput=true;issecret=false]https://brewpage.app/abc123\n',
  '##vso[task.setvariable variable=manageUrl;isOutput=true;issecret=true]https://brewpage.app/manage/k3y;x]\n',
  'Published: https://brewpage.app/abc123\n',
  'Private: unlisted.\n',
  'Notice format-detected: Saved as html.\n',
  'manageUrl is a secret output variable: anyone who has it can edit or delete the publication.\n',
  '##vso[task.complete result=Succeeded;]Published to BrewPage\n',
];

const cases = [
  {
    name: 'html page, public, ttl 7 -> JSON POST /api/html?ns=public&ttl=7',
    file: ['report.html', '<h1>Hi 100%</h1>'],
    inputs: { INPUT_PATH: 'report.html', INPUT_VISIBILITY: 'public', INPUT_TTL: '7' },
    route: '/api/html?ns=public&ttl=7',
    type: /^application\/json$/,
    body: exact(JSON.stringify({ content: '<h1>Hi 100%</h1>', format: 'html', filename: 'report.html' })),
  },
  {
    name: 'markdown by extension, private default -> JSON POST /api/html',
    file: ['notes.md', '# Notes'],
    inputs: { INPUT_PATH: 'notes.md' },
    route: '/api/html',
    type: /^application\/json$/,
    body: exact(JSON.stringify({ content: '# Notes', format: 'markdown', filename: 'notes.md' })),
  },
  {
    name: 'other extension -> multipart POST /api/files',
    file: ['data.csv', 'a,b\n1,2\n'],
    inputs: { INPUT_PATH: 'data.csv', INPUT_FORMAT: 'auto' },
    route: '/api/files',
    type: /^multipart\/form-data; boundary=.+$/,
    body: /^--\S+\r\nContent-Disposition: form-data; name="file"; filename="data\.csv"\r\nContent-Type: application\/octet-stream\r\n\r\na,b\n1,2\n\r\n--\S+--\r\n$/,
  },
];

for (const c of cases) {
  test(`GIVEN ${c.name} WHEN run THEN request and outputs match`, async () => {
    const dir = workDir(...c.file);
    await withServer(201, {}, OK_BODY, async (base, seen) => {
      const out = [];
      const result = await run({ env: { SYSTEM_DEFAULTWORKINGDIRECTORY: dir, ...c.inputs }, baseUrl: base, write: (s) => out.push(s) });
      assert.deepEqual(result, OK_BODY, 'run returns the server answer');
      assert.equal(seen.length, 1, 'exactly one request');
      const req = seen[0];
      assert.match(req.type, c.type, 'content type');
      assert.deepEqual({ method: req.method, url: req.url, ua: req.ua }, { method: 'POST', url: c.route, ua: USER_AGENT }, 'request shape');
      assert.match(req.body, c.body, 'request body');
      const filePath = path.join(dir, c.file[0]);
      assert.deepEqual(out, [`Publishing ${filePath} to ${base}${c.route}\n`, ...successSuffix], 'agent output');
    });
  });
}

const failures = [
  { name: 'HTTP 429 with Retry-After', status: 429, headers: { 'Retry-After': '60' }, body: { error: 'Too Many Requests', message: 'Rate limit', status: 429 }, inputs: { INPUT_PATH: 'a.html' }, requests: 1, message: 'BrewPage answered HTTP 429: Rate limit Retry after 60 s.' },
  { name: 'ttl out of range', status: 201, headers: {}, body: OK_BODY, inputs: { INPUT_PATH: 'a.html', INPUT_TTL: '120' }, requests: 0, message: 'Input "ttl" must be whole days 1..90; got "120".' },
  { name: 'unknown format', status: 201, headers: {}, body: OK_BODY, inputs: { INPUT_PATH: 'a.html', INPUT_FORMAT: 'pdf' }, requests: 0, message: 'Input "format" must be one of auto, html, markdown, file; got "pdf".' },
];

for (const f of failures) {
  test(`GIVEN ${f.name} WHEN run THEN task fails with an exact message`, async () => {
    const dir = workDir('a.html', '<p>x</p>');
    await withServer(f.status, f.headers, f.body, async (base, seen) => {
      const out = [];
      const result = await run({ env: { SYSTEM_DEFAULTWORKINGDIRECTORY: dir, ...f.inputs }, baseUrl: base, write: (s) => out.push(s) });
      assert.equal(result, null, 'run returns null on failure');
      assert.equal(seen.length, f.requests, 'request count');
      const tail = out.slice(-2);
      assert.deepEqual(tail, [`##vso[task.issue type=error;]${f.message}\n`, `##vso[task.complete result=Failed;]${f.message}\n`], 'failure commands');
    });
  });
}

test('GIVEN manifests WHEN versions compared THEN extension, task, package and User-Agent agree', () => {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
  const t = read('PublishToBrewPage/task.json').version;
  const versions = {
    extension: read('vss-extension.json').version,
    task: `${t.Major}.${t.Minor}.${t.Patch}`,
    pkg: read('package.json').version,
    ua: USER_AGENT.match(/^brewpage-azure-devops\/(\S+) \(\+https:\/\/brewpage\.app\)$/)[1],
  };
  const v = versions.extension;
  assert.deepEqual(versions, { extension: v, task: v, pkg: v, ua: v }, 'all versions equal');
});
