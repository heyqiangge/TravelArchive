import { useState, type ReactNode } from 'react'
import {
  MapPin,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  NotebookPen,
  Images,
  Receipt,
  CalendarDays,
  Check,
  BookOpen,
  Map,
  Camera,
  Flag,
} from 'lucide-react'
import { Empty, Modal } from './Common'
import type { Edit } from './Editor'
import {
  actions,
  advance,
  api,
  categories,
  cover,
  dates,
  dateLabel,
  daysBetween,
  errorText,
  Failure,
  go,
  labels,
  mapped,
  money,
  move,
  pad,
  plans,
  stateNames,
  statuses,
  today,
  url,
  type RecordSet,
  type Tab,
  type Photo,
} from './model'
import Atlas from './Atlas'
type Props = {
  a: RecordSet
  tab: Tab
  open: (edit: Edit) => void
  date: string
  setDate: (d: string) => void
  refresh: () => void
  notify: (s: string) => void
}
const icons = {
  overview: Map,
  plan: CalendarDays,
  journal: NotebookPen,
  photos: Images,
  expenses: Receipt,
  archive: BookOpen,
}
function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="block">
      <div className="row between block-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
function Budget({ a }: { a: RecordSet }) {
  const { budgetCurrency: c, budgetAmount: b } = a.trip,
    total = a.totals[c] || 0
  return (
    <div className="budget">
      <div className="row between">
        <span>已消费 · {c}</span>
        <span>{b == null ? '未设预算' : '预算 ' + money(b)}</span>
      </div>
      <div className="row between">
        <strong>{money(total)}</strong>
        {b != null && (
          <b className={total > b ? 'red' : ''}>
            {total > b ? '超支 ' + money(total - b) : b ? Math.round((total / b) * 100) + '%' : '—'}
          </b>
        )}
      </div>
      {b != null && <progress value={total} max={b || 1} />}
      {Object.entries(a.totals)
        .filter(([k]) => k !== c)
        .map(([k, v]) => (
          <div key={k} className="foreign row between">
            <span>{k}</span>
            <b>{money(v)}</b>
          </div>
        ))}
      {Object.keys(a.totals).some((k) => k !== c) && <small>其他币种单独统计，不计入 {c} 预算。</small>}
    </div>
  )
}
function Stats({ a }: { a: RecordSet }) {
  return (
    <dl className="stats">
      {[
        ['旅行天数', daysBetween(a.trip.startDate, a.trip.endDate) + 1],
        ['计划达成率', a.plannedCount ? Math.round((a.doneCount / a.plannedCount) * 100) + '%' : '暂无计划'],
        ['计划外发现', a.discoveryCount],
        ['旅行记录', a.entries.length],
        ['照片', a.photos.length],
      ].map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Workspace({ a, tab, open, date, setDate, refresh, notify }: Props) {
  const [pending, lock] = useState(false),
    [photoId, show] = useState<number>()
  const [ask, setAsk] = useState<{ title: string; explain: string; run: () => void; danger?: boolean }>()
  const { trip: t, days, entries, photos, expenses, destinations } = a
  const image = cover(t),
    base = '/trips/' + t.id
  const [action, text] = actions[t.status]
  const isBook = tab === 'archive'
  const all = plans(a)
  const index = photos.findIndex((p) => p.id === photoId),
    photo = photos[index]
  const day = days.find((d) => d.tripDate === date) || { tripDate: date, items: [] }
  const jump = (s: Tab) => go(t.id + '/' + s)
  async function write(
    path: string,
    method: string,
    body: object | undefined,
    msg: string,
    done?: () => void,
  ) {
    if (pending) return
    lock(true)
    try {
      await api(base + path, method, body)
      notify(msg)
      if (!path.startsWith('?')) refresh()
      done?.()
    } catch (e) {
      notify(errorText(e))
      if (e instanceof Failure && [409, 404].includes(e.status)) refresh()
    } finally {
      lock(false)
    }
  }
  function remove(type: string, label: string, path: string, note?: string, finish?: () => void) {
    setAsk({
      title: '删除' + type,
      explain: '确定删除「' + label + '」吗？' + (note || '此操作无法在页面中撤销。'),
      danger: true,
      run: () => write(path, 'DELETE', undefined, type + '已删除', finish),
    })
  }
  function change() {
    const early = action === 'COMPLETE' && t.endDate > today(),
      reopen = action === 'REOPEN'
    const run = () =>
      write(
        '/transitions',
        'POST',
        { action, confirmed: early || reopen },
        (
          {
            PLAN: '已设为待出发',
            START: '旅行已开始',
            COMPLETE: '旅行已完成',
            REOPEN: '旅行已重新开启',
          } as Record<string, string>
        )[action],
        () => {
          if (action === 'COMPLETE') jump('archive')
        },
      )
    if (early || reopen)
      setAsk({
        title: early ? '提前完成旅行' : '重新开启旅行',
        explain: early
          ? '原定于 ' + dateLabel(t.endDate) + ' 结束。确认提前完成并生成正式档案吗？'
          : '档案将恢复为预览，所有记录、照片和消费都会保留。',
        run,
      })
    else run()
  }
  const editTrip = () => open({ kind: 'trip', value: t })
  const newEntry = () => open({ kind: 'entry' })
  const newCost = () => open({ kind: 'expense' })
  const addPhotos = () => open({ kind: 'upload' })
  const list = destinations.length ? (
    <ol className="places">
      {destinations.map((d, i) => (
        <li key={d.id}>
          <span className="type">{pad(i + 1)}</span>
          <div>
            <strong>{d.name}</strong>
            {d.countryRegion && <small>{d.countryRegion}</small>}
            {d.startDate && (
              <p className="muted">
                {dateLabel(d.startDate)} — {dateLabel(d.endDate!)}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  ) : (
    <Empty>还没有添加目的地</Empty>
  )
  const map = (
    <div className="region">
      <Atlas places={mapped(t)} selected={t.id} />
      {!mapped(t).length && <span>填写目的地坐标后可在地图上查看</span>}
    </div>
  )
  const tile = (p: Photo) => (
    <button key={p.id} className="photo" onClick={() => show(p.id)}>
      <img loading="lazy" src={url(t.id, p.id)} alt={p.caption || p.originalName} />
      {p.id === t.coverPhotoId && <span>封面</span>}
    </button>
  )
  const timeline = entries.length ? (
    <ol className="timeline">
      {entries.map((e) => {
        const link = all.find((p) => p.id === e.itineraryItemId)
        const attached = photos.filter((p) => p.entryId === e.id)
        return (
          <li key={e.id}>
            <div className="when">
              <span className="type">DAY {pad(daysBetween(t.startDate, e.entryDate) + 1)}</span>
              <span>
                {dateLabel(e.entryDate)} {e.occurredAt?.slice(11, 16)}
              </span>
            </div>
            <article>
              <header className="row between">
                <h3>{e.title}</h3>
                {!isBook && (
                  <div className="row tight">
                    <button
                      className="icon"
                      aria-label="补充照片"
                      onClick={() => open({ kind: 'upload', entryId: e.id })}
                    >
                      <ImagePlus />
                    </button>
                    <button
                      className="icon"
                      aria-label="编辑记录"
                      onClick={() => open({ kind: 'entry', value: e })}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="icon red"
                      aria-label="删除记录"
                      onClick={() =>
                        remove(
                          '记录',
                          e.title,
                          '/entries/' + e.id,
                          '关联照片会保留在相册中，消费仍计入旅行费用。',
                        )
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                )}
              </header>
              <div className="row wrap entry-meta">
                <span className={'tag' + (!link ? ' orange' : '')}>
                  {link ? '关联计划 · ' + link.title : '计划外发现'}
                </span>
                {e.locationName && (
                  <span className="row">
                    <MapPin size={14} />
                    {e.locationName}
                  </span>
                )}
              </div>
              {e.body && <p className="story">{e.body}</p>}
              {!!attached.length && <div className="attached">{attached.map(tile)}</div>}
            </article>
          </li>
        )
      })}
    </ol>
  ) : (
    <Empty>
      还没有旅行记录
      <button className="link" onClick={newEntry}>
        写下第一条记录 <ArrowRight />
      </button>
    </Empty>
  )
  const album = photos.length ? (
    <div className="album">
      {photos.map((p) => (
        <figure key={p.id}>
          {tile(p)}
          {p.caption && <figcaption>{p.caption}</figcaption>}
        </figure>
      ))}
    </div>
  ) : (
    <Empty>
      相册还是空的
      <button className="link" onClick={addPhotos}>
        添加第一张照片 <ArrowRight />
      </button>
    </Empty>
  )
  const planRows = (
    <div className="compare">
      {all.map((p) => {
        const found = entries.filter((e) => e.itineraryItemId === p.id)
        return (
          <div key={p.id}>
            <div>
              <small>
                {dateLabel(p.date)} · {stateNames[p.status]}
              </small>
              <h3>{p.title}</h3>
            </div>
            <ArrowRight size={16} />
            <div>
              {found.length ? (
                found.map((e) => <p key={e.id}>{e.title}</p>)
              ) : (
                <span className="muted">未关联记录</span>
              )}
            </div>
          </div>
        )
      })}
      {!all.length && <p className="muted">暂无计划</p>}
    </div>
  )
  function quick(label: string, icon: ReactNode, run: () => void) {
    return (
      <button onClick={run}>
        {icon}
        {label}
      </button>
    )
  }
  return (
    <main className={'wrap-page workspace' + (isBook ? ' book' : '')}>
      <div className="trip-head row between wrap">
        <div>
          <div className="row">
            <span className="state">
              <i className={t.status} />
              {statuses[t.status]}
            </span>
            <span className="type">{dates(t)}</span>
          </div>
          {!isBook && <h1>{t.title}</h1>}
        </div>
        <div className="row wrap tasks">
          <button className="secondary" onClick={editTrip}>
            <Pencil />
            编辑旅行
          </button>
          <button className="primary" disabled={pending} onClick={change}>
            {text}
            <ArrowRight />
          </button>
        </div>
      </div>
      <nav aria-label="旅行详情">
        {(Object.keys(labels) as Tab[]).map((k) => {
          const Icon = icons[k]
          return (
            <button
              key={k}
              className={tab === k ? 'on' : ''}
              onClick={() => jump(k)}
              aria-current={tab === k ? 'page' : undefined}
            >
              <Icon />
              {k === 'archive' ? (t.status === 'COMPLETED' ? '正式档案' : '档案预览') : labels[k]}
            </button>
          )
        })}
      </nav>
      {tab === 'overview' && (
        <>
          <div className="summary">
            <div className="feature">
              {image && <img src={image} alt="旅行封面" />}
              <div>
                <p className="type">Travel journal &nbsp; / &nbsp; {t.startDate.slice(0, 4)}</p>
                <h2>{t.summary || t.title}</h2>
                <button className="circle-link" onClick={() => jump('archive')}>
                  {t.status === 'COMPLETED' ? '查看正式档案' : '预览旅行档案'}
                  <ArrowUpRight />
                </button>
              </div>
            </div>
            {map}
          </div>
          <div className="quick">
            {quick('添加行程', <CalendarDays />, () => open({ kind: 'plan', date }))}
            {quick('写记录', <NotebookPen />, newEntry)}
            {quick('上传照片', <Camera />, addPhotos)}
            {quick('记消费', <Receipt />, newCost)}
          </div>
          <Stats a={a} />
          <div className="columns">
            <Section
              title="目的地"
              action={
                <button className="link" onClick={editTrip}>
                  管理目的地
                  <ArrowUpRight />
                </button>
              }
            >
              {list}
            </Section>
            <Section
              title="费用概览"
              action={
                <button className="link" onClick={() => jump('expenses')}>
                  查看明细
                  <ArrowUpRight />
                </button>
              }
            >
              <Budget a={a} />
            </Section>
          </div>
          <Section
            title="计划与实际"
            action={
              <button className="link" onClick={() => jump('plan')}>
                规划行程
                <ArrowUpRight />
              </button>
            }
          >
            {planRows}
          </Section>
          <button
            disabled={pending}
            className="red delete-trip"
            onClick={() =>
              remove(
                '旅行',
                t.title,
                '?version=' + t.version,
                '删除后无法再访问这趟旅行的行程、记录、照片和费用。',
                () => go(),
              )
            }
          >
            <Trash2 />
            删除旅行
          </button>
        </>
      )}
      {tab === 'plan' && (
        <Section
          title="每日计划"
          action={
            <button className="primary" onClick={() => open({ kind: 'plan', date })}>
              <Plus />
              添加行程
            </button>
          }
        >
          <div className="daynav row wrap">
            <div className="row">
              <button
                className="icon"
                aria-label="前一天"
                disabled={date <= t.startDate}
                onClick={() => setDate(advance(date, -1))}
              >
                <ChevronLeft />
              </button>
              <span className="type">DAY {pad(daysBetween(t.startDate, date) + 1)}</span>
              <input
                type="date"
                aria-label="选择计划日期"
                value={date}
                min={t.startDate}
                max={t.endDate}
                onChange={(e) => {
                  const v = e.target.value
                  if (v >= t.startDate && v <= t.endDate) setDate(v)
                }}
              />
              <button
                className="icon"
                aria-label="后一天"
                disabled={date >= t.endDate}
                onClick={() => setDate(advance(date, 1))}
              >
                <ChevronRight />
              </button>
            </div>
            <button className="link" onClick={() => open({ kind: 'day', value: day })}>
              <Pencil />
              {day.title ? '编辑' : '设置'}当日主题
            </button>
          </div>
          {day.title && <h3>{day.title}</h3>}
          {day.note && <p className="story">{day.note}</p>}
          <ol className="plans">
            {day.items.map((item, i) => (
              <li key={item.id}>
                <div className="sequence type">{pad(i + 1)}</div>
                <div className="plan-body">
                  <div className="row wrap">
                    <h3>{item.title}</h3>
                    <span className="tag">{stateNames[item.status]}</span>
                  </div>
                  <p>
                    {[item.startTime, item.endTime].filter(Boolean).join(' – ')} {item.locationName}
                  </p>
                  {item.description && <p className="story">{item.description}</p>}
                </div>
                <div className="row tight wrap">
                  {item.status !== 'DONE' && (
                    <button
                      className="icon"
                      aria-label="标为完成"
                      disabled={pending}
                      onClick={() => write('/items/' + item.id, 'PATCH', { status: 'DONE' }, '已完成行程')}
                    >
                      <Check />
                    </button>
                  )}
                  <button
                    className="icon"
                    aria-label="关联新记录"
                    onClick={() => open({ kind: 'entry', link: item.id })}
                  >
                    <NotebookPen />
                  </button>
                  {[-1, 1].map((n) => (
                    <button
                      key={n}
                      className="icon"
                      aria-label={n === 1 ? '下移行程' : '上移行程'}
                      disabled={pending || !day.items[i + n]}
                      onClick={() =>
                        write(
                          '/days/' + date + '/items/order',
                          'PUT',
                          { ids: move(day.items, i, n).map((p) => p.id) },
                          '行程顺序已更新',
                        )
                      }
                    >
                      {n === 1 ? <ArrowDown /> : <ArrowUp />}
                    </button>
                  ))}
                  <button
                    className="icon"
                    aria-label="编辑行程"
                    onClick={() => open({ kind: 'plan', value: item, date })}
                  >
                    <Pencil />
                  </button>
                  <button
                    className="icon red"
                    aria-label="删除行程"
                    onClick={() => remove('行程', item.title, '/items/' + item.id)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </li>
            ))}
          </ol>
          {!day.items.length && <Empty>这一天还没有安排行程</Empty>}
        </Section>
      )}
      {tab === 'journal' && (
        <Section
          title="旅行时间轴"
          action={
            <button className="primary" onClick={newEntry}>
              <Plus />
              写记录
            </button>
          }
        >
          {timeline}
        </Section>
      )}
      {tab === 'photos' && (
        <Section
          title={'相册 · ' + photos.length}
          action={
            <button className="primary" onClick={addPhotos}>
              <ImagePlus />
              上传照片
            </button>
          }
        >
          {album}
        </Section>
      )}
      {tab === 'expenses' && (
        <Section
          title="旅行费用"
          action={
            <button className="primary" onClick={newCost}>
              <Plus />
              记消费
            </button>
          }
        >
          <div className="ledger">
            <Budget a={a} />
            <div>
              {expenses.map((e) => (
                <article key={e.id} className="row expense">
                  <div>
                    <h3>
                      {categories[e.category]} {e.note && ' · ' + e.note}
                    </h3>
                    <small>
                      {dateLabel(e.expenseDate)} {entries.find((item) => item.id === e.entryId)?.title}
                    </small>
                  </div>
                  <b>
                    {e.currency} {money(e.amount)}
                  </b>
                  <div className="row tight">
                    <button
                      className="icon"
                      aria-label="编辑消费"
                      onClick={() => open({ kind: 'expense', value: e })}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="icon red"
                      aria-label="删除消费"
                      onClick={() => remove('消费', e.note || categories[e.category], '/expenses/' + e.id)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </article>
              ))}
              {!expenses.length && <Empty>还没有消费记录</Empty>}
            </div>
          </div>
        </Section>
      )}
      {isBook && (
        <>
          <div className="jacket">
            {image && <img src={image} alt="旅行封面" />}
            <div>
              <header className="row between">
                <span className="type">Travel Archive &nbsp; / &nbsp; Vol. {pad(t.id)}</span>
                <span className="row">
                  <Flag size={16} />
                  {t.status === 'COMPLETED' ? '正式档案' : '档案预览'}
                </span>
              </header>
              <div>
                <p className="type">{dates(t)}</p>
                <h1>{t.title}</h1>
                {!!destinations.length && <p>{destinations.map((d) => d.name).join('　/　')}</p>}
              </div>
            </div>
          </div>
          {t.summary && <p className="lead">{t.summary}</p>}
          <Stats a={a} />
          <Section title="旅行时间轴">{timeline}</Section>
          <Section title="计划与实际">{planRows}</Section>
          <Section title="旅行相册">{album}</Section>
          <div className="columns">
            <Section title="到过的地方">
              {map}
              {list}
            </Section>
            <Section title="旅行费用">
              <Budget a={a} />
            </Section>
          </div>
        </>
      )}
      {photo && (
        <Modal title={pad(index + 1) + ' / ' + pad(photos.length)} close={() => show(undefined)} wide>
          <div className="viewer">
            <img src={url(t.id, photo.id)} alt={photo.caption || photo.originalName} />
            {photos.length > 1 && (
              <>
                <button
                  aria-label="上一张"
                  className="circle"
                  onClick={() => show(photos[(index - 1 + photos.length) % photos.length].id)}
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label="下一张"
                  className="circle"
                  onClick={() => show(photos[(index + 1) % photos.length].id)}
                >
                  <ChevronRight />
                </button>
              </>
            )}
          </div>
          <p className="story">{photo.caption || photo.originalName}</p>
          <div className="row wrap between photo-tools">
            <button
              className="link"
              onClick={() => {
                show(undefined)
                open({ kind: 'caption', value: photo })
              }}
            >
              <Pencil />
              编辑说明
            </button>
            {!photo.entryId ? (
              <button
                className="link"
                disabled={pending}
                onClick={() =>
                  write(
                    '/cover',
                    'PUT',
                    { photoId: photo.id === t.coverPhotoId ? null : photo.id },
                    '封面已更新',
                    () => show(undefined),
                  )
                }
              >
                {t.coverPhotoId === photo.id ? '取消封面' : '设为封面'}
              </button>
            ) : (
              <small>关联记录 · {entries.find((e) => e.id === photo.entryId)?.title}</small>
            )}
            <button
              className="red"
              onClick={() =>
                remove(
                  '照片',
                  photo.caption || photo.originalName,
                  '/photos/' + photo.id,
                  photo.id === t.coverPhotoId ? '这张照片也是当前封面，删除后封面将被清空。' : undefined,
                  () => show(undefined),
                )
              }
            >
              <Trash2 />
              删除照片
            </button>
          </div>
        </Modal>
      )}
      {ask && (
        <Modal title={ask.title} close={() => setAsk(undefined)}>
          <p>{ask.explain}</p>
          <div className="row confirm">
            <button className="secondary" onClick={() => setAsk(undefined)}>
              取消
            </button>
            <button
              className={ask.danger ? 'danger' : 'primary'}
              onClick={() => {
                setAsk(undefined)
                ask.run()
              }}
            >
              {ask.danger ? '确认删除' : '确认' + ask.title}
            </button>
          </div>
        </Modal>
      )}
    </main>
  )
}
