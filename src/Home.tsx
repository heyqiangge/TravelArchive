import { useState, useEffect } from 'react'
import {
  Plus,
  Search,
  SlidersHorizontal,
  ChevronRight,
  MapPin,
  Minus,
  RotateCcw,
  Move,
  Compass,
  BookOpen,
  Globe2,
  ArrowUpRight,
} from 'lucide-react'
import Atlas from './Atlas'
import { Empty } from './Common'
import { type Trip, cover, dates, statuses, mapped, go, pad } from './model'
export function Home({ trips, create }: { trips: Trip[]; create: () => void }) {
  const [q, setQ] = useState(''),
    [filter, setFilter] = useState(''),
    [zoom, setZoom] = useState(1),
    [key, restart] = useState(0)
  const [id, select] = useState<number | null>(null)
  const [shelf, setShelf] = useState(false)
  const shown = trips.filter(
    (t) =>
      (!filter || filter === t.status) &&
      [t.title, t.summary, ...t.destinations.map((d) => d.name)]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  const pointCount = shown.flatMap(mapped).length
  useEffect(() => {
    if (!id) return
    const timer = setTimeout(
      () => go(String(id)),
      matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1000,
    )
    return () => clearTimeout(timer)
  }, [id])
  function beginTrip() {
    select(null)
    create()
  }
  function changeShelf(open: boolean) {
    select(null)
    setShelf(open)
  }
  function choose(t: Trip) {
    if (matchMedia('(max-width: 760px)').matches || shelf) {
      go(String(t.id) + (shelf ? '/archive' : ''))
      return
    }
    select(t.id)
  }
  const title = (
    <div className="row between heading">
      <h1>
        {shelf ? '旅行档案' : '我的旅行'}
        <sup>{pad(shown.length)}</sup>
      </h1>
      <button className="primary" onClick={beginTrip}>
        <Plus />
        新建旅行
      </button>
    </div>
  )
  const options = (
    <div className="row controls">
      <div className="input">
        <Search />
        <input
          type="search"
          value={q}
          aria-label="搜索旅行"
          onFocus={() => select(null)}
          onChange={(e) => {
            select(null)
            setQ(e.target.value)
          }}
          placeholder="搜索旅行、目的地…"
        />
      </div>
      <div className={'select' + (filter ? ' selected' : '')}>
        <SlidersHorizontal />
        {filter ? statuses[filter as Trip['status']] : '筛选'}
        <select
          value={filter}
          aria-label="按旅行状态筛选"
          onFocus={() => select(null)}
          onChange={(e) => {
            select(null)
            setFilter(e.target.value)
          }}
        >
          <option value="">全部状态</option>
          {Object.entries(statuses).map(([s, v]) => (
            <option key={s} value={s}>
              {v}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
  const empty = !shown.length && (
    <Empty>
      {trips.length ? (
        <>
          <p>没有找到匹配的旅行</p>
          <button
            className="link"
            onClick={() => {
              select(null)
              setQ('')
              setFilter('')
            }}
          >
            清空筛选
          </button>
        </>
      ) : (
        <>
          <h3>还没有旅行</h3>
          <p>先取个名字，选好出发和返程日期。</p>
          <button className="link" onClick={beginTrip}>
            创建第一趟旅行 <ArrowUpRight />
          </button>
        </>
      )}
    </Empty>
  )
  return (
    <>
      <div className="home-switch">
        <button className={!shelf ? 'on' : ''} onClick={() => changeShelf(false)}>
          <Globe2 />
          旅行地图
        </button>
        <button className={shelf ? 'on' : ''} onClick={() => changeShelf(true)}>
          <BookOpen />
          档案架
        </button>
      </div>
      {shelf ? (
        <main className="wrap-page">
          <div className="shelf-top">
            {title}
            {options}
          </div>
          {empty}
          <div className="shelf">
            {shown.map((t) => (
              <button key={t.id} className="edition" onClick={() => choose(t)}>
                {cover(t) && <img src={cover(t)!} alt="" />}
                <div>
                  <span className="type">{dates(t)}</span>
                  <h2>{t.title}</h2>
                  <span>
                    {t.status === 'COMPLETED' ? '正式档案' : '档案预览'} <ArrowUpRight />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </main>
      ) : (
        <main className="home">
          <aside className="index">
            <div className="sticky">
              {title}
              {options}
            </div>
            {empty}
            {Object.entries(statuses).map(([s, v]) => {
              const group = shown.filter((t) => t.status === s)
              return group.length ? (
                <section className="group" key={s}>
                  <h3>
                    <i className={s} />
                    {v} <small>{group.length}</small>
                  </h3>
                  {group.map((t) => (
                    <button
                      key={t.id}
                      className={'trip-link' + (id === t.id ? ' active' : '')}
                      onClick={() => choose(t)}
                    >
                      <span className="thumb">{cover(t) ? <img src={cover(t)!} alt="" /> : <Compass />}</span>
                      <div>
                        <strong>{t.title}</strong>
                        <span className="type">{dates(t)}</span>
                        <span className="where">
                          <MapPin />
                          {t.destinations.map((d) => d.name).join(' · ') || '暂未添加目的地'}
                        </span>
                      </div>
                      <ChevronRight />
                    </button>
                  ))}
                </section>
              ) : null
            })}
          </aside>
          <section className={'world' + (id ? ' diving' : '')}>
            <div className="atlas">
              <Atlas key={key} places={shown.flatMap(mapped)} selected={id} onSelect={select} zoom={zoom} />
            </div>
            <div className="map-title">
              <span className="type">Travel atlas &nbsp; / &nbsp; 01</span>
              <h2>旅行足迹</h2>
              <p className="muted">
                {pointCount ? '已标记 ' + pointCount + ' 个目的地' : '为目的地添加坐标后可在地图上查看'}
              </p>
            </div>
            <div className="north" aria-hidden="true">
              <span className="type">N</span>
              <svg width="29" height="42" viewBox="0 0 29 42">
                <path d="M14.5 2 23 37 14.5 28 6 37Z" fill="none" stroke="currentColor" />
                <path d="M14.5 2 23 37 14.5 28Z" fill="currentColor" />
              </svg>
            </div>
            <div className="map-hint row">
              <Move size={16} />
              拖动旋转地球
            </div>
            <div className="zoom">
              <button
                className="icon"
                aria-label="放大"
                disabled={zoom >= 2.4}
                onClick={() => setZoom(zoom + 0.25)}
              >
                <Plus />
              </button>
              <button
                className="icon"
                aria-label="缩小"
                disabled={zoom <= 0.8}
                onClick={() => setZoom(zoom - 0.25)}
              >
                <Minus />
              </button>
              <button
                className="icon"
                aria-label="重置地图"
                onClick={() => {
                  setZoom(1)
                  restart(key + 1)
                }}
              >
                <RotateCcw />
              </button>
            </div>
          </section>
        </main>
      )}
    </>
  )
}
