// 仅向本机开发服务注册一次演示账号。已有账号的内容由使用者维护。
import { readFile } from 'node:fs/promises'

const base = 'http://127.0.0.1:5173/api/v1'
const cookies = new Map()
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
const plus = (day, offset) => new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10)

async function request(method, path, data) {
  const headers = {}
  if (cookies.size) headers.Cookie = [...cookies].map(([key, value]) => key + '=' + value).join('; ')
  if (method !== 'GET') headers['X-XSRF-TOKEN'] = cookies.get('XSRF-TOKEN')
  const multipart = data instanceof FormData
  if (data && !multipart) headers['Content-Type'] = 'application/json'
  const res = await fetch(base + path, {
    method,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
    body: multipart ? data : JSON.stringify(data),
  })
  for (const line of res.headers.getSetCookie()) {
    const cookie = line.split(';')[0]
    const split = cookie.indexOf('=')
    cookies.set(cookie.slice(0, split), cookie.slice(split + 1))
  }
  const result = res.status === 204 ? null : await res.json()
  if (path === '/auth/register' && res.status === 409 && result.code === 'EMAIL_TAKEN') return null
  if (!res.ok) throw new Error(`${method} ${path} (${res.status}) ${result.message} ${result.traceId ?? ''}`)
  return result
}

const photos = new Map()
async function prepareImages() {
  for (const name of ['braies', 'boat', 'cabin', 'fuji', 'kyoto', 'sakura', 'vernazza', 'highlands']) {
    const dir = ['braies', 'fuji', 'vernazza'].includes(name) ? '../public/prints' : 'sample'
    const file = await readFile(new URL(`${dir}/${name}.jpg`, import.meta.url))
    if (file.length < 3 || file.readUInt16BE() !== 0xffd8) throw new Error('演示图片损坏 ' + name)
    photos.set(name, new Blob([file], { type: 'image/jpeg' }))
  }
}

const place = (name, countryRegion, latitude, longitude) => ({ name, countryRegion, latitude, longitude })

async function journey(status, startDate, length, data, coverFile, caption) {
  const date = (offset) => plus(startDate, offset)
  const endDate = date(length - 1)
  // 先按允许的顺序出发，再回填过去的实际日期。所有步骤均走正式接口。
  const planned = startDate <= today ? plus(today, 1) : startDate
  const { id } = await request('POST', '/trips', {
    ...data,
    startDate: planned,
    endDate: plus(planned, length - 1),
  })
  const send = (method, path, body) => request(method, '/trips/' + id + path, body)
  const transition = (action) => send('POST', '/transitions', { action, confirmed: true })
  if (status !== 'DRAFT') await transition('PLAN')
  if (['ONGOING', 'COMPLETED'].includes(status)) await transition('START')
  if (planned !== startDate) await send('PATCH', '', { startDate, endDate })
  async function photo(file, caption, entry) {
    const form = new FormData()
    form.append('files', photos.get(file), file + '.jpg')
    if (entry) form.append('entryId', String(entry.id))
    const {
      items: [{ id: photoId }],
    } = await send('POST', '/photos', form)
    await send('PATCH', '/photos/' + photoId, { caption })
    return photoId
  }
  const photoId = await photo(coverFile, caption)
  await send('PUT', '/cover', { photoId })
  return {
    photo,
    day: (n, title) => send('PUT', '/days/' + date(n), { title }),
    plan: (n, title, locationName, startTime, endTime, status = 'PLANNED', description = '') =>
      send('POST', '/days/' + date(n) + '/items', {
        title,
        locationName,
        startTime,
        endTime,
        status,
        description,
      }),
    entry: (n, time, title, body, spot, plan) =>
      send('POST', '/entries', {
        entryDate: date(n),
        occurredAt: date(n) + 'T' + time,
        title,
        body,
        locationName: spot.name,
        latitude: spot.latitude,
        longitude: spot.longitude,
        itineraryItemId: plan?.id,
      }),
    cost: (n, category, amount, note, entry, currency = data.budgetCurrency) =>
      send('POST', '/expenses', {
        expenseDate: date(n),
        amount,
        currency,
        category,
        note,
        entryId: entry?.id,
      }),
    async verify() {
      if (status === 'COMPLETED') await transition('COMPLETE')
      const archive = await send('GET', '/archive')
      if (
        archive.trip.status !== status ||
        archive.trip.coverPhotoId !== photoId ||
        archive.trip.startDate !== startDate
      )
        throw new Error(data.title + ' 归档结果与预期不一致')
      console.log(
        `${data.title} · ${status} · ${archive.entries.length} 条记录 · ${archive.photos.length} 张照片`,
      )
    },
  }
}

