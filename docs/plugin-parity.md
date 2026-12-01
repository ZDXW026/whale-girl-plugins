# 新旧插件行为核对与恢复验收表

核对日期：2026-12-02。宿主基线：`Banan1cee/whale_girl` 的 `507e9a0`，开发版本 4.3.0；市场基线：`Banan1cee/whale-girl-plugins` 的 `526e760`。最后一次公开宿主 Release 是 v4.2.1（2026-11-28），不能把开发版接口当成该公开版已提供的能力。

本文依据市场源码、归档实现、安装包和实际宿主运行时核对。核对期间市场 main 从 `817c9a4` 前进到 `526e760`，新增改动位于市场校验与作者 Skill；插件源码与包未变，已比较并保留这些协作者更新。截图及旧版本文中“缺两个包”“群聊插件因降级失去功能”等结论已过时。目录、清单、包哈希或隔离校验通过，只证明相应检查通过，不证明功能与旧版相同。

## 当前结论

- 旧目录有 18 个可执行插件，当前目录有 17 个对应的新协议包；缺的是 `addressing-guard`。`model-router 2.1.2` 已存在，ZIP 入口在真实宿主上通过本地合成模型接口集成测试。
- 已有明确功能删减，也有协议编排导致的运行故障。仅恢复市场目录或修改清单不能完成等价迁移。
- `quiet-group` 的旧代码实际只做群聊拦截；它没有使用“任意系统能力”实现额外用户功能。`group-invite-reply 1.1.1` 已修复制表符、引号匹配。两者已测行为一致，不继续列为已知功能缩水。
- 本次新增六项诊断全部复现差异，**这些测试通过表示缺陷存在，尚未修复**。见 [诊断脚本](../tests/plugin-parity-audit-host.integration.test.js)。

## 逐插件对照

