'use strict';

// 迁移诊断基线：通过表示已复现差异，不表示已修复或已达到功能等价。
// WHALE_HOST_ROOT=<宿主源码目录> node tests/plugin-parity-audit-host.integration.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const HOST = process.env.WHALE_HOST_ROOT;
const MARKET = path.resolve(__dirname, '..');
const diagnostic = (name, fn, options = {}) => test(name, { skip: !HOST, ...options }, fn);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const message = text => ({ platform: 'web', chatType: 'private', chatId: 'audit-chat',
  senderId: 'audit-user', senderName: '测试用户', text, atMe: true, replyToBot: true,
  msgId: 'audit-message', chatTitle: '测试会话' });

function install(t, id, fixture) {
  const { UnifiedPluginRuntime } = require(path.join(HOST, 'src/services/unifiedPluginRuntime'));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-parity-audit-'));
  const dir = path.join(dataDir, 'plugins', id);
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const source = fixture || {
    manifest: fs.readFileSync(path.join(MARKET, 'plugins', id, 'plugin.json')),
    entry: fs.readFileSync(path.join(MARKET, 'plugins', id, 'plugin.js')),
  };
  const manifest = JSON.parse(source.manifest);
  fs.writeFileSync(path.join(dir, 'plugin.json'), source.manifest);
  fs.writeFileSync(path.join(dir, 'plugin.js'), source.entry);
  fs.writeFileSync(path.join(dir, 'grant.json'), JSON.stringify({
    enabled: true, epoch: randomUUID(), level: 4, fullAccess: true, nodeFullConfirmed: true,
    chatConfirmed: false, packageHash: sha256(Buffer.concat([source.manifest, source.entry])),
    manifestHash: sha256(source.manifest), entryHash: sha256(source.entry),
    approvedCalls: manifest.calls, approvedProviders: Object.keys(manifest.provides),
    approvedDataAccess: manifest.dataAccess || [], settings: {},
  }));
  const runtime = new UnifiedPluginRuntime({ dataDir, appVersion: '4.3.0', logger: null });
  t.after(() => runtime.stop());
  // 诊断目录只含合成输入；保留以便复核，避免诊断脚本执行递归删除。
  t.diagnostic('synthetic fixture: ' + dataDir);
  return { runtime, flow: runtime.read(id), dataDir };
}

function dispatcher(runtime) {
  const { UnifiedCapabilityDispatcher } = require(path.join(HOST, 'src/services/unifiedCapabilityDispatcher'));
  return new UnifiedCapabilityDispatcher({ plugins: runtime, logger: null });
}

