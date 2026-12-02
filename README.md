# Seedance2Video

本机运行的 **Seedance 视频创作工作台**：文生视频、多图参考、成片库复用、双窗独立对比。只绑定 `127.0.0.1`，密钥与成片都落在本机，不面向公网部署。

调用火山方舟 Seedance 2.x / 2.5 API；界面与交互为独立设计（无聊天会话树、无图片生成）。

## 能做什么

- **文生 / 图参考**：大提示词框 + 可选多张参考图（官方 `reference_image`），提交即为新任务
- **参数可控**：比例、分辨率（含 1080p / 4K，视模型而定）、时长、声音、水印
- **时长阶梯**：4–30 秒按秒选择；之后为 35 / 40 / 45 / 50 / 55 / 60（以方舟实际支持为准）
- **成片库**：搜索、复用提示词与参数（含参考图）、本机下载、删除时同步清本地文件
- **双窗对比**：左右各一条成片，播放互不干扰
- **本机安全边界**：仅监听本机、API Key 不进浏览器 localStorage、成片仅播放已落盘文件

## 支持的模型

| 模型 | 分辨率 | 参考图 | 说明 |
| --- | --- | --- | --- |
| Seedance 2.5（默认） | 480p–4K | 最多 30 张 | 1080p / 更长镜头 |
| Seedance 2.5 Flash | 最高 720p | 最多 10 张 | 更快更省 |
| Seedance 2.0 | 480p–4K | 最多 9 张 | 多模态 |
| Seedance 2.0 Fast / Mini | 最高 720p | 最多 9 张 | 轻量 / 加速 |

具体上限以后端能力表与方舟文档为准；超过官方时长的选项可能被 API 拒绝。

## 界面

下面三张图是本机空库时的真实界面。服务只监听 `127.0.0.1`，没有填写 API Key，也没有调用方舟。

创作台：

![创作台：提示词、参考图与参数](assets/readme/craft.png)

成片库：

![成片库：暂无记录](assets/readme/library.png)

双窗对比：

![双窗对比：左右空槽](assets/readme/compare.png)

## 环境要求

- Node.js **20.19+**
- 火山方舟 **ARK API Key**（自行在方舟控制台开通 Seedance）

## 快速开始

```sh
git clone https://github.com/iefc/seedance2video.git
cd seedance2video
npm ci
npm start
```

浏览器打开 <http://localhost:3000>。

开发模式：

```sh
npm run dev
```

端口冲突时可指定端口：

```sh
PORT=3002 npm start
```

## 配置 API Key

两种方式任选其一：

1. 打开页面左上角 **设置**，填写 ARK API Key（优先）
2. 复制环境变量模板：

```sh
cp .env.example .env
```

```dotenv
ARK_API_KEY=你的真实密钥
ARK_MODEL=doubao-seedance-2-5-260628
PORT=3000
```

页面保存的密钥优先于环境变量，明文写在 `.data/settings.json`（权限尽量 `0600`），**不会**写入浏览器 localStorage。

## 使用说明

1. **创作台**：写提示词，可选上传 / 拖入参考图，设置比例、分辨率、时长等，点「生成视频」。多图时建议在提示词中用 `[Image 1]`、`[Image 2]` 标明对应关系。
2. **成片库**：检索历史、复用到创作台、下载或删除、送入左右对比。
3. **对比**：左右各选一条成片，独立播放。

本地服务保持运行时，关闭浏览器标签页不影响后台轮询与落盘。

若任务状态为「结果待确认」：先到方舟控制台确认是否已创建任务，再粘贴 `cgt-` 任务 ID「恢复追踪」。不要盲目再次点生成，以免重复计费。

## 数据目录

全部落在项目下的 `.data/`（已加入 `.gitignore`）：

```text
.data/
  settings.json   # 本地设置与密钥
  history.json    # 任务历史
  videos/         # 已落盘成片
  uploads/        # 参考图
```

## 技术概览

- **后端**：Node.js 原生 HTTP，方舟创建任务 / 轮询 / SSE 推送，本机 Range 播放
- **前端**：React + TypeScript + Tailwind，esbuild 打包
- **能力表**：`public/models.js` 前后端共用，避免前后端模型能力不一致

## 开发与验证

```sh
npm run check   # 类型检查与语法检查
npm test        # 本地 mock 方舟，不调用真实付费 API
npm run build   # 构建前端资源
```

## 致谢

方舟调用、轮询退避、落盘与本机安全边界等实现，参考了 [seedance-local-studio](https://github.com/Raingle01/seedance-local-studio) 的工程经验；产品形态与视觉为本仓库独立设计。

## 许可证与声明

- 代码许可证：**MIT**。全文在根目录 [`LICENSE`](LICENSE)，版权行为 `Copyright (c) 2026 iefc`，与 `package.json` 的 `"license": "MIT"` 一致
- 本仓库**不授予**火山方舟模型、API 或相关内容的使用权；使用方舟服务须遵守火山引擎条款，并自行承担调用费用与合规责任
- 本工具仅供本机使用，请勿将服务暴露到公网
