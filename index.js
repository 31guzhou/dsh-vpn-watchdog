/**
 * 代理看门狗控制台 — host 半边。
 *
 * 只做三件事：给面板提供 HTTP 路由、执行看门狗脚本、维护一份输出尾巴。
 * Windows 走 PowerShell（start-silent.ps1 + stop/traffic/restore 脚本），
 * macOS 走 mac/watchdog.py 的子命令（--stop / --traffic / --repair-network）。
 * 刻意不注册任何 agent 工具、不往 system prompt 写文字，故每请求 0 token。
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { connect } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeMetrics, recordQuotaFromLines } from './metrics.js'
import { readSettings, resolveApp } from './paths.js'

export const name = 'vpn-watchdog'
export const inject = ['webServer']

const API = '/api/vpn-watchdog'
const HERE = dirname(fileURLToPath(import.meta.url))
const TAIL_LINES = 50
const MAX_LINES = 4000
const IS_WIN = process.platform === 'win32'
const IS_MAC = process.platform === 'darwin'

let APP = resolveApp()
const SETTINGS = readSettings(APP)
const RELAY_PORT = SETTINGS.relay_port

/**
 * 仓库根可能在面板启动之后才就位（用户后来才写 root.txt / 设 VPN_WATCHDOG_ROOT）。
 * 只要还没找到，就每次重新探测一遍：补完配置刷新面板即可恢复，不用重启 DSH。
 */
function app() {
  if (APP.root === null) APP = resolveApp()
  return APP
}

/** git：优先环境变量，其次 Windows 默认安装路径，最后交给 PATH。 */
function gitExe() {
  const explicit = process.env.VPN_WATCHDOG_GIT
  if (explicit !== undefined && explicit !== '') return explicit
  const win = 'C:\\Program Files\\Git\\cmd\\git.exe'
  return IS_WIN && existsSync(win) ? win : 'git'
}
const GIT = gitExe()

/** macOS 的 python3 一般就在 PATH 里；DSH 从 launchd 起来时 PATH 可能很窄，允许覆盖。 */
const PYTHON = process.env.VPN_WATCHDOG_PYTHON || 'python3'

/** 输出环形缓冲；面板只读最后 30 行。 */
const lines = []
/** 当前正在跑的动作（同一时刻只允许一个）。 */
let busy = null
/** 上一次动作的结果摘要。 */
let last = { action: '', ok: null, exit: null, at: null, durationMs: null }

function pushText(text) {
  for (const line of String(text).split(/\r?\n/)) {
    if (line === '' && lines.length > 0 && lines[lines.length - 1] === '') continue
    lines.push(line)
  }
  if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 取最后 count 行，空行不计数但保留。
 * 从尾部往前数第 count 个非空行，把它到末尾整段返回（中间和末尾的空行都留着）。
 */
function tailKeepingBlanks(all, count) {
  let seen = 0
  let start = 0
  for (let index = all.length - 1; index >= 0; index -= 1) {
    if (all[index].trim() !== '') {
      seen += 1
      if (seen === count) {
        start = index
        break
      }
    }
  }
  return all.slice(start)
}

function tail(count = TAIL_LINES) {
  return tailKeepingBlanks(lines, count)
}

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(value))
}

