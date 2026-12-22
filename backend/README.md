# 旅迹服务端

服务端运行在 Java 17 或更高版本上。Spring Boot 3.5.10 提供 HTTP 接口并托管项目根目录的 `dist/`。MySQL 保存账户、旅程和照片元数据。照片原件保存在 `UPLOAD_DIR` 指定的私有目录中。

## 在本机验证

先按项目根目录说明初始化本机 MySQL。以下命令从仓库根目录、在 Bash 中运行。打包前构建前端，可以让静态页面和 API 使用同一来源。

```bash
npm run verify
npm start
```

测试使用独立的 `travel_test` 数据库和测试账号。测试启动器在创建连接池前检查 JDBC URL 的库名，遇到业务库名会停止运行。只跑纯规则单测可在本目录执行 `mvn -Dmaven.repo.local="$PWD/../.local/m2" -Dtest=RulesTest test`。

## 模块和事务

| 代码 | 用途 |
| --- | --- |
| `auth` | BCrypt 密码散列、注册、登录、会话、CSRF 和显示名 |
| `common/TripAccess` | 使用已认证用户编号和旅行编号检查归属。写事务在父行加锁，串行处理同一旅行的变更 |
| `common/Rows` | 封装 JdbcTemplate 参数绑定、生成的主键和下划线列名到 camelCase 的映射 |
| `trip/TripService` | 创建和编辑、状态转换、日期冲突检查、目的地同步和整组排序 |
| `trip/PlannerService` | 按旅行和日期幂等建立每日信息，管理行程及跨日期移动 |
| `trip/JournalService` | 管理实际记录和消费，校验同旅行关联，在删除记录时保留消费和照片 |
| `trip/TravelQueries` | 分页查询旅行，聚合时间轴、相册、行程、地点和分币种金额 |
| `trip/Rules` 和 `trip/Fields` | 独立验证状态、日期、坐标、货币、顺序和部分更新。所有 SQL 写入字段均由服务端列举 |
| `photo` | 上传限制、文件检测和存储、鉴权读取、设置封面与删除清理 |

启动时 Flyway 在已建好的空库中执行 `src/main/resources/db/migration/V1__travel_archive.sql`，创建八张业务表和约束。后续更改另增版本脚本，避免修改已经应用的迁移。审计时间使用 UTC，行程和记录时间沿用旅行者录入的本地时刻，判定今天使用 `BUSINESS_ZONE`，默认上海时区。

## 接口调用

运行后可在同源路径 [Swagger UI](http://127.0.0.1:5173/swagger-ui/index.html) 查看接口，在 [OpenAPI JSON](http://127.0.0.1:5173/v3/api-docs) 获取定义。以下路径均相对于 `/api/v1`。

1. 调用 `GET /auth/csrf` 获取业务时区、币种白名单、上传策略和可读的 `XSRF-TOKEN` Cookie。注册、登录及其余所有写请求须将当前 Cookie 值复制到请求头 `X-XSRF-TOKEN`。
2. 调用 `POST /auth/register` 或 `POST /auth/login`。两者成功后都会建立会话并轮换令牌，浏览器自动保存 HttpOnly 会话 Cookie。
3. 调用 `POST /trips`，传入标题、起止日期和可选目的地数组。新旅行一律为草稿。新建资源返回 HTTP 201，删除成功返回 204。
4. 调用 `PATCH /trips/{trip}` 可部分更新。缺少的字段保留原值，显式传入 null 可清除可选值。提交 `destinations` 时以整个数组为准，保留已有目的地的数字 ID，新增目的地省略 ID，省略旧目的地则删除该条。数组位置即顺序。整体校验失败时回滚。
5. 使用 `POST /trips/{trip}/transitions` 执行 PLAN、START、COMPLETE、REOPEN。提前完成和重新开启时须显式传入 `confirmed` 为 true。
6. 使用 `GET /trips/{trip}/archive` 查看归档，读取 `doneCount`、`plannedCount`、`completionRate`、`discoveryCount` 和 `totals`。计划达成率为整数百分比，分母为零时返回 null。费用不跨币种合并。
7. 编辑时传入当前 `version`，删除时调用 `DELETE /trips/{trip}?version=当前版本号`。若其他请求已经改动，返回 409。软删除后父旅行与所有子资源均不可再访问。

日期按 `YYYY-MM-DD` 传入，行程时刻按 `HH:mm` 传入，记录的 `occurredAt` 按 `YYYY-MM-DDTHH:mm` 传入。一个被记录关联的计划须先解除关联再删除。删除或移动最后一个计划后，如缩短旅行日期，范围外既无行程又无标题和备注的空白日期会自动清理。存在有效内容时返回 400 和 `conflicts` 明细，保留原数据。

未登录请求返回 401，CSRF 校验失败返回 403，非本人资源统一返回 404。客户端可向维护者提供失败响应中的 `traceId` 以定位异常。生产环境应启用 HTTPS 和 `COOKIE_SECURE=true`，使用单实例服务、非公网数据库和独立的持久化照片目录。备份或还原时应同时处理数据库与照片目录。
