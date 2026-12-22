import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const password = 'journal-test-2026'
const sample = fileURLToPath(new URL('../scripts/sample/kyoto.jpg', import.meta.url))
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
// 旅行将在两天后开始，以覆盖提前开始和提前完成的确认流程。
const day = (index: number) => new Date(Date.parse(today) + (index + 1) * 86400000).toISOString().slice(0, 10)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const field = (page: Page, name: string) => dialog(page).locator('[name="' + name + '"]')

async function account(page: Page, register: boolean, email = 'pw-' + randomUUID() + '@travel.test') {
  await page.goto('/')
  if (register) {
    await button(page, '立即注册').click()
    await page.getByLabel('显示名').fill('行旅测试')
  }
  await page.getByLabel('邮箱').fill(email)
  await page.locator('input[name=password]').fill(password)
  await button(page, register ? '注册并进入旅迹' : '登录').click()
  await expect(button(page, '新建旅行')).toBeVisible()
  return email
}

async function logout(page: Page) {
  await button(page, '账户菜单').click()
  await button(page, '退出登录').click()
  await expect(button(page, '立即注册')).toBeVisible()
}

async function createTrip(page: Page, title: string) {
  await button(page, '新建旅行').click()
  await field(page, 'title').fill(title)
  await field(page, 'startDate').fill(day(1))
  await field(page, 'endDate').fill(day(3))
  await field(page, 'budgetAmount').fill('2000')
  await button(page, '添加目的地').click()
  await page.getByLabel('目的地 1', { exact: true }).fill('奈良')
  await button(page, '添加目的地').click()
  await page.getByLabel('目的地 2', { exact: true }).fill('京都')
  await button(page, '上移目的地').last().click()
  await expect(page.getByLabel('目的地 1', { exact: true })).toHaveValue('京都')
  await button(page, '保存旅行').click()
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  await expect(page.locator('ol.places strong')).toHaveText(['京都', '奈良'])
  return new URL(page.url()).hash.split('/')[1]
}

