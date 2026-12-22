# 旅迹 Travel Archive

一个人规划旅行、沿途记录、回家后整理成册的 Web 应用。React + TypeScript + Vite 构建页面，Spring Boot 3 在同一端口托管网页、接口和会话。MySQL 保存业务数据，原图存放在私有文件目录。网页不依赖外部地图、字体或图床。

## 从 GitHub 运行源码

在 macOS 上准备 Node.js 20.19+ 或 22.12+、npm、JDK 17+、Maven 3.9、MySQL 服务端与客户端、OpenSSL 和 curl。确保这些工具可以在终端直接运行。首次启动会下载依赖、构建前后端，并在项目的 `.local` 目录初始化独立数据库。

```bash
git clone https://github.com/heyqiangge/TravelArchive.git
cd TravelArchive
npm start
```

启动完成后打开 [本地演示](http://127.0.0.1:5173/)。仓库包含示例素材和初始化脚本。个人数据、预编译 JAR、上传原图和本机公网隧道配置均留在各自的运行环境。

## 在 Mac 上演示

外置盘挂载后，双击项目根目录的「启动旅迹.command」，或在项目根目录运行以下命令。双击启动时会在演示就绪后打开浏览器，请保持终端窗口打开。若已经运行直接访问 [旅迹](http://127.0.0.1:5173/)。

```bash
npm start
```

使用「体验演示账号」或手动输入 `demo@travel.archive` 和 `travel123`。样例仅用于本机。请用新注册的账号试写数据，避免修改示例档案。查看 [答辩演示步骤](docs/demo.md) 和 [接口页面](http://127.0.0.1:5173/swagger-ui/index.html)。

- 已附 JAR 时，本地启动需 Bash、Node.js 20.19+ 或 22.12+、JDK 17+、MySQL 服务端与客户端命令、OpenSSL 和 curl。本机使用 Java 21、Node 20.20.2 及 MySQL 9.4.0。源码重建另需 npm、Maven 3.9、首次下载依赖的网络。
- 新机器将项目放在短路径，MySQL 本地 socket 名有长度限制。解压的副本不能与原项目同时使用相同端口。脚本在 .local 新建独立 MySQL 数据目录，绑定 127.0.0.1:33517，不触碰系统实例。启动时 Flyway 自动建表。不要运行静态文件服务器，它无法提供 API，且会暴露项目目录。
- 停止应用用 Ctrl+C。停止项目专用数据库用 `bash scripts/mysql-local.sh stop`。弹出外置盘前先停止两者。退出并重新打开应用后需重新登录。
- `npm start -- --build` 重建前后端。修改页面时可以在演示服务运行后另开终端执行 `npm run dev`，访问 5180 端口。日常启动默认复用已打包版本。
- `npm run verify` 运行格式、类型、生产构建、后端测试、浏览器和应用重启验证。测试使用 5174 端口、travel_test 库及 .local/test-uploads。需有 Chrome 或已安装的 Playwright Chromium。测试和构建时避免同时重建正在运行的同一 JAR。
- `.local` 含仅供本机使用的配置、数据库、上传文件及构建缓存。勿提交、公开或单独删除其中的凭据文件。备份时应一起保存数据库与原件。

## 交付包

- `TravelArchive-course.zip` 包含源码、后端 JAR、本机启动与测试脚本、示例素材、项目文档、两份个人报告和验收证据。解压后保留整个目录。外置盘已有原项目时优先使用原项目，避免同时启动两个副本。
- `TravelArchive-deploy.zip` 供后续服务器部署。包含生产源码和 `prebuilt/app.jar`，两条启动路径见包内 README。包内没有演示数据库、个人报告、测试账号和实际配置。
- 同目录的 `SHA256SUMS` 用于校验两个压缩包。Mac 终端可在所在目录运行 `shasum -a 256 -c SHA256SUMS`。解压后在各包根目录运行同一命令可逐个核对文件。
- 重新制作交付包需 Python 3.9 以上，先完成构建、验收与截图，再执行 `python3 scripts/release.py 目标目录`。默认目录为项目上级目录下的 `outputs/TravelArchive`。脚本仅打包通过校验的文件，同名输出会被替换。

## 课程材料

| 文件 | 用途 |
| --- | --- |
| [八部分项目文档（Word）](docs/project.docx) · [Markdown](docs/project.md) | 目标、设计、代码、两人分工、测试、决策、总结和附录 |
| [本地验收记录](docs/verification.md) · [需求与证据](docs/requirements.md) · [测试说明](tests/README.md) | 验收项对应到实现和可重复的验证 |
| [AI 协作](docs/ACU.md) · [架构决策](docs/ADR.md) · [审查](docs/review.md) | 实际问题、取舍和修复依据 |
| [成员 A](docs/member-a.docx) · [成员 B](docs/member-b.docx) | 两人建议分工下的可编辑初稿，需本人核实名字、承担内容和判断 |
| [服务接口](backend/README.md) · [地图](docs/atlas.md) · [素材](docs/assets.md) | 数据结构、渲染坐标与样图来源 |
| [部署与恢复](docs/deploy.md) | 服务器、HTTPS、持久卷、备份与恢复 |

课堂演示曾通过临时 HTTPS 隧道提供在线访问，地址可能随重启变化。现场以演示者当次提供的地址为准。独立服务器部署后的持久化仍需单独验证。
