# 项目上下文

「知音」教学智能体：面向音乐教学场景的全栈应用（学生/教师双角色，接入超星统一认证，教师额外安全密码校验；配置见 `docs/chaoxing-auth.md`）。

## 五大板块与代码位置
- 练琴记录：`src/app/(app)/practice/`（列表页 + `session/[id]/` 沉浸练习页：计时 + MediaRecorder 录音 + 结束存档）
- 乐谱分析：`src/app/(app)/analysis/` + `src/app/api/analysis/route.ts`（LLM 视觉识别图片 / MusicXML·ABC 文本 → 结构化 JSON 指标）
- 练琴社区：`src/app/(app)/community/` + `/api/posts`、`/api/comments`、`/api/posts/[id]/like`
- 音乐史地图：`src/app/(app)/map/` + `src/lib/composers.ts`（中西作曲家史实数据，头像在 `public/avatars/`）
- 数据分析：`src/app/(app)/stats/` + `/api/stats`（教师端聚合统计）

## 关键约定
- 身份：超星认证中心的一次性票据由服务端验证，再建立 HttpOnly 签名会话；教师须额外安全密码校验。`src/lib/user-context.tsx` 仅读取服务端会话，不信任 localStorage 或请求 user_id 作为身份来源。登录账号区优先显示真实姓名，已验票的姓名、学工号、学校等白名单资料存于仅服务端可访问的 `auth_identities`；本人通过 `/api/auth/session` 读取。社区仍使用 `profiles.nickname`，不公开私有认证资料。
- 数据：本机默认 SQLite（`data/zhiyin.sqlite`，`src/lib/local-database.ts` 自动建库），可设 `ZHIYIN_DATA_DIR` 指定持久目录；业务 CRUD 一律走 `/api/*` + `createSupabaseServer()` 统一数据入口。`ZHIYIN_STORAGE_MODE=supabase` 可使用原 Supabase／PolarDB 配置；远程 schema 在 `src/db/schema.ts`，迁移在 `drizzle/`。
- **教师曲库按「题库」共享**：`canReadScore` 的教师分支直接返回 true——任一教师上传的琴谱（含未发布草稿）其他教师都能看到；学生仍只看 `published` 且命中 `target_classes` 的谱，学生个人谱（`source='student'`）始终只对本人可见。`canManageScore`（`teaching-validation.ts`）允许教师修改**同行上传的教师谱**信息（PATCH 不再限 `owner_id`），但**删除仍限上传者本人**（DELETE 保留 `owner_id` 条件）。跨教师编辑会复用对方谱页/封面文件，因此 `teaching-server.ts` 的 `sharedTeacherFileType()` 放宽了文件校验：只承认「已被 `source='teacher'` 的琴谱引用」的文件，学生录音、头像等私人文件仍不可跨账号引用。`/api/scores` 会附带 `owner_name`，教师端列表显示「本人上传 / 由 XX 上传」并隐藏他人琴谱的删除入口。
- **jsonb 包含查询禁用 `supabase-js` 的 `contains()`**：该实例上 `.contains('pages', [{ file_id }])` 会返回 `invalid input syntax for type json`（入参被二次序列化），删除琴谱、附件引用校验都会 500。统一改用 `.filter('pages', 'cs', pageReferenceFilter(fileId))`（`pageReferenceFilter` 在 `src/lib/teaching-server.ts`）；本地 SQLite 客户端（`local-database.ts`）已实现 `filter(..., 'cs', ...)`，语义等同 `contains`。
- **列表接口只给封面与首图，整谱按需拉取**：每次为 `coze:` 文件签名约 50ms，曲库 139 首 7944 页全量签名会跑满 2 分钟以上（表现为「曲谱库一直转圈」）。`refreshScoreFiles(rows, { pages: 'first' })` 只签封面和每首第一页；`/api/scores`、`/api/practice-list` 用 `first`，`/api/scores/:id`、POST/PATCH 单谱返回用默认 `all`。前端预览（`practice/page.tsx`、`score-management.tsx`）先调 `/api/scores/:id` 拿整谱；下载走服务端合成，不依赖列表 URL。签名结果有 5 分钟内存缓存（`signedUrlCache`，只缓存 `coze:` 链接——本地文件删除后必须立即失效），重复访问命中后约 0.1s。
- 敏感文件不入库：`zhiyin-secrets.env`、`.env.production` 及 `.python-runtime/`、`.python-packages/`（构建产物）已在 .gitignore 中，任何情况下不得 add/commit/push 到 git；这些仅存在于本地工作区供运行使用。构建产物由 build.sh 自动生成。
- LLM：`coze-coding-dev-sdk`（npm `0.7.32`，与对象存储 `coze-files.ts` 同包）的 `LLMClient`/`SearchClient`/`Config`，`new Config()` 自动读取平台 workload identity（`COZE_*` 变量）完成认证，无需自配 key；对话统一走 `/api/chat`（SSE 流式），前端用 `src/components/chat-panel.tsx`（Reader 逐块渲染）。旧私有包 `coder-coding-dev-sdk`（`CODER_CODING_*` 变量）已移除，切勿引回。新版 SDK 注意：`LLMConfig` 不支持 `maxTokens`；`SearchClient.webSearch()` 返回 `SearchResponse`，结果在 `.web_items`（`WebItem` 无 `thumbnail`/`cover` 字段）；`Config` 无 `modelApiKey` 属性；chat 路由按 SDK 规范用 `HeaderUtils.extractForwardHeaders(request.headers)` 转发请求头。在沙箱/单测中无平台变量时 LLM 不可用属预期，可用 `t.mock.method(LLMClient.prototype, ...)` 或 `COZE_API_TOKEN` 注入测试。智能讲解（`/api/chat`）不再强制"仅已收录资料"：已收录资料（课程知识、地图人物、乐谱解析）优先引用，未收录的人物与细节（如创作年代、时代背景）可结合模型通用音乐史知识回答，但不得臆造谱面未识别的数据或编造文献出处。
- 文件：录音、谱图、头像与视频统一走 `/api/upload`。扣子预览和部署使用项目绑定的 Coze 对象存储，数据库保留 `coze:` 文件编号。独立本机开发可使用 `data/uploads` 与 `local:` 文件编号。
- 琴谱上传（`src/components/practice/score-editor.tsx`）：**选文件后即后台预上传谱页**（`uploadPage`/`inFlightUploads` 防重复，状态区显示"正在预上传 N / M 页"），保存时 `uploadScorePages` 直接复用 `page.uploaded` 不再串行等待；未保存关闭/移除时由 `pageCleanup`（与 `coverCleanup` 同机制）调用 DELETE 清理孤儿文件。`/api/upload` 的 POST `purpose` 支持 `map-avatar | score-cover | score-page | score-pdf`（`score-page` 放行 PDF 不做栅格校验；学生 PDF 走 `score-pdf` 由服务端校验页数 1..`MAX_SCORE_PAGES`），DELETE 校验 `score-cover`/`score-page` receipt 且未关联 scores（`cover_file_id` / `pages` jsonb）才删除。学生选 PDF 一律走"选页转图片"（`ScorePdfPicker` → `extractScorePageImages`）；教师 PDF 也一律整份转图片（`importTeacherPdfs`：每份 PDF 全页栅格化为一张多页 Draft，逐份入队并立即 `preUploadDraft`，单份超过 `MAX_SCORE_PAGES` 才拒绝），因此 PDF 不再受 16MB 网关限制，只有单张图片仍受 `UPLOAD_LIMIT_LABEL` 约束。
- **选择器（`score-editor.tsx` 的 `chooseFiles`）一次可传多份 PDF**：`pdfs.length > 1`、或带 `draftId` 追加、或教师选 PDF、或 PDF 与图片混选时，一律交 `importPdfs(pdfs, draftId)`（每份 PDF 整份逐页转图，各成一首；带 `draftId` 时追加到该首），不再提示「请单独选择一份 PDF」——学生上传个人琴谱同样支持批量 PDF。只有「学生 + 未编辑 + 仅一份 PDF」保留原选页器交互（`openPdfPicker`）。
- **学生 PDF 一律逐页转图片保存**：学生 PDF 无论大小（几百 MB 扫描件常见），`confirmPdf` 都走 `extractScorePageImages`（`src/components/practice/score-pdf.ts`，复用 `readScorePdfPage` 以 2000 长边渲染每页 JPEG 0.9），每个选页组变成**多张图片 Draft**（`pages` 多个元素），保存时逐张走 `score-page` 图片上传（每张远小于 16MB），服务端 `pages` jsonb 多页图片天然兼容、不做总量限制；单首页数上限 `MAX_SCORE_PAGES = 1000`（`src/lib/score-pages.ts`，同时约束前端选页器与 `teaching-validation.ts`）。栅格化后立即 `preUploadDraft` 预热，首张图片同时作为 autoCover 来源。旧"合并 PDF"路径（`extractScorePdfs`）、学生 PDF 直传（`uploadPersonalScorePdf` XHR）与教师 PDF 直传均已删除。
- **部署网关体积上限 16MiB**：线上部署域名（`ZHIYIN_PUBLIC_ORIGIN` 对应 host）的反向代理对单次请求体硬限制 16MiB，超限返回 **413** `{"error_code":"request_body_too_large","error_message":"request body exceeded max limit of 16MB"}`（无 `error` 字段，前端 `data.error` 取不到值）。业务层 `MAX_FILE_SIZE=100MB` 只是兜底，**真正先触达的是网关 413**。前端按 `DEPLOYMENT_UPLOAD_LIMIT = 16MB - 2KiB`（`src/components/practice/score-pdf-upload.ts` 导出）预检并给出压缩提示；`score-editor` 的 saveRequest 与 `uploadPersonalScorePdf` 均解析 413 的 `error_message` 以显示可读文案。排查 413 时先经 curl 直接对部署域名二分探测（16.2MB→413 / 15.8MB→放行），不要只在本地日志里找。
- **练习录音走分片上传，绕开网关 16MiB**：浏览器 MediaRecorder 默认码率下 45 分钟录音可达 40MB+，单请求必然被网关断开（表现为 `Failed to fetch`，应用日志里看不到这次请求）。`src/components/practice/practice-recording-upload.ts` 在 >12MiB 时把录音切成 8MiB 分片依次 `POST /api/upload`（带 `upload_id`/`chunk_index`/`chunk_total`），服务端 `src/lib/upload-chunks.ts` 落到 `os.tmpdir()/zhiyin-upload-chunks/<owner+uploadId>`。**只有 `audio/*` 允许分片**，分片数上限 64、单片 ≤ 8MiB、合并后 ≤ 512MiB（约 8 小时录音，前端超过会自动结束并提示；录音区实时显示已录体积与上限）。拼齐后**不在请求里同步合并**：最后一片立即返回 `{pending:true, finalizing:true}`，服务端后台用 `uploadCozeFileStream`（SDK `streamUploadFile`，流式读 part 文件，不把整段读入内存）写入对象存储，结果存进程内状态表；前端轮询 `GET /api/upload/status?upload_id=…` 拿 `fileId`/`url`（`state: running|done`，失败抛可读文案）。这样几分钟级的合并上传不会顶到网关响应超时。实测 48MiB（6 片）上传+合并 6.6s、256MiB（32 片）41s，字节数与源完全一致。临时文件在容器本地 `/tmp`，进程重启会丢未完成的上传，前端保留录音可重试。
- **music21 已内置为自包含可执行文件（生产主路径，2026-12 起）**：`vendor/music21-analyze`（38MB，PyInstaller onefile，含 Python 解释器 + music21 10.5.1）随仓库提交，`scripts/build.sh` 构建后拷到 `dist/python/analyze`。运行时 `resolveMusic21Parser()` 按 `ZHIYIN_MUSIC21_PYTHON` → `dist/python/analyze` → `vendor/music21-analyze` → Python 候选的顺序**逐个探活**（二进制探活用一段最小 MusicXML 走 stdin，检查输出含 `provenance`），命中写入 `parserCache`。**生产容器没有 python3 也不影响深度解析**，`.mxl`/`.musicxml` 均可用。重建二进制：`PYTHONPATH=.python-packages python3 -m PyInstaller --onefile --name analyze --distpath /tmp/pyi/dist --workpath /tmp/pyi/build --specpath /tmp/pyi --paths .python-packages --exclude-module matplotlib --exclude-module fontTools --exclude-module PIL --exclude-module tkinter --exclude-module IPython --exclude-module pytest --exclude-module sphinx scripts/music21/analyze.py`，产物拷到 `vendor/music21-analyze` 并 `chmod +x`（实测 `env -i` 下 0.8s 出结果，`ldd` 只依赖 glibc ≥ 2.14）。
- 本地开发的可选 Python 路径（内置解析器缺失时才用）：`ZHIYIN_MUSIC21_PYTHON` → `.venv-music21/bin/python` → 同 venv + `PYTHONPATH=.python-packages` → `.python-runtime/python/bin/python3` + `PYTHONPATH=.python-packages` → 系统 `python3` + `PYTHONPATH=.python-packages` → 裸 `python3`，`usable()` 执行 `import music21, defusedxml; from music21 import converter` 探活（`from music21 import converter` 不能省：残缺安装会让 `import music21` 变成 namespace package 假通过）。
- **实测：沙箱/预览重启会清空 `.venv-music21/lib/python3.12/site-packages`（目录骨架、bin 符号链接、pyvenv.cfg 都在），`.python-runtime` 也可能被清理，而 `.python-packages` 完好**。所以依赖锚点必须是 `.python-packages`；诊断顺序：先 `PYTHONPATH=.python-packages python3 -c 'import music21; from music21 import converter'`，再单独试 venv。
- **生产运行容器没有 Python（实测，别再假设有）**：`scripts/start.sh` 的启动日志实测打印 `[music21] WARN: 无系统 python3，跳过启动期自愈`；构建期装好的 `.python-runtime`/`.python-packages` 也不随构建产物进入运行容器。**这正是内置 `vendor/music21-analyze` 的原因**——深度解析不再依赖容器里的 Python。历史坑（都别再退回）：探活必须 `from music21 import converter`；`pip --target` 必须带 `--upgrade`；`python3 -m venv` 在缺 ensurepip 的镜像必然失败；python-build-standalone `install_only` 不自带 pip（要 `-m ensurepip --upgrade` 自举）。
- **线上部署验证方法**：`search_runtime_log` 返回的每条 `commit_hash_short` 就是生产正在跑的提交，先确认它等于目标提交再判断"线上好不好"；`search_runtime_log` 带 `query` 能捞到 `[music21]` 启动日志，是判断运行容器有没有 python3 的最快手段。实测接口用 `/proc/<dev-pid>/environ` 里的 `ZHIYIN_SESSION_SECRET` 签 `kind:"session"` 的 teacher cookie（payload `{kind,userId,role,expiresAt}`，cookie = `base64url(payload).base64url(HMAC-SHA256(payload,secret))`）打 `POST https://zzj2nrzrmf.coze.site/api/analysis`，`origin` 头必须等于 `ZHIYIN_PUBLIC_ORIGIN`（本地也一样，否则 403「请求来源无效」）。
- **题名与作曲者补全（`src/lib/score-metadata.ts`）**：导出工具常不写 `work-title`/`creator`，`/api/analysis` 在 `scoreSource` 之后用 `guessScoreIdentity()` 按「文件名 + 年表（277 位作曲家）」补题名与作曲者（作品号 KV/K/BWV/WoO/Op/Hob/D 一并格式化），补全时置 `metadataBasis='file-name'` 并追加一条 warning 提示与原谱核对；谱面已有值不覆盖。同名作曲家靠年表星级与手写条目排序（`mozart` 判为莫扎特而非列奥波德）。`test/demo/未命名` 这类通用文件名不当题名。
- **导赏兜底（`src/lib/score-guide.ts` / `score-explanation-server.ts`）**：课程资料没收录时，`composerBackground`/`period` 由年表史实兜底（kind `public`），`workBackground` 保持 null（不拿谱面结构冒充作品背景，`completeScoreGuide` 的检索结果仍可覆盖 kind `score` 兜底）。导读文本里「作品背景」缺资料时改用 `guide.fields.melody` 的谱面事实，「创作年代」缺资料时写"具体创作年份未收录；所属时期为X"，不再是空白"暂缺可核验资料"。`fillMissing` 允许模型在作品可唯一识别时给创作年代，但要求推断写成区间并注明，输出仍带"（模型补充，待核验）"。
- **解析环境诊断**：`GET /api/analysis/diagnostics`（仅教师）返回容器 OS、cwd、内置二进制路径与探活结果，用于判断线上为何退回纯 JS 解析；`music21Diagnostics()` 在 `src/lib/music21-analysis.ts`。
- **`assets/` 已被 gitignore**：手动测试用的零散谱面放这里，不入库。
- **琴谱分析降级链**：`/api/analysis` 上传路径先走内置 music21 解析器（生产主路径），抛 503 时改用纯 JS `parseNotation`——`.mxl` 先用 `fflate` 解压（`src/lib/mxl.ts` 的 `readCompressedScore`，按 `META-INF/container.xml` 的 rootfile 取主谱，缺失时取包内第一个 xml）再交给 `xmlAnalysis`，解析出标题/作曲家/调性/音高/音域/音符数/直方图，并在 `warnings` 里标注和声色彩与多声部指标缺失；纯 JS 也解析不了时返回 422 + 明确导出建议。**降级判断必须按 `cause.status === 503` 的结构判断，不能写 `cause instanceof ApiError`**：Next 打包后 `ApiError` 可能在不同 chunk 各有一份实例，`instanceof` 会失效（4ebd49cf 版本线上仍 503 就是这个原因）。实测：移走 `.python-packages` 与 `.python-runtime` 后，`.musicxml` 和 `.mxl` 上传均返回 200 + 基础指标；恢复依赖后返回 music21 10.5.1 深度结果。
- **构建/启动脚本不再为 Python 空转**：`scripts/build.sh` 在没有系统 python3 时直接 `SKIP`（不再下载 239MB 解释器），有 python3 时按 [1] 系统 python3 + `pip --target .python-packages` → [2] venv 安装（`ensure_pip` 用 ensurepip 自举 pip）；**无论哪条路径，构建末尾都会把 `vendor/music21-analyze` 拷到 `dist/python/analyze`**（缺失只告警，不阻断构建）。`scripts/start.sh` 启动前探活，有 python3 且未命中时 best-effort 补装，失败只告警；`scripts/dev.sh` 本地启动前自愈。`.python-packages/`、`.python-runtime/`、`.venv-music21/` 均在 `.gitignore` 中，**不得提交**（曾误把 1 万+ 依赖文件加入索引，已 `git rm --cached` 清理）；`vendor/music21-analyze` 必须提交，它是生产深度解析的唯一来源。
- **姓名以学习通为准**：`profiles.nickname` 在登录（`saveAuthProfile`）时会被已验票的 `auth_identities.details.real_name` 接管，但**只接管系统占位昵称**（`学生xxxxxxxx`/`教师xxxxxxxx`），学生自己起的昵称（如「夜航星」）保留。`personName()` 会清洗超星偶发的 latin1 乱码、拒绝纯学号（`^\d{6,}$`、`student_20260001`）与控制字符，`isPlaceholderNickname()` 判定占位。历史账号已用一条 `update profiles ... from auth_identities` 回填 63 个（条件同占位正则），前端列表（练习记录、学生管理、社区、未交名单）因此直接显示真名，不需要额外 `display_name`。
- **录音可拖动进度条**：Chrome MediaRecorder 产出的 WebM 不带 Duration，播放器读成 `Infinity` 就拖不动。录制结束在 `captureRecording` 里用 `withSeekableDuration`（`src/components/practice/recording-duration.ts`，基于 `fix-webm-duration`）补写 Duration 再上传；mp4（Safari）跳过，修补失败保留原文件不阻断保存。播放统一用 `RecordAudioPlayer`（对老文件用 seek-to-1e101 的兜底修复），教师练习记录「回听」已改为点击行下方行内展开（`AdminTable` 的 `renderExpanded`），不再渲染到页面底部。
- **班级加入**：教师端 `/teacher/students` 的「入班码」列（8 位）复制给学生；学生点右上角「我的资料」→ 底部「加入班级」输入入班码（`POST /api/classes/join`，一人一班，换班会清 `ranking_class_id`）。
- 设计：深色音乐厅风格，规则见 `DESIGN.md`；只用语义主题变量，禁硬编码颜色