async function plan(page: Page, title: string, startTime: string, endTime: string, invalidFirst = false) {
  await button(page, '添加行程').click()
  await field(page, 'title').fill(title)
  await field(page, 'startTime').fill(startTime)
  if (invalidFirst) {
    await field(page, 'endTime').fill('06:00')
    await button(page, '保存行程').click()
    await expect(dialog(page).getByRole('alert')).toContainText('结束时间')
    await expect(field(page, 'title')).toHaveValue(title)
  }
  await field(page, 'endTime').fill(endTime)
  await field(page, 'locationName').fill(title)
  await button(page, '保存行程').click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

test('行前规划，按日排序并在重新登录后读取保存的计划', async ({ page }) => {
  const email = await account(page, true)
  const title = '前往京都和奈良'
  await createTrip(page, title)
  await button(page, '每日计划').click()
  await plan(page, '鸭川', '14:30', '15:30', true)
  await plan(page, '清水寺', '08:30', '10:30')
  const plans = page.locator('ol.plans h3')
  await button(page, '上移行程').last().click()
  await expect(plans).toHaveText(['清水寺', '鸭川'])
  await button(page, '后一天').click()
  await expect(page.getByLabel('选择计划日期')).toHaveValue(day(2))
  await plan(page, '奈良公园', '09:00', '11:00')
  await button(page, '设为待出发').click()
  await expect(button(page, '开始旅行')).toBeVisible()
  await logout(page)
  await account(page, false, email)
  await page.getByLabel('搜索旅行').fill('奈良')
  await page.getByLabel('按旅行状态筛选').selectOption('PLANNED')
  await page.getByRole('button', { name: new RegExp(title) }).click()
  await expect(button(page, '开始旅行')).toBeVisible()
  await expect(page.locator('ol.places strong')).toHaveText(['京都', '奈良'])
  await button(page, '每日计划').click()
  await expect(plans).toHaveText(['清水寺', '鸭川'])
  await button(page, '后一天').click()
  await expect(plans).toHaveText(['奈良公园'])
})

test('手机行中记录，关联计划、上传照片、补记发现和消费后完成归档', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await account(page, true)
  await createTrip(page, '东山漫步')
  await button(page, '每日计划').click()
  await plan(page, '八坂塔', '16:00', '19:00')
  await button(page, '设为待出发').click()
  await button(page, '开始旅行').click()
  await expect(button(page, '完成旅行')).toBeVisible()
  await button(page, '标为完成').click()
  await expect(page.locator('ol.plans')).toContainText('已完成')
  await button(page, '关联新记录').click()
  await field(page, 'title').fill('暮色里的塔')
  await field(page, 'body').fill('灯笼亮起来了。')
  await field(page, 'occurredAt').fill('18:08')
  await expect(field(page, 'entryDate')).toHaveValue(day(1))
  await expect(field(page, 'itineraryItemId').locator('option:checked')).toContainText('八坂塔')
  await page.getByLabel('选择照片', { exact: true }).setInputFiles(sample)
  await expect(dialog(page).getByAltText('预览')).toBeVisible()
  await button(page, '保存记录').click()
  await expect(dialog(page)).toHaveCount(0)
  await button(page, '旅行记录').click()
  const timeline = page.locator('ol.timeline')
  await expect(timeline).toContainText('关联计划 · 八坂塔')
  await button(page, '写记录').click()
  await field(page, 'title').fill('街角的茶铺')
  await field(page, 'entryDate').fill(day(2))
  await expect(field(page, 'itineraryItemId')).toHaveValue('')
  await button(page, '保存记录').click()
  await expect(timeline).toContainText('计划外发现')
  await button(page, '费用').click()
  for (const [amount, currency] of [
    ['128.50', 'CNY'],
    ['620', 'JPY'],
  ]) {
    await button(page, '记消费').click()
    await field(page, 'amount').fill(amount)
    await field(page, 'currency').selectOption(currency)
    await field(page, 'expenseDate').fill(day(2))
    await field(page, 'entryId').selectOption({ label: '街角的茶铺' })
    await button(page, '保存消费').click()
    await expect(page.locator('article.expense').filter({ hasText: currency })).toContainText('街角的茶铺')
  }
  await button(page, '完成旅行').click()
  await button(page, '确认提前完成旅行').click()
  await expect(button(page, '正式档案')).toHaveAttribute('aria-current', 'page')
  await page.reload()
  await expect(page.getByRole('heading', { name: '东山漫步' })).toBeVisible()
  await expect(timeline.locator('h3')).toHaveText(['暮色里的塔', '街角的茶铺'])
  await expect(timeline).toContainText('关联计划 · 八坂塔')
  await expect(timeline).toContainText('计划外发现')
  await expect(page.locator('dl.stats dd')).toHaveText(['3', '100%', '1', '2', '1'])
  await expect(page.locator('.budget strong')).toHaveText('128.50')
  await expect(page.locator('.budget .foreign')).toContainText('JPY')
  await expect(page.locator('.budget .foreign')).toContainText('620.00')
  await expect(page.locator('.album img')).toHaveCount(1)
  await page.locator('.album img').click()
  await expect
    .poll(() =>
      dialog(page)
        .locator('img')
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0)
  await button(page, '关闭').click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('账户隔离，其他用户和已删除旅行都无法访问同一张照片', async ({ page }) => {
  const a = await account(page, true)
  const title = '专属的旅行档案'
  const id = await createTrip(page, title)
  const path = '/api/v1/trips/' + id
  await button(page, '上传照片').click()
  await page.getByLabel('选择照片', { exact: true }).setInputFiles(sample)
  await button(page, '开始上传').click()
  await expect(dialog(page)).toHaveCount(0)
  await button(page, '相册').click()
  const image = page.locator('.album img')
  await expect(image).toHaveAttribute('src', new RegExp('^' + path + '/photos/\\d+/content$'))
  const url = (await image.getAttribute('src'))!
  expect((await page.request.get(url)).status()).toBe(200)
  await logout(page)
  expect((await page.request.get(url)).status()).toBe(401)
  await account(page, true)
  await expect(page.getByText(title)).toHaveCount(0)
  const rejected = page.waitForResponse((r) => new URL(r.url()).pathname === path + '/archive')
  await page.goto('/#/' + id)
  expect((await rejected).status()).toBe(404)
  await expect(page.getByText('内容不存在或无权访问')).toBeVisible()
  expect((await page.request.get(path)).status()).toBe(404)
  expect((await page.request.get(url)).status()).toBe(404)
  const csrf = (await page.context().cookies()).find((c) => c.name === 'XSRF-TOKEN')!
  const headers = { 'X-XSRF-TOKEN': csrf.value }
  expect((await page.request.patch(path, { headers, data: { title: '不能更名' } })).status()).toBe(404)
  expect((await page.request.delete(path, { headers })).status()).toBe(404)
  await logout(page)
  await account(page, false, a)
  await page.getByRole('button', { name: new RegExp(title) }).click()
  await button(page, '删除旅行').click()
  await expect(dialog(page)).toContainText(title)
  await button(page, '确认删除').click()
  await expect(page.getByText('还没有旅行', { exact: true })).toBeVisible()
  expect((await page.request.get(path)).status()).toBe(404)
  expect((await page.request.get(url)).status()).toBe(404)
})

test('地图与草稿保护，拖动地球、切换旅行并验证坐标与未保存输入', async ({ page }) => {
  await account(page, true)
  const title = '两座城的周末'
  await createTrip(page, title)
  await button(page, '编辑旅行').click()
  for (const [index, lat, lon] of [
    [0, '35.013', '135.732'],
    [1, '34.685', '135.805'],
  ] as const) {
    const place = dialog(page).locator('.dest').nth(index)
    await place.locator('summary').click()
    await place.getByLabel('纬度').fill(lat)
    await place.getByLabel('经度').fill(lon)
  }
  await button(page, '保存旅行').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText('填写目的地坐标后可在地图上查看')).toHaveCount(0)
  await button(page, '我的旅行').click()
  await expect(page.getByText('已标记 2 个目的地')).toBeVisible()
  const globe = page.getByRole('img', { name: /旅行地球/ })
  await expect(globe).toBeVisible()
  const before = await globe.screenshot()
  const box = (await globe.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.55, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => before.equals(await globe.screenshot())).toBe(false)
  await globe.press('Home')
  const choose = page.getByRole('button', { name: new RegExp(title) })
  await choose.click()
  await button(page, '新建旅行').click()
  await field(page, 'title').fill('还在编辑')
  // 经过俯冲的时间窗口后，新建表单必须仍有焦点且保留输入。
  await page.waitForTimeout(1150)
  await expect(field(page, 'title')).toHaveValue('还在编辑')
  page.once('dialog', (d) => d.dismiss())
  await page.keyboard.press('Escape')
  await expect(field(page, 'title')).toHaveValue('还在编辑')
  page.once('dialog', (d) => d.accept())
  await button(page, '取消').click()
  await choose.click()
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  const map = page.getByRole('img', { name: '旅行目的地分布图' })
  await expect(map).toBeVisible()
  await expect
    .poll(() =>
      map.evaluate((c: HTMLCanvasElement) => {
        const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
        let pins = 0
        for (let i = 0; i < data.length; i += 4)
          if (data[i] === 220 && data[i + 1] === 105 && data[i + 2] === 58) pins++
        return pins
      }),
    )
    .toBeGreaterThan(5)
  await button(page, '编辑旅行').click()
  await field(page, 'title').fill('暂未保存')
  page.once('dialog', (d) => d.dismiss())
  await page.goBack()
  await expect(field(page, 'title')).toHaveValue('暂未保存')
  await expect(page).toHaveURL(/#\/\d+$/)
})

test('记录与照片，先拦截空文件，第二张中断后单独重试且不重复写入', async ({ page }) => {
  await account(page, true)
  const id = await createTrip(page, '传照片的下午')
  await button(page, '写记录').click()
  await field(page, 'title').fill('沿着河边走')
  await field(page, 'entryDate').fill(day(1))
  const choose = page.getByLabel('选择照片', { exact: true })
  await choose.setInputFiles({ name: 'empty.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(0) })
  await button(page, '保存记录').click()
  await expect(dialog(page).getByRole('alert')).toContainText('请先移除')
  const archive = async () => (await page.request.get('/api/v1/trips/' + id + '/archive')).json()
  expect((await archive()).entries).toHaveLength(0)
  await button(page, '移除照片').click()
  const second = fileURLToPath(new URL('../scripts/sample/sakura.jpg', import.meta.url))
  await choose.setInputFiles([sample, second])
  let count = 0
  await page.route('**/trips/' + id + '/photos', async (r) => {
    if (r.request().method() === 'POST' && ++count === 2) await r.abort('failed')
    else await r.continue()
  })
  await button(page, '保存记录').click()
  await expect(dialog(page).getByRole('alert')).toContainText('部分照片上传失败')
  const partial = await archive()
  expect(partial.entries).toHaveLength(1)
  expect(partial.photos).toHaveLength(1)
  await button(page, '重试').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('ol.timeline .attached img')).toHaveCount(2)
  const done = await archive()
  expect(done.entries).toHaveLength(1)
  expect(done.photos.map((p: { originalName: string }) => p.originalName)).toEqual([
    'kyoto.jpg',
    'sakura.jpg',
  ])
  expect(done.photos[0].id).toBe(partial.photos[0].id)
  expect(done.photos[1].entryId).toBe(done.entries[0].id)
  expect(count).toBe(3)
})

test('并行编辑发生版本冲突时保留输入，确认后载入新的旅行版本', async ({ page, context }) => {
  await account(page, true)
  await createTrip(page, '同一份计划')
  await button(page, '编辑旅行').click()
  await field(page, 'title').fill('本页未保存')
  const other = await context.newPage()
  await other.goto(page.url())
  await button(other, '编辑旅行').click()
  await field(other, 'title').fill('另一页已保存')
  await button(other, '保存旅行').click()
  await expect(other.getByRole('heading', { name: '另一页已保存', level: 1 })).toBeVisible()
  await other.close()
  await button(page, '保存旅行').click()
  await expect(button(page, '重新载入最新旅行')).toBeVisible()
  await expect(field(page, 'title')).toHaveValue('本页未保存')
  page.once('dialog', (d) => d.accept())
  await button(page, '重新载入最新旅行').click()
  await expect(field(page, 'title')).toHaveValue('另一页已保存')
  await field(page, 'title').fill('合并后的计划')
  await button(page, '保存旅行').click()
  await expect(page.getByRole('heading', { name: '合并后的计划', level: 1 })).toBeVisible()
})

test('行程已入库但响应中断时保留输入，提示先核对且不自动重发', async ({ page }) => {
  await account(page, true)
  const id = await createTrip(page, '书店和公园')
  await button(page, '每日计划').click()
  await button(page, '添加行程').click()
  await field(page, 'title').fill('河边书店')
  let writes = 0
  let saved = 0
  await page.route('**/trips/' + id + '/days/*/items', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    writes++
    const response = await route.fetch({ timeout: 90000 })
    saved = response.status()
    await route.abort('failed')
  })
  await button(page, '保存行程').click()
  await expect(dialog(page).getByRole('alert')).toContainText('先核对')
  await expect(field(page, 'title')).toHaveValue('河边书店')
  expect(saved).toBe(201)
  page.once('dialog', (d) => d.accept())
  await button(page, '取消').click()
  await page.reload()
  await expect(page.locator('ol.plans h3')).toHaveText(['河边书店'])
  expect(writes).toBe(1)
})
