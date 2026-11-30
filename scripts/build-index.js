#!/usr/bin/env node
'use strict';

/**
 * 从插件源码目录和 packages/ 自动生成市场目录。
 *
 * 为什么要有它：以前投稿要手改 index*.json，两个人同时提 PR 必然冲突，目录和包也容易对不上。
 * 现在作者只需要提交两样东西：
 *   plugins/<id>/plugin.json   插件清单
 *   packages/<id>-<version>.zip  固定版本的安装包
 * 目录（index.json / index-v2.json / index-v3.json / index-v4.json / index-personas.json 以及
 * whale-plugin/1 的 index-v5.json）由这个脚本生成。
 *
 * 用法：
 *   node scripts/build-index.js              # 写入仓库根目录的四个目录文件
 *   node scripts/build-index.js --out <dir>  # 写到别处（PR 校验用，不动工作区）
 *   node scripts/build-index.js --check      # 只检查目录是否与源码同步，漂移则退出码 1
 *   node scripts/build-index.js --legacy-only # 只生成 Api 1-4 旧目录，不触碰 index-v5
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const v5 = require('./v5');
const { readZip } = require('./zip');

const ROOT = path.resolve(__dirname, '..');

/** Windows 编辑器常给 UTF-8 加 BOM；JSON.parse 不认，先剥掉。 */
function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
const PREFIX = 'https://raw.githubusercontent.com/Banan1cee/whale-girl-plugins/main/packages/';
const PERSONA = 'index-personas.json';
const BY_API = { 1: 'index.json', 2: 'index-v2.json', 3: 'index-v3.json', 4: 'index-v4.json' };
const V5_INDEX = v5.V5_INDEX;
const MAX_PACKAGE_BYTES = 16 * 1024 * 1024;