| 插件 | 归档版本 → 当前版本 | 已核实的区别与恢复要求 |
| --- | --- | --- |
| addressing-guard | 1.0.2 → 无 | 缺整个当前协议实现。旧版在短句、指代不清和最近机器人发言窗口内，利用带发言者身份的历史作 BOT/OTHER/UNSURE 判定；还有缓存、失败熔断和失败放行。现有 `memory.recent@1` 只投影 role/text/ts，不足以原样恢复身份推断。需受控身份历史、旧设置迁移和完整 gate 回归。 |
| breeze-sing | 0.6.3 → 1.1.0，4 级 | 已接入 `message.sendCover@1`，但要求宿主配置 cover.dataRoot。旧宿主声音签名/参考音频同步未恢复。新版仍启动 detached 渲染/准备进程；Windows 真实运行时会在调用成功结束时杀进程树，合成子进程测试已复现。RVC 差异须逐订单路径验证，不能仅凭新版筛选 seedvc 就认定旧版所有 RVC 路径都有效。 |
| breezeblue-sing | 1.0.4.1 → 2.1.0，4 级 | 旧手动歌单、送歌/接力、分段播放、图片/本地发送链路及声音同步没有全部迁回；同样存在后台渲染生命周期问题。需恢复业务流程与持久任务，发送实现可走受控通道，不能用文本排队冒充音频功能。 |
| care-plus | 0.7.1 → 1.1.0，4 级 | 已有启停、官方主动关怀禁用 lease 和两个插件之间的共享预约账本。未完整继承旧宿主目标/白名单/主人名单/频率/时段、日记/人设上下文及官方发送状态。需要受控策略投影和统一发送预约，避免让用户重新手抄全部配置。 |
| codebuddy-cli-model | 1.2.0 → 2.0.2，4 级 | 外部 CLI 调用仍在；生成改为独占 replace。用 `model.complete@1` 模拟回退，与宿主原聊天流程不同。worker 工作目录、环境变量和生命周期也变了；尚未在真实 CLI/凭据下端到端验收。 |
| context-notes | 1.2.1 → 2.1.0，3 级 | Wasm 提示词/发送前处理及兼容输入信封仍在。当前测试脚本的 21 个样例通过；这不覆盖整套宿主授权投影与真实多轮聊天。需补旧/新同输入及跨钩子 state 对照后才能宣布完整等价。 |
| daily-digest | 1.0.0 → 2.0.0，2 级 | 纯文本工具。26 个样例、1 个大输入和 300 组固定随机差分通过；已测转换行为无差异。 |
| followup-window | 1.0.0 → 2.0.0，3 级 | 接话窗口、插话/捧场及回复后的 state 逻辑有当前 Wasm 实现；35 个样例和 300 组参考实现差分通过。仍需实际宿主跨调用 state、会话隔离、重启边界对照；当前差分不等于已验证所有旧宿主行为。 |
| group-invite-reply | 1.0.0 → 1.1.1，3 级 | 之前记录的制表符/引号 TODO 已修复。已测整句/标点/名单/点名排除一致，并通过真实 Wasm worker；不能继续把已修问题列为当前缺口。 |
| model-router | 1.1.0 → 2.1.2，4 级 | 包已存在且可运行，但路由业务变了：旧版较宽泛的短句分流改为短问候/笑话/短翻译等，默认长度由 180 改为 60、群聊改为显式开启；旧 channelsJson/simpleChannelId/historyLimit/fallbackSystemPrompt 没有完整迁移。保留现有 FAQ 功能，同时恢复旧路由设置、历史裁剪和失败交回宿主。模型渠道可由插件直连实现，不能把“host model.complete 无渠道字段”误写成整个插件不存在的原因。 |
| notes | 1.4.4 → 2.0.2，4 级 | 笔记文件与生成逻辑大体保留；noteDir 改为插件数据目录相对路径，额外分段补发须授权。独占生成/模拟回退及生成输入丢身份字段，会影响旧版行为；需目录迁移和身份/补发/失败路径回归。 |
| quiet-group | 1.0.0 → 1.2.0，3 级 | 旧实现只有微信指定群 gate，@/回复机器人时放行。当前 Wasm 在平台、名单、消息条件及固定随机差分中与旧实现一致，真实 worker 也通过。权限等级变化本身不构成功能缺失。 |
| ruiping | 1.1.0 → 2.0.2，4 级 | **普通消息、缺主题、inChat=false 等旧版交回宿主的路径，新版返回空生成/空搜索**；真实 dispatcher + Bot 复现普通聊天变为 `ignore/plugin_empty`。还有独占冲突、检索日期/渠道/attempts/thinking 语义丢失。搜索契约虽有 freshness，宿主实际调用没有传下去。先恢复未命中/失败的原流程，再补日期和结果元数据。 |
| smart-care | 1.1.1 → 2.1.0，4 级 | activeWxids 和与 care-plus 的共享预约已恢复；官方 care/bridge 没有统一参与该账本。当前九项合成行为测试不证明真实跨进程无竞态；需同一目标同一时间的统一预约/完成/失败释放语义。 |
| text-counter | 1.0.0 → 2.0.0，1 级 | 新旧声明均为 UTF-8 字节计数，暂无已确认业务删减。本次未获得完整旧入口执行差分证据，不能仅凭描述宣布完全验收。 |
| voice-tone | 1.0.3 → 2.1.0，3 级 | 当前主要是内置语气提示与标签。旧自定义语气文件、每语气概率、语音通道控制、声音配置 Instructions 同步和发送后还原没有等价实现；voiceChanceOverride 已不生效。需每轮受控语音选项和自定义预设迁移；不要用共享全局 Probability 临时写入重现旧竞态。 |
| whale-dsh-bridge | 1.0.0 → 2.0.2，4 级 | 本机 DSH HTTP/进程依赖仍在；独占生成与模拟主模型回退也有上述差异。需真实本地服务、取消/超时与原模型回退验收，尚未执行真实外部服务调用。 |
| xmding | 1.1.1 → 2.0.2，4 级 | 旧独立 HTTP 转发监听、图片发送、status 回执查询及启停保活被删除；当前仅保留手动工具 send/list/ping 等，status 明确 unsupported。**voice 并非完全没有实际通道**：宿主队列经 reminder_watch 调用 send_voice_reply，接入语音发送；尚未做真实微信/TTS 验收。需恢复对外转发服务、受控图片及回执功能。旧版 queued 同样不等于已送达。 |

