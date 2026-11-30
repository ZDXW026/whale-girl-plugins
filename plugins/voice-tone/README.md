# 语音语气（voice-tone）· whale-plugin/1

2.1.0 已从 4 级 Node 降为 3 级受限 Wasm。它只做两件能在鲸鲸 4.3 安全落地的事：

- `chat.prompt@1`：把 Breeze 官方语音标签规范追加到 system，已有标记时不重复追加。
- `chat.before_send@1`：用户明确要求语音时，按 5 套内置预设给回复草稿插入一个官方标签。

本版本**没有恢复**旧版的语音概率改道、`voice-send.json` 的 `Instructions` 同步，或 dispatched 后的概率精确恢复。4.3 当前插件接口没有这些能力，插件不会再通过 Node 直接读写宿主文件。

## 清单

| 项 | 值 |
| --- | --- |
| 等级 | 3（`plugin.wasm` / `wasm-restricted`） |
| provides | `chat.prompt@1` enhance/all、`chat.before_send@1` enhance/all |
| calls | `[]` |
| dataAccess | `["model.prompt"]` |
| settings | `enabled`、`preset`、`voiceChanceOverride`（停用占位）、`injectTagRules` |
| 超时 | 3000 ms |

Wasm 入口只导入：

```text
whale_plugin.input_size
whale_plugin.input_byte
whale_plugin.output_byte
```

不导入 Node、网络、文件系统、TTS 或发送能力。

## 4.3 宿主审计结论

- `message.send@1` 的 `delivery:"voice"` 会进入 `runtime.reminders.enqueueNow()`，是**另发一条**宿主合成语音，不是把当前回复改走语音通道。用它冒充旧行为会产生重复回复，因此本插件不声明、不调用。
- 当前回复是否发语音由桥接的 `voice_reply.choose()` 读取 `data/voice-send.json` 决定；`chat.before_send@1` 只能改文本，不能改这个选择。
- `features.read@1` 返回的是 `src/infra/features.js` 的受控功能开关；`features.control@1` 只允许临时 disable/release 白名单里的功能键。两者都不覆盖 `data/voice-send.json`、`Probability` 或 `Instructions`。
- `chat.dispatched@1` 是只读观察扩展点，返回值丢弃。它不能恢复概率，也不能证明微信已送达。
- `dataAccess:["model.prompt"]` 是 3 级允许的授权。宿主 `projectDataAccess()` 只在声明该授权时向插件发放 `system`；没有授权时 system 被删除，Wasm 返回空对象，宿主 enhance 链保留上一层提示词，不会清空 system。

## 设置

可直接复制：

```json
{
  "enabled": true,
  "preset": "",
  "voiceChanceOverride": -1,
  "injectTagRules": true
}
```

- `enabled`：boolean，默认 `true`。关闭后不改 system，也不给草稿加标签。
- `preset`：string，默认空字符串。`irritable` / `adorkable` / `normal` / `gentle` / `cold`；留空或未知值使用 `irritable`。
- `voiceChanceOverride`：integer，范围 `-1..100`，仅为旧设置迁移保留，**不生效**。它不再掷骰子，也不会抑制明确语音请求的标签增强。
- `injectTagRules`：boolean，默认 `true`。关闭后不向 system 追加标签规范。

设置 schema 不写 `default`；Wasm 在运行时按缺失值兜底，避免旧设置或首次安装因 `required` 不可用。

## 行为

### `chat.prompt@1`

当 `enabled !== false` 且 `injectTagRules !== false` 时，在 system 末尾追加：

- 只允许使用 Breeze 官方中文音效标签。
- 表演型标签放句首，反应型标签贴触发词。
- 纯文字回复不要带标签。
- 已出现 `【语音音效标签` 标记时原样返回，保证幂等。

### `chat.before_send@1`

只有以下条件同时满足才插入标签：

- 插件启用。
- 用户消息明确要求语音，例如“发语音”“用语音回”“别打字，直接说”。
- 消息不是“不要语音 / 文字回复 / 他说发语音”等否决或转述。
- 草稿非空且还没有 `[` / `]` 标签。
- 当前预设的触发词命中草稿。

5 套内置预设：

| preset | 名称 | 常用标签 |
| --- | --- | --- |
| `irritable` | 暴躁 | `[喊叫]`、`[哼鼻子]`、`[冷笑]`、`[啧嘴]`、`[叹气]` |
| `adorkable` | 呆萌 | `[吸气]`、`[咯咯笑]`、`[清嗓]`、`[结巴]`、`[呜咽]`、`[停顿]` |
| `normal` | 普通 | `[轻笑]`、`[叹气]`、`[吸气]` |
| `gentle` | 温柔 | `[轻笑]`、`[吸气]`、`[叹气]`、`[清嗓]`、`[耳语]` |
| `cold` | 冷酷 | `[叹气]`、`[啧嘴]`、`[冷笑]`、`[打哈欠]`、`[闷哼]` |

标签只在用户显式要求语音时添加。宿主实际是否走语音通道仍可能受 `voice-send.json`、会话类型、开关和发送策略影响，所以文字回复仍可能带标签或语音回复仍可能没有标签。

## 无法恢复的旧行为

1. **按 `voiceChance` / `Probability` 决定本轮发语音或文字**：没有修改当前回复通道的受控接口。
2. **同步 `voice-send.json` 的 `Instructions`**：没有写该文件的受控接口，`features.control@1` 也不覆盖它。
3. **`chat.dispatched` 后精确恢复临时 Probability**：dispatched 只观察；写文件属于旧 4 级 `system.full` 路径，本版本不恢复。
4. **读取 appRoot 的 `data/voice-presets.json`**：3 级 Wasm 无文件系统权限，使用内置 5 套预设。
5. **自定义 `weixiwei` 等旧预设**：未知预设回退 `irritable`；若后续协议提供安全的配置导入，再单独设计。
6. **`message.send(delivery:"voice")` 替代原通道**：会另发一条，不能用来伪造“当前回复改道”。

## 构建

源码在 `src/plugin.ts`，构建脚本使用固定版本的 AssemblyScript 和 wabt，仅构建时通过 `npx` 下载：

```bash
node plugins/voice-tone/build.js
```

构建脚本会把 AssemblyScript 自动生成的 `env.abort` 运行时导入替换为内部 `unreachable`，并校验最终导入只剩 `whale_plugin.input_size/input_byte/output_byte`。构建工具不是运行时依赖。

## 测试

行为测试直接使用宿主 4.3 的 `src/services/unifiedWasm.js`：

```bash
node --test plugins/voice-tone/test/voice-tone-wasm.test.js
```

覆盖：

- 清单必须为 3 级、`calls:[]`、仅两个 provides。
- `compileRestricted/executeRestricted` 驱动真实 `plugin.wasm`。
- prompt 注入、幂等、禁用与关闭规则不变。
- `model.prompt` 投影下能拿到 system；无授权时宿主 reconcile 保留原 system。
- before_send 显式语音、5 套预设、非显式/禁用/已有标签不变。
- 引号、反斜杠、换行转义、中文和 JSON-safe 输出。

历史 Api 4 源码保留在 `legacy/`，只供对照，不进入安装包。
