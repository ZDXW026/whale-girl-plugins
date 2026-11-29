# 轻问路由使用教程

## 1. 安装并打开设置

1. 在鲸鲸打开「插件市场」，开启 JavaScript 插件总开关。
2. 如果手上有安装包，点「从本地安装」，选择 `model-router-1.1.1.zip`。已安装的用户可以跳过这一步。
3. 切到「已安装」，找到「轻问路由」。如果插件尚未启用，点「启用」，审阅并确认权限。
4. 点同一张卡片的「设置」。配置页是 JSON 编辑器，修改后点「保存设置」。

## 2. 配置两个渠道，先使用 DeepSeek Flash

首次配置可以粘贴以下完整 JSON。已经配置过插件时，可把需要的渠道添加到现有 `channels` 数组，保留自己的其他设置。

```json
{
  "enabled": true,
  "simpleChannelId": "deepseek-flash",
  "simpleMaxChars": 180,
  "timeoutSeconds": 12,
  "historyLimit": 0,
  "channels": [
    {
      "id": "deepseek-flash",
      "provider": "deepseek",
      "apiKey": ""
    },
    {
      "id": "gemini-flash",
      "provider": "gemini",
      "model": "gemini-3.8-flash",
      "apiKey": ""
    }
  ]
}
```

把 DeepSeek 的 `apiKey` 填在第一条渠道里。若准备切换到 Gemini，也在第二条渠道填入 Gemini 的密钥，并确认该模型 ID 对你的账户可用。保存后，`simpleChannelId` 指向 `deepseek-flash`，插件使用 DeepSeek 预设的默认模型 `deepseek-flash`。

这里的 `id` 是你给配置取的名字，`provider` 决定使用哪个服务预设，`model` 才是发给服务商的模型 ID。插件设置里的密钥与鲸鲸主模型设置各自保存。

## 3. 切换当前使用的模型

**切换到已经配置的 Gemini Flash**。在设置里把顶层这一行改为下面的内容，保留 `channels` 数组，然后保存。

```text
"simpleChannelId": "gemini-flash",
```

下一条符合路由规则的消息会尝试走 Gemini。切回 DeepSeek 时，把该值改回 `"deepseek-flash"`。

**在同一服务商内换模型**。如果仍想使用选中的 DeepSeek 渠道，在该条渠道配置中加入 `"model": "deepseek-v4-pro"` 并保存。渠道的 `id` 和顶层 `simpleChannelId` 都可以保持原值。如果希望两个型号都保留以便切换，就在 `channels` 中建立两条不同 `id` 的配置，再用 `simpleChannelId` 选择。

## 4. 添加本地或自定义渠道

以下是一个本机 Ollama 示例。先确保 Ollama 已运行并下载对应模型。它的默认地址为 `http://127.0.0.1:11434/v1`，本机接口无需鉴权时可以省略密钥。

```json
{
  "simpleChannelId": "local-qwen",
  "channels": [
    {
      "id": "local-qwen",
      "provider": "ollama",
      "model": "qwen3:8b"
    }
  ]
}
```

接入其他 OpenAI 兼容服务时使用 `provider: custom`，填入服务的 `baseUrl`、`model`，以及所需的 `apiKey`。公网地址使用 HTTPS。可填 API 基础地址，也可填完整的 `/chat/completions` 地址。其余预设见「相关文档 → README」中的「支持的渠道」。

## 5. 检查是否生效

1. 启动鲸鲸内核，在鲸鲸会正常接话的测试会话发「你好」。配置有效时，插件会尝试走选中的渠道。回复文字本身无法确认走了哪条渠道，可以到对应服务商的调用记录查看。
2. 发「请详细解释这个数学公式」。这条消息包含复杂任务关键词，预期仍由鲸鲸原有流程处理。
3. 若第一步也一直走主模型，检查插件和 JavaScript 总开关是否已启用、设置是否已保存、`simpleChannelId` 是否精确匹配某个渠道的 `id`，以及密钥、模型和接口地址是否可用。请求失败或超时会自动回退，因此会话仍可能收到正常回复。

## 设置字段参考

| 字段 | 默认值与用途 |
| --- | --- |
| `enabled` | `true`。设为 `false` 后暂停路由。 |
| `simpleChannelId` | `deepseek`。选中的渠道 ID，须与一条配置的 `id` 一致。 |
| `channels` | 默认空数组。每条可填写 `id`、`provider`、`model`、`baseUrl`、`apiKey`。ID 支持 1–40 个英文字母、数字、短横线或下划线。旧版 `channelsJson` 字符串仍可读取。 |
| `simpleMaxChars` | 180，范围 20–1000。超过长度的消息沿用主模型。 |
| `timeoutSeconds` | 12 秒，范围 1–18。含读取响应的时间。 |
| `historyLimit` | 0，范围 0–5。允许发送的最近历史消息条数。单条最多保留 1200 字符。 |
| `fallbackSystemPrompt` | 可选，默认使用插件内置的简短提示词，最多 2000 字符。 |