function makeBot(t, capabilities) {
  const { Bot } = require(path.join(HOST, 'src/pipeline/bot'));
  const { Store } = require(path.join(HOST, 'src/memory/store'));
  const { DEFAULT_CONFIG } = require(path.join(HOST, 'src/infra/config'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-parity-bot-'));
  const config = structuredClone(DEFAULT_CONFIG);
  config.features.plugins = false;
  config.paths = { root: dir, dataDir: dir, configFile: path.join(dir, 'config.json') };
  fs.writeFileSync(config.paths.configFile, JSON.stringify(config));
  const store = new Store({ file: path.join(dir, 'store.json'), limits: config.memory });
  t.after(() => store.close());
  const llm = { isMock: false, model: 'audit-model', reload() {}, describe() { return {}; },
    complete: async () => '宿主正常回复', stream: async function* () { yield '宿主正常回复'; } };
  const bot = new Bot({ config, store, llm, logger: null, mockChunkDelayMs: 0 });
  bot.rng = () => 0;
  bot.capabilities = capabilities;
  return bot;
}

diagnostic('差异：锐评普通消息从旧版交回宿主变为新版空文本', async t => {
  const legacy = require('../plugins/ruiping/legacy/plugin.js');
  const current = require('../plugins/ruiping/plugin.js');
  for (const settings of [{}, { inChat: false }]) {
    const msg = message('你好呀');
    assert.deepEqual(await legacy.hooks['chat.generate']({ message: msg, settings }), {});
    assert.deepEqual(await current.providers['chat.generate@1']({ message: msg }, { settings }), { text: '' });
  }
  const { runtime, flow } = install(t, 'ruiping');
  assert.ok(flow);
  const cap = dispatcher(runtime);
  let builtinCalls = 0;
  cap.define('chat.generate@1', { builtin: async () => { builtinCalls++; return { text: '宿主正常回复' }; } });
  assert.deepEqual(await cap.invoke('chat.generate@1', { message: message('你好呀'), system: '', turns: [] }), { text: '' });
  assert.equal(builtinCalls, 0, 'replace 返回空文本也不调用 builtin');
  const bot = makeBot(t, { hasProviders: name => name === 'chat.generate@1',
    providers: name => name === 'chat.generate@1' ? [flow] : [],
    invoke: (...args) => cap.invoke(...args) });
  const result = await bot.handle(message('今天过得怎么样'));
  assert.equal(result.action, 'ignore');
  assert.equal(result.reason, 'plugin_empty');
});

diagnostic('差异：锐评未命中时也替换普通搜索，旧版则交回宿主', async t => {
  const legacy = require('../plugins/ruiping/legacy/plugin.js');
  assert.deepEqual(await legacy.hooks['chat.search']({ message: message('你好呀'), settings: {} }), {});
  const { runtime } = install(t, 'ruiping');
  const cap = dispatcher(runtime);
  let builtinCalls = 0;
  cap.define('chat.search@1', { builtin: async () => { builtinCalls++; return { text: '原搜索', status: 'ok', items: [] }; } });
  const result = await cap.invoke('chat.search@1', { message: message('你好呀') });
  assert.equal(result.text, '');
  assert.equal(builtinCalls, 0);
});

diagnostic('差异：两个生成 replace 同时启用会抛独占冲突', async t => {
  const { runtime, flow } = install(t, 'ruiping');
  const competing = { ...flow, id: 'audit-second-generator' };
  const cap = dispatcher({ installed: () => [flow, competing], invoke: () => assert.fail('冲突时不应启动 worker') });
  cap.define('chat.generate@1', { builtin: async () => ({ text: '原回复' }) });
  await assert.rejects(cap.invoke('chat.generate@1', { message: message('你好呀'), system: '', turns: [] }),
    { code: 'capability_owner_conflict' });
});

diagnostic('差异：搜索接受 freshness，但没有将其传给实际搜索器', async () => {
  const core = require(path.join(HOST, 'src/services/features/core'));
  const calls = [];
  const handlers = core.create({ config: { websearch: {}, paths: {} } }, { search: async input => {
    calls.push(input); return { text: '合成资料', status: 'ok', items: [], attempts: ['fixture'], dateFilter: 'fixture' };
  } });
  await handlers['search.query@1']({ query: '固定审计关键词', freshness: 'today' }, null, {});
  await handlers['search.query@1']({ query: '固定审计关键词', freshness: 'year' }, null, {});
  const normalize = value => ({ ...value, now: null });
  assert.deepEqual(normalize(calls[0]), normalize(calls[1]));
  assert.equal(Object.hasOwn(calls[0], 'freshness'), false);
});

diagnostic('差异：Bot 生成输入丢失协议已允许的消息身份字段', async t => {
  let observed;
  const bot = makeBot(t, {
    hasProviders: name => name === 'chat.generate@1',
    providers: name => name === 'chat.generate@1' ? [{ id: 'audit', dataAccess: [] }] : [],
    invoke: async (_name, input) => { observed = input.message; return { text: '合成回复' }; },
  });
  const result = await bot.handle(message('今天过得怎么样'));
  assert.equal(result.action, 'reply');
  for (const key of ['senderName', 'atMe', 'replyToBot', 'msgId', 'chatTitle']) {
    assert.equal(Object.hasOwn(observed, key), false, key);
  }
});

diagnostic('差异：Windows 成功调用结束会终止 detached 后台子进程', async t => {
  const manifest = Buffer.from(JSON.stringify({ format: 'whale-plugin/1', level: 4,
    id: 'audit-worker', name: '审计样例', description: '合成后台任务诊断', author: 'audit', version: '1.0.0', minAppVersion: '4.3.0',
    entry: 'plugin.js', runtime: 'node-full', calls: [],
    provides: { 'tool.run@1': { mode: 'tool', scope: 'manual' } } }));
  const entry = Buffer.from("const fs=require('node:fs'); const {spawn}=require('node:child_process');" +
    "exports.providers={'tool.run@1':async()=>{const child=spawn(process.execPath,['-e'," +
    "\"require('node:fs').writeFileSync('started','yes');setTimeout(()=>require('node:fs').writeFileSync('completed','yes'),1500)\"]," +
    "{detached:true,windowsHide:true,stdio:'ignore'});child.unref();" +
    "for(let i=0;i<200&&!fs.existsSync('started');i++)await new Promise(r=>setTimeout(r,10));" +
    "return {started:fs.existsSync('started')};}};");
  const { runtime, flow, dataDir } = install(t, 'audit-worker', { manifest, entry });
  assert.ok(flow);
  const result = await runtime.invoke(flow, 'tool.run@1', {}, {});
  assert.equal(result.started, true, '子进程确实启动后才结束调用');
  await delay(1900);
  assert.equal(fs.existsSync(path.join(dataDir, 'plugins/audit-worker/data/completed')), false,
    '成功返回后渲染子进程仍被 taskkill /T 终止');
}, { skip: !HOST || process.platform !== 'win32' });