### 版本技术栈

- **Framework**: Next.js 16 (App Router)
- **Core**: React 19
- **Language**: TypeScript 5
- **UI 组件**: shadcn/ui (基于 Radix UI)
- **Styling**: Tailwind CSS 4

## 目录结构

```
├── public/                 # 静态资源
├── scripts/                # 构建与启动脚本
│   ├── build.sh            # 构建脚本
│   ├── dev.sh              # 开发环境启动脚本
│   ├── prepare.sh          # 预处理脚本
│   └── start.sh            # 生产环境启动脚本
├── src/
│   ├── app/                # 页面路由与布局
│   ├── components/ui/      # Shadcn UI 组件库
│   ├── hooks/              # 自定义 Hooks
│   ├── lib/                # 工具库
│   │   └── utils.ts        # 通用工具函数 (cn)
│   └── server.ts           # 自定义服务端入口
├── next.config.ts          # Next.js 配置
├── package.json            # 项目依赖管理
└── tsconfig.json           # TypeScript 配置
```

- 项目文件（如 app 目录、pages 目录、components 等）默认初始化到 `src/` 目录下。

## 包管理规范

**仅允许使用 pnpm** 作为包管理器，**严禁使用 npm 或 yarn**。
**常用命令**：
- 安装依赖：`pnpm add <package>`
- 安装开发依赖：`pnpm add -D <package>`
- 安装所有依赖：`pnpm install`
- 移除依赖：`pnpm remove <package>`

