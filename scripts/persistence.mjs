import { readFile, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const base = 'http://127.0.0.1:5174/api/v1'
const jar = new Map()
async function request(path, method = 'GET', body) {
  const multipart = body instanceof FormData
  const headers = { Cookie: [...jar].map(([k, v]) => k + '=' + v).join('; ') }
  if (method !== 'GET') headers['X-XSRF-TOKEN'] = jar.get('XSRF-TOKEN')
  if (!multipart) headers['Content-Type'] = 'application/json'
  const r = await fetch(base + path, {
    headers,
    method,
    redirect: 'error',
    body: multipart ? body : JSON.stringify(body),
  })
  for (const c of r.headers.getSetCookie()) {
    const [k, v] = c.split(';')[0].split('=')
    jar.set(k, v)
  }
  assert(r.ok, path + ' 返回 ' + r.status)
  if (path.endsWith('/content')) return Buffer.from(await r.arrayBuffer())
  return r.status === 204 ? null : r.json()
}
const path = '.local/persistence.json'
const data = await readFile('scripts/sample/cabin.jpg')
const title = '重启持久化检查'
await request('/auth/csrf')
if (process.argv[2] === 'create') {
  const account = { email: randomUUID() + '@restart.test', password: randomUUID(), displayName: '重启验收' }
  await request('/auth/register', 'POST', account)
  const trip = await request('/trips', 'POST', { title, startDate: '2026-12-01', endDate: '2026-12-03' })
  const form = new FormData()
  form.append('files', new Blob([data], { type: 'image/jpeg' }), 'lake.jpg')
  const { items } = await request('/trips/' + trip.id + '/photos', 'POST', form)
  await request('/trips/' + trip.id + '/cover', 'PUT', { photoId: items[0].id })
  await request('/trips/' + trip.id + '/expenses', 'POST', {
    category: 'FOOD',
    amount: 38.5,
    expenseDate: '2026-12-02',
    currency: 'CNY',
  })
  await writeFile(path, JSON.stringify({ account, id: trip.id, photo: items[0].id }), { mode: 0o600 })
} else {
  const { account, id, photo } = JSON.parse(await readFile(path, 'utf8'))
  await request('/auth/login', 'POST', account)
  const a = await request('/trips/' + id + '/archive')
  assert.equal(a.trip.title, title)
  assert.equal(a.trip.coverPhotoId, photo)
  assert.equal(a.totals.CNY, 38.5)
  const result = await request('/trips/' + id + '/photos/' + photo + '/content')
  assert(data.equals(result))
  console.log(
    new Date().toISOString(),
    'PASS 本地 Spring Boot 重启并重新登录，旅行 #' +
      id +
      '、消费 38.50 CNY、封面 #' +
      photo +
      ' 和原始图片 ' +
      data.length +
      ' 字节完全一致。',
  )
}
