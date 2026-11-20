# Seedance 本机纯文生视频工作台 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在空仓库 `seedance2video` 中从零建成一个本机 Node + React 的 Seedance 纯文生视频工作台：大提示词框提交、成片库复用、双窗独立对比。

**Architecture:** 本机 `127.0.0.1` HTTP 服务持有 `.data/`（settings / history / videos），创建方舟视频任务并轮询，经 SSE 推全量快照；React 单页分「创作台 / 成片库 / 对比」三区，无聊天会话树、无参考图。模型能力表前后端共用。

**Tech Stack:** Node.js ≥20.19 ESM、原生 `http`、React 19 + TypeScript、esbuild、Tailwind CSS 4、`node:test`；依赖版本钉死。

**Spec:** `docs/superpowers/specs/2026-11-19-seedance-local-t2v-studio-design.md`

## Global Constraints

- 仅绑定 `127.0.0.1`；校验 Host ∈ {localhost,127.0.0.1,[::1]}、Origin、`Sec-Fetch-Site !== cross-site`
- API Key 不进 localStorage、不经 `/api/state` 回传原文；错误信息脱敏
- 提交幂等 `requestId`；模糊失败不自动重试；进程中断的 `submitting` → `unknown`
- 纯 T2V：无 uploads、无 Seedream、无 frames/reference 图片模式
- 删除任务：删 history 条目 + 本地视频文件（UI 确认）
- 模型：仅 Seedance 2.x / 2.5（省略 1.0）；界面中文；默认端口 3000
- 视觉：冷静工具感；禁止照抄参考项目亮绿霓虹风
- Git：初始化后在 `feat/local-t2v-studio` 开发，不在 `main` 直接堆功能提交（初始化首提交除外）
- `package.json` 禁止大面积 `"latest"`

## Review Focus

- 无 API Key 时提交 → 401，前端打开设置，不产生方舟调用
- 同一 `requestId` 重放 → 200 返回原任务，方舟只被 POST 一次
- 创建任务网络超时（已可能计费）→ 任务 `unknown`，不得后台自动再 POST
- 成功后远程 URL 下载失败 → `cacheStatus=failed`，保留 `remoteUrl`，支持手动重新缓存
- `/api/state` 与 SSE 快照含 `hasApiKey` 但不含密钥字符串

---

## File Structure

```text
package.json
tsconfig.json
.env.example
.gitignore
README.md
public/
  index.html
  models.js                 # 前后端共用模型表（仅视频）
  build/                    # esbuild + tailwind 产物
server/
  index.mjs                 # 读 .env、listen、信号退出
  app.mjs                   # createApp：路由、方舟、轮询、落盘、SSE
scripts/
  build.mjs
  dev.mjs
src/
  main.tsx
  App.tsx
  styles.css
  types.ts
  lib/api.ts
  lib/draft.ts
  hooks/use-studio.ts
  components/
    craft-panel.tsx         # 提示词 + 参数 + 生成 + 当前结果
    library-panel.tsx       # 成片库列表/搜索/复用/删/送对比
    compare-panel.tsx       # 左右独立播放器
    settings-dialog.tsx
    shell.tsx               # 冷静工具壳 + 分区导航
test/
  helpers.mjs               # mock 方舟 + 临时 dataDir + request
  validation.test.mjs
  app.test.mjs
```

---

### Task 1: 仓库脚手架 + 模型表 + 校验纯函数

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `.env.example`, `public/models.js`, `server/validate.mjs`, `test/validation.test.mjs`
- Create: git repo on `main`（仅文档已存在则可先提交 docs），再 `feat/local-t2v-studio`

**Interfaces:**
- Produces: `public/models.js` 导出 `MODELS`, `DEFAULT_MODEL`, `getModel(id)`, 每项含 `id,name,tag,description,resolutions,minDuration,maxDuration,autoDuration,audio`
- Produces: `server/validate.mjs` → `validateGeneration(input, spec) => { prompt, parameters }`；`parameters`: `{ ratio, resolution, duration, generate_audio, watermark }`
- Consumes: 无