## 开发规范

### 编码规范

- 默认按 TypeScript `strict` 心智写代码；优先复用当前作用域已声明的变量、函数、类型和导入，禁止引用未声明标识符或拼错变量名。
- 禁止隐式 `any` 和 `as any`；函数参数、返回值、解构项、事件对象、`catch` 错误在使用前应有明确类型或先完成类型收窄，并清理未使用的变量和导入。

### next.config 配置规范

- 配置的路径不要写死绝对路径，必须使用 path.resolve(__dirname, ...)、import.meta.dirname 或 process.cwd() 动态拼接。

### Hydration 问题防范

1. 严禁在 JSX 渲染逻辑中直接使用 typeof window、Date.now()、Math.random() 等动态数据。**必须使用 'use client' 并配合 useEffect + useState 确保动态内容仅在客户端挂载后渲染**；同时严禁非法 HTML 嵌套（如 <p> 嵌套 <div>）。
2. **禁止使用 head 标签**，优先使用 metadata，详见文档：https://nextjs.org/docs/app/api-reference/functions/generate-metadata
   1. 三方 CSS、字体等资源可在 `globals.css` 中顶部通过 `@import` 引入或使用 next/font
   2. preload, preconnect, dns-prefetch 通过 ReactDOM 的 preload、preconnect、dns-prefetch 方法引入
   3. json-ld 可阅读 https://nextjs.org/docs/app/guides/json-ld

