# 可复现的验收

从项目根目录运行 `npm run verify`。测试服务监听 127.0.0.1:5174。脚本将前端产物交给 Maven，执行 JUnit 5、Spring Boot Test 和 Playwright，最后重启 Spring Boot，重新登录并读取同一账号下的旅行、消费和完整图片。任一步失败都会返回非零状态。

| 路径 | 断言 |
| --- | --- |
| backend/src/test 下的 RulesTest 和 UploadQuotaTest | 合法与非法状态、日期和坐标、金额精度、同币种汇总、零分母、排序集合、滚动限额 |
| TravelApiTest | 旅行创建和排序的原子性、版本冲突、跨旅行关联、记录与消费、缩短日期及停留冲突、软删除 |
| AuthPhotoApiTest | 注册登录、CSRF、重复邮箱、真实图像字节、上传上限、跨账号读取、回滚、删除封面和记录后的关联 |
| flows.spec.ts | 行前重登、390 × 844 记录归档、账号隔离、地图与未保存输入、部分失败重试、两页并行修改、写入成功但响应被中断 |
| scripts/persistence.mjs | 重启应用后重新登录，断言标题、封面 ID、38.50 CNY 及原图每个字节 |

测试专用 MySQL 账号只能操作 travel_test，TestDatabaseGuard 再核对 JDBC 库名。每次使用随机邮箱。上传中断用例仅拦截第二次照片请求，保存和重试都经过真实服务。行程响应中断用例收到服务端的 201 后才断开客户端请求，刷新后核对列表仅有一项。浏览器脚本没有使用模拟数据库。截图为桌面 Chromium 与手机宽度仿真，未代替实机摄像头测试。

检查结果在 [docs/evidence](../docs/evidence/)。测试失败可查看 .local/test-results 和 .local/server-5174.log，完整 Maven 日志在 .local/verify-build.log，浏览器运行日志在 .local/verify-e2e.log。日志可能含测试请求信息，提交材料只纳入经过筛选的结果。演示环境启动并存在四份默认样例时，可另跑 `node scripts/preview.mjs` 复核画面与 OpenAPI。
