import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ArrowLeft, ChevronDown, LogOut, UserRound } from 'lucide-react'
import {
  api,
  configure,
  loadTrips,
  errorText,
  go,
  route,
  type User,
  type Policy,
  type RecordSet,
  type Trip,
} from './model'
import { Busy, Login, Logo } from './Common'
import { Editor, type Edit } from './Editor'
import { Home } from './Home'
import { Workspace } from './Workspace'
import './base.css'
import './style.css'
function App() {
  const [policy, setPolicy] = useState<Policy>(),
    [user, setUser] = useState<User>(),
    [ready, setReady] = useState(false)
  const [page, navigate] = useState(route),
    [version, reload] = useState(0),
    [retry, start] = useState(0)
  const [trips, setTrips] = useState<Trip[]>(),
    [archive, setArchive] = useState<RecordSet>()
  const [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [menu, toggle] = useState(false)
  const [edit, open] = useState<Edit>(),
    [date, setDate] = useState('')
  const userBox = useRef<HTMLDivElement>(null)
  const refresh = () => reload((n) => n + 1)
  const close = () => open(undefined)
  function expired() {
    setUser(undefined)
    setArchive(undefined)
    setTrips(undefined)
    toggle(false)
    close()
    setError('')
  }
  useEffect(() => {
    const onRoute = (event: HashChangeEvent) => {
      const guard = new Event('leaving-editor', { cancelable: true })
      if (!window.dispatchEvent(guard)) {
        history.replaceState(history.state, '', event.oldURL)
        return
      }
      navigate(route())
      toggle(false)
      close()
      setError('')
      window.scrollTo(0, 0)
    }
    const dismiss = (e: Event) => {
      if (!userBox.current?.contains(e.target as Node)) toggle(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggle(false)
    }
    window.addEventListener('hashchange', onRoute)
    window.addEventListener('expired', expired)
    document.addEventListener('click', dismiss)
    document.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('hashchange', onRoute)
      window.removeEventListener('expired', expired)
      document.removeEventListener('click', dismiss)
      document.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    setError('')
    setReady(false)
    api<Policy>('/auth/csrf')
      .then((p) => {
        configure(p)
        setPolicy(p)
        return api<User>('/auth/me')
      })
      .then(setUser)
      .catch((e) => {
        if (e.status !== 401) setError(errorText(e))
      })
      .finally(() => setReady(true))
  }, [retry])
  useEffect(() => {
    if (!user) return
    let active = true
    setError('')
    if (page.id) {
      setTrips(undefined)
      api<RecordSet>('/trips/' + page.id + '/archive')
        .then((r) => {
          if (active) {
            r.trip.destinations = r.destinations
            setArchive(r)
            setDate((d) => (d >= r.trip.startDate && d <= r.trip.endDate ? d : r.trip.startDate))
          }
        })
        .catch((e) => {
          if (active) setError(errorText(e))
        })
    } else {
      setArchive(undefined)
      setDate('')
      loadTrips()
        .then((t) => {
          if (active) setTrips(t)
        })
        .catch((e) => {
          if (active) setError(errorText(e))
        })
    }
    return () => {
      active = false
    }
  }, [user, page.id, version])
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(''), 3500)
      return () => clearTimeout(t)
    }
  }, [message])
  useEffect(() => {
    document.title = (archive?.trip.title ? archive.trip.title + ' · ' : '') + '旅迹 · Travel Archive'
  }, [archive])
  async function logout() {
    try {
      await api('/auth/logout', 'POST')
      expired()
      go()
    } catch (e) {
      setMessage(errorText(e))
    }
  }
  if (!ready) return <Busy />
  const problem = (
    <div className="empty">
      <h2>{error || '暂时无法连接服务器'}</h2>
      <div className="row">
        <button className="secondary" onClick={() => (user ? refresh() : start((n) => n + 1))}>
          重试
        </button>
        {!!page.id && (
          <button className="primary" onClick={() => go()}>
            返回首页
          </button>
        )}
      </div>
    </div>
  )
  if (!policy || (!user && error)) return problem
  if (!user)
    return (
      <Login
        policy={policy}
        signIn={(u) => {
          setMessage('')
          setUser(u)
        }}
      />
    )
  return (
    <>
      <header className="bar">
        <div className="row">
          <button aria-label="旅迹首页" onClick={() => go()}>
            <Logo />
          </button>
          {!!page.id && (
            <button className="return" onClick={() => go()}>
              <ArrowLeft />
              我的旅行
            </button>
          )}
        </div>
        <div ref={userBox} className="profile">
          <button onClick={() => toggle(!menu)} aria-expanded={menu} aria-label="账户菜单">
            <span>{Array.from(user.displayName)[0]}</span>
            <b>{user.displayName}</b>
            <ChevronDown />
          </button>
          {menu && (
            <div className="menu">
              <small>{user.email}</small>
              <button
                onClick={() => {
                  toggle(false)
                  open({ kind: 'user', value: user })
                }}
              >
                <UserRound />
                个人设置
              </button>
              <button onClick={logout}>
                <LogOut />
                退出登录
              </button>
            </div>
          )}
        </div>
      </header>
      {error ? (
        problem
      ) : !page.id ? (
        trips ? (
          <Home trips={trips} create={() => open({ kind: 'trip' })} />
        ) : (
          <Busy />
        )
      ) : archive?.trip.id === page.id ? (
        <Workspace
          a={archive}
          tab={page.tab}
          open={open}
          date={date}
          setDate={setDate}
          refresh={refresh}
          notify={setMessage}
        />
      ) : (
        <Busy text="正在打开旅行…" />
      )}
      {edit && (
        <Editor
          edit={edit}
          policy={policy}
          archive={archive}
          close={close}
          refresh={refresh}
          finish={(msg, opt) => {
            // 保存成功后先卸载编辑器，避免其离开保护拦截接下来的页面跳转。
            flushSync(close)
            setMessage(msg)
            if (opt?.user) setUser(opt.user)
            if (opt?.date) setDate(opt.date)
            if (opt?.tripId && opt.tripId !== page.id) go(String(opt.tripId))
            else {
              if (edit.kind === 'entry' && page.tab === 'overview') go(page.id + '/journal')
              if (edit.kind === 'expense' && page.tab === 'overview') go(page.id + '/expenses')
              refresh()
            }
          }}
        />
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
