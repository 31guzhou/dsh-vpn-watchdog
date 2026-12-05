/**
 * 平台与目录解析 —— Windows 用仓库根目录，macOS 用仓库里的 mac/ 子目录。
 *
 * 位置来源优先级：
 *   1. 环境变量 VPN_WATCHDOG_ROOT
 *   2. 本机配置文件 ~/.dsh/vpn-watchdog/root.txt（第一行非空文本）
 *   3. 常见克隆路径里能找到标记文件的那个
 * 环境变量/配置文件都写仓库根（含 watchdog.ps1 或 mac/watchdog.py 的那层），不是 mac/ 本身。
 * 刻意不内置任何具体路径：仓库是公开的，本机位置只该存在于本机配置里。
 */
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const PLATFORM = process.platform === 'darwin'
  ? 'macos'
  : process.platform === 'win32'
    ? 'windows'
    : `unsupported:${process.platform}`

/** 判据文件：仓库里存在它，说明这个目录就是看门狗仓库。 */
const MARKERS = {
  windows: 'watchdog.ps1',
  macos: join('mac', 'watchdog.py'),
}

/** 本机配置文件：一行仓库根路径。面板「设置根目录」按钮写的就是它。 */
export function rootConfigFile() {
  return join(homedir(), '.dsh', 'vpn-watchdog', 'root.txt')
}

/** 读本机配置里的仓库根，读不到返回空串。 */
export function readRootConfig() {
  try {
    const text = readFileSync(rootConfigFile(), 'utf8').replace(/^\uFEFF/, '')
    const line = text.split(/\r?\n/).map((s) => s.trim()).find((s) => s.length > 0)
    return line ?? ''
  } catch {
    return ''
  }
}

function candidates() {
  const list = []
  const env = process.env.VPN_WATCHDOG_ROOT
  if (env) list.push(env)
  const configured = readRootConfig()
  if (configured) list.push(configured)
  const home = homedir()
  if (process.platform === 'darwin') {
    for (const dir of ['proxy-watchdog', join('code', 'proxy-watchdog'), join('src', 'proxy-watchdog'), join('Documents', 'proxy-watchdog')]) {
      list.push(join(home, dir))
    }
  } else if (process.platform === 'win32') {
    for (const dir of ['proxy-watchdog', join('Documents', 'proxy-watchdog')]) {
      list.push(join(home, dir))
    }
  }
  return list
}

function deepMerge(base, extra) {
  if (base === null || typeof base !== 'object' || Array.isArray(base)) return extra
  if (extra === null || typeof extra !== 'object' || Array.isArray(extra)) return extra
  const merged = { ...base }
  for (const [key, value] of Object.entries(extra)) {
    merged[key] = key in merged ? deepMerge(merged[key], value) : value
  }
  return merged
}

function readJson(file) {
  try {
    // 有人用 PowerShell 5.1 的 UTF8 存过 config.local.json，会带 BOM；JSON.parse 不认它
    const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    const parsed = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * 解析出 { platform, repo, root }：repo 是克隆目录，root 是看门狗脚本所在目录
 * （Windows = repo；macOS = repo/mac）。找不到就返回 null 字段，面板据此提示。
 */
export function resolveApp() {
  const marker = MARKERS[process.platform === 'darwin' ? 'macos' : 'windows']
  const repo = marker === undefined
    ? null
    : candidates().find((dir) => existsSync(join(dir, marker))) ?? null
  const root = repo === null ? null : process.platform === 'darwin' ? join(repo, 'mac') : repo
  return {
    platform: PLATFORM,
    repo,
    root,
    logs: root === null ? null : join(root, 'logs'),
    state: root === null ? null : join(root, 'state'),
  }
}

/** 中转口等设置：config.json 叠加 config.local.json（与看门狗自己的合并规则一致，深层覆盖）。 */
export function readSettings(app) {
  const defaults = { relay_port: 17890, socks_port: 17891, launch_mode: 'core' }
  if (app.root === null) return defaults
  const merged = deepMerge(readJson(join(app.root, 'config.json')), readJson(join(app.root, 'config.local.json')))
  const port = Number(merged.relay_port)
  const socks = Number(merged.socks_port)
  return {
    relay_port: Number.isInteger(port) && port > 0 && port < 65536 ? port : defaults.relay_port,
    socks_port: Number.isInteger(socks) && socks > 0 && socks < 65536 ? socks : defaults.socks_port,
    launch_mode: typeof merged.launch_mode === 'string' ? merged.launch_mode : defaults.launch_mode,
  }
}

/** 余额历史：两份平台都放用户目录，位置固定，与仓库无关。 */
export function historyDir() {
  return join(homedir(), '.dsh', 'vpn-watchdog')
}