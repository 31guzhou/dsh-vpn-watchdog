/**
 * 看门狗面板的图表数据源：把 logs\watchdog_*.log 里的状态行解析成时间序列，
 * 再叠加一份自己记录的余额历史。纯本地读文件，不联网、不产生 token。
 *
 * 注意：文件名里的日期只是这个实例"开始写日志"的日期；看门狗跨天不停，
 * 同一个文件里会出现第二天的行。所以日期要按"今日计数回落"来推断，
 * 不能直接拿文件名当行日期。
 */
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { historyDir, resolveApp } from './paths.js'

const APP = resolveApp()
const LOGS = APP.logs
const QUOTA_FILE = join(historyDir(), 'quota-history.json')

const DAYS = 14
const SERIES_LIMIT = 720 // 每 10 秒一条，约 2 小时

/** 一行状态日志:
 * [04:25:09] 探测 Clash=161ms/Sakura=-- | 吞吐 Clash=608/Sakura=--KB/s | ... | 今日 C 54.6MB / S 0B
 */
const LINE = /^\[(\d{2}):(\d{2}):(\d{2})\]\s*探测\s+Clash=(\d+)ms\/Sakura=(\S+)\s*\|\s*吞吐\s+Clash=(\d+)\/Sakura=(\S+)KB\/s\b.*?今日\s+C\s+([\d.]+)(MB|GB)/

/** 状态行里的实时信息：节点、连接数、首选侧、出口、连通率。 */
function readLive(line) {
  const pick = (pattern) => {
    const match = pattern.exec(line)
    return match === null ? null : match[1].trim()
  }
  return {
    node: pick(/节点\s+(.+?)\s*\|\s*连接/),
    connections: pick(/连接\s+(\d+)/),
    preferred: pick(/首选\s+(.+?)\s*\|\s*出口/),
    exit: pick(/出口\s+(.+?)\s*\|\s*连通/),
    connectivity: pick(/连通\s+(C=\d+\/\d+\s+S=\d+\/\d+)/),
    proxy: pick(/用\s+(.+?)\s+★/),
  }
}

const cache = new Map()

function toBytes(value, unit) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(n * (unit === 'GB' ? 1024 ** 3 : 1024 ** 2))
}

function fileDate(name) {
  return `${name.slice(9, 13)}-${name.slice(13, 15)}-${name.slice(15, 17)}`
}

function nextDay(date, offset) {
  const [year, month, day] = date.split('-').map(Number)
  const value = new Date(year, month - 1, day + offset)
  const pad = (n) => String(n).padStart(2, '0')
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

async function parseFile(name) {
  const full = join(LOGS, name)
  const info = await stat(full)
  const hit = cache.get(name)
  if (hit !== undefined && hit.mtimeMs === info.mtimeMs) return hit.parsed

  const text = await readFile(full, 'utf8')
  const startDate = fileDate(name)
  const series = []
  const hourly = new Map()
  const dailyLast = new Map()
  let currentDate = startDate
  let offset = 0
  let previous = null
  let live = null

  for (const raw of text.split(/\r?\n/)) {
    const match = LINE.exec(raw.trim())
    if (match === null) continue
    const [, hh, mm, ss, latency, , kbps, , amount, unit] = match
    const cumulative = toBytes(amount, unit)

    // 今日计数回落 → 跨到第二天（新的一天从 0 起算）
    if (previous !== null && cumulative < previous) {
      offset += 1
      currentDate = nextDay(startDate, offset)
      previous = null
    }

    const [year, month, day] = currentDate.split('-').map(Number)
    const at = new Date(year, month - 1, day, Number(hh), Number(mm), Number(ss)).getTime()
    const speed = Number(kbps)
    series.push({ t: at, lat: Number(latency), kbps: Number.isFinite(speed) ? speed : null })
    live = { ...readLive(raw.trim()), at, lat: Number(latency), kbps: Number.isFinite(speed) ? speed : null }

    const delta = previous === null ? cumulative : cumulative - previous
    previous = cumulative
    const key = `${currentDate} ${hh}`
    hourly.set(key, (hourly.get(key) ?? 0) + delta)
    dailyLast.set(currentDate, cumulative)
  }

  const daily = [...dailyLast].map(([date, bytes]) => ({ date, bytes }))
  const parsed = { date: startDate, series, hourly, daily, live }
  cache.set(name, { mtimeMs: info.mtimeMs, parsed })
  return parsed
}

async function readQuota() {
  try {
    const raw = await readFile(QUOTA_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.slice(-240) : []
  } catch {
    return []
  }
}

/** 从「查流量」的输出里捞出「剩余 71.40 GiB」，追加一条余额历史。 */
export async function recordQuotaFromLines(lines) {
  const joined = Array.isArray(lines) ? lines.join('\n') : String(lines ?? '')
  const match = /剩余\s+([\d.]+)\s*(GiB|GB|TiB|TB)/.exec(joined)
  if (match === null) return null
  const value = Number(match[1])
  if (!Number.isFinite(value)) return null
  const bytes = Math.round(value * (match[2].startsWith('T') ? 1024 ** 4 : 1024 ** 3))
  try {
    await mkdir(dirname(QUOTA_FILE), { recursive: true })
    const history = await readQuota()
    const lastEntry = history[history.length - 1]
    if (lastEntry === undefined || Date.now() - lastEntry.t > 60_000) {
      history.push({ t: Date.now(), bytes })
      await writeFile(QUOTA_FILE, JSON.stringify(history.slice(-2000)), 'utf8')
    }
  } catch {
    return null
  }
  return { t: Date.now(), bytes }
}

export async function computeMetrics() {
  let names = []
  if (LOGS !== null) {
    try {
      names = (await readdir(LOGS)).filter((name) => /^watchdog_\d{8}\.log$/.test(name)).sort().slice(-DAYS)
    } catch {
      names = []
    }
  }

  const files = []
  for (const name of names) {
    try {
      files.push(await parseFile(name))
    } catch {
      // 正在写的日志偶尔读失败，跳过
    }
  }

  const today = files[files.length - 1]
  const series = (today?.series ?? []).slice(-SERIES_LIMIT)

  const dailyMap = new Map()
  const bestFile = new Map()
  for (const file of files) {
    for (const item of file.daily) {
      const current = dailyMap.get(item.date) ?? 0
      if (item.bytes > current) {
        dailyMap.set(item.date, item.bytes)
        bestFile.set(item.date, file)
      } else if (!bestFile.has(item.date)) {
        dailyMap.set(item.date, current)
        bestFile.set(item.date, file)
      }
    }
  }

  // 同一个日期可能被两个实例的文件覆盖（跨天重启），小时桶只取最完整的那个文件
  const hourlyMap = new Map()
  for (const [date, file] of bestFile) {
    for (const [key, bytes] of file.hourly) {
      if (!key.startsWith(date)) continue
      hourlyMap.set(key, Math.max(0, bytes))
    }
  }

  const daily = [...dailyMap].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, bytes]) => ({ date, bytes }))
  const hourly = [...hourlyMap].map(([key, bytes]) => ({ key, bytes }))

  return { series, daily, hourly, quota: await readQuota(), live: today?.live ?? null }
}