# 接口契约（CONTRACTS）

| 项目 | 内容 |
|---|---|
| 契约版本 | **v2.0**（2026-12-22，对应 `main` 分支 Electron 桌宠） |
| 取代 | `feat/m0-shell` 分支的旧 IPC 协议 v1（那份只描述 M0 桌宠壳） |
| 适用范围 | `electron/main.cjs`、`electron/chat-backend.cjs`、`electron/house-window.cjs`、`electron/unity-house.cjs`、三个 preload、`electron/lib/*` |
| 配套 Schema | [`schemas/settings.schema.json`](../schemas/settings.schema.json)、[`schemas/chat.schema.json`](../schemas/chat.schema.json)、[`schemas/shihai-fact.schema.json`](../schemas/shihai-fact.schema.json)、[`schemas/shihai-loop.schema.json`](../schemas/shihai-loop.schema.json) |

> 修改任何 IPC 通道、数据结构或错误码时，必须同步更新本文件、对应 JSON Schema 和 `tests/`；
> 只改实现不改契约视为未完成。

## 1. 渲染层边界

渲染层（`src/**`）没有 Node 权限，不能直接使用 `ipcRenderer`。每个窗口只拿到一个 preload 暴露的对象：

| 窗口 | preload | 暴露对象 | 关键方法 |
|---|---|---|---|
| 桌宠窗（`src/index.html`） | `electron/preload.cjs` | `window.desktopPet` | `onStateChange(cb)` |
| 对话 / 主窗口 | `electron/chat-preload.cjs` | `window.eri` | `getState` `saveSettings` `sendChat` `abortChat` `onDelta` `onDone` `onError` `listModels` `testConnection` `listMemory` `deleteMemory` `maintainMemory` `clearMemory` `listVoices` `speak` `stopVoice` `voiceStatus` `startVoice` `minimize` `hide` `openHouse` `houseReply` `openCall` `quit` `openLink` `exportText` `setPinned` `locatePet` |
| 视频通话窗（`src/chat/call.html`） | `electron/call-preload.cjs` | `window.eriCall` | `toggleFullscreen` `exitFullscreen` `isFullscreen` `close` `onFullscreenChange` |
| 樱花宅邸 · 晴庭（Unity 独立进程） | 无 Electron preload（`electron/unity-house.cjs` 通过会话目录文件交换信号） | — | — |

## 2. IPC 通道

### 2.1 设置与窗口

| 通道 | 方向 | 入参 | 返回 / 事件 |
|---|---|---|---|
| `app:get-state` | invoke | — | `{version, settings, api, platform, shortcut}` |
| `app:version` | invoke | — | `string` |
| `app:save-settings` | invoke | `patch`（见 §3） | `{ok:true, settings, api}` 或 `{ok:false, error}` |
| `app:quit` / `app:open-link` | send | — / `url` | 仅允许 http/https 链接 |
| `window:set-pin` | invoke | `boolean` | `{ok:true, pinned}` |
| `window:minimize` / `window:hide` | send | — | — |
| `ui:open-settings` | main→renderer | — | 打开设置页事件 |
| `desktop-pet:state` | main→桌宠 | — | `"idle" \| "walk-left" \| "walk-right" \| "turn-left-right" \| "turn-right-left"` |

### 2.2 对话

| 通道 | 方向 | 载荷 |
|---|---|---|
| `chat:start` | send | `{requestId, messages:[{role:"system"\|"user"\|"assistant", content:string}]}` |
| `chat:abort` | send | `requestId` |
| `chat:delta` | main→renderer | `{requestId, delta}` |
| `chat:done` | main→renderer | `{requestId, content, model?, aborted}` |
| `chat:error` | main→renderer | `{requestId, message, code, status?, partial?, aborted}` |

- `requestId` 必填；缺失时主进程直接忽略请求。
- 主进程会丢弃 role 不在白名单或 `content` 为空白/非字符串的消息，`content` 截断到 20000 字；
  处理 `rememberShihai()` 之后若没有 `user` 消息，返回 `code:"no_messages"`。
- 上游请求超时 120000 ms，超时后以 `code:"timeout"` 结束。
- 详细消息 Schema 见 `schemas/chat.schema.json`。

### 2.3 对话上游（OpenAI 兼容）

`POST {baseUrl}/chat/completions`，`Authorization: Bearer {key}`，请求体：

```json
{
  "model": "…",
  "messages": [{ "role": "user", "content": "…" }],
  "temperature": 0.9,
  "max_tokens": 420,
  "stream": true
}
```

- `baseUrl` 先 `trim` 并去掉末尾 `/`；`temperature` 夹紧到 `[0,2]`，`max_tokens` 夹紧到 `[32,8192]`。
- 响应兼容两种：
  1. `content-type: text/event-stream`：逐行 `data: {json}`，`[DONE]` 结束；读取
     `choices[0].delta.content` / `delta.reasoning_content`；中文多字节可能被切在 chunk 边界，需用流式 `TextDecoder`。
  2. 其他类型：按普通 JSON 读取 `choices[0].message.content` / `reasoning_content`。