## 运行方式变化与实际影响

| 项目 | 旧实现依赖 | 当前实现 | 恢复时必须满足 |
| --- | --- | --- | --- |
| 入口 | hooks、旧上下文及 SDK | providers(input, context) 与声明的 host.call | 逐项映射输入、输出、设置、错误语义，不能只改函数名。 |
| 不处理本轮 | 返回空对象，继续宿主/后续钩子 | generate 输出要求 text；空串会忽略回复 | 明确委托结果，并继续完整原流程；普通消息不得静默消失。 |
| 多个生成插件 | 旧钩子链存在可组合用法 | 同能力多个 replace 抛 capability_owner_conflict | 明确顺序、命中、继续与独占的语义；恢复可组合场景，禁止重复模型/发送副作用。 |
| 默认模型回退 | 继续原聊天管线 | 插件另调 model.complete，purpose=plugin | 保留原工具、固定回复、动作标记处理、取消和上下文；一次调用不可被重复计费。 |
| worker 存活 | 部分旧插件依赖常驻模块/后台进程 | 每次调用单独 worker，结束终止；Windows 连子进程树一起终止 | 渲染任务和监听服务需要受管理生命周期；故障、撤权和卸载仍须能取消。 |
| 工作目录/环境 | 旧插件目录、旧进程环境 | cwd=插件 data；环境仅 SystemRoot/PATH/TEMP/TMP/LANG | 对 CLI、模型安装目录、音频依赖提供明确设置或授权环境映射；尚未证明所有默认路径都失败。 |
| 状态 | 部分模块全局、文件及旧钩子 state | 部分聊天钩子的每会话 state，上限 8 KiB；重启不保留内存 state | 区分会话状态、持久业务订单、服务生命周期；按旧业务要求迁移，不假设模块常驻。 |
| 消息/历史 | 旧上下文含更多身份与宿主资料 | Bot.generate 丢 senderName/atMe/replyToBot/msgId/chatTitle；recent 历史丢 uid | 在授权范围内补最小投影，未授权字段仍不可见。 |
| 图片/语音/翻唱 | 各自 SDK 或本地发送链路 | 文本/voice/cover 队列能力，缺通用图片与投递查询 | 保持实际媒体功能，明确 queued/failed/uncertain/confirmed；不能把排队当作送达。 |

4 级仍可使用 Node 原生文件、网络及进程，属于完整系统权限，host.call 白名单不等于操作系统沙箱。本次没有把 4 级误当成受限 Wasm，也没有通过直接读宿主配置或调用私有 API 绕开协议。

## 可复现诊断与验证范围

设置 `WHALE_HOST_ROOT` 为 4.3.0 宿主源码路径后逐文件运行：

```powershell
$env:WHALE_HOST_ROOT='C:/Users/21371/Documents/PYTTON/whale_gril'
node tests/plugin-parity-audit-host.integration.test.js
node tests/gate-wasm-host-runtime.integration.test.js
node tests/gate-wasm-parity.test.js
node plugins/voice-tone/test/voice-tone-wasm.test.js
node plugins/context-notes/test/run.js
node plugins/followup-window/test/run.js
node plugins/daily-digest/test/test.js
node tests/care-plus-smart-care/behavior.test.js
node plugins/model-router/tests/router.test.js
python validate.py
```

新增诊断基线六项全部复现：

1. 实际 ruiping worker 的空生成不会调用 builtin；通过实际 Bot 得到 plugin_empty；同时对照旧版空对象和新版空文本，包含 inChat=false。
2. 普通消息的搜索被空结果覆盖，原 builtin 搜索没有执行。
3. 两个 replace 生成提供者直接触发独占冲突（第二提供者为合成声明）。
4. 在实际 core host handler 注入合成 search；同一固定 query 下 today/year 的下游参数完全相同，freshness 丢失。
5. 实际 Bot 投给生成 provider 的消息丢失上述五个身份/触发字段。
6. Windows 真 worker 中的 detached 子进程确认已启动、worker 成功返回后，延迟任务仍被进程树清理终止。该项在非 Windows 跳过，不推断 POSIX detached 行为。

