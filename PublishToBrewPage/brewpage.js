'use strict';
// Publish one file to BrewPage over the documented REST API; no runtime dependencies.
const fs = require('fs');
const path = require('path');

const VERSION = require('./task.json').version;
const TASK_VERSION = `${VERSION.Major}.${VERSION.Minor}.${VERSION.Patch}`;
const USER_AGENT = `brewpage-azure-devops/${TASK_VERSION} (+https://brewpage.app)`;
const DEFAULT_BASE_URL = 'https://brewpage.app';
const PAGE_EXTENSIONS = { '.html': 'html', '.htm': 'html', '.md': 'markdown', '.markdown': 'markdown' };
const FORMATS = ['auto', 'html', 'markdown', 'file'];
const VISIBILITIES = ['private', 'public'];

function escapeMessage(value) {
  return String(value).replace(/%/g, '%AZP25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

// Agent passes input "name" as env INPUT_NAME (dots and spaces -> underscores).
function getInput(env, name) {
  const key = `INPUT_${name.replace(/[. ]/g, '_').toUpperCase()}`;
  return (env[key] || '').trim();
}

function readInputs(env) {
  const file = getInput(env, 'path');
  if (!file) throw new Error('Input "path" is required.');
  const format = (getInput(env, 'format') || 'auto').toLowerCase();
  if (!FORMATS.includes(format)) throw new Error(`Input "format" must be one of ${FORMATS.join(', ')}; got "${format}".`);
  const visibility = (getInput(env, 'visibility') || 'private').toLowerCase();
  if (!VISIBILITIES.includes(visibility)) {
    throw new Error(`Input "visibility" must be one of ${VISIBILITIES.join(', ')}; got "${visibility}".`);
  }
  const ttl = getInput(env, 'ttl');
  if (ttl && !/^[1-9][0-9]?$/.test(ttl)) throw new Error(`Input "ttl" must be whole days 1..90; got "${ttl}".`);
  if (ttl && Number(ttl) > 90) throw new Error(`Input "ttl" must be whole days 1..90; got "${ttl}".`);
  const base = env.SYSTEM_DEFAULTWORKINGDIRECTORY || process.cwd();
  return { file: path.resolve(base, file), format, visibility, ttl };
}

function resolveFormat(file, format) {
  if (format !== 'auto') return format;
  return PAGE_EXTENSIONS[path.extname(file).toLowerCase()] || 'file';
}

function buildRequest(inputs, baseUrl) {
  const stat = fs.statSync(inputs.file, { throwIfNoEntry: false });
  if (!stat || !stat.isFile()) throw new Error(`Input "path" must name an existing file: ${inputs.file}`);
  const format = resolveFormat(inputs.file, inputs.format);
  const query = new URLSearchParams();
  if (inputs.visibility === 'public') query.set('ns', 'public');
  if (inputs.ttl) query.set('ttl', inputs.ttl);
  const headers = { 'User-Agent': USER_AGENT, Accept: 'application/json' };
  const filename = path.basename(inputs.file);
  if (format === 'file') {
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(inputs.file)]), filename);
    return { url: endpoint(baseUrl, '/api/files', query), init: { method: 'POST', headers, body: form } };
  }
  const content = fs.readFileSync(inputs.file, 'utf8');
  headers['Content-Type'] = 'application/json';
  const body = JSON.stringify({ content, format, filename });
  return { url: endpoint(baseUrl, '/api/html', query), init: { method: 'POST', headers, body } };
}

function endpoint(baseUrl, route, query) {
  const qs = query.toString();
  return `${baseUrl.replace(/\/+$/, '')}${route}${qs ? `?${qs}` : ''}`;
}

async function describeFailure(response) {
  const text = await response.text();
  let detail = text.slice(0, 500);
  try {
    const json = JSON.parse(text);
    detail = [json.code, json.message || json.error].filter(Boolean).join(': ') || detail;
  } catch {
    // Non-JSON body: keep the raw excerpt.
  }
  const retry = response.headers.get('retry-after');
  const wait = response.status === 429 && retry ? ` Retry after ${retry} s.` : '';
  return `BrewPage answered HTTP ${response.status}: ${detail}${wait}`;
}

async function run({ env = process.env, baseUrl = DEFAULT_BASE_URL, write = (s) => process.stdout.write(s) } = {}) {
  const command = (name, props, value) => write(`##vso[${name}${props ? ` ${props}` : ''}]${value}\n`);
  try {
    const inputs = readInputs(env);
    const request = buildRequest(inputs, baseUrl);
    write(`Publishing ${inputs.file} to ${request.url}\n`);
    const response = await fetch(request.url, request.init);
    if (!response.ok) throw new Error(await describeFailure(response));
    const result = await response.json();
    if (!result.link || !result.manageUrl) throw new Error('BrewPage answer has no link or manageUrl.');
    command('task.setsecret', '', escapeMessage(result.manageUrl));
    if (result.ownerToken) command('task.setsecret', '', escapeMessage(result.ownerToken));
    command('task.setvariable', 'variable=link;isOutput=true;issecret=false', escapeMessage(result.link));
    command('task.setvariable', 'variable=manageUrl;isOutput=true;issecret=true', escapeMessage(result.manageUrl));
    write(`Published: ${result.link}\n`);
    if (result.visibilityNotice) write(`${result.visibilityNotice}\n`);
    for (const notice of result.notices || []) write(`Notice ${notice.code}: ${notice.message}\n`);
    write('manageUrl is a secret output variable: anyone who has it can edit or delete the publication.\n');
    command('task.complete', 'result=Succeeded;', 'Published to BrewPage');
    return result;
  } catch (error) {
    command('task.issue', 'type=error;', escapeMessage(error.message));
    command('task.complete', 'result=Failed;', escapeMessage(error.message));
    return null;
  }
}

module.exports = { run, readInputs, resolveFormat, escapeMessage, USER_AGENT, TASK_VERSION };
