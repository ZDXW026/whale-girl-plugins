'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const HOST_ROOT = process.env.WHALE_HOST_ROOT
  ? path.resolve(process.env.WHALE_HOST_ROOT)
  : path.resolve(__dirname, '../../../../whale-feat-4.3');
const HOST_WASM = path.join(HOST_ROOT, 'src/services/unifiedWasm.js');
const HOST_RUNTIME = path.join(HOST_ROOT, 'src/services/unifiedPluginRuntime.js');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin.json'), 'utf8'));

assert.ok(fs.existsSync(HOST_WASM), `找不到宿主 unifiedWasm.js：${HOST_WASM}`);
assert.ok(fs.existsSync(HOST_RUNTIME), `找不到宿主 unifiedPluginRuntime.js：${HOST_RUNTIME}`);

const { compileRestricted, executeRestricted } = require(HOST_WASM);
const { projectDataAccess, reconcileDataAccessOutput } = require(HOST_RUNTIME);

function message(text, over = {}) {
  return {
    platform: 'wechat',
    chatType: 'private',
    chatId: 'voice-tone-test',
    senderId: 'sender-1',
    senderName: '测试',
    text,
    atMe: true,
    replyToBot: false,
    msgId: 'm1',
    chatTitle: '',
    mentionedNames: [],
    ...over,
  };
}

function loadWasm() {
  const file = path.join(ROOT, MANIFEST.entry || 'plugin.wasm');
  assert.ok(fs.existsSync(file), `缺少入口 ${file}`);
  return compileRestricted(fs.readFileSync(file), MANIFEST.level);
}

function invoke(module, capability, input, settings = {}, state = {}) {
  return executeRestricted(module, MANIFEST.level, capability, input, settings, MANIFEST.compat, state);
}

test('manifest is the intended restricted Wasm contract', () => {
  assert.equal(MANIFEST.format, 'whale-plugin/1');
  assert.equal(MANIFEST.level, 3);
  assert.equal(MANIFEST.runtime, 'wasm-restricted');
  assert.equal(MANIFEST.entry, 'plugin.wasm');
  assert.deepEqual(MANIFEST.calls, []);
  assert.deepEqual(MANIFEST.dataAccess, ['model.prompt']);
  assert.deepEqual(MANIFEST.provides, {
    'chat.prompt@1': { mode: 'enhance', scope: 'all' },
    'chat.before_send@1': { mode: 'enhance', scope: 'all' },
  });
});

test('chat.prompt injects rules once and preserves the original on opt-out', () => {
  const wasm = loadWasm();
  const base = {
    system: '你是鲸鲸。',
    message: message('今天怎么样'),
  };

  const projected = projectDataAccess('chat.prompt@1', base, ['model.prompt']);
  const first = invoke(wasm, 'chat.prompt@1', projected, {
    enabled: true,
    injectTagRules: true,
  });
  assert.ok(first.system.startsWith('你是鲸鲸。\n\n【语音音效标签'));
  assert.match(first.system, /\[笑\]\[轻笑\]/);

  const second = invoke(wasm, 'chat.prompt@1', {
    system: first.system,
    message: base.message,
  }, {
    enabled: true,
    injectTagRules: true,
  });
  assert.equal(second.system, first.system);
  assert.equal(second.system.split('【语音音效标签').length - 1, 1);

  const disabled = invoke(wasm, 'chat.prompt@1', projected, {
    enabled: false,
    injectTagRules: true,
  });
  assert.equal(disabled.system, base.system);

  const noRules = invoke(wasm, 'chat.prompt@1', projected, {
    enabled: true,
    injectTagRules: false,
  });
  assert.equal(noRules.system, base.system);
});

test('chat.prompt without model.prompt cannot read or overwrite system', () => {
  const wasm = loadWasm();
  const input = {
    system: 'ORIGINAL_SYSTEM',
    message: message('今天怎么样'),
  };
  const projected = projectDataAccess('chat.prompt@1', input, []);
  assert.equal(Object.hasOwn(projected, 'system'), false);

  const output = invoke(wasm, 'chat.prompt@1', projected, {
    enabled: true,
    injectTagRules: true,
  });
  assert.equal(Object.hasOwn(output, 'system'), false);
  const reconciled = reconcileDataAccessOutput('chat.prompt@1', [], input, output);
  assert.equal(reconciled.system, 'ORIGINAL_SYSTEM');
});

test('chat.before_send tags explicit voice requests for all built-in presets', () => {
  const wasm = loadWasm();
  const cases = [
    ['irritable', '滚，别烦我。', '[喊叫] 滚，别烦我。'],
    ['adorkable', '哈哈哈哈，好好笑。', '[咯咯笑] 哈哈哈哈，好好笑。'],
    ['normal', '算了，行吧。', '[叹气] 算了，行吧。'],
    ['gentle', '悄悄跟你说。', '[耳语] 悄悄跟你说。'],
    ['cold', '好无聊，没意思。', '好 [打哈欠] 无聊，没意思。'],
  ];

  for (const [preset, draft, expected] of cases) {
    const output = invoke(wasm, 'chat.before_send@1', {
      message: message('请发一条语音给我'),
      text: draft,
    }, {
      enabled: true,
      preset,
      injectTagRules: true,
      voiceChanceOverride: 0,
    });
    assert.equal(output.text, expected, preset);
  }
});

test('chat.before_send leaves non-explicit, disabled, and already tagged drafts unchanged', () => {
  const wasm = loadWasm();
  const draft = '滚，别烦我。';

  const nonExplicit = invoke(wasm, 'chat.before_send@1', {
    message: message('今天怎么样'),
    text: draft,
  }, { enabled: true, preset: 'irritable' });
  assert.equal(nonExplicit.text, draft);

  const disabled = invoke(wasm, 'chat.before_send@1', {
    message: message('发语音给我'),
    text: draft,
  }, { enabled: false, preset: 'irritable' });
  assert.equal(disabled.text, draft);

  const tagged = '[叹气] 滚，别烦我。';
  const existing = invoke(wasm, 'chat.before_send@1', {
    message: message('发语音给我'),
    text: tagged,
  }, { enabled: true, preset: 'irritable' });
  assert.equal(existing.text, tagged);
});

test('chat.before_send keeps quotes, escapes, Chinese, and JSON-safe output', () => {
  const wasm = loadWasm();
  const requested = '请发语音说："我操"';
  const draft = '我操，他说："C:\\\\tmp\\\\a\\n中文。';
  const output = invoke(wasm, 'chat.before_send@1', {
    message: message(requested),
    text: draft,
  }, {
    enabled: true,
    preset: 'irritable',
  });

  assert.equal(output.text, `[喊叫] ${draft}`);
  assert.deepEqual(JSON.parse(JSON.stringify(output)), output);
});

test('chat.before_send treats text-only requests as not explicit', () => {
  const wasm = loadWasm();
  const draft = '滚，别烦我。';
  for (const request of ['不要发语音，文字回复', '别用语音，打字就行', '他说发语音给我']) {
    const output = invoke(wasm, 'chat.before_send@1', {
      message: message(request),
      text: draft,
    }, {
      enabled: true,
      preset: 'irritable',
    });
    assert.equal(output.text, draft, request);
  }
});