- [ ] **Step 1: 初始化 git 与功能分支**

```bash
cd /Users/fei/00-workspace/03-project/seedance2video
git init
git add docs/
git commit -m "docs: add Seedance local T2V design and plan"
git checkout -b feat/local-t2v-studio
```

- [ ] **Step 2: 写失败测试 `test/validation.test.mjs`**

断言：
- 空 prompt → throw / 400 语义
- prompt > 10000 → throw
- Flash 默认模型：duration 4–30 或 -1；resolution 仅 480p/720p
- `generate_audio` 在 `audio:false` 的 spec 上被剥掉（校验返回值不含或为 false——首版全是 audio:true 的 2.x，仍测 boolean 校验）
- 非法 ratio → throw

- [ ] **Step 3: 实现 `public/models.js`（2.5 Flash / 2.5 / 2.0 / 2.0 Fast / 2.0 Mini，无 1.0）与 `server/validate.mjs`**

- [ ] **Step 4: 运行测试**

Run: `node --test test/validation.test.mjs`  
Expected: PASS（需先有 package type module；可暂用直接 node）

- [ ] **Step 5: 写入钉死版本的 `package.json`（react/react-dom/typescript/esbuild/tailwind 等具体版本号）、`tsconfig.json`、`.gitignore`（含 `.data/`、`.env`、`public/build/`）、`.env.example`**

- [ ] **Step 6: Commit**

```bash
git add package.json tsconfig.json .gitignore .env.example public/models.js server/validate.mjs test/validation.test.mjs
git commit -m "feat: add Seedance model table and T2V validation"
```

---

### Task 2: `createApp` 核心 — 设置、创建任务、轮询、落盘、SSE、媒体

**Files:**
- Create: `server/app.mjs`, `server/index.mjs`, `test/helpers.mjs`, `test/app.test.mjs`
- Modify: `package.json` scripts: `start`, `test`, `check`

**Interfaces:**
- Produces: `createApp({ dataDir, apiBase, apiKey, model, modelProfile, pollInterval, imageTimeout? }) => { server, close() }`
- HTTP（本机安全头之后）:
  - `GET /api/state` → `{ tasks, config }`；`config.hasApiKey` boolean；无 key 原文
  - `GET /api/events` → SSE `event: state` 全量快照
  - `PUT /api/settings` body `{ apiKey?, clearKey?, model?, modelProfile? }`
  - `POST /api/generations` body `{ requestId, prompt, parameters?, model? }` → 202 `{ task }`；幂等 200
  - `POST /api/tasks/:id/refresh|cache|recover`
  - `DELETE /api/tasks/:id` → 删记录 + `videos/{id}.mp4`（若存在）
  - `GET|HEAD /media/videos/:filename` Range
  - 静态：`/`, `/build/app.js`, `/build/app.css`
- Task 形状: `{ id, requestId, prompt, parameters, model, modelName, status, taskId?, result?, error?, pollError?, createdAt, updatedAt }`
- `result`: `{ remoteUrl, localUrl?, cacheStatus, cacheError?, ...方舟元数据 }`
- Consumes: `validateGeneration`, `getModel` / `MODELS`

- [ ] **Step 1: 写 `test/helpers.mjs`**：临时目录、mock 方舟 HTTP（create→id，poll→queued/running/succeeded+video_url，提供可下载的假 mp4）、`request()`、`waitForState()`

- [ ] **Step 2: 写失败/骨架测试 `test/app.test.mjs`**（先实现最小 createApp 使测试可跑）覆盖 Review Focus 与：
  - 文生成功 → 本地 `localUrl` + Range 206
  - 幂等 requestId
  - 无 key → 401
  - state 不含密钥
  - 删除任务移除文件
  - 重启后续传 `cacheStatus=pending` 的下载
  - SSE 收到 state 事件
  - 双任务 queued/running 均可推进

- [ ] **Step 3: 实现 `server/app.mjs` + `server/index.mjs`**

要点（借鉴参考项目行为，不抄聊天结构）：
- history: `{ tasks: [] }` 扁平列表（新任务 unshift）
- `payload` 仅 text content（无 image_url）
- poll 退避；并发轮询上限 4；heartbeat 15s
- `changed()` = atomic save + emit
- 关闭时 abort + 排空 background ops

