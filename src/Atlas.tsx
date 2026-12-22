/// <reference types="vite/client" />
import { useLayoutEffect, useRef } from 'react'
import { geoCentroid, geoDistance, geoGraticule, geoInterpolate, geoPath, geoProjection } from 'd3-geo'
import { feature, mesh } from 'topojson-client'
import type { Topology, Objects } from 'topojson-specification'
import overview from 'world-atlas/countries-110m.json'
import detailUrl from 'world-atlas/countries-50m.json?url'

type Point = [number, number]
type Routes = Map<number, Point[]>
type Camera = { center: Point; scale: number; flat: number }
type Props = {
  places: { id: number; latitude: number; longitude: number }[]
  selected: number | null
  onSelect?: (id: number) => void
  zoom?: number
}

const home: Point = [88, 39]
const grid = geoGraticule().step([15, 15])()
const fineGrid = geoGraticule().step([3, 3])()
const limit = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
function ease(value: number) {
  const t = limit(value, 0, 1)
  return t * t * (3 - 2 * t)
}

// 海岸线只画一次。国界取相邻国家的共享边，避免重复描边。
function geography(world: Topology<Objects>) {
  return {
    land: feature(world, world.objects.land),
    borders: mesh(world, world.objects.countries, (a, b) => a !== b),
  }
}

const coarse = geography(overview as unknown as Topology<Objects>)
let detail: Promise<typeof coarse> | undefined
function loadDetail() {
  // 两个精度均由 Vite 随应用发布。高精度资源暂不可用时仍可使用简图。
  return (detail ??= fetch(detailUrl)
    .then((r) => r.json())
    .then(geography)
    .catch(() => coarse))
}

function group(places: Props['places']) {
  const routes: Routes = new Map()
  for (const { id, latitude, longitude } of places) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue
    if (!routes.has(id)) routes.set(id, [])
    routes.get(id)!.push([longitude, latitude])
  }
  return routes
}

// 正射投影逐渐展开为等距圆柱投影。以目的地为中央经线，跨日期变更线的行程也能聚拢。
function projection({ center, scale, flat }: Camera, w: number, h: number) {
  return geoProjection((lon, lat) => [
    (1 - flat) * Math.cos(lat) * Math.sin(lon) + flat * lon,
    (1 - flat) * Math.sin(lat) + flat * lat,
  ])
    .rotate([-center[0], -center[1]])
    .translate([w / 2, h / 2])
    .clipAngle(flat === 1 ? null : 90 + 89.99 * flat)
    .clipExtent([
      [0, 0],
      [w, h],
    ])
    .scale(scale)
    .precision(0.45)
}

function region(points: Point[], w: number, h: number): Camera {
  if (!points.length) return { center: [110, 0], scale: Math.min(w / 2, h) / Math.PI, flat: 1 }
  const midpoint = geoCentroid({ type: 'MultiPoint', coordinates: points })
  const center: Point = midpoint.every(Number.isFinite) ? midpoint : points[0]
  const local = projection({ center, scale: 1, flat: 1 }, 0, 0)
  // 邻近村镇需要更小的视野，避免所有停靠点重叠。
  const spread = points.reduce((max, point) => Math.max(max, geoDistance(center, point)), 0)
  const span = spread < 1e-6 ? 0.18 : limit(spread * 5, 0.0035, 0.04)
  let scale = Math.min(w, h) / span
  for (const point of points) {
    const [x, y] = local(point)!
    scale = Math.min(scale, (w * 0.37) / Math.abs(x), (h * 0.34) / Math.abs(y))
  }
  return { center, scale, flat: 1 }
}