诊断不访问真实聊天、凭据、外部模型、微信或 cover 服务。诊断目录仅包含合成数据，保留于系统 Temp，脚本不递归删除；修复后应把对应诊断改为恢复行为断言，不能把“仍有缺陷”的断言当成长期验收绿灯。

此外，本次实际解压 `packages/model-router-2.1.2.zip`，以 `WHALE_ROUTER_HOST_SOURCE` 和 `WHALE_ROUTER_UNPACKED_ZIP` 启用 `plugins/model-router/tests/host.test.js`，真实宿主/本地合成 HTTP 接口的集成测试 1 项通过、未跳过。它证明当前包可运行，不证明已经恢复旧版全部路由策略。

其余结果：gate 差分 9 项（含两组各 2000 个固定随机用例）和真实 worker 2 项通过；voice-tone 当前范围 7 项通过；care 两插件 9 项通过；model-router 当前路由 7 项通过；context-notes 21 个样例、followup-window 35 样例+300 随机、daily-digest 26 样例+1 大输入+300 随机通过。市场校验 20 条；17 个当前插件源码清单、清单哈希、ZIP 哈希和宿主清单验证通过。

未完成真实 CodeBuddy/DSH、微信媒体投递、翻唱渲染、官方 care 与插件并发竞争的端到端测试，不能承诺真实环境全面可用。

## 恢复实施边界与验收顺序

插件市场 AGENTS.md 第 8 节要求：“目标版本缺少所需扩展点时，暂停上架，保留可独立交付的源码与草稿，列出缺少的扩展点、输入输出需求和受影响版本；只有用户明确要求时才另开宿主任务。”因此本文和诊断先独立交付，未修改宿主、未发布新包、未上架一个声称“完全等价”的版本。

需要另行授权的宿主范围是协议注册表、分发器、worker/任务生命周期、聊天输入投影、搜索、主动关怀与媒体投递接口，必要时包含 bridge；不是重建网页 UI，也不移除 API、安全闸或现有授权检查。

| 顺序 | 实施内容 | 必须通过的用户行为验收 |
| --- | --- | --- |
| 1 | 原流程委托与生成组合，修复 ruiping 和生成插件回退 | 普通消息、关闭聊天内启用、未命中、检索/模型失败与多个生成插件组合均能继续旧回复流程；无重复生成/发送。 |
| 2 | 渲染任务/服务生命周期与授权环境 | 翻唱后台任务在 handler 返回后继续；停用/撤权能停止受管任务；CLI 和本机服务在安装包环境可定位。 |
| 3 | 受控消息/身份历史和 search 日期/元数据 | addressing-guard 的 BOT/OTHER/UNSURE、故障放行和缓存一致；notes 使用正确身份；指定日期实际到达搜索器，来源展示与旧版一致。 |
| 4 | 每轮语音配置、自定义语气及媒体/回执 | 同设置下自定义语气/概率/实际语音通道一致；下一轮不被污染；小咪叮监听、文本/语音/图片/status 均恢复，并区分受理与送达。 |
| 5 | care 策略/上下文与统一发送预约 | 继承原目标/时段/频率/主人策略；官方与两个插件并发时不重复预约；失败释放、重启恢复均有证据。 |
| 6 | 各插件配置/数据迁移、版本化打包和安装回归 | 旧配置不必手抄；保留当前新增功能（如 FAQ）；每个修复包升版且不覆盖旧 ZIP；通过新旧输入/设置/错误差分，再做真实依赖验收。 |

实现可以更换内部机制，但功能、设置含义、触发条件、媒体结果、失败回退及组合运行必须逐项验收。没有完成这些证据前，状态保持“恢复中”，不能把清单验证或本表本身当成修复交付。