- [ ] **Step 4: Run** `node --test test/*.test.mjs` → PASS

- [ ] **Step 5: Commit** `feat: add local Ark video server with SSE and library storage`

---

### Task 3: 前端构建管线 + 冷静工具壳

**Files:**
- Create: `scripts/build.mjs`, `scripts/dev.mjs`, `public/index.html`, `src/main.tsx`, `src/styles.css`, `src/types.ts`, `src/lib/api.ts`, `src/lib/draft.ts`, `src/App.tsx`, `src/components/shell.tsx`
- Modify: `package.json` scripts `build`/`dev`/`typecheck`/`prestart`

**Interfaces:**
- Produces: `api<T>(path, options)`；`Draft` `{ prompt, model, parameters }`；localStorage 仅存草稿与 UI 偏好（前缀 `seedance2:`），绝不存 key
- Shell：顶栏分区切换 `craft | library | compare`；在线状态点；设置入口
- Consumes: `/api/state`, models 类型

- [ ] **Step 1: 实现 build/dev 脚本与空壳页面可 `npm run build && node server/index.mjs` 打开**

- [ ] **Step 2: `styles.css` 冷静工具感 token**（中性灰蓝、细边框、等宽数字；非亮绿）

- [ ] **Step 3: typecheck 通过** `npx tsc --noEmit`

- [ ] **Step 4: Commit** `feat: add frontend shell and build pipeline`

---

### Task 4: 创作台 + 设置 + SSE 状态钩子

**Files:**
- Create: `src/hooks/use-studio.ts`, `src/components/craft-panel.tsx`, `src/components/settings-dialog.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- `useStudio()`：snapshot/tasks、draft、submitting、online、generate（带稳定 requestId）、reuse(task)、applySettings、deleteTask、setCompareSlot(side, taskId)
- Craft：大 textarea、模型/比例/分辨率/时长/声音/水印、生成按钮、当前最新任务状态与播放器
- Settings：key 输入/清除、默认模型、自定义 ep + profile
- Consumes: Task 2 API

- [ ] **Step 1: 实现 hook + craft + settings，接 SSE**

- [ ] **Step 2: 手动或用现有测试保证无 key 点生成会打开设置**

- [ ] **Step 3: Commit** `feat: add craft panel, settings, and live task sync`

---

### Task 5: 成片库 + 双窗独立对比

**Files:**
- Create: `src/components/library-panel.tsx`, `src/components/compare-panel.tsx`
- Modify: `src/hooks/use-studio.ts`, `src/App.tsx`

**Interfaces:**
- Library：搜索 prompt；复用；删除确认；「放入左/右对比」；下载链接
- Compare：左右独立 `<video controls>`；展示各侧 prompt + 参数摘要；空槽提示从成片库添加
- Consumes: tasks 列表；`DELETE /api/tasks/:id`

- [ ] **Step 1: 实现 library + compare**

- [ ] **Step 2: 确认两播放器无同步逻辑（无 shared currentTime 绑定）**

- [ ] **Step 3: Commit** `feat: add library search and side-by-side compare`

---

### Task 6: README + 验收脚本收尾

**Files:**
- Create: `README.md`
- Modify: `package.json` `check` 脚本；设计文档状态改为已确认（可选）

- [ ] **Step 1: README** — 启动（`npm ci && npm start`）、`.env`、本机安全、纯 T2V 范围、与参考项目差异一句、验证命令

- [ ] **Step 2: Run 全量** `npm run check && npm test && npm run build` → 全绿

- [ ] **Step 3: Commit** `docs: add README and finalize local studio v1`

---

## Self-Review Notes

- Spec goals（创作台 / 库 / 对比 / 设置 / 本机安全 / 幂等）均有对应 Task
- 参考图、会话锁改、选帧、桌面壳均未纳入任务（符合 non-goals）
- Review Focus 五条落入 Task 2 测试
- 扁平 `tasks[]` 与「非聊天会话」一致