async function readBody(request) {
  const chunks = []
  let bytes = 0
  for await (const chunk of request) {
    bytes += chunk.length
    if (bytes > 64 * 1024) return null
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return parsed !== null && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/** 只接受本机同源请求（和 wechat-archive 同一套判据）。 */
function isTrusted(request) {
  const remote = request.socket?.remoteAddress ?? ''
  if (!(remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1')) return false
  const host = request.headers.host
  if (typeof host !== 'string' || host === '') return false
  const hostname = host.replace(/:\d+$/, '')
  if (!(hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]')) return false
  const site = request.headers['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false
  const origin = request.headers.origin
  if (origin === undefined) return true
  try {
    const url = new URL(origin)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.host === host
  } catch {
    return false
  }
}

function requireApp() {
  if (app().root === null) {
    throw new Error('找不到看门狗仓库：设 VPN_WATCHDOG_ROOT 指向 clone 目录（Windows 需含 watchdog.ps1，macOS 需含 mac/watchdog.py）')
  }
  return app().root
}

/** 中转口是否在监听 —— 看门狗“活着”的权威判据。 */
function relayListening(port = RELAY_PORT) {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port })
    const done = (value) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(value)
    }
    socket.setTimeout(500)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

/** state/guard.pid 里的守护进程是否还活着（两个平台都是这个文件）。 */
async function guardState() {
  try {
    if (app().state === null) return { pid: null, alive: false }
    const raw = await readFile(join(app().state, 'guard.pid'), 'utf8')
    const pid = Number(raw.trim())
    if (!Number.isInteger(pid) || pid <= 0) return { pid: null, alive: false }
    process.kill(pid, 0)
    return { pid, alive: true }
  } catch {
    return { pid: null, alive: false }
  }
}

/** 进程是否还活着：EPERM 说明它在（只是不归我们管）。 */
function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

/** 超时收尾：Windows 用 taskkill 连子孙一起收，macOS 先 TERM 再 KILL。 */
function killTree(child) {
  try {
    if (IS_WIN) {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
      return
    }
    child.kill('SIGTERM')
    setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // 已经退出
      }
    }, 3000).unref?.()
  } catch {
    // 进程可能已经没了
  }
}

/**
 * 跑一条命令并把它接到输出缓冲上。
 * @param {string} command 可执行文件
 * @param {string[]} args 参数
 * @param {{timeoutMs?: number, env?: Record<string,string>, action: string}} options
 */
function runCommand(command, args, options) {
  return new Promise((resolve) => {
    const startedAt = Date.now()
    const child = spawn(command, args, {
      cwd: app().root ?? HERE,
      windowsHide: true,
      env: { ...process.env, ...(options.env ?? {}) },
    })
    busy = { action: options.action, startedAt }
    pushText(`> ${options.action} ${new Date().toLocaleTimeString('zh-CN')}`)

    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      killTree(child)
    }, options.timeoutMs ?? 120_000)

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => pushText(chunk))
    child.stderr.on('data', (chunk) => pushText(chunk))

    child.on('error', (error) => {
      clearTimeout(timer)
      pushText(`[launch failed] ${error.message}`)
      last = { action: options.action, ok: false, exit: null, at: Date.now(), durationMs: Date.now() - startedAt }
      busy = null
      resolve({ ok: false, exit: null, timedOut })
    })

    child.on('close', (code) => {
      clearTimeout(timer)
      const exit = code ?? null
      const ok = !timedOut && exit === 0
      pushText(`[exit ${exit}${timedOut ? ', timed out' : ''}]`)
      last = { action: options.action, ok, exit, at: Date.now(), durationMs: Date.now() - startedAt }
      busy = null
      resolve({ ok, exit, timedOut })
    })
  })
}

/** Windows：用 cmd 包一层，先 chcp 65001，PS 5.1 的重定向输出才会是 UTF-8。 */
function runPowerShell(script, args, options) {
  // cmd /s /c 会吃掉一层引号：路径无空格时不要加引号，否则 PowerShell 收到的
  // -File 参数里带着字面引号，直接报 "Illegal characters in path"。
  const quote = (item) => (/\s/.test(item) ? `"${item}"` : item)
  const line = `chcp 65001>nul & powershell.exe -NoProfile -ExecutionPolicy Bypass -File ${quote(script)} ${args.map(quote).join(' ')}`
  return runCommand('cmd.exe', ['/d', '/s', '/c', line], options)
}

/** macOS：直接跑 python3，子命令即看门狗的 CLI（在 mac/ 目录里，脚本自己认路）。 */
function runPython(args, options) {
  return runCommand(PYTHON, [join(requireApp(), 'watchdog.py'), ...args], options)
}

/**
 * Windows 启动：插件自带的 start-silent.ps1（CREATE_NO_WINDOW，不弹控制台）。
 * macOS 启动：detached 拉起来后自己退到后台 —— 没有作业对象，unref 之后就与面板解绑。
 */
