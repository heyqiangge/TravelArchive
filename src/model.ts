export type User = { id: number; email: string; displayName: string }
export const statuses = { ONGOING: '进行中', PLANNED: '待出发', DRAFT: '草稿', COMPLETED: '已完成' }
export const actions = {
  DRAFT: ['PLAN', '设为待出发'],
  PLANNED: ['START', '开始旅行'],
  ONGOING: ['COMPLETE', '完成旅行'],
  COMPLETED: ['REOPEN', '重新开启'],
}
export const stateNames = { PLANNED: '计划中', DONE: '已完成', SKIPPED: '已跳过' }
export const categories = {
  FOOD: '餐饮',
  TRANSPORT: '交通',
  LODGING: '住宿',
  ACTIVITY: '活动',
  SHOPPING: '购物',
  OTHER: '其他',
}
let zone = 'Asia/Shanghai'
export let currencies = ['CNY', 'USD', 'JPY', 'EUR', 'HKD', 'THB', 'KRW', 'SGD']
export type Point = { latitude?: number | null; longitude?: number | null }
export type Place = Point & {
  id?: number
  name: string
  countryRegion?: string
  startDate?: string
  endDate?: string
}
export type Trip = {
  id: number
  title: string
  version: number
  summary: string
  startDate: string
  endDate: string
  status: keyof typeof statuses
  budgetAmount: number | null
  budgetCurrency: string
  destinations: Place[]
  coverPhotoId: number | null
  photoCount: number
  entryCount: number
}
export type Plan = Point & {
  id: number
  title: string
  description: string
  locationName: string
  startTime: string
  endTime: string
  status: keyof typeof stateNames
}
export type Day = { tripDate: string; title?: string; note?: string; items: Plan[] }
export type Entry = Point & {
  id: number
  title: string
  body: string
  locationName: string
  entryDate: string
  occurredAt: string
  itineraryItemId: number | null
}
export type Photo = { id: number; entryId: number | null; caption: string; originalName: string }
export type Expense = {
  id: number
  amount: number
  currency: string
  category: keyof typeof categories
  expenseDate: string
  entryId: number | null
  note: string
}
export type RecordSet = {
  trip: Trip
  destinations: Place[]
  days: Day[]
  entries: Entry[]
  photos: Photo[]
  expenses: Expense[]
  totals: Record<string, number>
  doneCount: number
  plannedCount: number
  discoveryCount: number
}
export type Policy = {
  maxFileBytes: number
  maxBatch: number
  maxPerMinute: number
  allowedTypes: string[]
  demoEnabled: boolean
  businessZone: string
  currencies: string[]
}
export function configure(policy: Policy) {
  if (policy.currencies?.length) currencies = policy.currencies
  if (policy.businessZone) zone = policy.businessZone
}
export const pad = (v: number) => String(v).padStart(2, '0')
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: zone })
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
export const advance = (a: string, n: number) =>
  new Date(Date.parse(a) + n * 86400000).toISOString().slice(0, 10)
export const dateLabel = (v: string) => v?.replaceAll('-', '.')
export const dates = (t: Trip) =>
  dateLabel(t.startDate) +
  ' — ' +
  dateLabel(t.endDate).slice(t.startDate.slice(0, 4) === t.endDate.slice(0, 4) ? 5 : 0)
export const money = (v: number) =>
  v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const move = <T>(a: T[], i: number, d: number) => {
  const b = [...a]
  b.splice(i + d, 0, ...b.splice(i, 1))
  return b
}
export const plans = (a: RecordSet) => a.days.flatMap((d) => d.items.map((i) => ({ ...i, date: d.tripDate })))
export const mapped = (t: Trip) =>
  t.destinations.flatMap((d) =>
    d.latitude != null && d.longitude != null
      ? [{ id: t.id, latitude: d.latitude, longitude: d.longitude }]
      : [],
  )
