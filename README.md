# Seedance 本机文生视频

本机运行的 Seedance **纯文生视频**工作台：冷静工具感界面、大提示词框、成片库与双窗独立对比。只绑定 `127.0.0.1`，不面向公网部署。

参考 [seedance-local-studio](https://github.com/Raingle01/seedance-local-studio) 的方舟调用、轮询、落盘与安全边界经验，产品形态与视觉均为重新设计（无聊天会话、无图片生成、无参考图）。

## 启动

需要 Node.js 20.19+。

```sh
npm ci
npm start
```

打开 <http://localhost:3000>。开发可用 `npm run dev`。

端口冲突时：`PORT=3002 npm start`，或在 `.env` 中设置。

## 配置密钥

左上角「设置」填写火山方舟 **ARK API Key**。也可复制 `.env.example` 为 `.env`：

```dotenv
ARK_API_KEY=你的真实密钥
ARK_MODEL=doubao-seedance-2-5-flash-261115
PORT=3000
```

页面保存的密钥优先于环境变量，明文存在 `.data/settings.json`（权限尽量 `0600`），不进入浏览器 localStorage。

## 使用

1. **创作台**：写提示词，设模型/比例/分辨率/时长/声音/水印，点生成。
2. **成片库**：搜索、复用提示词与参数、下载、删除（同时删除本地文件）、送入左右对比。
3. **对比**：左右各一条成片，播放完全独立。

每次生成都是干净新任务。本地服务保持运行时，关闭页面不影响后台轮询与落盘。

若状态为「结果待确认」，请先在方舟控制台核对是否已创建任务，再用 `cgt-` 任务 ID「恢复追踪」；不要直接再次点生成，以免重复计费。播放与对比仅使用本机已保存的视频文件。

## 数据目录

```text
.data/
  settings.json
  history.json
  videos/
```

## 验证

```sh
npm run check
npm test
npm run build
```

测试使用本地 mock 方舟与临时目录，不调用真实付费 API。

## 许可证

MIT。不授予火山方舟模型或 API 的使用权限。