- 只返回 `reasoning_content` 没有正文、或 SSE 有可解析 JSON 但无任何内容时，报 `code:"empty"`。
- 错误码映射（`electron/lib/api.cjs`）：

| `code` | 触发条件 | 用户可见提示（摘要） |
|---|---|---|
| `no_key` / `no_base_url` / `no_model` / `no_messages` | 参数缺失 | 还没有配置 API Key / API 地址 / 选择模型 / 没有可发送的消息 |
| `http_error` | 上游非 2xx | 401 Key 无效；402 额度不足；403 无权限；404 地址或模型不存在；429 太频繁；5xx 服务不可用（附带 detail ≤ 500 字） |
| `network` | 断网 / DNS / 证书 | 网络连接失败 / HTTPS 证书校验失败 |
| `timeout` / `aborted` | 请求超时 / 用户停止 | 请求超时了 / 已停止回复 |
| `bad_response` | 响应体无法解析 | 上游返回了无法识别的响应 / 模型列表格式不正确 |
| `empty` | 无正文 | 模型没有返回内容 / 只返回了思考过程 |

`GET {baseUrl}/models`（`listModels`）接受 `{data:[{id}...]}` 或裸数组，`trim`、去重并过滤
匹配 `/image|embedding|tts|whisper|dall-e|sora|video|audio/i` 的模型 id。

### 2.4 模型、记忆、语音与窗口

| 通道 | 方向 | 入参 → 返回 |
|---|---|---|
| `models:list` | invoke | `{baseUrl?, apiKey?}`（缺省用当前设置/已解析 Key）→ `{ok:true, models, count}` 或 `{ok:false, error}` |
| `api:test` | invoke | `{baseUrl?, apiKey?}` → `{ok:true, count, message}` 或 `{ok:false, error}` |
| `pet:locate` | invoke | → `{ok, pet}`（重新定位桌宠窗口） |
| `dialog:export` | invoke | `{content, defaultName?}` → `{ok:true, filePath}` / `{ok:false, canceled?/error}` |
| `shihai:list` | invoke | → `{facts, loops, timeline, self, owner, canon, rules, stats}` |
| `shihai:maintain` | invoke | `{kind:"weekly"\|"monthly"}` → `{ok, report, stats}` |
| `shihai:clear` | invoke | → `{ok, archive, stats}` |
| `shihai:delete` | invoke | `{type:"fact"\|"loop", content}`（按内容精确匹配）→ `{ok}`；删除后分别保留最近 `factsKeep=800` / `loopsKeep=160` 条 |
| `tts:voices` | invoke | → `[LOCAL_VOICE, ...VOICES]` |
| `tts:speak` | invoke | `{text, voiceId?, rate?, preview?}`（text 截断 2000 字；`voiceEnabled=false` 且非 preview 时返回 `{ok:false, muted:true, error}`）→ `{ok:true, audio, bytes, engine, ...}` 或 `{ok:false, error}` |
| `tts:stop` | send | — |
| `tts:status` / `tts:start` | invoke | `tts:status` → `{alive, url, root, refPath}`；`tts:start` → `{ok, alive}` 或 `{ok:false, error}` |
| `tts:log` | main→renderer | 启动日志字符串 |
| `call:open` | invoke | 打开视频通话窗 → `{ok:true}` |
| `call:toggle-fullscreen` / `call:exit-fullscreen` / `call:is-fullscreen` / `call:close` | invoke | 全屏与关闭；`call:fullscreen-changed` 广播 `boolean` |
| `house:open` | invoke | 只有对话窗可调用；由 `house-window.cjs` 启动 Unity「樱花宅邸 · 晴庭」→ `boolean` |
| `house:reply` | send | 对话窗回复完成通知；晴庭可见时触发角色反应 |

> 晴庭是独立 Unity 进程（`electron/unity-house.cjs`），通过会话目录文件与 Electron 主进程交换 `ready` / `minimized` / `chat` / `focus` / `react` / `quit` 信号，不再经过 Electron preload 或 `ipcRenderer`；旧版 `src/house` 小屋及其 `house:model` / `house:ready` / `house:chat` / `house:leave` / `house:react` 通道已移除。

## 3. 设置契约（`settings.json`）

保存位置：`app.getPath("userData")/settings.json`（便携模式为 `<exe>/data/settings.json`；
首次启动会尝试从旧目录 `%APPDATA%/EriDesktopChat/settings.json` 迁移）。

- 字段、类型、范围与默认值以 `schemas/settings.schema.json` 和
  `electron/chat-backend.cjs` 的 `DEFAULT_SETTINGS` 为准。
- `app:save-settings` 接受部分字段补丁，按字段白名单校验；任一字段出错返回 `{ok:false,error}` 且不落盘。
  额外支持 `apiKey`（明文入参，落盘前转为 `apiKeyEnc`）与 `clearApiKey:true`。
- API Key 解析顺序：本地 `apiKeyEnc` 解密 → 环境变量 `BAOMIAO_API_KEY` → 本机 DSH 凭证
  `~/.dsh/.credentials.yaml`。`app:get-state` 只返回掩码 `keyMasked`，不返回明文或 `apiKeyEnc`。