async function startMac() {
  const root = requireApp()
  const startedAt = Date.now()
  const action = '启动看门狗(后台)'
  busy = { action, startedAt }
  pushText(`> start ${new Date().toLocaleTimeString('zh-CN')}`)

  const finish = (ok, exit) => {
    last = { action, ok, exit, at: Date.now(), durationMs: Date.now() - startedAt }
    busy = null
    return { ok, exit }
  }

  if (await relayListening()) {
    pushText(`[info] 127.0.0.1:${RELAY_PORT} 已在监听，看门狗多半在运行，没有重复启动`)
    return finish(true, 0)
  }

  const child = spawn(PYTHON, [join(root, 'watchdog.py')], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
  })
  const pid = child.pid ?? 0
  child.unref()
  pushText(`已后台拉起 watchdog.py (PID ${pid})，等待 127.0.0.1:${RELAY_PORT} 就绪…`)

  const deadline = Date.now() + 180_000
  while (Date.now() < deadline) {
    await sleep(700)
    if (await relayListening()) {
      pushText(`看门狗已就绪: 127.0.0.1:${RELAY_PORT} 正在监听 (后台进程 PID ${pid})`)
      return finish(true, 0)
    }
    if (!processAlive(pid)) {
      pushText('看门狗进程已退出，下面是它自己的日志尾部：')
      const log = await watchdogLogTail(30)
      pushText(log.lines.length > 0 ? log.lines.join('\n') : '(没有日志)')
      return finish(false, 1)
    }
  }

  pushText('启动超时: 下面是看门狗日志尾部：')
  const log = await watchdogLogTail(30)
  pushText(log.lines.length > 0 ? log.lines.join('\n') : '(没有日志)')
  return finish(false, null)
}

const UNSUPPORTED = `不支持的平台 ${process.platform}：这个插件只做 Windows 与 macOS`

async function startWatchdog() {
  requireApp()
  if (IS_WIN) {
    return runPowerShell(join(HERE, 'start-silent.ps1'), ['-Root', app().repo ?? '', '-RelayPort', String(RELAY_PORT)], {
      action: '启动看门狗(静默)',
      timeoutMs: 240_000,
    })
  }
  if (IS_MAC) return startMac()
  throw new Error(UNSUPPORTED)
}

/** 带代理运行：把用户输入的命令丢给 shell，附上看门狗的中转环境变量。 */
function runWithProxy(command, options) {
  const env = {
    HTTP_PROXY: `http://127.0.0.1:${RELAY_PORT}`,
    HTTPS_PROXY: `http://127.0.0.1:${RELAY_PORT}`,
    ALL_PROXY: `http://127.0.0.1:${RELAY_PORT}`,
    NO_PROXY: '127.0.0.1,localhost,::1',
  }
  if (IS_WIN) return runCommand('cmd.exe', ['/d', '/s', '/c', `chcp 65001>nul & ${command}`], { ...options, env })
  return runCommand('/bin/sh', ['-lc', command], { ...options, env })
}

function git(args, env) {
  return new Promise((resolve) => {
    const child = spawn(GIT, args, {
      cwd: app().repo ?? HERE,
      windowsHide: true,
      env: { ...process.env, ...(env ?? {}) },
    })
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { out += chunk })
    child.on('error', (error) => resolve({ code: -1, out: error.message }))
    child.on('close', (code) => {
      if (out.trim() !== '') pushText(out.trim())
      resolve({ code: code ?? -1, out })
    })
  })
}