export const url = (tripId: number, photoId: number) => `/api/v1/trips/${tripId}/photos/${photoId}/content`
export const cover = (t: Trip) => (t.coverPhotoId ? url(t.id, t.coverPhotoId) : null)
export const go = (route = '') => {
  location.hash = route ? '#/' + route : '#/'
}
export const labels = {
  overview: '概览',
  plan: '每日计划',
  journal: '旅行记录',
  photos: '相册',
  expenses: '费用',
  archive: '档案',
}
export type Tab = keyof typeof labels
export function route() {
  const [, id, tab] = location.hash.split('/')
  return { id: Number(id) || 0, tab: (Object.hasOwn(labels, tab) ? tab : 'overview') as Tab }
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : '操作失败，请重试')
export class Failure extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message)
  }
}
const types: Record<string, string> = {
  ITINERARY: '行程',
  EXPENSE: '消费',
  ENTRY: '记录',
  DESTINATION_STAY: '目的地',
}
function failure(
  status: number,
  body: {
    message?: string
    traceId?: string
    fieldErrors?: Record<string, string>
    conflicts?: { type: string; id: number; date: string }[]
  },
) {
  const details = body.conflicts?.map((c) => `${types[c.type]} #${c.id}（${c.date}）`).join('、')
  const hint = status >= 500 && body.traceId ? ' · 追踪号 ' + body.traceId : ''
  if (status === 401) window.dispatchEvent(new Event('expired'))
  return new Failure(
    status,
    [body.message || '请求失败，请重试', details].filter(Boolean).join(' · ') + hint,
    body.fieldErrors,
  )
}
const token = () =>
  decodeURIComponent(
    document.cookie
      .split('; ')
      .find((c) => c.startsWith('XSRF-TOKEN='))
      ?.slice(11) || '',
  )
export async function api<T = void>(path: string, method = 'GET', data?: unknown, retry = true): Promise<T> {
  if (method !== 'GET' && !token()) await api('/auth/csrf')
  let r: Response
  try {
    r = await fetch('/api/v1' + path, {
      method,
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token() },
      body: data == null ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(method === 'GET' ? 45000 : 90000),
    })
  } catch {
    if (method !== 'GET' && !path.startsWith('/auth/')) {
      throw new Failure(0, '未收到服务器的保存结果。请先核对最新数据，确认没有保存后再提交。')
    }
    throw new Failure(0, '无法连接服务器，请检查网络后重试')
  }
  if (r.status === 403 && retry) {
    await api('/auth/csrf')
    return api(path, method, data, false)
  }
  const body = await r.json().catch(() => null)
  if (!r.ok) throw failure(r.status, body || {})
  return body as T
}
export async function loadTrips() {
  const all: Trip[] = []
  for (let page = 1; ; page++) {
    const { items, total } = await api<{ items: Trip[]; total: number }>(`/trips?page=${page}&size=50`)
    all.push(...items)
    if (!items.length || all.length >= total) return all
  }
}
export async function upload(
  id: number,
  file: File,
  entryId: number | undefined,
  progress: (v: number) => void,
  retry = true,
): Promise<Photo> {
  const data = new FormData()
  data.append('files', file)
  if (entryId) data.append('entryId', String(entryId))
  if (!token()) await api('/auth/csrf')
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('POST', `/api/v1/trips/${id}/photos`)
    x.setRequestHeader('X-XSRF-TOKEN', token())
    x.responseType = 'json'
    x.timeout = 120000
    x.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 95))
    }
    x.onerror = x.ontimeout = () => reject(new Error('上传中断，请重试'))
    x.onload = () => {
      if (x.status === 403 && retry) {
        resolve(api('/auth/csrf').then(() => upload(id, file, entryId, progress, false)))
        return
      }
      if (x.status < 200 || x.status >= 300 || !x.response?.items) reject(failure(x.status, x.response || {}))
      else resolve(x.response.items[0])
    }
    x.send(data)
  })
}