function readJson(file) {
  return JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function catalogFor(manifest) {
  if ((manifest.Kind || 'tool') === 'persona') return PERSONA;
  return BY_API[manifest.Api] || null;
}

function versionKey(value) {
  return String(value).split('.').map((part) => Number(part) || 0);
}

function compareVersions(left, right) {
  const a = versionKey(left);
  const b = versionKey(right);
  return a.reduce((acc, part, index) => acc || part - (b[index] || 0), 0);
}

function manifestFromPackage(file) {
  const entries = readZip(fs.readFileSync(file), { maxEntries: 2, maxBytes: MAX_PACKAGE_BYTES });
  const manifests = entries.filter((entry) => entry.name === 'plugin.json');
  if (manifests.length !== 1) throw new Error(`${path.basename(file)} 必须包含唯一的 plugin.json`);
  return JSON.parse(stripBom(manifests[0].data.toString('utf8')));
}

function provenanceBindsPlugin(file, manifest) {
  let proof;
  try {
    proof = readJson(file);
  } catch (error) {
    console.warn(`跳过 provenance/${path.basename(file)}：JSON 解析失败（${error.message}）`);
    return false;
  }
  const sourcePath = proof && proof.source && proof.source.path;
  return sourcePath === manifest.Id || sourcePath === `plugins/${manifest.Id}`;
}

/** 扫描 plugins/ + packages/，返回 { 目录文件名: [条目...] } */
function collect(root = ROOT, options = {}) {
  const out = { [BY_API[1]]: [], [BY_API[2]]: [], [BY_API[3]]: [], [BY_API[4]]: [], [PERSONA]: [], [V5_INDEX]: [] };
  const discussionsFile = path.join(root, 'discussion-issues.json');
  const discussions = fs.existsSync(discussionsFile) ? readJson(discussionsFile) : {};
  if (!discussions || Array.isArray(discussions) || typeof discussions !== 'object'
      || Object.entries(discussions).some(([id, issue]) => !/^[a-z][a-z0-9-]{0,47}$/.test(id)
        || !Number.isInteger(issue) || issue <= 0 || issue > 2147483647)
      || new Set(Object.values(discussions)).size !== Object.keys(discussions).length) {
    throw new Error('discussion-issues.json 需要为每个插件指定不同的正整数 Issue 编号');
  }
  const pluginsDir = path.join(root, 'plugins');
  const packagesDir = path.join(root, 'packages');
  if (!fs.existsSync(pluginsDir)) return out;
  const candidates = new Map();
  const reviewedSources = new Map();

  function addCandidate(manifest, zipFile, sourceLabel) {
    if (!manifest || manifest.format === 'whale-plugin/1') return;
    const catalog = catalogFor(manifest);
    if (!catalog) {
      console.warn(`跳过 ${sourceLabel}：Api=${manifest.Api} Kind=${manifest.Kind} 没有对应目录`);
      return;
    }
    const zipName = `${manifest.Id}-${manifest.Version}.zip`;
    if (path.basename(zipFile) !== zipName || !fs.existsSync(zipFile)) return;
    const packaged = manifestFromPackage(zipFile);
    if (!isDeepStrictEqual(packaged, manifest)) {
      throw new Error(`${sourceLabel} 与 ${path.basename(zipFile)} 的 plugin.json 不一致`);
    }
    const key = `${catalog}\0${manifest.Id}`;
    const existing = candidates.get(key);
    if (!existing || compareVersions(manifest.Version, existing.manifest.Version) > 0) {
      candidates.set(key, { manifest, zipFile });
    }
  }

  // 源码清单是旧目录的审查边界。只扫描 packages/ 会允许任意更高版本 ZIP
  // 在没有对应源码变更的情况下自动上架。
  for (const name of fs.readdirSync(pluginsDir).sort()) {
    const directory = path.join(pluginsDir, name);
    if (!fs.statSync(directory).isDirectory()) continue;

    // 迁移后的目录通常用顶层 v5 清单，并在 legacy/ 保留旧版源码。
    // 两个频道可以共用同一个 id，因此这里要分别读取，而不是看到 v5 就跳过整个目录。
    const manifests = [
      { file: path.join(directory, 'plugin.json'), label: name },
      { file: path.join(directory, 'legacy', 'plugin.json'), label: `${name}/legacy` },
    ];
    for (const source of manifests) {
      if (!fs.existsSync(source.file)) continue;
      let manifest;
      try {
        manifest = readJson(source.file);
      } catch (error) {
        console.warn(`跳过 plugins/${source.label}：plugin.json 解析失败（${error.message}）`);
        continue;
      }
      // whale-plugin/1 由 v5.collectV5 单独生成 index-v5.json，不进 Api 1-4 目录。
      if (manifest.format === 'whale-plugin/1') continue;
      const catalog = catalogFor(manifest);
      if (!catalog) {
        console.warn(`跳过 plugins/${source.label}：Api=${manifest.Api} Kind=${manifest.Kind} 没有对应目录`);
        continue;
      }
      const zipFile = path.join(packagesDir, `${manifest.Id}-${manifest.Version}.zip`);
      if (!fs.existsSync(zipFile)) {
        // 没有对应 ZIP 视为草稿，不上架，也不报错（作者可以先提源码）。
        continue;
      }
      reviewedSources.set(`${manifest.Id}\0${manifest.Version}`, manifest);
      addCandidate(manifest, zipFile, `plugins/${source.label}`);
    }
  }

  // 历史迁移保留了一些只有 ZIP + provenance、没有对应 legacy/plugin.json 的
  // 已发布版本。仅在这种情况下允许 packages/ 兜底；没有溯源的高版本仍是未审查包。
  if (fs.existsSync(packagesDir)) {
    for (const name of fs.readdirSync(packagesDir).sort()) {
      if (!name.toLowerCase().endsWith('.zip')) continue;
      const zipFile = path.join(packagesDir, name);
      let manifest;
      try {
        manifest = manifestFromPackage(zipFile);
      } catch (error) {
        console.warn(`跳过 packages/${name}：${error.message}`);
        continue;
      }
      if (!manifest || manifest.format === 'whale-plugin/1') continue;
      if (reviewedSources.has(`${manifest.Id}\0${manifest.Version}`)) continue;
      const proof = path.join(root, 'provenance', `${manifest.Id}-${manifest.Version}.json`);
      if (!fs.existsSync(proof) || !provenanceBindsPlugin(proof, manifest)) {
        console.warn(`跳过 packages/${name}：缺少已审查源码或 provenance`);
        continue;
      }
      addCandidate(manifest, zipFile, `provenance/${path.basename(proof)}`);
    }
  }

  for (const { manifest, zipFile } of candidates.values()) {
    const catalog = catalogFor(manifest);
    out[catalog].push({
      ...manifest,
      ...(Object.hasOwn(discussions, manifest.Id) ? { DiscussionIssue: discussions[manifest.Id] } : {}),
      Download: PREFIX + path.basename(zipFile),
      Sha256: sha256(zipFile),
    });
  }

  if (options.legacyOnly) delete out[V5_INDEX];
  else out[V5_INDEX] = v5.collectV5(root);
  const compare = (a, b) => String(a.Id).localeCompare(String(b.Id))
    || versionKey(a.Version).reduce((acc, part, index) => acc || part - (versionKey(b.Version)[index] || 0), 0);
  for (const key of Object.keys(out)) if (key !== V5_INDEX) out[key].sort(compare);
  return out;
}

function serialize(list) {
  return JSON.stringify(list, null, 2) + '\n';
}

function main(argv) {
  const rootIndex = argv.indexOf('--root');
  const root = rootIndex >= 0 ? path.resolve(argv[rootIndex + 1]) : ROOT;
  const outIndex = argv.indexOf('--out');
  const outDir = outIndex >= 0 ? path.resolve(argv[outIndex + 1]) : root;
  const check = argv.includes('--check');
  const legacyOnly = argv.includes('--legacy-only');
  const catalogs = collect(root, { legacyOnly });

  let drift = [];
  for (const [file, list] of Object.entries(catalogs)) {
    const text = serialize(list);
    const target = path.join(outDir, file);
    if (check) {
      // 工作区可能是 CRLF（Windows 检出），比较前统一成 LF，别把换行差异当成目录漂移。
      const raw = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
      const current = raw === null ? null : raw.replace(/\r\n/g, '\n');
      if (current !== text) drift.push(file);
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, 'utf8');
    console.log(`✓ ${file}：${list.length} 条`);
  }

  if (check && drift.length) {
    console.error('目录与 plugins/ + packages/ 不同步：' + drift.join('、'));
    console.error('运行 node scripts/build-index.js 重新生成后再提交。');
    return 1;
  }
  if (check) console.log('目录已和源码同步。');
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { collect, serialize, PREFIX, BY_API, PERSONA, V5_INDEX };