async function dolomites() {
  const bolzano = place('博尔扎诺', '意大利', 46.498, 11.355)
  const lake = place('布莱埃斯湖', '意大利', 46.6936, 12.0848)
  const cortina = place('科尔蒂纳', '意大利', 46.537, 12.136)
  const trip = await journey(
    'ONGOING',
    plus(today, -3),
    7,
    {
      title: '多洛米蒂山间漫游',
      summary: '从博尔扎诺坐上开往山里的车。想在布莱埃斯湖多住两晚，等一场没有风的清晨。',
      budgetAmount: 1200,
      budgetCurrency: 'EUR',
      destinations: [bolzano, lake, cortina],
    },
    'braies',
    '多洛米蒂群峰下的布莱埃斯湖',
  )
  await trip.day(0, '穿过老城')
  const walk = await trip.plan(
    0,
    '拱廊街散步',
    bolzano.name,
    '15:00',
    '16:30',
    'DONE',
    '到广场的书店买一张山区地图。',
  )
  await trip.entry(
    0,
    '15:42',
    '口袋里多了一张地图',
    '书店老板把地图折成刚好能塞进外套口袋的大小。走到广场又把它摊开，找到明天要去的那片蓝色。',
    bolzano,
    walk,
  )
  await trip.day(1, '住到湖边')
  await trip.plan(1, '搭车进山', bolzano.name, '09:10', '11:45', 'DONE')
  const lakeside = await trip.plan(1, '沿西岸步道看山', '布莱埃斯湖西岸', '14:00', '16:00', 'DONE')
  const hut = await trip.entry(
    1,
    '15:36',
    '船屋亮起来的时候',
    '等了四十分钟，云只散开一小块。对岸的树还在阴影里，木板墙上已经有了一道金色的光。',
    lake,
    lakeside,
  )
  await trip.photo('cabin', '阳光落在船屋的木板上', hut)
  await trip.day(2, '清晨的湖面')
  const boat = await trip.plan(2, '在湖上划船', lake.name, '09:00', '10:00', 'DONE', '带相机和一双干袜子。')
  const row = await trip.entry(
    2,
    '09:24',
    '停桨的那一分钟',
    '刚学着把船划直，就舍不得再动了。船头缓缓转向山谷，水里那条被桨划碎的山脊又连在了一起。',
    lake,
    boat,
  )
  await trip.photo('boat', '木船正对着山谷，两边的松林倒映在湖里', row)
  const snack = await trip.entry(
    2,
    '14:20',
    '多走了一个路口',
    '错过回旅店的岔路，闻到肉桂味。小店里只剩最后一块苹果卷，老板把它分成了两份，配了两把小叉子。',
    place('山谷里的小店', '意大利', 46.709, 12.11),
  )
  await trip.day(3, '上山前的休息日')
  await trip.plan(3, '整理底片，写明信片', '湖边旅店', '16:30', '17:30')
  await trip.plan(4, '到科尔蒂纳看山谷', cortina.name, '10:00', '12:00')
  await trip.plan(5, '山间步道半日行', cortina.name, '09:00', '13:00')
  await trip.plan(6, '从镇上乘车返程', cortina.name, '11:00', '13:30')
  await trip.cost(0, 'TRANSPORT', 48.6, '进山的火车票')
  await trip.cost(0, 'OTHER', 69, '出发前购买的流量包', null, 'CNY')
  await trip.cost(1, 'LODGING', 372, '湖边旅店三晚')
  await trip.cost(1, 'FOOD', 32.8, '山屋晚餐')
  await trip.cost(2, 'ACTIVITY', 38, '租木船一小时', row)
  await trip.cost(2, 'FOOD', 8.5, '苹果卷和一杯咖啡', snack)
  await trip.verify()
}