## UI 设计与组件规范 (UI & Styling Standards)

- 模板默认预装核心组件库 `shadcn/ui`，位于`src/components/ui/`目录下
- Next.js 项目**必须默认**采用 shadcn/ui 组件、风格和规范，**除非用户指定用其他的组件和规范。**

## 部署注意（从 GitHub 拉代码部署时必读）

- **生产运行容器没有 python3**（实测日志：`[music21] WARN: 无系统 python3，跳过启动期自愈`），构建期装的 `.python-runtime`/`.python-packages` 也不会进入运行容器。因此琴谱分析在生产走**纯 JS 解析**（`parseNotation`/`xmlAnalysis` + `src/lib/mxl.ts` 解压 `.mxl`），`scripts/build.sh` 检测不到系统 python3 时直接 `SKIP`，**不要再按旧文档配置 Python 依赖**，也不要再让构建白下载 239MB 解释器。
- **环境变量不在仓库里**，必须在部署平台配置：`ZHIYIN_SESSION_SECRET`（不配会落 `data/.auth-secret`，数据目录丢失即全员登录态失效）、`ZHIYIN_PUBLIC_ORIGIN`（origin 校验，必须是精确外部域名，否则 403「请求来源无效」）、`CHAOXING_SSO_BASE_URL`/`CHAOXING_SSO_SHARED_SECRET`、`ZHIYIN_TEACHER_SECURITY_PASSWORD`（默认 `123456`，部署必须改）、`ZHIYIN_STORAGE_MODE`、`ZHIYIN_DATA_DIR`。`ZHIYIN_FILE_STORAGE=coze` 已写在 `.coze` 的 run 命令里。
- **数据持久化**：SQLite 默认落在 `data/zhiyin.sqlite`（`/data/` 已 gitignore）。若部署容器的工作区不持久，每次部署都会清空练琴记录/琴谱/任务，必须把 `ZHIYIN_DATA_DIR` 指到持久卷并定期备份整个目录。
- **Supabase 模式要跑迁移**：直接执行合并版 `drizzle/apply_0013_0015.sql`（幂等，可重复跑；已在临时 schema 验证过语法），或分别跑 `0013_score_library.sql`（score_folders、score_strokes）、`0014_learning_activity.sql`（student_visits、tasks/practice_records 新列）、`0015_map_locations.sql`（map_locations）。缺迁移时 `/api/score-folders`、`/api/stats`、地图位置、琴谱标注会报 `Could not find the table ... in the schema cache`。选 local(SQLite) 模式则 `local-database.ts` 自动建表，无需迁移。
- **应用库到底是哪个实例**：应用数据在 `CODER_SUPABASE_URL`（`br-crisp-tern-…`）的 `public` schema；`COZE_SUPABASE_URL`（`br-happy-dog-…`）和沙箱 `PGHOST` 的 `public` 都只有 `health_check`，不是应用库。排查「表不存在」时先确认连的是 `CODER_` 那套。
- **可以直接执行 DDL**：`POST {CODER_SUPABASE_URL}/pg/query`，头 `apikey`/`Authorization: Bearer <CODER_SUPABASE_SERVICE_ROLE_KEY>`，body `{"query":"<单条 SQL>"}`（不支持参数化，字符串直接内联）。2026-12 已用它把 0013–0015 的 37 条语句全部应用到应用库（`score_folders`/`score_strokes`/`student_visits`/`map_locations` + `scores.folder_name` + `tasks.free_choice` 均已存在）。
- **上传体积**：部署网关对单请求体硬限制 16MiB（超限返回 `request_body_too_large`）。PDF 已改为前端逐页转图，每张图片远小于限制；单张图片仍受 `UPLOAD_LIMIT_LABEL` 约束。
- **构建/启动入口**：`bash scripts/build.sh` + `bash scripts/start.sh`，端口 5000、绑定 `0.0.0.0`（见 `.coze` 的 `[deploy]`）。
- **部署切流期间**点击操作可能收到平台级 `{"error_code":"lease_route_error"}`（网关路由租约错误），等 30–60 秒重试即可，不是业务代码问题。
- **部署后验证**：`/` 200；教师登录 `POST /api/auth/start` 200；`POST /api/analysis` 上传 MusicXML 返回 200（不应是 503）；学生个人琴谱一次选多份 PDF 应各自成卡。