- 落盘采用「临时文件 + rename」原子写；损坏的 `settings.json` 会先备份为 `*.broken-<时间戳>` 再回退默认值。
- `windowBounds` 必须是 4 个可转数字的字段，否则归 `null`。

## 4. 识海数据契约

目录选择顺序：`ERI_MEMORY_DIR` → `文档/绘梨衣对话/识海`（如存在）→ `userData/识海`；
便携模式把 `ERI_MEMORY_DIR` 指向 `<exe>/data/识海`。

| 文件 | 内容 | Schema |
|---|---|---|
| `facts.json` | 事实数组：`{content, created, source?, confidence?, pinned?, important?}` | `schemas/shihai-fact.schema.json` |
| `open_loops.json` | 未完成事项数组：`{content, status, due?, created?}` | `schemas/shihai-loop.schema.json` |
| `timeline.md` / `self.md` / `owner.md` / `canon.md` | 纯文本长期摘要，按标题注入系统提示 | — |
| `rules.md` | 由 `ensureRules()` 生成的可见维护规则 | — |
| `.maintenance.json` | `{lastWeekly, lastMonthly, lastReport, rulesVersion}` | — |
| `backups/pruned-<时间>-<label>.json` | 被清理内容归档，最多保留 `archiveKeep=12` 份 | — |

- 时间戳：写入时用本地时间 `YYYY-MM-DD HH:mm[:ss]`（`rememberShihai` 写 `YYYY-MM-DD HH:mm`）；
  解析时把空格换成 `T` 后 `Date.parse`，无法解析按 `0` 处理。
- `rememberShihai()` 拒绝包含 `密码|身份证|银行卡|手机号|验证码` 的内容和空内容；已存在的包含关系不重复写入；
  只保留最近 `CONFIG.factsKeep=800` 条。
- 维护规则（常量在 `CONFIG`）：
  - `scoreFact` = 置信度（缺省 0.6）+ 置顶 `+1` + 重要关键词 `+0.3` + 新鲜度（<3 天 `+0.08`；
    30–90 天 `-0.18`；>90 天 `-0.32`），最后夹紧到 `[0, 1.5]`。
  - 周清：`minAgeDays=14`、`scoreCut=0.28`、`factsKeep=800`；月清：`minAgeDays=7`、`scoreCut=0.38`、`factsKeepDeep=550`。
  - 去重：去除空白与标点后转小写比较；完全相同留分数高者；长度 ≥4 的包含关系留更长者。
  - 未完成事项：`status !== "open"` 且创建超过 30 天会在周清中移除；上限 `loopsKeep=160`（月清为其 75%，即 120），超出时按先后截断。
  - `maybeRun`：首次运行只记录 `lastWeekly/lastMonthly` 不清数据；超过 7 天运行周清，超过 30 天运行月清。
  - 被清理数据先写入 `backups/` 归档；`clearAll()`（手动清空）同样先归档。
- 读写失败不得抛出到 IPC 层：读取异常回退空列表/空字符串，写失败返回 `false`/`{ok:false}`。

## 5. 语音合成契约

- 音色枚举：`local`（默认，本机 GPT-SoVITS）或 `VOICES` 中 4 个 `zh-CN-*` 在线音色；未知值回退 `local`。
- 语速 `rate`：整数，夹紧 `[-50, 50]`；本机语音换算为 `speed_factor = 1 + rate/100`。
- `prepare(text)`：去掉代码块（替换为「。」）、行内代码反引号、图片、链接 URL、标题/列表前缀、Markdown 符号，压缩空白。
- 本机语音：`POST {localUrl}/tts`，JSON 字段 `text, text_lang:"zh", ref_audio_path, prompt_text, prompt_lang, text_split_method:"cut5", batch_size:1, media_type:"wav", streaming_mode:false, speed_factor`；
  `eriiCall` 模式额外带 `temperature:0.7, top_k:15, top_p:0.9, repetition_penalty:1.3, seed:20261114`。
- 返回 data URL（`audio/wav` 或 `audio/mpeg`），空文本返回 `{ok:false, error:"没有可朗读的文字。"}`。

## 6. Live2D 分层资源的静态契约

由两个验收脚本检查，修改分层素材后必须运行：

- `node scripts/validate-live2d-call.js`：检查 `src/chat/assets/live2d/eri_call_bust_v2/` 的 21 层 PNG、
  manifest、通话页接线、原生 `model3.json`/`.moc3` 缺失时不得声称 ready。
- `node scripts/validate-fullbody-rig.js`：检查 `eri_call_fullbody/` 的 23 个 768×768 图层与 manifest，
  并确认没有生成伪造的 `model3.json` / `.moc3`。

## 7. 变更规则

1. 破坏性修改（删除/改名通道、改字段语义、改错误码）必须提升本文件版本号并在 PR/工单中说明。
2. 新增字段保持向后兼容（旧字段保留、提供默认值）。
3. 每个新增或修改的契约至少补一个 `tests/` 用例；`npm run verify` 全绿后才允许合并。
