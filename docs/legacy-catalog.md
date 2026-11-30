# Legacy Api 1-4 与 v5 共存

旧客户端的 Api 1-4 目录和 4.3 的 `index-v5.json` 是两个独立频道，不是同一份包换个等级标签。

## 目录来源

- `plugins/<id>/plugin.json` 继续表示当前 `whale-plugin/1` 源码。
- `plugins/<id>/legacy/plugin.json` 保存旧 Api 1-4 源码；生成器优先从已发布 ZIP 读取旧清单，并用这个位置作为源码草稿/审计备份。
- `packages/<id>-<version>.zip` 和 `provenance/<id>-<version>.json` 保持原包字节与历史溯源。
- 所有 `index*.json` 仍由 `scripts/build-index.js` 生成，不手改。

旧包目录继续保留，是为了让旧客户端还能安装原始功能。`validate.py` 允许同一个 ID 同时出现在旧目录和 `index-v5.json`，但同一个 `id-version.zip` 仍只能对应一个包，避免下载路径和哈希冲突。

## 兼容边界

legacy catalog 恢复不等于 4.3 已完成适配。v5 包必须在 `plugin.json` 中准确声明等级、扩展点、宿主能力和 `dataAccess`；不能把需要完整 Node 权限的旧包改个低等级来宣称降权。

需要旧包保真的功能，继续通过旧频道提供；v5 有缺口时，应在插件说明或迁移矩阵中写明，而不是删除旧包或伪造等价实现。

逐插件现状见 [plugin-parity.md](plugin-parity.md)。
