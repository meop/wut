# or when the desktop knows an app that declares it as its command: a macos bundle, a flatpak, a store app
def wutHas [cmd: string] {
  (which $cmd | is-not-empty) or (($cmd | str lowercase) in ($env.WUT_APP_CMDS? | default []))
}

def wutGateCmds [data: any] {
  match ($data | describe | str replace --regex '<.*' '') {
    record => ($data | items { |k, v| if $k in ['cmds' 'noCmds'] { $v | flatten } else { wutGateCmds $v } } | flatten)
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

# a bundle inside another is that app's own part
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

# an entry's command is its TryExec, else its Exec's program; a flatpak's is the --command it runs in its sandbox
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

# a desktop program by its App Paths entry or shortcut, a store app by its manifest's exe and the aliases it puts on PATH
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
