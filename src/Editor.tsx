import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, ArrowDown, ImagePlus, Plus, Trash2, X, Camera, Check, RotateCw } from 'lucide-react'
import { Modal, ErrorLine } from './Common'
import {
  api,
  advance,
  categories,
  currencies,
  errorText,
  Failure,
  move,
  pad,
  plans,
  stateNames,
  today,
  upload,
  type Place,
  type Trip,
  type Point,
  type Day,
  type Entry,
  type Photo,
  type Expense,
  type Plan,
  type Policy,
  type RecordSet,
  type User,
} from './model'

export type Edit =
  | { kind: 'trip'; value?: Trip }
  | { kind: 'day'; value: Day }
  | { kind: 'plan'; value?: Plan; date: string }
  | { kind: 'entry'; value?: Entry; link?: number }
  | { kind: 'expense'; value?: Expense }
  | { kind: 'upload'; entryId?: number }
  | { kind: 'caption'; value: Photo }
  | { kind: 'user'; value: User }
type Props = {
  edit: Edit
  archive?: RecordSet
  policy: Policy
  close: () => void
  finish: (message: string, options?: { tripId?: number; date?: string; user?: User }) => void
  refresh: () => void
}
const titles = {
  trip: '旅行',
  plan: '行程',
  day: '当日主题',
  entry: '记录',
  expense: '消费',
  user: '个人设置',
  upload: '上传照片',
  caption: '照片说明',
}
const price = { type: 'number', step: '.01', min: 0, max: '9999999999.99', placeholder: '0.00' }
function Currency({ name, value }: { name: string; value?: string }) {
  return (
    <label>
      币种
      <select name={name} defaultValue={value || 'CNY'}>
        {currencies.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </label>
  )
}
function Coords({ p, prefix = '' }: { p?: Point; prefix?: string }) {
  return (
    <div className="pair">
      <label>
        纬度
        <input
          name={prefix + 'latitude'}
          type="number"
          step="0.000001"
          min={-90}
          max={90}
          defaultValue={p?.latitude ?? ''}
          placeholder="−90 到 90"
        />
      </label>
      <label>
        经度
        <input
          name={prefix + 'longitude'}
          type="number"
          step="0.000001"
          min={-180}
          max={180}
          defaultValue={p?.longitude ?? ''}
          placeholder="−180 到 180"
        />
      </label>
    </div>
  )
}
type Row = Place & { key: number }
function Destinations({ rows, update }: { rows: Row[]; update: (a: Row[]) => void }) {
  const seq = useRef(rows.length)
  return (
    <section className="destinations">
      <div className="row between">
        <strong>目的地 · {rows.length}</strong>
        <button
          type="button"
          className="link"
          onClick={() => {
            const key = seq.current++
            update([...rows, { name: '', key }])
            requestAnimationFrame(() => document.getElementById('place' + key)?.focus())
          }}
        >
          <Plus />
          添加目的地
        </button>
      </div>
      {!rows.length && <p className="muted">草稿可暂时留空。设为待出发前，请添加至少一个目的地。</p>}
      {rows.map((d, i) => {
        const prefix = 'p' + d.key + '_'
        return (
          <div key={d.key} className="dest">
            <div className="row">
              <span className="type">{pad(i + 1)}</span>
              <input
                id={'place' + d.key}
                aria-label={'目的地 ' + (i + 1)}
                name={prefix + 'name'}
                defaultValue={d.name}
                maxLength={120}
                required
                placeholder="城市、地区或景点"
              />
              <div className="row tight">
                {[-1, 1].map((n) => (
                  <button
                    type="button"
                    key={n}
                    className="icon"
                    aria-label={n === 1 ? '下移目的地' : '上移目的地'}
                    disabled={!rows[i + n]}
                    onClick={() => update(move(rows, i, n))}
                  >
                    {n === 1 ? <ArrowDown /> : <ArrowUp />}
                  </button>
                ))}
                <button
                  type="button"
                  className="icon red"
                  aria-label="移除目的地"
                  onClick={() => update(rows.filter((r) => r !== d))}
                >
                  <X />
                </button>
              </div>
            </div>
            <details>
              <summary>国家或地区、停留日期与坐标</summary>
              <label>
                国家或地区
                <input name={prefix + 'countryRegion'} maxLength={120} defaultValue={d.countryRegion || ''} />
              </label>
              <div className="pair">
                <label>
                  抵达日期
                  <input name={prefix + 'startDate'} type="date" defaultValue={d.startDate || ''} />
                </label>
                <label>
                  离开日期
                  <input name={prefix + 'endDate'} type="date" defaultValue={d.endDate || ''} />
                </label>
              </div>
              <Coords p={d} prefix={prefix} />
              <small>填入经纬度后，这个目的地会显示在地图上。</small>
            </details>
          </div>
        )
      })}
    </section>
  )
}
type Picture = { file: File; src: string; progress: number; error?: string }
function fileError(file: File, policy: Policy) {
  if (!policy.allowedTypes.includes(file.type)) return '仅支持 JPG 和 PNG'
  if (!file.size) return '文件为空'
  if (file.size > policy.maxFileBytes) return '文件过大'
}
function Picker({
  files,
  change,
  policy,
  locked,
  retry,
}: {
  files: Picture[]
  change: (a: Picture[]) => void
  policy: Policy
  locked: boolean
  retry?: (i: number) => void
}) {
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((src) => URL.revokeObjectURL(src)), [])
  const [hint, setHint] = useState('')
  const pick = (input: HTMLInputElement) => {
    const chosen = Array.from(input.files || [])
    input.value = ''
    if (locked || !chosen.length) return
    if (files.length + chosen.length > policy.maxBatch) {
      setHint('单次最多选择 ' + policy.maxBatch + ' 张照片')
      return
    }
    setHint('')
    change([
      ...files,
      ...chosen.map((file) => {
        const src = URL.createObjectURL(file)
        urls.current.push(src)
        return {
          file,
          src,
          progress: 0,
          error: fileError(file, policy),
        }
      }),
    ])
  }
  return (
    <section className="picker">
      {(!retry || !locked) && (
        <>
          <div className="row">
            <label className="drop">
              <ImagePlus />
              选择照片
              <input
                type="file"
                aria-label="选择照片"
                accept={policy.allowedTypes.join(',')}
                multiple
                onChange={(e) => pick(e.target)}
              />
            </label>
            <label className="drop mobile">
              <Camera />
              拍照
              <input
                type="file"
                accept="image/jpeg,image/png"
                capture="environment"
                onChange={(e) => pick(e.target)}
              />
            </label>
          </div>
          <small>
            JPG / PNG · 单张 ≤ {+(policy.maxFileBytes / 1048576).toFixed(2)} MB · 每次 {policy.maxBatch} 张 ·
            每分钟 {policy.maxPerMinute} 张
          </small>
        </>
      )}
      {hint && (
        <div role="alert" className="red">
          {hint}
        </div>
      )}
      {files.map((pic, i) => (
        <div className="row file" key={pic.src}>
          <img src={pic.src} alt="预览" />
          <div>
            <span>{pic.file.name}</span>
            {pic.error ? <b className="red">{pic.error}</b> : <progress value={pic.progress} max={100} />}
          </div>
          {pic.progress === 100 ? (
            <Check />
          ) : (
            <>
              {retry && pic.error && !fileError(pic.file, policy) && (
                <button
                  type="button"
                  aria-label="重试"
                  className="icon"
                  disabled={locked}
                  onClick={() => retry(i)}
                >
                  <RotateCw />
                </button>
              )}
              <button
                type="button"
                className="icon"
                aria-label="移除照片"
                disabled={locked}
                onClick={() => {
                  setHint('')
                  URL.revokeObjectURL(pic.src)
                  urls.current = urls.current.filter((src) => src !== pic.src)
                  change(files.filter((f) => f !== pic))
                }}
              >
                <Trash2 />
              </button>
            </>
          )}
        </div>
      ))}
    </section>
  )
}
function localDate(t?: Trip) {
  const now = today()
  return t && now >= t.startDate && now <= t.endDate ? now : ''
}
export function Editor({ edit, archive: a, policy, close, finish, refresh }: Props) {
  const { kind } = edit,
    t = a?.trip
  const [original, setOriginal] = useState(kind === 'trip' ? edit.value : undefined)
  const latest = original && t && t.id === original.id && t.version !== original.version ? t : undefined
  const [rows, setRows] = useState<Row[]>(() => original?.destinations.map((d, key) => ({ ...d, key })) || [])
  const [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [err, setErr] = useState<unknown>()
  const [files, setFiles] = useState<Picture[]>([]),
    [uploading, setUploading] = useState(false)
  const entryId = useRef<number | undefined>(kind === 'upload' ? edit.entryId : undefined)
  const form = useRef<HTMLFormElement>(null)
  const title =
    (['user', 'day', 'caption', 'upload'].includes(kind)
      ? ''
      : 'value' in edit && edit.value
        ? '编辑'
        : '新建') + titles[kind]
  const path = '/trips/' + t?.id
  const range = { min: t?.startDate, max: t?.endDate, required: true }
  const pendingPhotos = files.flatMap((p, i) => (p.progress === 100 ? [] : [i]))
  function reloadTrip() {
    if (!latest || (dirty && !confirm('重新载入会放弃本次未保存的修改，确定继续吗？'))) return
    setOriginal(latest)
    setRows(latest.destinations.map((d, key) => ({ ...d, key })))
    setDirty(false)
    setErr(null)
    requestAnimationFrame(() => form.current?.querySelector<HTMLInputElement>('[name="title"]')?.focus())
  }
  const cancel = () => {
    if (!busy) {
      if (uploading) {
        if (pendingPhotos.length && !confirm('仍有照片未上传，确定关闭吗？已保存的内容会保留。')) return
        finish(
          files.some((p) => p.progress === 100)
            ? '已保留成功上传的照片'
            : kind === 'entry'
              ? '记录已保存'
              : '未上传照片',
        )
      } else if (!dirty || confirm('还有未保存的修改，确定放弃吗？')) close()
    }
  }
  useEffect(() => {
    if (!dirty) return
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [dirty])
  useEffect(() => {
    const leaving = (event: Event) => {
      if (!form.current) return
      if (busy) return event.preventDefault()
      if (dirty || (uploading && pendingPhotos.length)) {
        const question = uploading
          ? '仍有照片未上传，确定离开吗？已保存的内容会保留。'
          : '还有未保存的修改，确定放弃吗？'
        if (!confirm(question)) event.preventDefault()
      }
    }
    window.addEventListener('leaving-editor', leaving)
    return () => window.removeEventListener('leaving-editor', leaving)
  }, [busy, dirty, uploading, pendingPhotos.length])
  function update(i: number, patch: Partial<Picture>) {
    setFiles((old) => old.map((p, k) => (k === i ? { ...p, ...patch } : p)))
  }
  async function send(indices: number[]) {
    setBusy(true)
    setUploading(true)
    setDirty(false)
    setErr(null)
    let failed = files.some((p, i) => !indices.includes(i) && p.progress !== 100)
    for (const i of indices) {
      const p = files[i]
      update(i, { error: undefined, progress: 1 })
      try {
        await upload(t!.id, p.file, entryId.current, (v) => update(i, { progress: v }))
        update(i, { progress: 100 })
      } catch (e) {
        failed = true
        update(i, { progress: 0, error: errorText(e) })
      }
    }
    setBusy(false)
    if (!failed) finish(kind === 'entry' ? '记录和照片已保存' : '照片已上传')
    else {
      setErr(
        new Error(
          (kind === 'entry' ? '记录已保存。' : '') +
            '部分照片上传失败。可逐张重试，或移除失败的照片后重新选择。',
        ),
      )
      refresh()
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || latest) return
    if (files.some((p) => fileError(p.file, policy))) {
      setErr(new Error('请先移除格式或大小不符合要求的照片，再继续。'))
      return
    }
    if (uploading) {
      if (pendingPhotos.length) await send(pendingPhotos)
      return
    }
    setErr(null)
    setBusy(true)
    const body = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    const patch = async (key: string, id?: number, extra: object = {}) =>
      api<{ id: number }>(path + '/' + key + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', {
        ...body,
        ...extra,
      })
    try {
      switch (edit.kind) {
        case 'trip': {
          if (body.startDate > body.endDate)
            throw new Failure(400, '结束日期不能早于开始日期', { endDate: '请修改日期' })
          const destinations = rows.map((d) => {
            const prefix = 'p' + d.key + '_'
            const place: Record<string, string> = {}
            for (const key in body)
              if (key.startsWith(prefix)) {
                place[key.slice(prefix.length)] = body[key]
                delete body[key]
              }
            return { ...place, id: d.id }
          })
          const saved = await api<Trip>(
            original ? '/trips/' + original.id : '/trips',
            original ? 'PATCH' : 'POST',
            { ...body, destinations, version: original?.version },
          )
          return finish(original ? '旅行已更新' : '旅行已创建', { tripId: saved.id })
        }
        case 'user':
          return finish('显示名已修改', { user: await api<User>('/auth/me', 'PATCH', body) })
        case 'day':
          await api(path + '/days/' + edit.value.tripDate, 'PUT', body)
          break
        case 'plan': {
          if (body.startTime && body.endTime && body.startTime >= body.endTime)
            throw new Failure(400, '结束时间须晚于开始时间', { endTime: '请修改时间' })
          await patch(edit.value ? 'items' : 'days/' + body.tripDate + '/items', edit.value?.id)
          return finish('行程已保存', { date: body.tripDate })
        }
        case 'expense':
          await patch('expenses', edit.value?.id, { entryId: Number(body.entryId) || null })
          break
        case 'entry': {
          const saved = await patch('entries', edit.value?.id, {
            itineraryItemId: Number(body.itineraryItemId) || null,
            occurredAt: body.occurredAt ? body.entryDate + 'T' + body.occurredAt : null,
          })
          entryId.current = saved.id
          break
        }
        case 'caption':
          await patch('photos', edit.value.id)
          break
        case 'upload':
          if (!files.length) throw new Error('请先选择照片')
          break
      }
      if (files.length) await send(pendingPhotos)
      else finish(titles[kind] + '已保存')
    } catch (error) {
      setErr(error)
      if (error instanceof Failure) {
        if (error.status === 409) refresh()
        const key = Object.keys(error.fields)[0]
        const node = Array.from(form.current?.querySelectorAll<HTMLElement>('[name]') || []).find(
          (n) => n.getAttribute('name') === key || n.getAttribute('name')?.endsWith('_' + key),
        )
        if (node) {
          const more = node.closest('details')
          if (more) more.open = true
          node.focus()
        }
      }
      requestAnimationFrame(() =>
        form.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' }),
      )
    } finally {
      setBusy(false)
    }
  }
  const plan = kind === 'plan' ? edit.value : undefined
  const entry = kind === 'entry' ? edit.value : undefined
  const cost = kind === 'expense' ? edit.value : undefined
  return (
    <Modal title={uploading ? '照片上传进度' : title} close={cancel} wide={kind === 'trip'}>
      <form ref={form} className="edit-form" onSubmit={save} onChange={() => setDirty(true)}>
        <fieldset key={original?.version} disabled={busy}>
          {!uploading && (
            <>
              {kind === 'user' && (
                <>
                  <p className="muted">{edit.value.email}</p>
                  <label>
                    显示名
                    <input required name="displayName" defaultValue={edit.value.displayName} maxLength={60} />
                  </label>
                </>
              )}
              {kind === 'trip' && (
                <>
                  <label>
                    旅行标题
                    <input
                      required
                      name="title"
                      placeholder="例如，初夏的镰仓"
                      maxLength={120}
                      defaultValue={original?.title}
                    />
                  </label>
                  <div className="pair">
                    <label>
                      开始日期
                      <input
                        required
                        name="startDate"
                        type="date"
                        defaultValue={original?.startDate || today()}
                      />
                    </label>
                    <label>
                      结束日期
                      <input
                        required
                        name="endDate"
                        type="date"
                        defaultValue={original?.endDate || advance(today(), 3)}
                      />
                    </label>
                  </div>
                  <label>
                    简介
                    <textarea
                      name="summary"
                      rows={2}
                      placeholder="这趟旅行有什么期待？"
                      maxLength={500}
                      defaultValue={original?.summary || ''}
                    />
                  </label>
                  <div className="pair">
                    <label>
                      预算
                      <input
                        {...price}
                        name="budgetAmount"
                        defaultValue={original?.budgetAmount ?? ''}
                        placeholder="选填"
                      />
                    </label>
                    <Currency name="budgetCurrency" value={original?.budgetCurrency} />
                  </div>
                  <Destinations
                    rows={rows}
                    update={(next) => {
                      setDirty(true)
                      setRows(next)
                    }}
                  />
                </>
              )}
              {kind === 'day' && (
                <>
                  <label>
                    当日主题
                    <input name="title" defaultValue={edit.value.title || ''} maxLength={120} />
                  </label>
                  <label>
                    备注
                    <textarea name="note" defaultValue={edit.value.note || ''} maxLength={1000} />
                  </label>
                </>
              )}
              {kind === 'plan' && (
                <>
                  <label>
                    行程名称
                    <input
                      name="title"
                      required
                      maxLength={160}
                      placeholder="活动或景点名称"
                      defaultValue={plan?.title}
                    />
                  </label>
                  <div className="pair">
                    <label>
                      行程日期
                      <input type="date" {...range} name="tripDate" defaultValue={edit.date} />
                    </label>
                    <label>
                      状态
                      <select name="status" defaultValue={plan?.status}>
                        {Object.entries(stateNames).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="pair">
                    <label>
                      开始时间
                      <input name="startTime" type="time" defaultValue={plan?.startTime || ''} />
                    </label>
                    <label>
                      结束时间
                      <input name="endTime" type="time" defaultValue={plan?.endTime || ''} />
                    </label>
                  </div>
                  <label>
                    备注
                    <textarea maxLength={1000} name="description" defaultValue={plan?.description || ''} />
                  </label>
                </>
              )}
              {kind === 'entry' && (
                <>
                  <label>
                    记录标题
                    <input
                      name="title"
                      maxLength={160}
                      required
                      placeholder="给这一刻起个名字"
                      defaultValue={entry?.title}
                    />
                  </label>
                  <div className="pair">
                    <label>
                      发生日期
                      <input
                        type="date"
                        {...range}
                        name="entryDate"
                        defaultValue={
                          entry?.entryDate || plans(a!).find((p) => p.id === edit.link)?.date || localDate(t)
                        }
                      />
                    </label>
                    <label>
                      发生时间
                      <input
                        name="occurredAt"
                        type="time"
                        defaultValue={entry?.occurredAt?.slice(11, 16) || ''}
                      />
                    </label>
                  </div>
                  <label>
                    正文
                    <textarea
                      name="body"
                      placeholder="写下此刻的见闻…"
                      maxLength={10000}
                      defaultValue={entry?.body || ''}
                    />
                  </label>
                  <label>
                    关联计划行程
                    <select name="itineraryItemId" defaultValue={entry?.itineraryItemId || edit.link || ''}>
                      <option value="">计划外发现</option>
                      {plans(a!).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.date.slice(5)} · {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {(kind === 'plan' || kind === 'entry') && (
                <>
                  <label>
                    地点
                    <input
                      name="locationName"
                      maxLength={200}
                      defaultValue={(entry || plan)?.locationName || ''}
                    />
                  </label>
                  <details>
                    <summary>添加坐标（选填）</summary>
                    <Coords p={entry || plan} />
                  </details>
                </>
              )}
              {kind === 'expense' && (
                <>
                  <div className="pair">
                    <label>
                      金额
                      <input name="amount" {...price} required defaultValue={cost?.amount} />
                    </label>
                    <Currency name="currency" value={cost?.currency || t?.budgetCurrency} />
                  </div>
                  <div className="pair">
                    <label>
                      消费日期
                      <input
                        name="expenseDate"
                        type="date"
                        {...range}
                        defaultValue={cost?.expenseDate || localDate(t)}
                      />
                    </label>
                    <label>
                      类别
                      <select name="category" defaultValue={cost?.category}>
                        {Object.entries(categories).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    备注
                    <input name="note" maxLength={500} defaultValue={cost?.note || ''} />
                  </label>
                  <label>
                    关联记录
                    <select name="entryId" defaultValue={cost?.entryId || ''}>
                      <option value="">不关联</option>
                      {a!.entries.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {kind === 'caption' && (
                <>
                  <img
                    className="caption-img"
                    src={path.replace('/trips', '/api/v1/trips') + '/photos/' + edit.value.id + '/content'}
                    alt={edit.value.originalName}
                  />
                  <label>
                    照片说明
                    <input name="caption" maxLength={300} defaultValue={edit.value.caption || ''} />
                  </label>
                </>
              )}
            </>
          )}
          {(kind === 'upload' || kind === 'entry') && (
            <Picker
              files={files}
              policy={policy}
              locked={busy}
              retry={uploading ? (i) => send([i]) : undefined}
              change={(next) => {
                setFiles(next)
                setErr(null)
                setDirty(true)
              }}
            />
          )}
        </fieldset>
        {latest ? (
          <div role="alert" className="error">
            旅行已有新版本。请先复制需要保留的修改，再重新载入。
            <button type="button" className="link" onClick={reloadTrip}>
              重新载入最新旅行
            </button>
          </div>
        ) : (
          <ErrorLine error={err} />
        )}
        <footer className="row">
          <button type="button" className="secondary" disabled={busy} onClick={cancel}>
            {uploading ? '关闭' : '取消'}
          </button>
          {uploading && !busy && pendingPhotos.length > 0 && <button className="primary">继续上传</button>}
          {!uploading && (
            <button className="primary" disabled={busy || !!latest}>
              {busy
                ? '正在保存…'
                : kind === 'upload'
                  ? '开始上传'
                  : kind === 'user'
                    ? '保存修改'
                    : '保存' + titles[kind]}
            </button>
          )}
        </footer>
      </form>
    </Modal>
  )
}
