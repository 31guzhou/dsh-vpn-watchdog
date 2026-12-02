#Requires -Version 5.1
<#
    静默启动代理看门狗（本插件专用，不改编排里看门狗仓库的任何文件）
    ------------------------------------------------------------------
    为什么不用 <仓库>\start-detached.ps1：
      它用 `cmd /c start "" 启动看门狗.cmd`，必然弹出一个可见控制台窗口。

    为什么不用 `-WindowStyle Hidden`：
      本机默认终端是 Windows Terminal，任何"被分配了控制台"的子进程都会多开
      一个终端窗口/标签，SW_HIDE 也一样。看门狗 v3.8 源码里实测结论相同。
      唯一可靠的做法是 CREATE_NO_WINDOW：进程根本不带可显示的控制台。

    另外用 CREATE_BREAKAWAY_FROM_JOB 试图脱离调用方作业对象：若 DSH 宿主把子
    进程放进 KILL_ON_JOB_CLOSE 的作业里，看门狗不会跟着 DSH 一起被带走。
    作业不允许 breakaway 时自动回退（只带 CREATE_NO_WINDOW）。

    用法: powershell -NoProfile -ExecutionPolicy Bypass -File start-silent.ps1 [-Root <仓库>] [-RelayPort 17890] [-TimeoutSeconds 180]
#>
param(
    [string]$Root = 'D:\all\1-vpn',
    [int]$RelayPort = 17890,
    [int]$TimeoutSeconds = 180
)

$ErrorActionPreference = 'Stop'
$Watchdog = Join-Path $Root 'watchdog.ps1'

if (-not (Test-Path $Watchdog)) {
    Write-Host "找不到看门狗脚本: $Watchdog"
    exit 1
}

# 单实例判据与官方脚本一致：命名互斥体
$already = $false
try {
    $mtx = New-Object System.Threading.Mutex($false, 'Local\ProxyWatchdog_1_vpn')
    try { $already = -not $mtx.WaitOne(0) } catch { $already = $false }
    if (-not $already) { try { $mtx.ReleaseMutex() } catch { } }
    try { $mtx.Dispose() } catch { }
} catch { }

if ($already) {
    Write-Host '看门狗已在运行，无需重复启动。'
    exit 0
}

$csharp = @'
using System;
using System.Runtime.InteropServices;

namespace WdSpawn {
    public static class Native {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct STARTUPINFO {
            public int cb;
            public string lpReserved;
            public string lpDesktop;
            public string lpTitle;
            public int dwX;
            public int dwY;
            public int dwXSize;
            public int dwYSize;
            public int dwXCountChars;
            public int dwYCountChars;
            public int dwFillAttribute;
            public int dwFlags;
            public short wShowWindow;
            public short cbReserved2;
            public IntPtr lpReserved2;
            public IntPtr hStdInput;
            public IntPtr hStdOutput;
            public IntPtr hStdError;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct PROCESS_INFORMATION {
            public IntPtr hProcess;
            public IntPtr hThread;
            public int dwProcessId;
            public int dwThreadId;
        }

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern bool CreateProcessW(
            string lpApplicationName,
            string lpCommandLine,
            IntPtr lpProcessAttributes,
            IntPtr lpThreadAttributes,
            bool bInheritHandles,
            uint dwCreationFlags,
            IntPtr lpEnvironment,
            string lpCurrentDirectory,
            ref STARTUPINFO lpStartupInfo,
            out PROCESS_INFORMATION lpProcessInformation);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr handle);

        public static int StartNoWindow(string exe, string arguments, string cwd) {
            const uint CREATE_NO_WINDOW = 0x08000000;
            const uint CREATE_BREAKAWAY_FROM_JOB = 0x01000000;
            STARTUPINFO si = new STARTUPINFO();
            si.cb = Marshal.SizeOf(typeof(STARTUPINFO));
            si.dwFlags = 0x00000001;
            si.wShowWindow = 0;
            PROCESS_INFORMATION pi;
            string cmd = "\"" + exe + "\" " + arguments;
            bool ok = CreateProcessW(exe, cmd, IntPtr.Zero, IntPtr.Zero, false,
                CREATE_NO_WINDOW | CREATE_BREAKAWAY_FROM_JOB, IntPtr.Zero, cwd, ref si, out pi);
            if (!ok) {
                ok = CreateProcessW(exe, cmd, IntPtr.Zero, IntPtr.Zero, false,
                    CREATE_NO_WINDOW, IntPtr.Zero, cwd, ref si, out pi);
            }
            if (!ok) return 0;
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
            return pi.dwProcessId;
        }
    }
}
'@

if (-not ('WdSpawn.Native' -as [type])) { Add-Type -TypeDefinition $csharp -Language CSharp }

$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
if (-not (Test-Path $psExe)) { $psExe = 'powershell.exe' }
$argLine = '"-NoProfile" "-ExecutionPolicy" "Bypass" "-File" "' + $Watchdog + '"'

$pidNew = 0
try { $pidNew = [WdSpawn.Native]::StartNoWindow($psExe, $argLine, $Root) } catch { $pidNew = 0 }

if ($pidNew -le 0) {
    Write-Host ('CREATE_NO_WINDOW 启动失败 (Win32 ' + [Runtime.InteropServices.Marshal]::GetLastWin32Error() + ')')
    exit 1
}

Write-Host ('已静默拉起看门狗 (PID ' + $pidNew + ', CREATE_NO_WINDOW, 无控制台窗口)，等待中转口就绪…')

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 700
    $listening = $false
    try {
        $c = Get-NetTCPConnection -LocalPort $RelayPort -State Listen -ErrorAction SilentlyContinue
        if ($c) { $listening = $true }
    } catch { }
    if ($listening) {
        Write-Host ('看门狗已就绪: 127.0.0.1:' + $RelayPort + ' 正在监听 (无窗口)')
        exit 0
    }
    if (-not (Get-Process -Id $pidNew -ErrorAction SilentlyContinue)) {
        Write-Host '看门狗进程已退出: 请查看 logs\watchdog_*.log'
        exit 1
    }
}

Write-Host '启动超时: 请查看 logs\watchdog_*.log'
exit 1