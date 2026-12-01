'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
const walk = directory => fs.readdirSync(path.join(root, directory), { withFileTypes: true })
  .flatMap(item => item.isDirectory() ? walk(`${directory}/${item.name}`)
    : item.name.endsWith('.md') ? [`${directory}/${item.name}`] : []);
const docs = ['README.md', 'AGENTS.md', '.github/pull_request_template.md',
  ...walk('docs'), ...walk('examples'), ...walk('security'), ...walk('plugins')];
const registry = JSON.parse(read('protocol.json')).registry;

test('创作、适配、投稿与 Node 指南各有入口', () => {
  for (const name of ['authoring', 'adaptation', 'submission', 'node-plugins']) {
    assert.match(read(`docs/${name}.md`), /whale-plugin\/1/);
    assert.ok(read('README.md').includes(`docs/${name}.md`), name);
    assert.ok(read('AGENTS.md').includes(`docs/${name}.md`), name);
  }
});

test('全部现行及归档入口不再教授历史 API 投稿', () => {
  for (const name of docs.filter(name => name !== 'README.md')) {
    const text = read(name);
    assert.doesNotMatch(text, /\bApi\s+[1-4]\b/i, name);
    assert.doesNotMatch(text, /docs\/api4\.md|legacy-catalog\.md|PENDING_REAL_IMAGE/, name);
  }
  assert.match(read('README.md'), /旧 API 1–4/);
});

test('本地 Markdown 链接均指向存在的文件或目录', () => {
  for (const name of docs) {
    const markdown = read(name).replace(/```[\s\S]*?```/g, '');
    for (const match of markdown.matchAll(/!?\[[^\]]*\]\(([^\s)]+)\)/g)) {
      const target = match[1].split('#')[0];
      if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      assert.ok(fs.existsSync(path.resolve(root, path.dirname(name), decodeURIComponent(target))), `${name}: ${target}`);
    }
  }
});

test('作者指南的 JSON 清单来自当前注册表约束', () => {
  const blocks = [...read('docs/authoring.md').matchAll(/```json\n([\s\S]*?)```/g)];
  const manifests = blocks.flatMap(block => { try { return [JSON.parse(block[1])]; } catch { return []; } })
    .filter(value => value && value.format === 'whale-plugin/1');
  assert.ok(manifests.length >= 1);
  const manifest = manifests[0];
  for (const required of registry.manifest.required) assert.ok(Object.hasOwn(manifest, required), required);
  for (const key of Object.keys(manifest)) assert.ok(registry.manifest.allowed.includes(key), key);
  const level = registry.levels[manifest.level];
  assert.equal(manifest.runtime, level.runtime);
  assert.equal(manifest.entry, level.entry);
  for (const [name, descriptor] of Object.entries(manifest.provides)) {
    assert.ok(level.providers.includes(name));
    assert.ok(registry.providers[name].modes.includes(descriptor.mode));
    assert.ok(registry.providers[name].scopes.includes(descriptor.scope));
  }
  for (const name of manifest.calls) assert.ok(level.calls.includes(name));
});

test('打包自检不再要求先生成相同版本的 ZIP', () => {
  for (const name of ['README.md', 'AGENTS.md', 'docs/authoring.md', 'docs/submission.md', 'examples/whale-plugin-v5/README.md']) {
    for (const match of read(name).matchAll(/```(?:bash|powershell)?\n([\s\S]*?)```/g)) {
      assert.doesNotMatch(match[1], /node scripts\/package\.js[^\n]*\n\s*node scripts\/submit\.js/, name);
    }
  }
});

test('validate workflow checks protocol against its host source commit', () => {
  const workflow = read('.github/workflows/validate.yml');
  assert.match(workflow, /校验 protocol\.json 与宿主来源提交一致/);
  assert.match(workflow, /HOST_REPO = 'https:\/\/github\.com\/Banan1cee\/whale_girl'/);
  assert.match(workflow, /HOST_PATH = 'src\/services\/pluginProtocolRegistry\.json'/);
  assert.match(workflow, /host_registry != registry/);
});

test('安全说明与当前已验证 pin 一致，不将合成隔离写成真实业务验收', () => {
  const pin = JSON.parse(read('security/plugin-runtime.json'));
  assert.equal(pin.harness.state, 'verified');
  for (const name of ['security/README.md', 'security/GATE.md']) {
    const text = read(name);
    assert.match(text, /verified/);
    assert.match(text, /verification\/2026-11-30-fixed-image\.json/);
    assert.match(text, /不.*(?:保证|证明).*无害|不.*安全/);
    assert.doesNotMatch(text, /当前状态是.*pending|尚未在该固定镜像/);
  }
});