function renderAtlas(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let w = 0,
    h = 0,
    frame = 0
  let props: Props = { places: [], selected: null }
  let routes: Routes = new Map()
  let markers: { x: number; y: number; id: number }[] = []
  let camera: Camera = { center: home, scale: 1, flat: 0 }
  let globeCenter = home
  let fine = coarse
  let disposed = false
  let animating = false
  let drag: { id: number; x: number; y: number; center: Point; moved: boolean } | null = null

  function draw(moving = false) {
    if (!w || !h) return
    const { flat, scale, center } = camera
    const project = projection(camera, w, h)
    const path = geoPath(project, ctx)
    const { land, borders } = moving ? coarse : fine
    const x = w / 2,
      y = h / 2
    ctx.clearRect(0, 0, w, h)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'

    ctx.save()
    if (flat < 1) {
      ctx.beginPath()
      path({ type: 'Sphere' })
      ctx.clip()
    }
    ctx.fillStyle = '#f5f5ef'
    ctx.fillRect(0, 0, w, h)
    ctx.beginPath()
    path(land)
    ctx.fillStyle = '#c4d4c4'
    ctx.fill()
    ctx.lineWidth = 0.8
    ctx.strokeStyle = '#819f90'
    ctx.stroke()
    ctx.beginPath()
    path(borders)
    ctx.strokeStyle = '#8ca895'
    ctx.lineWidth = 0.72
    ctx.stroke()
    if (flat > 0) {
      ctx.beginPath()
      path(scale > Math.min(w, h) * 1.8 ? fineGrid : grid)
      ctx.lineWidth = 0.55
      ctx.strokeStyle = 'rgba(54, 90, 74, ' + flat * 0.24 + ')'
      ctx.stroke()
    }
    if (flat < 1) {
      const shade = ctx.createRadialGradient(x - scale * 0.35, y - scale * 0.4, 0, x, y, scale)
      shade.addColorStop(0, 'rgba(255,255,245,.33)')
      shade.addColorStop(0.65, 'rgba(247,248,239,.03)')
      shade.addColorStop(0.92, 'rgba(29,72,54,.08)')
      shade.addColorStop(1, 'rgba(29,72,54,.17)')
      ctx.globalAlpha = 1 - flat
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, w, h)
    }
    ctx.restore()
    if (flat === 0) {
      ctx.beginPath()
      ctx.arc(x, y, scale, 0, Math.PI * 2)
      ctx.lineWidth = 0.9
      ctx.strokeStyle = '#90a99a'
      ctx.stroke()
    }

    const visible =
      props.selected === null ? routes : new Map([[props.selected, routes.get(props.selected) ?? []]])
    markers = []
    ctx.save()
    ctx.strokeStyle = '#29624f'
    ctx.lineWidth = 1.6
    ctx.setLineDash([4, 5])
    for (const [id, points] of visible) {
      if (points.length > 1) {
        ctx.beginPath()
        path({ type: 'LineString', coordinates: points })
        ctx.stroke()
      }
      for (const point of points) {
        if (geoDistance(center, point) > (Math.PI * (1 + flat)) / 2) continue
        const [x, y] = project(point)!
        if (x < 0 || x > w || y < 0 || y > h) continue
        if (markers.some((m) => Math.hypot(m.x - x, m.y - y) < (flat ? 4 : m.id === id ? 20 : 11))) continue
        markers.push({ x, y, id })
      }
    }
    ctx.restore()
    markers.forEach(({ x, y }, i) => {
      const color = i === 0 ? '#dc693a' : '#154c3c'
      const nearby = flat && markers.some((m, j) => i !== j && Math.hypot(m.x - x, m.y - y) < 17)
      const radius = nearby ? 4 : i === 0 ? 7 : 5.5
      ctx.beginPath()
      ctx.arc(x, y, radius + (nearby ? 2 : 6), 0, 2 * Math.PI)
      ctx.fillStyle = color + '28'
      ctx.fill()
      ctx.lineWidth = 0.8
      ctx.strokeStyle = color + '80'
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#fffcf3'
      ctx.stroke()
    })
  }

  function destination() {
    const { selected, zoom = 1 } = props
    const target =
      selected === null
        ? { center: globeCenter, flat: 0, scale: Math.max(1, Math.min(w, h) / 2 - 2) }
        : region(routes.get(selected) ?? [], w, h)
    target.scale *= limit(zoom, 0.5, 5)
    return target
  }

  function focus(duration: number) {
    cancelAnimationFrame(frame)
    animating = false
    if (!w || !h) return
    const target = destination()
    if (motion.matches || duration === 0) {
      camera = target
      draw()
      return
    }
    animating = true
    const start = camera
    const time = performance.now()
    const travel = geoInterpolate(start.center, target.center)
    function step(now: number) {
      const t = (now - time) / duration
      if (t >= 1) {
        animating = false
        camera = destination()
        draw()
        return
      }
      camera = {
        center: travel(ease(t / 0.65)),
        scale: start.scale * Math.pow(destination().scale / start.scale, ease(t)),
        flat: start.flat + (target.flat - start.flat) * ease((t - 0.25) / 0.75),
      }
      draw(true)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }

  function hit(e: PointerEvent) {
    const box = canvas.getBoundingClientRect()
    const x = e.clientX - box.left,
      y = e.clientY - box.top
    let target,
      distance = 18
    for (const marker of markers) {
      const delta = Math.hypot(marker.x - x, marker.y - y)
      if (delta < distance) {
        target = marker
        distance = delta
      }
    }
    return target
  }
  function startDrag(e: PointerEvent) {
    if (props.selected !== null || e.button !== 0 || !e.isPrimary) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, center: camera.center, moved: false }
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
  }
  function rotate(center: Point, dx: number, dy: number) {
    globeCenter = [((center[0] + dx + 540) % 360) - 180, limit(center[1] + dy, -88, 88)]
    animating = false
    camera = { ...camera, center: globeCenter, flat: 0 }
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => draw(true))
  }
  function move(e: PointerEvent) {
    if (props.selected !== null) return
    if (!drag) {
      canvas.style.cursor = props.onSelect && hit(e) ? 'pointer' : 'grab'
      return
    }
    if (drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (Math.hypot(dx, dy) < 4 && !drag.moved) return
    drag.moved = true
    const factor = 180 / (Math.PI * camera.scale)
    rotate(drag.center, -dx * factor, dy * factor)
  }
  function stopDrag(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return
    if (drag.moved) focus(0)
    else if (e.type === 'pointerup') {
      const marker = hit(e)
      if (marker) props.onSelect?.(marker.id)
    }
    drag = null
    canvas.style.cursor = 'grab'
  }
  function key(e: KeyboardEvent) {
    if (props.selected !== null) return
    const offsets: Record<string, Point> = {
      ArrowLeft: [-12, 0],
      ArrowRight: [12, 0],
      ArrowUp: [0, 12],
      ArrowDown: [0, -12],
    }
    if (e.key === 'Home') globeCenter = home
    else if (Object.hasOwn(offsets, e.key)) {
      const [dx, dy] = offsets[e.key]
      globeCenter = [globeCenter[0] + dx, limit(globeCenter[1] + dy, -88, 88)]
    } else return
    e.preventDefault()
    focus(170)
  }

  const resize = new ResizeObserver(([entry]) => {
    w = entry.contentRect.width
    h = entry.contentRect.height
    const ratio = Math.min(2, window.devicePixelRatio)
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    // 俯冲时父容器也在展开，保留动画的起点与进度，只校正绘图区域。
    if (animating) draw(true)
    else focus(0)
  })
  resize.observe(canvas)
  const events = new AbortController()
  const options = { signal: events.signal }
  canvas.addEventListener('pointerdown', startDrag, options)
  canvas.addEventListener('pointermove', move, options)
  canvas.addEventListener('pointerup', stopDrag, options)
  canvas.addEventListener('pointercancel', stopDrag, options)
  canvas.addEventListener('keydown', key, options)
  loadDetail().then((data) => {
    fine = data
    if (!disposed && !drag && !animating) draw()
  })
  return {
    update(next: Props) {
      const selectionChanged = next.selected !== props.selected
      const zoomChanged = next.zoom !== props.zoom
      const coordinatesChanged =
        next.places.length !== props.places.length ||
        next.places.some(({ id, latitude, longitude }, i) => {
          const prev = props.places[i]
          return id !== prev.id || latitude !== prev.latitude || longitude !== prev.longitude
        })
      props = next
      if (coordinatesChanged) routes = group(next.places)
      if (selectionChanged || zoomChanged || coordinatesChanged) {
        drag = null
        focus(selectionChanged ? 940 : zoomChanged ? 240 : 0)
      }
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      resize.disconnect()
      events.abort()
    },
  }
}

export default function Atlas(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<ReturnType<typeof renderAtlas> | null>(null)
  useLayoutEffect(() => {
    const current = renderAtlas(canvas.current!)
    renderer.current = current
    return current.dispose
  }, [])
  useLayoutEffect(() => {
    renderer.current?.update(props)
  })
  const globe = props.selected === null
  return (
    <canvas
      ref={canvas}
      role="img"
      tabIndex={globe ? 0 : -1}
      aria-label={globe ? '旅行地球，可拖动或使用方向键旋转，按 Home 复位' : '旅行目的地分布图'}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        touchAction: globe ? 'none' : 'auto',
        cursor: globe ? 'grab' : 'default',
      }}
    />
  )
}
