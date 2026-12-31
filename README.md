# 门店空间设计工作台 V2

## 在 Windows 上开始

1. 在 [正式发行包](https://github.com/aeroooooplane/Store-Design-V2/releases/latest) 选择 **Store-Design-V2-Windows.zip**，解压到可写的独立目录。GitHub 自动生成的 Source code 只包含工程源码。
2. 安装 64 位 Node.js 24。首次双击 **首次安装.cmd**，联网安装锁定依赖并初始化数据。已运行工作台时请先用托盘退出。首次校验两千多项资源可能需要几分钟。
3. 日常双击黑底图标 **启动工作台.exe**。默认网页为 http://127.0.0.1:5278/ ，API 为本机 3078。关闭网页不会停止服务，请通过托盘菜单正常退出。

## 发行内容

- 559 个历史项目、1,124 个设计节点、483 份草稿、1,769 条编辑历史、40 个视角、638 条审核事件。普通和回收站项目不随包。
- 559 组原图叠加和案例推荐共用 PNG，另有 5 张待补图、1,122 张效果图。首装记录保留上传 ID、节点 ID 和校准；文件引用切到对应 PNG。
- 85 个默认材质模型、16 个市场变体和 5 个展陈桌体，包含展陈配图与横竖屏短片。旧预览 asset-33868332 缺失，保留退役目录项，无在用方案依赖。
- 不携带完整原库、原始 PDF、个人密钥、独立白模、基础 model.glb、SKP、历史输出与 Git LFS。个人 AI 及外部服务需要使用者自行配置。

## 数据与开发

**resources/** 放只读发行资源，**data/** 是本机用户运行目录。不要删除或用新版初始数据覆盖 data。迁移由 tools/bootstrap/start-workbench.mjs 调用 apps/api/src/scripts/install-release.ts，首装校验 resources.lock.json 并事务导入。已有项目且未记录首装标志时停止，避免覆盖。后续启动跳过重复导入。换版本前请正常退出并独立备份本机数据。

源码开发请先将同版本发行包中的 resources 放在根目录，使用 pnpm 12.10.1 安装依赖。可由 tools/bootstrap/build-launcher.ps1 重建启动程序。运行 node tests/integration/fresh-install.mjs 做空库演练。运行中在全新未编辑实例执行 node tests/integration/verify-release.mjs 检查端口、项目和模型。浏览器与旧工作台端口及存储独立。

[文件导航](00-工作台文件导航.html) · [目录说明](docs/01-目录与业务流程.md) · [命名对照](docs/02-文件命名与新旧对照.md) · [协作看板](docs/collab-board.md)

导航和 03、04 表保留初始代码快照供追溯。历史技术文档中的 V1 路径不适用于此版本。生产母版导入及训练工具不属于初装流程。