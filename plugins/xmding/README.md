# 小咪叮（xmding · whale-plugin/1 4 级 · 2.0.2）

- 等级：`level 4`（`node-full`，`plugin.js`）
- provides：`tool.run@1`（mode `tool`，scope `manual`）
- calls：`contacts.list@1`、`message.send@1`
- 最低宿主：`minAppVersion 4.3.0`
- 当前源码与安装包使用 `whale-plugin/1`；`legacy/` 仅为归档，不进入包，不手改任何目录。

## 保留的 tool 契约

| action | 输入 | 输出 |
| --- | --- | --- |
| `send` | `{ to 或 chatId, text, delivery?: "text"\|"voice", dryRun?: true }` | 旧字段形状保留：`{ok, action, queued, delivered:false, confirmed:false, id, status, chat, note}`；`dryRun` 只解析目标 |
| `list` | `{ q?, type? }` | `{ok, action:"list", account, total, count, truncated, items:[{wxid,name,isGroup}]}` |
| `ping` | 无 | 版本/作者/等级/动作清单 + 已移除能力 |
| `status` | 无 | 明确 `unsupported`：新协议没有回执查询，不伪造送达 |

寻址规则与旧版一致：显式 ID → 精确 ID → 精确名称/备注 → 唯一包含；多命中返回 `ambiguous_target` 与候选。联系人来自 `contacts.list@1`（`plugins/xmding/plugin.js` 的 `resolveTarget`）。

## 2.0.2 修复

- 删除仅供本地测试的 `exports.__test` 调试导出（生产入口只留 `exports.providers`）。

## 2.0.1 修复

- 联系人数组防御：`dedupe` 跳过 `null`/字符串等非对象项；`contacts.list@1` 的 `items` 缺失或不是数组时按空列表处理，不再抛 `TypeError`，走「找不到联系人」的正常分支。
- 用户可见错误只回 `contacts_unavailable` / `xmding_failed` 固定文案，不回显宿主/内部错误文本（可能含路径、能力名与参数细节）。
- `message.send@1` 的 `chatId`/`name` 按 registry 上限截断（120/80），超长显式 ID 在调用前返回 `invalid_target`。

## 逐条差异（旧 → 新）

1. **独立监听转发（默认 0.0.0.0:8790）整段删除**：旧 `plugin.js:687` 的 `http.createServer`、`app.start`(:722)/`app.stop`、`timer.tick` 保活(:712) 全部移除。插件不得监听端口，新协议也没有 `/api/plugins/run` 与宿主 token；原先依赖 `http://127.0.0.1:8790` 的调用方需要改为在市场/宿主里手动运行 `tool.run`。
2. **图片发送删除**：旧 `whale.sendImage`（`legacy/plugin.js:421`）无对应能力；`delivery:"image"` 现在返回 `unsupported_delivery`，不会假装成功。
3. **投递回执查询删除**：旧 `whale.delivery(id)`（`legacy/plugin.js:469`）与 `action=status` 无对应；`message.send@1` 只返回 `{id,status:"queued",confirmed:false}`。新 `status` 返回明确不支持。
4. **联系人接口替换**：旧 `/api/wechat/contacts`（`legacy/plugin.js:236`）改为 `contacts.list@1`；字段 `wxid/name/remark/label/isGroup` 可用。联系人缓存缺失时返回空列表，不再有 `contacts_unavailable` 错误语义，因此"找不到"会走 `target_not_found`/候选分支。
5. **语音语义改变**：旧 `sendVoice` 要求微信与目标会话前台；新 `delivery:"voice"` 只是把"发语音"的意图交给宿主语音通道，是否 TTS/前台由宿主决定，插件不再承诺。
6. **app.start/app.stop 删除**：没有启停回调；停用后没有"恢复/清理"逻辑，也不需要（relay 已删）。
7. **宿主配置/token 读取删除**：不再读 `config.json` 的 `server.port`、`gateway.wechat.inboundToken`；`port/bind` 等 relay 设置没有对应字段。
8. **queued 语义**：旧版也强调 queued≠送达；新版连 `status` 都没有，用户可见的"查回执"功能缺失。
9. **多行换行**：旧版默认把 `\n` 换成 VT 以绕过旧 bg_sender；新发送队列未验证。本迁移默认原样发送，保留 `keepNewline:false` 作为可选压缩单行开关（未验证）。

## 创作与适配参考

- `host.call(名称, 输入对象)` 的声明与调用见 [Node 指南](../../scripts/skills/whale-plugin-author/references/node-plugins.md)。本插件使用 `contacts.list@1` 与 `message.send@1`；完整输入输出以根 `protocol.json` 的 calls/schemas 为准。
- `task.tick@1`、设置 schema 和等级选择见 [作者指南](../../scripts/skills/whale-plugin-author/references/authoring.md)，不要沿用其他调用上下文。
- 新版本以 [适配检查](../../scripts/skills/whale-plugin-author/references/adaptation.md) 逐项验证行为，使用 [投稿指南](../../scripts/skills/whale-plugin-author/references/submission.md) 的单次打包自检。`queued` 只表示队列受理，不是实际送达。
