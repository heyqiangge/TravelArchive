# 旅迹单机部署与恢复

下面的配置适用于一台有固定域名、持久磁盘和 Docker Compose v2 的服务器。部署后由 Caddy 提供 HTTPS，Spring Boot 在同一域名下提供 React 页面和 `/api/v1`。MySQL 8.4 只加入内部网络。会话与照片限流计数保存在一个应用进程中，因此按单实例部署。

## 发布前

1. 将域名的 A 记录指向服务器。只有服务器能接收 IPv6 流量时才设置 AAAA 记录。为 Caddy 开放 TCP 80 和 443，确认没有其他代理占用这两个端口。Caddy 的证书申请与 HTTP 跳转条件见[自动 HTTPS 文档](https://caddyserver.com/docs/automatic-https)。
2. 在服务器上准备 Docker、支持 `--wait` 的 Compose v2、OpenSSL 和 curl。将部署包解压至固定英文目录 `travelarchive`，后续版本沿用目录名，避免 Compose 项目名和卷名变化。包内包含多阶段构建文件、生产源码、配置样例和配置生成脚本。不要上传本机数据库、.local、照片、个人报告和真实配置。
3. 在服务器的项目根目录执行下列命令，将参数换成自己控制的真实域名。脚本生成两组独立的随机值，保留已有配置，不会替换数据库密码。

```bash
sh scripts/configure-deploy.sh travel.example.com
```

`.env` 含真实凭据，限服务器管理者读取。将它单独存入受保护的凭据库。不要把展开后的 `docker compose config` 输出附到验收材料中。MySQL 镜像只在首次初始化空数据卷时创建数据库和账号，改动环境变量不会自动轮换已有密码，详见 [MySQL 镜像初始化说明](https://hub.docker.com/_/mysql)。

## 启动与核对

本包默认直接构建生产源码。若包内含 `prebuilt/app.jar`，可在首次启动时选择预编译方式，先执行 `export COMPOSE_FILE=compose.yaml:compose.prebuilt.yaml`。该方式省去 Node 和 Maven 构建，仍需拉取 JRE、MySQL、Caddy 镜像。在同一终端继续执行以下命令，后续重建时保持同一选择。运行前可在包根目录用 `sha256sum -c SHA256SUMS` 核对文件。

```bash
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
docker compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
curl -fsS "https://$(sed -n 's/^SITE_HOST=//p' .env)/api/v1/health"
```

前端在 Node 22 中执行 `npm ci` 和 `npm run build`，生成的 `dist` 由 Maven 打入 Spring Boot JAR。构建只打包运行代码，交付前另行执行项目测试。MySQL 健康检查通过后，应用启动并由 Flyway 执行 `backend/src/main/resources/db/migration` 中尚未执行的迁移。应用健康检查通过后，Caddy 才启动。依赖顺序见 [Compose 健康检查文档](https://docs.docker.com/compose/how-tos/startup-order/)。

首次签发证书可能晚于服务启动。健康接口返回 `{"status":"UP"}` 表明应用进程可访问，数据库写入、证书与照片持久化仍需分别核验。若域名访问失败，依次核对 DNS、端口、`docker compose ps` 和 `docker compose logs --tail=80 caddy app db`。发布前清理公开截图中的凭据和个人记录。

| 配置 | 默认值与用途 |
| --- | --- |
| `SITE_HOST` | 公开域名，不含协议、端口和路径 |
| `ARCHIVE_DB_PASSWORD`、`ARCHIVE_ROOT_PASSWORD` | 应用数据库账号与数据库管理员的独立密码 |
| `BUSINESS_ZONE` | `Asia/Shanghai`，用于判定旅行状态的“今天” |
| `UPLOAD_MAX_BYTES` | 单张 10485760 字节，支持 JPEG 和 PNG，单边最长 16384 像素，总像素上限 6000 万 |
| `UPLOAD_MAX_BATCH`、`UPLOAD_PER_MINUTE` | 每批最多 10 张，每账号滚动一分钟内合计最多 20 张。已进入文件检查的失败上传也计入次数 |
| `PHOTO_REQUEST_MB` | 一次 multipart 请求的总限制为 110 MiB，调大文件或批量上限时要给表单边界留出余量 |
| `COOKIE_SECURE`、`DEMO_ENABLED` | Compose 中分别固定为 `true` 和 `false`。生产环境初始化空库，无开发演示账号 |

## 上线验收记录

使用新注册的测试账号。服务器重启会清空会话，重新登录后核查原数据。只有实际验证后才填写下表。

| 核验项目 | 应收集的证据 | 实际结果 |
| --- | --- | --- |
| 访问域名与 HTTPS | 在线 URL、时间、证书及健康接口结果 | 待验证 |
| 登录与身份隔离 | 账号 A 创建旅行并上传照片，账号 B 访问该图片返回 404 | 待验证 |
| 重启前 | 旅行 ID、照片 ID、标题、说明和费用金额 | 待验证 |
| 重启后 | 执行 `docker compose restart db app`，待服务恢复后重新登录，对照 ID、标题、照片与金额 | 待验证 |
| 独立恢复 | 使用下节备份在隔离环境中复原，核对旅行与照片 | 待验证 |

## 备份数据库与照片

`mysql_data` 保存 MySQL 数据，`photos` 保存照片原件。`caddy_data` 和 `caddy_config` 保存证书和代理配置，注意限制证书私钥的访问权限。容器重建时应保持 Compose 项目名与持久卷不变。`docker compose down -v` 会删除项目卷，常规停机使用 `docker compose stop`。

以下命令在服务器项目根目录执行。先停止应用写入，再连续导出数据库和照片。执行期间访问会短暂中断。应用停止后即使备份失败，退出处理也会尝试重新启动它。备份目录与源码分开存放，完成后应加密并复制到另一台受控主机。数据库导出的选项见 [MySQL 8.4 mysqldump 手册](https://dev.mysql.com/doc/refman/8.4/en/mysqldump.html)。

```bash
(
  set -eu
  umask 077
  backup="../archive-$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir "$backup"
  docker compose stop app
  trap 'docker compose start app' EXIT
  docker compose exec -T db sh -ec '
    export MYSQL_PWD="$MYSQL_PASSWORD"
    exec mysqldump --user="$MYSQL_USER" --single-transaction --skip-lock-tables \
      --no-tablespaces --set-gtid-purged=OFF --default-character-set=utf8mb4 "$MYSQL_DATABASE"
  ' > "$backup/archive.sql"
  docker compose run --rm --no-deps -T --entrypoint tar app \
    -C /data/photos -czf - . > "$backup/photos.tar.gz"
  test -s "$backup/archive.sql"
  tar -tzf "$backup/photos.tar.gz" >/dev/null
  (cd "$backup" && sha256sum archive.sql photos.tar.gz > SHA256SUMS)
  printf '备份目录 %s\n' "$backup"
)
```

## 在隔离环境恢复

使用独立服务器或全新的 Compose 项目名与空卷，避免覆盖现有业务。准备对应版本的代码和新环境的 `.env`，将 `backup` 改为可信备份的实际路径。校验通过后才导入数据库并解压照片。以下示例只启动数据库和应用，不占用线上网站端口。

```bash
(
  set -eu
  backup=../archive-YYYYMMDDTHHMMSSZ
  (cd "$backup" && sha256sum -c SHA256SUMS)
  export COMPOSE_PROJECT_NAME="archive_restore_$(date +%s)"
  printf '恢复项目名 %s\n' "$COMPOSE_PROJECT_NAME"
  docker compose build app
  docker compose up -d --wait db
  docker compose exec -T db sh -ec '
    export MYSQL_PWD="$MYSQL_PASSWORD"
    exec mysql --user="$MYSQL_USER" --default-character-set=utf8mb4 "$MYSQL_DATABASE"
  ' < "$backup/archive.sql"
  docker compose run --rm --no-deps -T --entrypoint tar app \
    -C /data/photos -xzf - < "$backup/photos.tar.gz"
  docker compose up -d --wait app
  docker compose exec -T app curl -fsS http://localhost:8080/api/v1/health
)
```

记录恢复项目名，后续用 `docker compose -p 恢复项目名` 访问该组服务。如需浏览器验收，在隔离服务器上绑定独立测试域名，再启动该项目的 Caddy。登录后核查照片实际内容与消费记录，确认数据一致后再决定是否切换流量。
