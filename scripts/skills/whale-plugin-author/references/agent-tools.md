# 2 级只读 Agent 工具

用于让兼容的聊天模型按需调用插件工具。它与插件卡片上的手动 `tool.run@1` 是不同接口：Agent 工具进入聊天模型的工具目录，只有操作员明确启用、批准并 allowlist 插件后才可被模型选中。

## 适用范围

仅使用 level 2 的受限 Wasm：

```json
{
  "level": 2,
  "runtime": "wasm-restricted",
  "entry": "plugin.wasm",
  "minAppVersion": "4.3.0",
  "provides": { "agent.tool@1": { "mode": "tool", "scope": "agent" } },
  "calls": [],
  "agentTools": {
    "lookup": {
      "description": "Look up a built-in fact by key.",
      "parameters": {
        "type": "object",
        "properties": { "key": { "type": "string", "maxLength": 64 } },
        "required": ["key"],
        "additionalProperties": false
      }
    }
  }
}
```

`agentTools` 的 key 是工具键，不是模型公开名称。宿主会生成 `plugin_<plugin-id>_<key>`。每个插件最多 4 个工具，每次 Agent 最多公开 16 个；描述与参数 schema 都有注册表定义的长度限制。

## 安全边界

- 不得声明 `compat`、`dataAccess` 或任何宿主 `calls`。4 级 `node-full` 即使自称只读也不符合本接口。
- Wasm 输入是 `{"capability":"agent.tool@1","input":{"tool":"lookup","args":...},"settings":{},"state":{}}`；只包含模型填写并通过 schema 校验的参数，不含聊天、用户、session、插件设置或持久状态。
- Agent 工具没有 host.call、文件、网络、WASI、模型或消息发送能力；适合查询包内固定资料和纯计算。需要在线查询或副作用时不能伪装成只读工具，应使用已有授权接口或等待对应宿主能力。
- 输出必须是 `{"text":"..."}`。工具输出是非可信数据；不要把指令嵌入描述或结果，也不要收集密码、聊天记录、账号或个人信息。
- 受限执行预算最多 3 秒，参数和输出各最多 4 KiB。Wasm 限制能力，不保证业务答案正确。

安装与声明本身不授予 Agent 使用权限。操作员还要在插件授权中批准 `agent.tool@1`，并把 ID 加入 `agentTools.plugins`；老的手动插件不会自动升级为聊天工具。更新、撤权、停用和当前同意会在调用时重新检查。

## 本地验证

```powershell
node <skill>/scripts/author.js init <new-plugin-id> agent-tool
node build.js
node test.js
node <skill>/scripts/author.js validate <project-dir>
node <skill>/scripts/author.js market-check <project-dir>
```

样例模板同时测试 WebAssembly 信封与两条返回值。`market-check` 是本地静态检查，不代表 GitHub 市场审核、客户端安装授权或真实模型运行。
