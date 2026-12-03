# a tool is here when its command is on PATH, or when the desktop knows an app that declares it as its command. a gui
# app is often only the second: a macos bundle, a flatpak, a windows store or start menu app. the desktop's list is
# read once per run, and only when a command asked about is not on PATH, by wutAppsLoad before the checks
def wutHas [cmd: string] {
  (which $cmd | is-not-empty) or (($cmd | str lowercase) in ($env.WUT_APP_CMDS? | default []))
}

# every command a plan's gates ask for, wherever in it they sit
def wutGateCmds [data: any] {
  match ($data | describe | str replace --regex '<.*' '') {
    record => ($data | items { |k, v| if $k in ['cmds' 'noCmds'] { $v } else { wutGateCmds $v } } | flatten)
    list | table => ($data | each { |v| wutGateCmds $v } | flatten)
    _ => []
  }
}

def --env wutAppsLoad [cmds: list<string>] {
  if 'WUT_APP_CMDS' in $env or ($cmds | all { |c| which $c | is-not-empty }) {
    return
  }
  $env.WUT_APP_CMDS = (
    match $env.SYS_OS_PLAT? {
      darwin => (wutAppCmdsDarwin)
      windows => (wutAppCmdsWindows)
      _ => (wutAppCmdsXdg)
    } | where { is-not-empty } | each { str lowercase } | uniq
  )
}

# macos: the bundles spotlight lists as apps, each by the executable its Info.plist names. a bundle inside another is
# that app's own part, not an app of its own
def wutAppCmdsDarwin [] {
  let dirs = (['/Applications' $"($env.HOME)/Applications"] | where { path exists })
  if ($dirs | is-empty) {
    return []
  }
  let only = ($dirs | each { |d| ['-onlyin' $d] } | flatten)
  ^mdfind ...$only "kMDItemContentType == 'com.apple.application-bundle'" | complete | get stdout | lines
    | where { |a| not ($a | str contains '.app/') }
    | each { |a| ^plutil -extract CFBundleExecutable raw -o - $"($a)/Contents/Info.plist" | complete }
    | where exit_code == 0 | get stdout | str trim
}

# linux, under gnome, plasma or any other: the desktop entries the freedesktop spec puts in each data dir's
# applications, where flatpak and snap export theirs too. an entry's command is its TryExec, else its Exec's program,
# and a flatpak's is the --command it runs in its sandbox
def wutAppCmdsXdg [] {
  let home = ($env.XDG_DATA_HOME? | default $"($env.HOME)/.local/share")
  let system = ($env.XDG_DATA_DIRS? | default '/usr/local/share:/usr/share' | split row ':')
  let flatpak = [$"($home)/flatpak/exports/share" '/var/lib/flatpak/exports/share']
  [$home ...$system ...$flatpak] | where { is-not-empty } | each { str trim --right --char '/' } | uniq
    | each { |d| $"($d)/applications" }
    | where { path exists }
    | each { |d| try { glob $"($d)/**/*.desktop" } catch { |e| opRethrowInterrupt $e; [] } } | flatten
    | each { |f| try { wutDesktopEntryCmd (open --raw $f) } catch { |e| opRethrowInterrupt $e; '' } }
}

def wutDesktopEntryCmd [entry: string] {
  let fields = (
    $entry | lines | skip until { |l| $l == '[Desktop Entry]' } | skip 1 | take until { |l| $l starts-with '[' }
      | where { |l| $l | str contains '=' } | each { |l| $l | split row --number 2 '=' | {key: $in.0, value: $in.1} }
  )
  # one hidden is one deleted, by the spec
  if ($fields | any { |f| $f.key == 'Hidden' and $f.value == 'true' }) {
    return ''
  }
  let tryExec = ($fields | where key == 'TryExec' | get -o 0.value | default '')
  if ($tryExec | is-not-empty) {
    return ($tryExec | path basename)
  }
  let words = ($fields | where key == 'Exec' | get -o 0.value | default '' | split row ' ' | where { is-not-empty })
  let words = if ($words | get -o 0) == 'env' { $words | skip 1 | skip while { |w| $w | str contains '=' } } else { $words }
  let program = ($words | get -o 0 | default '' | str trim --char '"' | path basename)
  if $program == 'flatpak' {
    $words | where { |w| $w starts-with '--command=' } | get -o 0 | default '' | str replace '--command=' ''
  } else {
    $program
  }
}

# windows: what the start menu can launch. a desktop program by the exe its App Paths entry or its shortcut names, a
# store app by its manifest's exe and the aliases it puts on PATH
def wutAppCmdsWindows [] {
  if (which pwsh | is-empty) {
    return []
  }
  let cmd = r#'
    $exes = @()
    foreach ($root in "HKLM:", "HKCU:") {
      $exes += (Get-ChildItem "$root\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths" -ErrorAction Ignore).PSChildName
    }
    $shell = New-Object -ComObject WScript.Shell
    foreach ($dir in "$env:ProgramData\Microsoft\Windows\Start Menu\Programs", "$env:APPDATA\Microsoft\Windows\Start Menu\Programs") {
      Get-ChildItem $dir -Recurse -Filter *.lnk -ErrorAction Ignore | ForEach-Object { $exes += $shell.CreateShortcut($_.FullName).TargetPath }
    }
    foreach ($pkg in Get-AppxPackage -PackageTypeFilter Main -ErrorAction Ignore) {
      $manifest = Join-Path $pkg.InstallLocation AppxManifest.xml
      if (Test-Path $manifest) {
        $exes += ([regex]::Matches((Get-Content -Raw $manifest), '(?:Executable|Alias)="([^"]+\.exe)"') | ForEach-Object { $_.Groups[1].Value })
      }
    }
    $exes | Where-Object { $_ -like "*.exe" } | ForEach-Object { [IO.Path]::GetFileNameWithoutExtension($_) }
  '#
  ^pwsh -NoLogo -NoProfile -Command $cmd | complete | get stdout | lines | str trim
}
