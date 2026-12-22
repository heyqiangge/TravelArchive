import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  MapPin,
  UserRound,
  X,
  LoaderCircle,
} from 'lucide-react'
import { api, errorText, Failure, pad, type Policy, type User } from './model'

export function Logo() {
  return (
    <div className="logo">
      <svg
        viewBox="0 0 48 48"
        aria-hidden="true"
        width="44"
        height="44"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
      >
        <g transform="rotate(-28,24,24)">
          <circle cx="24" cy="24" r="18" />
          <ellipse cx="24" cy="24" rx="8" ry="18" />
          <path d="M6 24h36M9 14q15 5 30 0M9 34q15-5 30 0" />
        </g>
        <path
          d="m37 2 1.7 5.5L44 9l-5.3 1.6L37 16l-1.7-5.4L30 9l5.3-1.5Z"
          fill="currentColor"
          strokeWidth=".8"
        />
      </svg>
      <b>旅迹</b>
      <span>
        TRAVEL
        <br />
        ARCHIVE
      </span>
    </div>
  )
}
export function Stamp({ text = 'TRAVEL ARCHIVE' }: { text?: string }) {
  return (
    <svg className="stamp" viewBox="0 0 180 121" fill="none" aria-hidden="true" stroke="currentColor">
      <defs>
        <path id="arcA" d="M18 60a42 42 0 0 1 84 0" />
        <path id="arcB" d="M9 60a51 51 0 0 0 102 0" />
        <filter id="press">
          <feTurbulence type="fractalNoise" baseFrequency=".48" numOctaves="3" result="n" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="1.6"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
      <g filter="url(#press)" transform="rotate(-12 60 60)">
        <circle cx="60" cy="60" r="55" strokeWidth="2" />
        <circle cx="60" cy="60" r="39" strokeWidth="1.4" />
        <g
          fill="currentColor"
          stroke="none"
          fontSize="10.2"
          fontFamily="Georgia"
          fontWeight="bold"
          textAnchor="middle"
          letterSpacing="2"
        >
          <text>
            <textPath href="#arcA" startOffset="50%">
              {text}
            </textPath>
          </text>
          <text>
            <textPath href="#arcB" startOffset="50%">
              PRIVATE EDITION
            </textPath>
          </text>
          <circle cx="13" cy="61" r="2" />
          <circle cx="107" cy="61" r="2" />
        </g>
        <circle cx="75" cy="45" r="8.5" stroke="none" fill="#cf693e" />
        <g strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
          <path d="M25 70l16-19 6 5 11-18 15 23 7-8 16 18M37 69l21-31-4 15 5-3 2 7 4-4M65 71l15-18-4 15M31 75h57m-48 5h41m-34 5h27M32 44h12m-5-4h8" />
        </g>
      </g>
      <g strokeWidth="1.4" opacity=".7">
        {[0, 1, 2, 3].map((i) => (
          <path key={i} d="M91 46q13-9 29 0t29 0t28 0" transform={`translate(0 ${i * 8})`} />
        ))}
      </g>
    </svg>
  )
}
export const Busy = ({ text = '正在加载' }: { text?: string }) => (
  <div className="busy" role="status">
    <LoaderCircle className="spin" />
    {text}
  </div>
)
export function ErrorLine({ error }: { error: unknown }) {
  return error ? (
    <div role="alert" className="error">
      {errorText(error)}
    </div>
  ) : null
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet">
        <header className="row between">
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Compass size={31} strokeWidth={1.25} />
      {children}
    </div>
  )
}
const prints = [
  ['braies', 'Lago di Braies', '意大利 · 布莱埃斯湖', '46°41′ N   12°05′ E'],
  ['fuji', 'Mount Fuji', '日本 · 富士山', '35°21′ N   138°43′ E'],
  ['vernazza', 'Vernazza', '意大利 · 韦尔纳扎', '44°08′ N   9°41′ E'],
]
export function Login({ policy, signIn }: { policy: Policy; signIn: (u: User) => void }) {
  const [frame, setFrame] = useState(0),
    [register, setRegister] = useState(false),
    [show, setShow] = useState(false),
    [pending, setPending] = useState(''),
    [error, setError] = useState<unknown>()
  const print = prints[frame]
  async function submit(body: object, demo = false) {
    if (pending) return
    setPending(demo ? 'demo' : 'normal')
    setError(null)
    try {
      signIn(await api<User>(register ? '/auth/register' : '/auth/login', 'POST', body))
    } catch (err) {
      setError(err)
      if (err instanceof Failure) {
        const key = Object.keys(err.fields)[0] || (err.status === 409 ? 'email' : 'password')
        document.querySelector<HTMLInputElement>('input[name="' + key + '"]')?.focus()
      }
    } finally {
      setPending('')
    }
  }
  return (
    <main className="login">
      <section className="print" aria-label="旅行风景">
        <img key={print[0]} className="scene" src={'/prints/' + print[0] + '.jpg'} alt={print[2]} />
        <div className="print-top row between">
          <Logo />
          <span className="type coords">{print[3]}</span>
        </div>
        <div className="print-bottom">
          <div className="location">
            <MapPin size={17} />
            {print[2]}
          </div>
          <h2 lang="en">{print[1]}</h2>
          <div className="row between">
            <div className="row count">
              <span className="type">{pad(frame + 1)}</span>
              <div className="steps">
                {prints.map((p, i) => (
                  <button
                    key={p[0]}
                    className={frame === i ? 'active' : ''}
                    onClick={() => setFrame(i)}
                    aria-label={'查看' + p[2]}
                  />
                ))}
              </div>
              <span className="type">03</span>
            </div>
            <div className="row">
              <button className="circle" aria-label="上一张" onClick={() => setFrame((frame + 2) % 3)}>
                <ChevronLeft />
              </button>
              <button className="circle" aria-label="下一张" onClick={() => setFrame((frame + 1) % 3)}>
                <ChevronRight />
              </button>
            </div>
          </div>
        </div>
      </section>
      <section className="passport">
        <div>
          <Stamp />
          <h1>{register ? '创建账号' : '欢迎回来'}</h1>
          <p className="muted">
            {register ? '注册旅迹，开始你的第一份旅行档案。' : '登录旅迹，继续整理你的旅行档案。'}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit(Object.fromEntries(new FormData(e.currentTarget)))
            }}
            onChange={() => setError(null)}
          >
            {register && (
              <label>
                显示名
                <div className="input">
                  <UserRound />
                  <input
                    autoComplete="nickname"
                    name="displayName"
                    placeholder="怎么称呼你"
                    required
                    maxLength={60}
                  />
                </div>
              </label>
            )}
            <label>
              邮箱
              <div className="input">
                <Mail />
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="请输入邮箱地址"
                  required
                  maxLength={190}
                />
              </div>
            </label>
            <label>
              密码
              <div className="input">
                <LockKeyhole />
                <input
                  name="password"
                  type={show ? 'text' : 'password'}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  placeholder={register ? '至少 8 位' : '请输入密码'}
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  className="icon"
                  onClick={() => setShow(!show)}
                  aria-label={show ? '隐藏密码' : '显示密码'}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
            <ErrorLine error={error} />
            <button className="primary" disabled={!!pending}>
              {pending === 'normal' ? '正在提交…' : register ? '注册并进入旅迹' : '登录'}
              <ArrowRight />
            </button>
            {policy.demoEnabled && !register && (
              <button
                className="secondary"
                type="button"
                disabled={!!pending}
                onClick={() => submit({ email: 'demo@travel.archive', password: 'travel123' }, true)}
              >
                <Compass />
                {pending === 'demo' ? '正在打开…' : '体验演示账号'}
              </button>
            )}
          </form>
          <p className="switch">
            {register ? '已有账号？' : '还没有账号？'}
            <button
              className="link"
              disabled={!!pending}
              onClick={() => {
                setError(null)
                setRegister(!register)
                setShow(false)
              }}
            >
              {register ? '返回登录' : '立即注册'}
            </button>
          </p>
        </div>
      </section>
    </main>
  )
}