/** 提交推送：add → commit（有变更才提交）→ push（中转优先，失败回退直连）。 */
async function commitAndPush(message) {
  const startedAt = Date.now()
  busy = { action: 'push', startedAt }
  const relay = await relayListening()
  pushText(`> push ${new Date().toLocaleTimeString('zh-CN')} (relay ${relay ? 'up' : 'down'})`)

  const fail = (why) => {
    pushText(`[failed] ${why}`)
    last = { action: 'push', ok: false, exit: 1, at: Date.now(), durationMs: Date.now() - startedAt }
    busy = null
    return { ok: false, error: why }
  }

  requireApp()
  const add = await git(['add', '-A'])
  if (add.code !== 0) return fail('git add 失败')

  const staged = await git(['diff', '--cached', '--quiet'])
  if (staged.code === 0) {
    pushText('[info] 工作区干净，跳过提交')
  } else {
    const text = String(message ?? '').trim() || `update: ${new Date().toLocaleString('zh-CN')}`
    const commit = await git(['-c', 'i18n.commitEncoding=UTF-8', 'commit', '-m', text])
    if (commit.code !== 0) return fail('git commit 失败')
  }

  const direct = ['-c', 'http.https://github.com/.proxy=', '-c', 'http.https://api.github.com/.proxy=', 'push']
  const viaRelay = ['-c', `http.proxy=http://127.0.0.1:${RELAY_PORT}`, '-c', `https.proxy=http://127.0.0.1:${RELAY_PORT}`, 'push']
  const first = relay ? await git(['push']) : await git(direct)
  let pushed = first.code === 0
  if (!pushed) {
    pushText('[warn] push 失败，换一条路重试')
    pushed = (await git(relay ? direct : viaRelay)).code === 0
  }
  if (!pushed) return fail('git push 失败')

  pushText('[ok] 已推送')
  await git(['log', '--oneline', '-3'])
  await git(['status', '-sb'])
  last = { action: 'push', ok: true, exit: 0, at: Date.now(), durationMs: Date.now() - startedAt }
  busy = null
  return { ok: true }
}

/** 看门狗自己的日志（logs/watchdog_YYYYMMDD.log）尾部若干行。 */
async function watchdogLogTail(count = 50) {
  try {
    if (app().logs === null) return { lines: [], file: '', at: null }
    const dir = app().logs
    const names = (await readdir(dir)).filter((name) => /^watchdog_\d{8}\.log$/.test(name)).sort()
    if (names.length === 0) return { lines: [], file: '', at: null }
    const file = join(dir, names[names.length - 1])
    const raw = await readFile(file, 'utf8')
    const all = raw.split(/\r?\n/)
    const info = await stat(file)
    return { lines: tailKeepingBlanks(all, count), file: names[names.length - 1], at: info.mtimeMs }
  } catch {
    return { lines: [], file: '', at: null }
  }
}

const ACTIONS = {
  // Windows：插件自带的静默启动器（WMI 拉起 + CREATE_NO_WINDOW，不弹控制台）；
  // macOS：detached 的 python3，起完就与面板解绑。
  start: () => startWatchdog(),
  stop: async () => {
    const root = requireApp()
    if (IS_WIN) return runPowerShell(join(root, 'stop-watchdog.ps1'), ['-NoPause'], { action: '停止看门狗', timeoutMs: 150_000 })
    if (IS_MAC) return runPython(['--stop'], { action: '停止看门狗', timeoutMs: 150_000 })
    throw new Error(UNSUPPORTED)
  },
  restore: async () => {
    const root = requireApp()
    if (IS_WIN) return runPowerShell(join(root, 'restore-network.ps1'), [], { action: '恢复网络', timeoutMs: 90_000 })
    if (IS_MAC) return runPython(['--repair-network'], { action: '恢复网络', timeoutMs: 90_000 })
    throw new Error(UNSUPPORTED)
  },
  traffic: async () => {
    const root = requireApp()
    // 查流量会打印机场余额（Windows 侧；macOS 只记本机流量），顺手记一笔，余额图才有历史
    if (IS_WIN) {
      const result = await runPowerShell(join(root, 'traffic.ps1'), ['-NoPause'], { action: '查流量', timeoutMs: 120_000 })
      await recordQuotaFromLines(tail())
      return result
    }
    if (IS_MAC) {
      const result = await runPython(['--traffic'], { action: '查流量', timeoutMs: 120_000 })
      await recordQuotaFromLines(tail())
      return result
    }
    throw new Error(UNSUPPORTED)
  },
}

