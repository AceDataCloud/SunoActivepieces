# Suno for Activepieces

通过 Ace Data Cloud 创建和二次创作 Suno 音乐。Piece 提供十二个动作，覆盖生成、续写、拼接、风格、歌词、上传、翻唱、分轨、人声片段及单个或批量任务查询。异步请求返回任务 ID 不代表结果已经完成。[English](README.md)

**分发状态：**[`@acedatacloud/piece-suno`](https://www.npmjs.com/package/@acedatacloud/piece-suno) 已作为附带 provenance 的公开 npm 包分发。本源码对应 `0.1.9`，已发布版本请查看 npm；它尚未进入 Activepieces 共享公共目录。上游当前暂停接收外部作者向 monorepo 发起的非邀约 PR，允许作者在仓库外发布自己的 Piece 包。

在歌曲生成的 `model` 参数中选择 `chirp-v6.1`，或选择 `chirp-v6.1-wild` 探索更多曲风与配器变化。

## 1. 安装 Piece

在 Activepieces 0.92.2 中进入 **Platform Admin → Catalogue → Pieces → Install Piece**，选择 **NPM Registry**，填写 `@acedatacloud/piece-suno` 和已发布版本（本次目标为 `0.1.9`），点击 **Install**。我们实测的社区版中，**Packed Archive (.tgz)** 选项处于禁用状态。

安装后，在流程中添加动作并搜索 **Suno**，核对名称、Suno 图标和十二个动作。源码仓库或 npm 上有包，不等于所有 Activepieces 用户都能在共享目录里直接搜到；目标实例仍需管理员安装。

以下历史截图来自独立的 Activepieces CE 0.92.2 实例，显示 0.1.0 版本的两个动作和旧 Ace 图标；当前包使用 Suno 图标。截图证明实例内可用，不代表进入了共享公共目录：

![实例管理员目录中的 Suno Piece](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/docs/screenshots/01-installed-catalog.jpg)
![流程搜索中的两个 Suno 动作](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/docs/screenshots/02-action-search.jpg)

开发者无需密钥即可构建和验证：

```bash
npm ci --legacy-peer-deps
npm test
npm pack
```

生成的 `.tgz` 含已编译的 JavaScript 和声明文件。不要把密钥放进包或流程导出文件。

## 2. 获取 Ace Data Cloud API Key

登录后，应用页面会自动准备好**通用应用**卡片。若卡片尚无 Key，请先选择**创建 API Key**。通用应用 Key 可访问账号已获授权的服务；专用应用 Key 仅限对应服务。

1. 登录 [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen)。
2. 使用**通用应用**卡片并确认账号有 **Suno** 权限，生成前查看当前[价格](https://platform.acedata.cloud/models?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen)。通用应用余额不足时，点击该卡片上的**充值**。
3. 点击应用卡片上 **API KEY** 旁的复制按钮，或进入 **Manage Keys → Create** 创建名为 `Activepieces Suno` 的独立 Key，按需设置有效期、用量限制与 API 限制，创建后复制 Key。若设置 **Allowed APIs**，应同时包含 `/suno/audios` 与 `/suno/tasks`。

在 Activepieces 连接中只填 Key 本身，不要加 `Bearer `。平台管理 Token 不是生成 API Key。不要把 Key 写进提示词或流程导出文件。

## 3. 建立首个流程

1. 选择 **Start from scratch**，再选择适合项目的触发器。若使用我们实测的手动首跑示例，目标实例没有 **Manual Trigger** 时先安装官方 `@activepieces/piece-manual-trigger` 版本 `0.0.8`。
2. 添加 **Suno → Create Suno audio task**，使用 Ace Data Cloud API Key 新建连接。
3. 模型选 `chirp-v6`，打开 **Instrumental only**，音乐描述填写：

   ```text
   A short gentle instrumental piano melody for a sunrise, no vocals.
   ```

4. 可将 **Target duration in seconds** 设为 `10`。该值是目标时长，实际成品可能不同。
5. **只运行一次**创建动作，保存输出的 `task_id`。若流程会重试失败步骤，请关闭创建动作的自动重试；每次创建都可能产生新的计费任务。
6. 添加 **Get Suno task**，将 **Task ID** 映射为创建动作输出的 `task_id`。该动作只查询一次。若返回 `pending`，等待后只查询**同一个任务 ID**；重复查询流程不要重新执行创建动作。
7. 仅当 `status=succeeded` 且 `success=true` 时，打开 `media_urls` 中的链接。pending 时的试听链接不是最终成品；`failed` 时用任务或 Trace ID 查询请求历史。

可以[下载无密钥首跑流程](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/examples/suno-quickstart.json)，在 **Automations → Import → Import Flow** 中导入。此文件已在 Activepieces 0.92.2 中实际导入：两个 Suno 动作和 `task_id` 变量映射均保留。导入后的两个动作会显示 **Select a connection**，请先配置自己的 Key。示例中没有测试任务 ID、连接 ID 或 API Key。

![导入后连接仍为空的创建动作](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/docs/screenshots/03-imported-create-config.jpg)
![导入后映射上一步任务 ID 的查询动作](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/docs/screenshots/04-imported-flow.jpg)

以下两条无密钥示例命令可直接复制使用；先在环境变量 `ACEDATACLOUD_API_TOKEN` 中放入自己的 Key：

```bash
curl -X POST https://api.acedata.cloud/suno/audios \
  -H "Authorization: Bearer $ACEDATACLOUD_API_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"action":"generate","model":"chirp-v6","prompt":"A short gentle instrumental piano melody for a sunrise, no vocals.","instrumental":true,"duration":10,"async":true}'
```

保存返回的 `task_id`，之后只查询该任务：

```bash
curl -X POST https://api.acedata.cloud/suno/tasks \
  -H "Authorization: Bearer $ACEDATACLOUD_API_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"action":"retrieve","id":"<同一个 task_id>"}'
```

## 4. 自定义、续写和拼接

1. 选择 **Create custom Suno audio task**。人声音乐填写 **Lyrics**（完整歌词）或 **Lyric prompt**（歌词描述），可选填写 **Music style** 和 **Title**。同时填写歌词和歌词描述时优先使用歌词；纯音乐打开 **Instrumental only** 并留空两个歌词字段。目标时长可选填 10–360 整数秒，成品时长可能不同。公开目录建议新接入使用三个 v6 模型；旧模型标为 legacy，限制和价格可能不同。
2. 用 **Get Suno task** 查询创建动作返回的任务 ID。成功后从 `result.data[].id` 选择一首歌的**音频 ID**；它不是 `task_id`。
3. 在 **Extend Suno audio** 输入原音频 ID 和大于零的续写秒数。普通模式填写音乐描述；使用歌词与风格时打开 **Custom lyrics and style** 并填写相应字段。新提示只作用于续写片段。续写动作返回新的任务 ID，继续查询至完成。
4. 续写结果是新片段，不包含完整原曲。把续写完成结果的 `result.data[].id` 交给 **Join Suno audio clips**，提交一次并查询新的任务 ID，得到完整歌曲。

可分别导入无密钥的[自定义生成](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/examples/suno-custom-quickstart.json)、[续写](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/examples/suno-extend-quickstart.json)和[拼接](https://raw.githubusercontent.com/AceDataCloud/SunoActivepieces/main/examples/suno-concat-quickstart.json)两步示例；配置自己的连接，并将 `<...audio-id>` 替换为已完成的真实音频 ID。上一阶段完成后再执行下一阶段。示例不会自动重新提交创建任务，也不会将未完成片段送入下一次付费操作。

创建、续写、拼接是独立请求，均可能计费；请关闭这三个动作的流程级自动重试。超时或没有返回任务 ID 时先查请求历史。任务不存在、返回的任务 ID 不匹配、完成的歌曲没有最终音频或人声片段没有 ID 时会报错；未完成的试听链接不会出现在 `result` 或 `media_urls`。

## 5. 风格与人声片段

**Optimize Suno style** 发送一次风格提示并同步返回结果，可将 `data.upsampled_tags` 映射到自定义音乐动作的 **Music style**。服务可能返回与输入相同的文本；没有风格结果或请求失败时会报错。[风格示例](examples/suno-style-quickstart.json)

**Extract a Suno vocal segment** 接收已完成歌曲的音频 ID 和 `0 ≤ start < end`、长度小于 30 秒的区间。提交一次后用 **Get Suno task** 查询同一任务 ID；`status=succeeded` 时从 `result.data.id` 取得人声 ID。有的完成结果包含 `result.data.vocal_audio_url`，有的只返回人声 ID，此时 `media_urls` 可能为空。该动作提取供歌手风格使用的短片段，不等同整曲分轨。[人声片段示例](examples/suno-vox-quickstart.json)

风格优化和人声片段提取可能计费，请关闭流程级自动重试；返回不确定时先查请求历史。不要把未完成预览当成最终结果。若限制 **Allowed APIs**，除 `/suno/audios`、`/suno/tasks` 外，使用对应动作还需允许 `/suno/style`、`/suno/vox`、`/suno/lyrics`、`/suno/upload`。

## 6. 歌词、参考音频、翻唱和分轨

**Generate Suno lyrics** 同步返回歌词候选，`data` 中包含 `text`、`title` 和 `tags`，可选默认或 Remi v1 模型。[歌词示例](examples/suno-lyrics-quickstart.json)

**Upload a Suno reference audio** 接收有权使用、可公开访问的音频 URL。标准模式可能直接返回已完成的 `audio_id`；增强模式要求 HTTPS 和名称，返回任务 ID，需通过 **Get Suno task** 查到成功，再取 `result.data.audio_id`。Persona ID 仅支持标准模式；可选回调必须使用 HTTPS。[上传示例](examples/suno-upload-quickstart.json)

**Create a Suno cover** 接收已完成歌曲或上传音频的 ID，选择对应来源类型。**Separate Suno stems** 可选人声与伴奏，或全部可用轨道。两者均返回任务 ID，查询同一 ID 直至成功后从 `result.data` 和 `media_urls` 读取结果。[翻唱示例](examples/suno-cover-quickstart.json) · [分轨示例](examples/suno-stems-quickstart.json)

**Get Suno task** 和 **Get multiple Suno tasks** 也能识别没有音频的已完成歌词或风格结果。批查一次查询最多 50 个不重复的 ID，`items` 按输入顺序返回，未完成任务不暴露试听链接。缺失、重复或不匹配的 ID 会报错，不会静默返回残缺结果。[批查示例](examples/suno-batch-quickstart.json)

歌词、上传、翻唱和分轨可能计费，请关闭创建动作的流程级自动重试。此 Piece 尚未覆盖所有 Suno 操作，例如片段替换和自定义模型管理。

## 7. 核对费用与排障

在 [Ace Data Cloud 的请求历史和账单](https://platform.acedata.cloud/console/usages?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen)里核对**一次**创建请求、任务 ID 和 Credits 扣费。查询任务不会新建歌曲。每次付费生成前应读取控制台当前价格和服务权限。

| 现象 | 处理 |
| --- | --- |
| 401 / 403 | 核对完整 Key、Suno 权限、有效期，以及两个 API 路径的 Allowed APIs。 |
| 400 | 核对模型、提示词和可选时长（10–360 的整数秒）。 |
| `pending` | 等待后查询同一 ID，不要重跑创建动作。 |
| 429 | 降低并发，稍后查询；避免自动重试付费创建。 |
| 创建时超时或 5xx | 先查请求历史；任务可能已被接收。 |
| `failed` | 用任务或 Trace ID 查失败原因，不要泄漏 Key。 |

Piece 只向 `https://api.acedata.cloud` 发送用户所选输入与 API Key。任务输出仅在终态展示媒体链接，并过滤内部路由字段。[源码](https://github.com/AceDataCloud/SunoActivepieces) · [支持](https://github.com/AceDataCloud/SunoActivepieces/issues) · dev@acedata.cloud。

API 请求验证 HTTPS 证书，且仅访问 `api.acedata.cloud`。网络失败与 HTTP 错误不自动重试；重新创建前先查请求历史。此传输方式不支持 HTTPS 代理配置。

## 图文配置参考

![复制 Key 或管理密钥：真实脱敏 Ace 控制台](docs/screenshots/get-api-key-en.png)

![官方 Activepieces 通用安装弹窗](docs/screenshots/install-piece.png)

2026-10-18 复用的真实/官方参考图，[固定来源与边界](docs/screenshots/onboarding-source.json)保留。安装图不是本 Piece 已被官方共享目录收录的证明。管理员安装后按服务名搜索并核对 **Suno** 和已安装的 `@acedatacloud/piece-suno` 包；Key 只放动作连接。源码 PR、npm 发版、官方目录收录与真实首用分别验收。
