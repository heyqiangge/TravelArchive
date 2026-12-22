// Local demo only. Save selected viewport captures, never a personal account.
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const folder = 'docs/evidence'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  channel: existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : undefined,
})
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  })
  page.setDefaultTimeout(45000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = async (name) => {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        Array.from(document.images, (img) => {
          img.loading = 'eager'
          return img.decode()
        }),
      )
    })
    const screen = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
    assert.ok(screen[0] <= screen[1], name + ' 页面过宽 ' + screen)
    await page.screenshot({
      path: folder + '/' + name + '.jpg',
      type: 'jpeg',
      quality: 88,
      animations: 'disabled',
    })
  }
  await page.goto('http://127.0.0.1:5173/')
  await page.getByRole('button', { name: '体验演示账号' }).waitFor()
  await ready('login')
  await click('下一张')
  await page.getByAltText('日本 · 富士山').waitFor()
  await click('体验演示账号')
  await page.getByText('关西与富士山的春天', { exact: true }).waitFor()
  await page.waitForLoadState('networkidle')
  await ready('globe')
  await page.getByRole('button', { name: /关西与富士山的春天/ }).click()
  await page.getByRole('heading', { name: '关西与富士山的春天', level: 1 }).waitFor()
  await page.waitForLoadState('networkidle')
  await ready('destinations')
  await click('正式档案')
  await page.locator('.jacket').waitFor()
  assert.deepEqual(await page.locator('dl.stats dd').allTextContents(), ['7', '100%', '1', '4', '3'])
  await ready('archive')
  await page.locator('.timeline').scrollIntoViewIfNeeded()
  await ready('timeline')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => scrollTo(0, 0))
  const nav = page.getByRole('navigation', { name: '旅行详情' })
  assert.ok(await nav.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await ready('mobile-archive')
  await click('旅行记录')
  await click('写记录')
  await page.getByRole('dialog').waitFor()
  await ready('mobile-entry')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  const spec = await page.request.get('http://127.0.0.1:5173/v3/api-docs', { timeout: 180000 })
  assert.equal(spec.status(), 200)
  const data = await spec.json()
  let paths = Object.entries(data.paths)
    .flatMap(([p, ops]) =>
      Object.keys(ops)
        .filter((m) => ['get', 'post', 'delete', 'put', 'patch'].includes(m))
        .map((m) => m.toUpperCase() + ' ' + p),
    )
    .sort()
  assert.ok(paths.length >= 38)
  await writeFile(
    folder + '/routes.txt',
    paths.length + ' 个接口（来自本机 OpenAPI）\n' + paths.join('\n') + '\n',
  )
  assert.deepEqual(errors, [])
  console.log(
    new Date().toISOString(),
    'PASS 演示登录、翻页、桌面地图、档案、时间轴、手机档案和快速记录，所截页面均无横向溢出。OpenAPI 返回 ' +
      paths.length +
      ' 个接口。',
  )
} finally {
  await browser.close()
}