async function japan() {
  const kyoto = place('京都', '日本', 35.013, 135.732)
  const nara = place('奈良', '日本', 34.685, 135.805)
  const kawaguchi = place('河口湖', '日本', 35.5, 138.76)
  const year = Number(today.slice(0, 4)) - Number(today.slice(5) < '04-10')
  const trip = await journey(
    'COMPLETED',
    year + '-04-02',
    7,
    {
      title: '关西与富士山的春天',
      summary: '在京都的石板路上等灯亮，在奈良等一树花落。最后一班巴士把我们带到富士山脚下。',
      budgetAmount: 125000,
      budgetCurrency: 'JPY',
      destinations: [kyoto, nara, kawaguchi],
    },
    'fuji',
    '从山梨望向富士山',
  )
  await trip.day(0, '东山暮色')
  const dusk = await trip.plan(0, '傍晚走过八坂塔', '京都东山', '17:00', '18:30', 'DONE')
  const street = await trip.entry(
    0,
    '18:14',
    '第一盏灯亮了',
    '石板路上的脚步声越来越稀。等到街角那盏小灯亮起来，落日在五重塔后面只剩一条细线。',
    place('八坂塔', '日本', 34.998, 135.779),
    dusk,
  )
  await trip.photo('kyoto', '暮色里的八坂塔和东山小巷', street)
  await trip.plan(1, '清晨逛锦市场', kyoto.name, '09:00', '10:00', 'DONE')
  await trip.plan(1, '沿鸭川骑车', '鸭川', '15:00', '16:00', 'SKIPPED', '下午下雨，改去喝茶。')
  const tea = await trip.entry(
    1,
    '15:16',
    '躲雨的茶铺',
    '靠窗那桌刚好空出来。雨落在庭院的苔藓上，连第二壶茶喝完都没有停。',
    kyoto,
  )
  const park = await trip.plan(2, '奈良公园散步', nara.name, '09:00', '11:00', 'DONE')
  const flowers = await trip.entry(
    2,
    '09:43',
    '低得碰到肩膀的春天',
    '公园深处有一株枝条垂得很低的樱花。走过去时沾了满肩花瓣，在电车上又从围巾里抖出一片。',
    nara,
    park,
  )
  await trip.photo('sakura', '蓝天下的一枝粉色樱花', flowers)
  await trip.plan(4, '乘车前往河口湖', kawaguchi.name, '08:00', '14:30', 'DONE')
  const lake = await trip.plan(5, '湖畔看晨光', kawaguchi.name, '06:00', '07:30', 'DONE')
  await trip.entry(
    5,
    '06:17',
    '和山打个照面',
    '昨天到站时云压得太低，今天拉开窗帘，白色的山顶就在那里。带着便利店的热咖啡，一路走到湖边。',
    kawaguchi,
    lake,
  )
  await trip.cost(0, 'LODGING', 42000, '京都町屋四晚')
  await trip.cost(1, 'FOOD', 1860, '抹茶与和菓子', tea)
  await trip.cost(2, 'TRANSPORT', 1520, '奈良往返电车票')
  await trip.cost(2, 'SHOPPING', 2800, '樱花明信片和手帕', flowers)
  await trip.cost(4, 'TRANSPORT', 13700, '新干线与巴士')
  await trip.cost(4, 'LODGING', 23400, '湖畔旅馆两晚')
  await trip.verify()
}

async function plannedTrips() {
  const coast = await journey(
    'PLANNED',
    plus(today, 45),
    4,
    {
      title: '五渔村的海岸小径',
      summary: '每晚住在海边。白天顺着铁路慢慢走，把最后一个傍晚留给韦尔纳扎的港口。',
      budgetAmount: 680,
      budgetCurrency: 'EUR',
      destinations: [
        place('里奥马焦雷', '意大利', 44.099, 9.738),
        place('马纳罗拉', '意大利', 44.107, 9.727),
        place('韦尔纳扎', '意大利', 44.135, 9.683),
      ],
    },
    'vernazza',
    '韦尔纳扎的彩色房子与港湾',
  )
  await coast.plan(0, '在海边住下', '里奥马焦雷', '15:00', '16:00')
  await coast.plan(1, '寻找海边的观景台', '马纳罗拉', '09:00', '11:00')
  await coast.plan(2, '去港口等日落', '韦尔纳扎', '16:00', '18:00')
  await coast.verify()
  const scotland = await journey(
    'DRAFT',
    plus(today, 120),
    8,
    {
      title: '苏格兰高地自驾',
      summary: '想沿着峡谷开到天空岛。下雨就找一家有壁炉的旅店，等云散了再出发。',
      budgetCurrency: 'CNY',
      destinations: [place('格伦科峡谷', '英国', 56.6444, -5.0167), place('波特里', '英国', 57.413, -6.194)],
    },
    'highlands',
    '苏格兰高地的山谷',
  )
  await scotland.verify()
}

async function seed() {
  await request('GET', '/auth/csrf')
  await prepareImages()
  const account = await request('POST', '/auth/register', {
    email: 'demo@travel.archive',
    password: 'travel123',
    displayName: '林屿',
  })
  if (!account) {
    if (!process.argv.includes('--resume-empty')) {
      console.log('演示账号已存在，保留全部现有数据。')
      return
    }
    await request('POST', '/auth/login', { email: 'demo@travel.archive', password: 'travel123' })
    const existing = await request('GET', '/trips?page=1&size=1')
    if (existing.total !== 0) {
      await request('POST','/auth/logout')
      console.log('已有旅行，跳过补建，保留全部现有数据。')
      return
    }
  }
  try {
    await dolomites()
    await japan()
    await plannedTrips()
  } finally {
    await request('POST', '/auth/logout')
  }
}

await seed()