function registerRoutes(ctx) {
  const routes = [
    {
      path: `${API}/status`,
      method: 'GET',
      handler: async (request, response) => {
        const [relay, guard] = await Promise.all([relayListening(), guardState()])
        sendJson(response, 200, {
          ok: true,
          value: {
            relay,
            port: RELAY_PORT,
            guardPid: guard.pid,
            guardAlive: guard.alive,
            running: relay || guard.alive,
            busy: busy === null ? null : { action: busy.action, elapsedMs: Date.now() - busy.startedAt },
            last,
            platform: app().platform,
            repo: app().repo,
            root: app().root,
            mode: SETTINGS.launch_mode,
          },
        })
      },
    },
    {
      path: `${API}/output`,
      method: 'GET',
      handler: async (request, response) => {
        sendJson(response, 200, { ok: true, value: { lines: tail(), total: lines.length } })
      },
    },
    {
      path: `${API}/metrics`,
      method: 'GET',
      handler: async (request, response) => {
        try {
          sendJson(response, 200, { ok: true, value: await computeMetrics() })
        } catch (error) {
          sendJson(response, 500, { ok: false, error: String(error?.message ?? error) })
        }
      },
    },
    {
      path: `${API}/log`,
      method: 'GET',
      handler: async (request, response) => {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1')
        const requested = Number(url.searchParams.get('count') ?? '30')
        const count = Number.isInteger(requested) && requested > 0 && requested <= 200 ? requested : 30
        sendJson(response, 200, { ok: true, value: await watchdogLogTail(count) })
      },
    },
    {
      path: `${API}/action`,
      method: 'POST',
      handler: async (request, response) => {
        if (busy !== null) return sendJson(response, 409, { ok: false, error: `正在执行「${busy.action}」，等它跑完。` })
        const body = await readBody(request)
        const action = body?.action
        const run = ACTIONS[action]
        if (run === undefined) return sendJson(response, 400, { ok: false, error: '未知操作' })
        // 先应答再跑：面板靠轮询 status/output 拿结果，长动作不占请求。
        sendJson(response, 202, { ok: true, value: { accepted: true, action } })
        run().catch((error) => pushText(`[error] ${error.message}`))
      },
    },
    {
      path: `${API}/push`,
      method: 'POST',
      handler: async (request, response) => {
        if (busy !== null) return sendJson(response, 409, { ok: false, error: `正在执行「${busy.action}」，等它跑完。` })
        const body = await readBody(request)
        const message = typeof body?.message === 'string' ? body.message.slice(0, 400) : ''
        sendJson(response, 202, { ok: true, value: { accepted: true, action: 'push' } })
        commitAndPush(message).catch((error) => pushText(`[error] ${error.message}`))
      },
    },
    {
      path: `${API}/run`,
      method: 'POST',
      handler: async (request, response) => {
        if (busy !== null) return sendJson(response, 409, { ok: false, error: `正在执行「${busy.action}」，等它跑完。` })
        const body = await readBody(request)
        const command = typeof body?.command === 'string' ? body.command.trim() : ''
        if (command === '' || command.length > 1000) return sendJson(response, 400, { ok: false, error: '命令为空或过长' })
        sendJson(response, 202, { ok: true, value: { accepted: true, action: 'proxy-run' } })
        runWithProxy(command, { action: '带代理运行', timeoutMs: 300_000 }).catch((error) => pushText(`[error] ${error.message}`))
      },
    },
  ]

  for (const route of routes) {
    ctx.effect(
      () => ctx.webServer.register({
        kind: 'exact',
        path: route.path,
        handler: async (request, response) => {
          if (!isTrusted(request)) return sendJson(response, 403, { ok: false, error: '已拒绝非本机同源请求。' })
          if (request.method !== route.method) return sendJson(response, 405, { ok: false, error: '方法不允许' })
          return route.handler(request, response)
        },
      }),
      `vpn-watchdog route ${route.path}`,
    )
  }
}

export function apply(ctx) {
  if (app().root === null) {
    ctx.logger?.warn?.('vpn-watchdog: 找不到看门狗仓库（VPN_WATCHDOG_ROOT / 常见克隆路径），面板会显示但动作会失败')
  } else {
    ctx.logger?.info?.(`vpn-watchdog: ${app().platform} · ${app().root} · 中转口 ${RELAY_PORT}`)
  }
  registerRoutes(ctx)
}