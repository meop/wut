# aur helpers wrapping pacman: one manager under three names
const PACK_PACMAN_FAMILY = ['paru', 'yay', 'pacman']

# a manager's own failure stays inside its try; a ctrl-c or a negative exit code does not
const PACK_TRY_CATCH = r#'catch { |e| if ($e.exit_code? | default 0) < 0 or ($e.exit_code? == 130) or ($e.debug | str starts-with 'Interrupted ') { $e.raw } }'#

def --env packDo [cmds: list<string>] {
  opPrintCmd try '{' ...$cmds '}'
  opRunCmd try '{' ...$cmds '}' $PACK_TRY_CATCH
}

def packElevate [cmd: string] {
  if (which sudo | is-not-empty) { $"sudo ($cmd)" } else { $cmd }
}

def --env packFiltered [cmds: list<string>, names: list<string>] {
  if ($names | is-empty) {
    packDo $cmds
    return
  }
  for term in $names {
    packDo ($cmds ++ ['|' ansi strip '|' find --regex $"r#'(wutWordPattern $term)'#"])
  }
}

# some tools read a project file from the cwd, so a machine-wide op runs from a dir picked for it
def --env packDoIn [dir: string, cmds: list<string>] {
  let prev = $env.PWD
  cd $dir
  packDo $cmds
  cd $prev
}

# a command the os will not start answers as failed, with no exit code: rustup's symlinked proxies over windows ssh (os error 448)
def --env packComplete [cmds: list<string>] {
  try {
    run-external ($cmds | first) ...($cmds | skip 1) | complete
  } catch { |e|
    opRethrowInterrupt $e
    # an io error carries the os's reason only in its debug form; a missing command, in its label
    let why = ($e.debug | parse --regex 'AdditionalContext\("(?<m>[^"]+)"\)' | get -o 0.m
      | default ($e.details?.labels? | default [] | get -o 0.text) | default $e.msg)
    { stdout: '', stderr: $why, exit_code: null }
  }
}

def --env packCompleteListing [cmds: list<string>] {
  let res = (packComplete $cmds)
  if $res.exit_code == null {
    opPrintWarn $"($cmds | first) did not start: ($res.stderr)"
  }
  $res
}

def --env packOk [cmds: list<string>] {
  $env.PACK_PRINTED = '1'
  opPrintCmd ...$cmds
  (packComplete $cmds | get exit_code) == 0
}

# bun, pnpm and deno all ask npm about the same name
def --env packHttpOk [url: string] {
  let cached = ($env.PACK_FETCHED? | default [] | where key == $url | get -o 0.answer)
  if $cached != null {
    return $cached
  }
  $env.PACK_PRINTED = '1'
  opPrintCmd 'http get' $url
  let res = (try { http get --full --redirect-mode follow $url } catch { |e| opRethrowInterrupt $e; null })
  let answer = (($res != null) and ($res.status == 200))
  load-env {PACK_FETCHED: (($env.PACK_FETCHED? | default []) | append { key: $url, answer: $answer })}
  $answer
}

# registries answer 404 for a name that does not exist
def --env packExistsNpm [name: string] {
  packHttpOk $"https://registry.npmjs.org/($name)"
}

def --env packExistsJsr [name: string] {
  if not ($name | str starts-with '@') {
    return false
  }
  let parts = ($name | str substring 1.. | split row '/')
  if ($parts | length) != 2 {
    return false
  }
  packHttpOk $"https://api.jsr.io/scopes/($parts | get 0)/packages/($parts | get 1)"
}

def packPypiUrl [name: string] {
  $"https://pypi.org/pypi/($name)/json"
}

def --env packExistsPypi [name: string] {
  packHttpOk (packPypiUrl $name)
}

# uv has no info command: an installed tool is a venv it can be asked about, anything else is pypi's
def --env packPypiInfo [name: string] {
  let url = (packPypiUrl $name)
  $env.PACK_PRINTED = '1'
  opPrintCmd 'http get' $url
  let res = (try { http get --raw --redirect-mode follow $url | from json } catch { |e| opRethrowInterrupt $e; null })
  if $res == null {
    opPrintWarn $"not on pypi: ($name)"
    return
  }
  let info = ($res.info? | default {})
  opPrint $"($info.name? | default $name) ($info.version? | default '')"
  for line in [($info.summary? | default ''), ($info.home_page? | default ''), ($info.license? | default '')] {
    if ($line | is-not-empty) {
      opPrint $"  ($line)"
    }
  }
}

# scoop runs a subcommand with `& $cmd_path`, so its `exit 1` survives only as $LASTEXITCODE
# https://github.com/ScoopInstaller/Scoop/issues/3936
def packScoopCmd [] {
  ['powershell' '-NoProfile' '-Command' 'scoop']
}

# exact, not find's substring search: pacman has nushell, not nushel
def --env packExists [manager: string, raw: string] {
  let parts = (packNameParts $raw)
  let name = $parts.name
  let flags = $parts.flags
  if ($name | is-empty) {
    return false
  }
  match $manager {
    # --non-interactive: wut's inherited tty would pass gitbin's isatty check and prompt mid-plan
    gitbin => (packOk [gitbin info $name --non-interactive]),
    cargo => (packOk [cargo info $name]),
    uv => (packExistsPypi $name),
    # jsr is deno's own registry, so it answers there first
    pnpm => (packExistsNpm $name),
    dotnet => (packHttpOk $"https://api.nuget.org/v3-flatcontainer/($name | str lowercase)/index.json"),
    bun => ((packExistsNpm $name) or (packExistsJsr $name)),
    deno => ((packExistsJsr $name) or (packExistsNpm $name)),
    go => (packExistsGo $name),
    cabal => (packHttpOk $"https://hackage.haskell.org/package/($name)/preferred"),
    brew => (packOk ([brew info] ++ $flags ++ [$name])),
    apk => (packOk [apk search -e $name]),
    apt => (packOk [apt show $name]),
    dnf => (packOk [dnf info $name]),
    # a bare name in two categories answers nothing, so packs name emerge's packages whole: dev-vcs/git
    emerge => (packOk [portageq best_visible / $name]),
    yay => (packOk [yay --sync --info $name]),
    paru => (packOk [paru --sync --info $name]),
    pacman => (packOk [pacman --sync --info $name]),
    xbps => (packOk [xbps-query --repository --show $name]),
    zypper => (packOk [zypper --non-interactive info $name]),
    nix => (packOk [nix eval --raw $"(packNixInstallable $name).name"]),
    choco => (packOk [choco info $name]),
    scoop => (packOk ((packScoopCmd) ++ [info $name])),
    winget => (packOk [winget show --exact --id $name]),
    _ => false,
  }
}

# these managers answer by what they list, not by an exit code
def --env packListedNames [cmds: list<string>, keep: closure] {
  let key = $"($env.PACK_COPY? | default '')|($cmds | str join ' ')"
  let cached = ($env.PACK_LISTED? | default [] | where key == $key | get -o 0.names)
  if $cached != null {
    return $cached
  }
  $env.PACK_PRINTED = '1'
  opPrintCmd ...$cmds
  let names = (
    packCompleteListing $cmds
      | get stdout
      | lines
      | ansi strip
      | each { |l| do $keep $l }
      | compact
      | where { is-not-empty }
  )
  load-env {PACK_LISTED: (($env.PACK_LISTED? | default []) | append { key: $key, names: $names })}
  $names
}

def packNamesHas [names: list<string>, name: string] {
  $names | any { |n| ($n | str lowercase) == ($name | str lowercase) }
}

def --env packListedHas [cmds: list<string>, name: string, keep: closure] {
  packNamesHas (packListedNames $cmds $keep) $name
}

# one entry per line, its detail (binaries, versions) indented under it or marked off
def packListedHead [line: string] {
  if ($line | str starts-with ' ') or ($line | str starts-with (char tab)) or ($line | str starts-with '-') {
    null
  } else {
    $line | split row ' ' | first | str trim --char ':'
  }
}

# a scoped name carries its own leading '@', so the separator is the last one
def packListedNodeName [line: string] {
  let token = ($line | split row ' ' | where { |t| ($t | str index-of --end '@') > 0 } | first 1 | get -o 0)
  if $token == null {
    null
  } else {
    $token | str substring 0..<($token | str index-of --end '@')
  }
}

# deno keeps a global install as a shim with its metadata beside it under a dot name
def --env packDenoInstalled [] {
  # windows has no HOME
  let dirPath = ([($env.HOME? | default $nu.home-dir) '.deno' bin] | path join)
  $env.PACK_PRINTED = '1'
  opPrintCmd 'ls' $dirPath
  if not ($dirPath | path exists) {
    return []
  }
  # the metadata dir is dot-prefixed (`.yarn` for `yarn`), which `ls` hides without `-a`
  ls -a $dirPath | where type == dir | get name | path basename | str substring 1..
}

# apt's own listing is for people; a package removed with its config kept is still in dpkg's database
def --env packAptInstalled [] {
  let cmds = [dpkg-query --show --showformat '${db:Status-Status}\t${Package} ${Version} ${Architecture}\n']
  $env.PACK_PRINTED = '1'
  opPrintCmd ...$cmds
  packCompleteListing $cmds
    | get stdout
    | lines
    | each { |l| $l | split row (char tab) }
    | where { |f| ($f | length) == 2 and ($f | first) == 'installed' }
    | each { |f| $f | last }
}

# `dpkg-query --show` also finds one removed with its config kept
def --env packAptHas [name: string] {
  let cmds = [dpkg-query --show --showformat '${db:Status-Status}' $name]
  $env.PACK_PRINTED = '1'
  opPrintCmd ...$cmds
  (packComplete $cmds | get stdout) == 'installed'
}

# `--parseable` is one full path per line, the only form that spells a scoped name whole
def --env packPnpmInstalled [] {
  packListedNames [pnpm list --global --parseable] { |line|
    let parts = ($line | path split)
    let at = ($parts | enumerate | where item == 'node_modules' | get -o 0.index)
    if $at == null { return null }
    # a runtime's path ends node_modules/.pnpm-tools/node
    $parts | skip ($at + 1) | where { |p| $p != '.pnpm-tools' } | str join '/'
  }
}

# `go version -m` reads the package and module a tool binary was built from; its first line is the toolchain
def packGoBinDir [] {
  let gobin = (^go env GOBIN | str trim)
  if ($gobin | is-not-empty) {
    $gobin
  } else {
    [(^go env GOPATH | str trim | split row (char esep) | first) bin] | path join
  }
}

def --env packGoTools [] {
  let dirPath = (packGoBinDir)
  $env.PACK_PRINTED = '1'
  opPrintCmd 'ls' $dirPath
  if not ($dirPath | path exists) {
    return []
  }
  ls $dirPath | where type == file | each { |f|
    let lines = (^go version -m $f.name | complete | get stdout | lines)
    let fields = ($lines | each { |l| $l | str trim | split row (char tab) })
    let path = ($fields | where { |r| ($r | first) == 'path' } | get -o 0.1)
    let mod = ($fields | where { |r| ($r | first) == 'mod' } | get -o 0 | default [])
    if $path == null {
      null
    } else {
      {
        bin: $f.name, path: $path, module: ($mod | get -o 1 | default $path), version: ($mod | get -o 2 | default ''),
        go: ($lines | get -o 0 | default '' | split row ': ' | last | str trim),
      }
    }
  } | compact
}

def packGoNamed [tool: record, name: string] {
  packNamesHas [$tool.path ($tool.bin | path parse | get stem)] $name
}

def --env packInstalledGo [name: string] {
  packGoTools | any { |t| packGoNamed $t $name }
}

# a package path may be a module's root or under it, so each parent is asked. the proxy spells an upper case letter as ! and its lower case
def --env packExistsGo [name: string] {
  let parts = ($name | split row '@' | first | split row '/')
  let escape = { |p| $p | split chars | each { |c| if ($c =~ '[A-Z]') { $"!($c | str lowercase)" } else { $c } } | str join }
  seq ($parts | length) (-1) 1 | any { |n|
    packHttpOk $"https://proxy.golang.org/(do $escape ($parts | first $n | str join '/'))/@latest"
  }
}

# asked from the home dir: a project above the cwd answers for its own
def --env packCabalPaths [] {
  let res = (do { cd ($env.HOME? | default $nu.home-dir); packComplete [cabal path] })
  if $res.exit_code != 0 {
    return {}
  }
  $res.stdout | lines | parse '{key}: {value}' | reduce --fold {} { |r, acc| $acc | upsert $r.key ($r.value | str trim) }
}

# each store build keeps a cabal-hash.txt naming the package and its ghc; cabal keeps no other record, so its links are the listing. a copied executable says nothing of where it came from
def --env packCabalTools [] {
  let paths = (packCabalPaths)
  let store = ($paths | get -o store-dir)
  if $store == null {
    return []
  }
  let beside = (which cabal | get -o 0.path | default '' | path dirname)
  let dirs = ([($paths | get -o installdir | default '') $beside] | where { is-not-empty } | path expand | uniq)
  $env.PACK_PRINTED = '1'
  $dirs | where { |d| opPrintCmd 'ls' $d; $d | path exists } | each { |d|
    ls -a $d | where type == symlink | each { |f|
      let target = (try { $f.name | path expand } catch { |e| opRethrowInterrupt $e; '' })
      if not (packUnder $target $store) {
        return null
      }
      let hash = ($target | path dirname | path dirname | path join cabal-hash.txt)
      if not ($hash | path exists) {
        return null
      }
      let fields = (open --raw $hash | lines | parse '{key}: {value}')
      let pkgid = ($fields | where key == pkgid | get -o 0.value)
      if $pkgid == null {
        return null
      }
      let at = ($pkgid | str index-of --end '-')
      {
        bin: $f.name, dir: $d, package: ($pkgid | str substring 0..<$at), version: ($pkgid | str substring ($at + 1)..),
        ghc: ($fields | where key == compilerid | get -o 0.value | default ''),
      }
    } | compact
  } | flatten
}

def packCabalNamed [tool: record, name: string] {
  packNamesHas [$tool.package ($tool.bin | path parse | get stem)] $name
}

def --env packInstalledDeno [name: string] {
  packNamesHas (packDenoInstalled) $name
}

# list and remove read the same listing so they cannot disagree
def packListCmd [manager: string] {
  match $manager {
    gitbin => [gitbin list],
    cargo => [cargo install --list],
    uv => [uv tool list],
    pnpm => [pnpm list --global],
    dotnet => [dotnet tool list --global],
    bun => [bun list --global],
    brew => [brew list],
    apk => [apk list --installed],
    dnf => [dnf list --installed],
    emerge => [qlist --installed],
    yay => [yay --query],
    paru => [paru --query],
    pacman => [pacman --query],
    xbps => [xbps-query --list-pkgs],
    # not `search --installed-only`: it lists installed patterns too
    # https://github.com/openSUSE/zypper/issues/498
    zypper => [zypper --quiet --disable-repositories packages --installed-only],
    nix => [nix profile list],
    choco => [choco list],
    scoop => ((packScoopCmd) ++ [list]),
    winget => [winget list],
    _ => null,
  }
}

# the same command and rule as the dump, so the answer before the gate cannot drift from it
def --env packListedRaw [manager: string] {
  if $manager == 'deno' {
    return (packDenoInstalled)
  }
  if $manager == 'pnpm' {
    return (packPnpmInstalled)
  }
  if $manager == 'dotnet' {
    return (packDotnetInstalled)
  }
  if $manager == 'go' {
    return (packGoTools | get path)
  }
  if $manager == 'cabal' {
    return (packCabalTools | get package | uniq)
  }
  if $manager == 'apt' {
    return (packAptInstalled)
  }
  let cmds = (packListCmd $manager)
  if $cmds == null {
    return []
  }
  $env.PACK_PRINTED = '1'
  opPrintCmd ...$cmds
  packCompleteListing $cmds | get stdout | lines | ansi strip
}

def packLinesLike [lines: list<string>, term: string] {
  $lines | any { |l| wutWordMatch $l $term }
}

def --env packInstalled [manager: string, raw: string] {
  # paru, yay and pacman share one query
  let family = (if $manager in $PACK_PACMAN_FAMILY { 'pacman' } else { $manager })
  let key = $"($family)|($raw)"
  let cached = ($env.PACK_INSTALLED? | default [] | where key == $key | get -o 0.answer)
  if $cached != null {
    return $cached
  }
  let answer = (packInstalledCheck (packCopyBase $manager) $raw)
  load-env {PACK_INSTALLED: (($env.PACK_INSTALLED? | default []) | append { key: $key, answer: $answer })}
  $answer
}

def --env packInstalledCheck [manager: string, raw: string] {
  let parts = (packNameParts $raw)
  let name = $parts.name
  let flags = $parts.flags
  if ($name | is-empty) {
    return false
  }
  match $manager {
    gitbin => (packListedHas [gitbin list --long-names] $name { |l| $l | str trim }),
    cargo => (packListedHas (packListCmd 'cargo') $name { |l| packListedHead $l }),
    uv => (packListedHas (packListCmd 'uv') $name { |l| packListedHead $l }),
    pnpm => (packNamesHas (packPnpmInstalled) $name),
    dotnet => (packNamesHas (packDotnetInstalled) $name),
    bun => (packListedHas (packListCmd 'bun') $name { |l| packListedNodeName $l }),
    deno => (packInstalledDeno $name),
    go => (packInstalledGo $name),
    cabal => (packCabalTools | any { |t| packCabalNamed $t $name }),
    # `brew list --versions <name>` answers for formulae only, so a cask is invisible to it
    brew => (packListedHas ((packListCmd 'brew') ++ $flags) $name { |l| $l | str trim }),
    apk => (packOk [apk info -e $name]),
    apt => (packAptHas $name),
    dnf => (packOk [rpm --query $name]),
    emerge => (packOk [portageq has_version / $name]),
    nix => (packNixHas $name),
    yay => (packOk [pacman --query $name]),
    paru => (packOk [pacman --query $name]),
    pacman => (packOk [pacman --query $name]),
    xbps => (packOk [xbps-query $name]),
    zypper => (packOk [rpm --query $name]),
    choco => (packListedHas [choco list --exact --limit-output $name] $name { |l| $l | split row '|' | first }),
    scoop => (packOk ((packScoopCmd) ++ [prefix ($name | split row '/' | last)])),
    winget => (packOk [winget list --exact --id $name]),
    _ => false,
  }
}

def packOpAsksInstalled [] {
  ($env.PACK_OP? | default '') in ['remove', 'renew', 'sync']
}

def --env packClaims [manager: string, name: string] {
  if (packOpAsksInstalled) {
    packInCopy $manager { packInstalled $manager $name }
  } else {
    packExists (packCopyBase $manager) $name
  }
}

# once a run, per copy
def --env packRefresh [manager: string] {
  let copy = ($env.PACK_COPY? | default '')
  let key = if ($copy | is-not-empty) and (packCopyBase $copy) == $manager { $copy } else { $manager }
  let done = ($env.PACK_REFRESHED? | default [])
  if $key in $done {
    return
  }
  $env.PACK_REFRESHED = ($done | append $key)
  match $manager {
    gitbin => { packOp [gitbin pull] },
    goup => { packOp [goup pull] },
    cabal => { packOp [cabal update] },
    apk => { packOp [(packElevate 'apk') update] },
    apt => { packOp [(packElevate 'apt') update] },
    brew => { packOp [brew update] },
    dnf => { packOp [(packElevate 'dnf') makecache] },
    emerge => { packOp [(packElevate 'emerge') --sync] },
    yay => { packOp [yay --sync --refresh] },
    paru => { packOp [paru --sync --refresh] },
    pacman => { packOp [(packElevate 'pacman') --sync --refresh] },
    xbps => { packOp [$"(packElevate 'xbps')-install" --sync] },
    zypper => { packOp [(packElevate 'zypper') refresh] },
    scoop => { packOp ((packScoopCmd) ++ [update]) },
    winget => { packOp [winget source update] },
    _ => {},
  }
}

# brew spells a flavor with `--cask` or `--formula`, for a name packaged as both
def packNameParts [raw: string] {
  let parts = ($raw | split row ' ' | where { |p| $p | is-not-empty })
  {
    flags: ($parts | where { |p| $p | str starts-with '-' }),
    name: ($parts | where { |p| not ($p | str starts-with '-') } | str join ' '),
  }
}

# flags are not distributive over the whole call
def packNameGroups [names: list<string>] {
  mut groups = []
  for raw in $names {
    let parts = (packNameParts $raw)
    if ($parts.name | is-empty) {
      continue
    }
    let key = ($parts.flags | str join ' ')
    let at = ($groups | enumerate | where { |g| $g.item.key == $key } | get -o 0.index)
    if $at == null {
      $groups = ($groups | append { key: $key, flags: $parts.flags, names: [$parts.name] })
    } else {
      $groups = ($groups | update $at { |g| $g | update names { |r| $r.names | append $parts.name } })
    }
  }
  $groups
}

# the env dump sets these as a flat string; setOpNames may replace them with a list
def packNameList [key: string] {
  let v = ($env | get -o $key)
  if $v == null {
    []
  } else if (($v | describe) | str starts-with 'list') {
    $v
  } else {
    [$v]
  }
}

# pacman alone cannot serve an aur entry
def packPacmanBest [declared: string] {
  let usable = if $declared == 'pacman' { $PACK_PACMAN_FAMILY } else { ['paru', 'yay'] }
  $usable | where { |m| which $m | is-not-empty } | first 1 | get -o 0
}

def packManagerBest [manager: string] {
  if $manager == 'script' {
    # a script is gated by the server
    'script'
  } else if $manager in $PACK_PACMAN_FAMILY {
    packPacmanBest $manager
  } else if (which (packManagerBin $manager) | is-not-empty) and not (packManagerSplit $manager) {
    $manager
  } else {
    null
  }
}

# a manager whose toolchain is another install's would act through one install and run on another. the read and remove ops still reach it, since they are how a split is undone
def --env packManagerCheck [] {
  if 'PACK_HELD' in $env or ($env.PACK_OP? | default '') not-in ['add' 'sync'] {
    return
  }
  let ids = (packManagersHere)
  mut held = {}
  for id in $ids {
    let base = (packCopyBase $id)
    let h = (packInCopy $id { packManagerHeld $base })
    if ($h.split | is-not-empty) {
      opPrintWarn $"(packCopyLabel $id) skipped: ($h.split)"
      for d in $h.detail {
        opPrintWarn $"  ($d)"
      }
    }
    $held = ($held | upsert $id $h)
  }
  $env.PACK_HELD = $held
}

# the copies used are those of the most portable kind here: in the home, then a native manager's tree, then the system's
const PACK_COPIED = ['pnpm' 'deno' 'bun' 'uv' 'dotnet' 'go' 'cabal' 'cargo']

# a row is a manager, or another copy of one: go@/opt/go/bin
def packCopyBase [id: string] {
  $id | split row '@' | first
}

def packCopyDir [id: string] {
  if ($id | str contains '@') { $id | split row '@' | skip 1 | str join '@' } else { null }
}

def packCopyAt [id: string] {
  packCopyDir $id | default (
    if $id in $PACK_COPIED { packCopyDirs $id | get -o 0 | default '' } else {
      which (packManagerBin $id) | get -o 0.path | default '' | path dirname
    }
  )
}

def packCopyLabel [id: string] {
  if (packCopyDir $id) == null { $id } else { $"(packCopyBase $id) \((packCopyDir $id))" }
}

def packNativeTrees [] {
  let home = ($env.HOME? | default $nu.home-dir)
  let local = ($env.LOCALAPPDATA? | default '')
  [
    ($env.SCOOP? | default ([$home scoop] | path join))
    ($env.SCOOP_GLOBAL? | default '')
    ($env.HOMEBREW_PREFIX? | default '')
    (if $nu.os-info.name == macos { '/opt/homebrew' } else { '/home/linuxbrew/.linuxbrew' })
    (if ($local | is-empty) { '' } else { [$local Microsoft WinGet] | path join })
  ] | where { is-not-empty }
}

# 0 in the home, 1 in a native manager's tree, 2 the system's
def packCopyTier [dir: string] {
  if (packNativeTrees | any { |t| packUnder $dir $t }) {
    1
  } else if (packUnder $dir ($env.HOME? | default $nu.home-dir)) {
    0
  } else {
    2
  }
}

# the best kind of install here, in PATH order
def packCopyDirs [manager: string] {
  let dirs = (
    which --all (packManagerBin $manager) | where type == external | get path | path dirname | uniq
      | each { |d| { dir: $d, tier: (packCopyTier $d) } }
  )
  if ($dirs | is-empty) {
    return []
  }
  let best = ($dirs | get tier | math min)
  $dirs | where tier == $best | get dir
}

def packCopies [manager: string] {
  packCopyDirs $manager | enumerate | each { |d| if $d.index == 0 { $manager } else { $"($manager)@($d.item)" } }
}

# everything a copy reaches for by name is its own install's, since PATH may find a copy left alone ahead of it
def --env packCopyEnter [id: string] {
  let dir = if (packCopyBase $id) in $PACK_COPIED { packCopyAt $id | default '' } else { '' }
  let saved = { path: $env.PATH, copy: ($env.PACK_COPY? | default ''), shell: ($env.PACK_SHELL_PATH? | default null) }
  $env.PACK_COPY = $id
  $env.PACK_SHELL_PATH = ($saved.shell | default $saved.path)
  if ($dir | is-not-empty) {
    $env.PATH = ($env.PATH | prepend $dir)
  }
  $saved
}

def --env packCopyLeave [saved: record] {
  $env.PATH = $saved.path
  $env.PACK_COPY = $saved.copy
  if $saved.shell == null { hide-env PACK_SHELL_PATH } else { $env.PACK_SHELL_PATH = $saved.shell }
}

def --env packInCopy [id: string, body: closure] {
  let saved = (packCopyEnter $id)
  let out = (try { do --env $body } catch { |e|
    opRethrowInterrupt $e
    packCopyLeave $saved
    $e.raw
  })
  packCopyLeave $saved
  $out
}

def packShellWhich [name: string] {
  with-env { PATH: ($env.PACK_SHELL_PATH? | default $env.PATH) } { which $name | get -o 0.path }
}

def --env packManagerHeld [manager: string] {
  match $manager {
    bun => (packBunHeld), cargo => (packCargoHeld), deno => (packDenoHeld), dotnet => (packDotnetHeld),
    go => (packGoHeld), cabal => (packCabalHeld), pnpm => (packPnpmHeld), uv => (packUvHeld),
    _ => (packHeld),
  }
}

def packHeld [split: string = '', detail: list<string> = []] {
  { split: $split, detail: $detail }
}

# by where each really is
def packUnder [path: string, dir: string] {
  ($path | is-not-empty) and (($path | path expand) | str starts-with (($dir | path expand) + (char path_sep)))
}

def packManagerSplit [manager: string] {
  $env.PACK_HELD? | default {} | get -o $manager | get -o split | default '' | is-not-empty
}

# --home: rustc and go answer for a project file above the cwd
def --env packAsk [cmds: list<string>, --home] {
  $env.PACK_PRINTED = '1'
  opPrintCmd ...$cmds
  let dir = if $home { $env.HOME? | default $nu.home-dir } else { $env.PWD }
  do { cd $dir; packComplete $cmds }
}

# xbps is a set of xbps-* commands
def packManagerBin [manager: string] {
  match $manager {
    xbps => 'xbps-install',
    _ => $manager,
  }
}

def packManagerHere [manager: string] {
  (packManagerBest $manager) != null
}

def --env packManagersHere [] {
  mut ids = []
  for m in ($env.PACK_MANAGERS? | default []) {
    if $m in $PACK_COPIED {
      $ids = ($ids ++ (packCopiesApart (packCopies $m | where { |id| not (packManagerSplit $id) })))
    } else {
      $ids = ($ids ++ ([(packManagerBest $m)] | compact))
    }
  }
  $ids | uniq
}

# most copies share one (~/.cargo, ~/.dotnet/tools); a pnpm keeps its own per version. null keeps the copy apart
def --env packManagerHome [manager: string] {
  let home = ($env.HOME? | default $nu.home-dir)
  let asked = { |cmds| let r = (packComplete $cmds); if $r.exit_code == 0 { $r.stdout | str trim } else { '' } }
  let dir = match $manager {
    bun => (packBunRoot),
    cargo => ($env.CARGO_INSTALL_ROOT? | default ($env.CARGO_HOME? | default ([$home .cargo] | path join))),
    deno => ($env.DENO_INSTALL_ROOT? | default ([$home .deno] | path join)),
    dotnet => (packDotnetToolsDir),
    go => (try { packGoBinDir } catch { |e| opRethrowInterrupt $e; '' }),
    cabal => (packCabalPaths | get -o store-dir | default ''),
    pnpm => (do $asked [pnpm root --global]),
    uv => (do $asked [uv tool dir]),
    _ => '',
  }
  if ($dir | is-empty) { null } else { $dir | path expand }
}

# a copy whose packages an earlier copy holds would list each again, and remove each twice
def --env packCopiesApart [ids: list<string>] {
  if ($ids | length) < 2 or ($env.PACK_OP? | default '') in ['add' 'sync'] {
    return $ids
  }
  mut seen = []
  mut kept = []
  for id in $ids {
    let cached = ($env.PACK_HOMES? | default [] | where id == $id)
    let dir = if ($cached | is-not-empty) {
      $cached | first | get dir
    } else {
      let d = (packInCopy $id { packManagerHome (packCopyBase $id) })
      load-env {PACK_HOMES: (($env.PACK_HOMES? | default []) | append { id: $id, dir: $d })}
      $d
    }
    if $dir == null or $dir not-in $seen {
      $kept = ($kept | append $id)
    }
    if $dir != null {
      $seen = ($seen | append $dir)
    }
  }
  $kept
}

def --env packPull [id: string] {
  let saved = (packCopyEnter $id)
  let base = (packCopyBase $id)
  try {
    if $base == 'go' {
      if (which goup | is-not-empty) and (packGoOwned) {
        packRefresh 'goup'
      }
    } else {
      packRefresh $base
    }
  } catch { |e|
    opRethrowInterrupt $e
    packCopyLeave $saved
    $e.raw
  }
  packCopyLeave $saved
}

def --env packRefreshAll [] {
  for m in (packManagersHere | each { |id| packCopyBase $id } | uniq) { packRefresh $m }
}

def --env packFindFirstIn [managers: list<string>, name: string] {
  for m in $managers {
    if (packClaims $m $name) { return $m }
  }
  null
}

# a `where` would remember nothing: what a check learns inside a closure does not leave it
def --env packClaimsAll [managers: list<string>, name: string] {
  mut every = []
  for m in $managers {
    if (packClaims $m $name) {
      $every = ($every | append $m)
    }
  }
  $every
}

# the first in wut's order is not always the one wanted: gitbin has a release binary, go builds from source
def --env packSearchPick [names: list<string>] {
  let here = (packManagersHere)
  mut claims = {}
  for name in $names {
    let every = (packClaimsAll $here $name)
    if ($every | is-empty) {
      load-env {PACK_UNSERVED: (($env.PACK_UNSERVED? | default []) | append $name)}
    } else {
      $claims = ($claims | upsert $name $every)
    }
  }
  if ($claims | is-empty) {
    return {}
  }
  let claims = $claims
  let ask = ($claims | values | any { |every| ($every | length) > 1 })
  let rows = ($here | each { |m|
    $claims | transpose name every | where { |c| $m in $c.every } | each { |c| { manager: $m, package: $c.name } }
  } | flatten)
  let chosen = if not $ask {
    $rows
  } else {
    opPrint ''
    opPrint '?'
    wutTable ['manager' 'package'] ($rows | enumerate | each { |r| [$"($r.index + 1)\) ($r.item.manager)", $r.item.package] })
    let picked = (wutSelectRead ($rows | length))
    if $picked == null { [] } else { $picked | each { |i| $rows | get ($i - 1) } }
  }
  mut found = {}
  for r in ($chosen | uniq-by package) {
    $found = ($found | upsert $r.manager (($found | get -o $r.manager | default []) | append $r.package))
  }
  $found
}

def --env packRunLoose [manager: string] {
  let key = $"PACK_($env.PACK_OP | str uppercase)_NAMES"
  # the manager function guards on it
  load-env {($key): $env.PACK_LOOSE_NAMES, PACK_MANAGER: $manager}
  packCallManager $manager
  hide-env PACK_MANAGER
}

def --env packCallManager [id: string] {
  let manager = (packCopyBase $id)
  let asked = ($env.PACK_MANAGER? | default null)
  if $asked != null {
    $env.PACK_MANAGER = $manager
  }
  let saved = (packCopyEnter $id)
  try { packCallBase $manager } catch { |e|
    opRethrowInterrupt $e
    packCopyLeave $saved
    $e.raw
  }
  packCopyLeave $saved
  if $asked != null {
    $env.PACK_MANAGER = $asked
  }
}

def --env packCallBase [manager: string] {
  match $manager {
    gitbin => { packGitbin }, cargo => { packCargo }, uv => { packUv }, pnpm => { packPnpm },
    dotnet => { packDotnet },
    bun => { packBun }, deno => { packDeno }, go => { packGo }, cabal => { packCabal }, brew => { packBrew },
    apk => { packApk },
    apt => { packApt }, dnf => { packDnf }, emerge => { packEmerge }, yay => { packPacman }, paru => { packPacman },
    pacman => { packPacman }, xbps => { packXbps }, zypper => { packZypper }, nix => { packNix },
    choco => { packChoco }, scoop => { packScoop }, winget => { packWinget }, _ => {},
  }
}



def packFindWinner [candidates: list] {
  for c in $candidates {
    let m = (packManagerBest $c.manager)
    if $m != null { return { manager: $m, pkg: $c.pkg } }
  }
  null
}

def --env packFindShow [] {
  let parsed = ($env.PACK_FIND? | default '{"groups":{},"remaining":[]}' | from json)
  let groups = (
    $parsed.groups | transpose label candidates
      | each { |g| { label: $g.label, winner: (packFindWinner $g.candidates) } }
      | where { |g| $g.winner != null }
  )
  if ($groups | is-empty) {
    return
  }
  for m in ($groups | group-by { |g| $g.winner.manager } | transpose manager entries) {
    opPrint $m.manager
    for g in $m.entries {
      opPrint $"  ($g.label)"
      opPrint $"    ($g.winner.pkg)"
    }
  }
}

def --env packFindSearch [] {
  let parsed = ($env.PACK_FIND? | default '{"groups":{},"remaining":[]}' | from json)
  let remaining = ($parsed.remaining? | default [])
  if ($remaining | is-empty) {
    return
  }
  let here = (packManagersHere)
  if ($here | is-empty) {
    opPrintWarn $"no manager installed to search for: ($remaining | str join ', ')"
    return
  }

  opPrint '?'
  opPrint $"  ($remaining | str join ', ')"
  opPrint ''
  wutTable ['manager'] ($here | enumerate | each { |m| [$"($m.index + 1)\) ($m.item)"] })
  let picked = (wutSelectRead ($here | length))
  if $picked == null {
    return
  }
  let chosen = ($picked | each { |i| $here | get ($i - 1) })
  $env.PACK_AGREED = '1'
  wutLockHold

  mut byManager = {}
  mut missing = []
  for name in $remaining {
    let every = (packClaimsAll $chosen $name)
    if ($every | is-empty) {
      $missing = ($missing | append $name)
    }
    for m in $every {
      $byManager = ($byManager | upsert $m (($byManager | get -o $m | default []) | append $name))
    }
  }
  opPrint ''
  for m in ($byManager | columns) {
    opPrint $m
    opPrint $"  (($byManager | get $m) | str join ', ')"
  }
  if ($missing | is-not-empty) {
    opPrint '?'
    opPrint $"  ($missing | str join ', ')"
  }
}

def --env packPickPaths [unit: record, provided: record = {}] {
  if not (packOpAsksInstalled) {
    let usable = ($unit.paths | where { |p| (packManagerHere $p.manager) or (packProviderOf $provided $p.manager $unit.group) != null })
    return ($usable | first 1)
  }
  let here = ($unit.paths | where { |p| packManagerHere $p.manager })
  mut held = []
  for p in $here {
    if $p.manager == 'script' {
      if (packScriptNeeded $p.gates) {
        $held = ($held | append $p)
      }
      continue
    }
    let m = (packManagerBest $p.manager)
    mut has = false
    for n in $p.names {
      if (packInstalled $m $n) {
        $has = true
      }
    }
    if $has {
      $held = ($held | append $p)
    }
  }
  $held
}

def packProviderOf [provided: record, manager: string, group: string] {
  $provided | get -o $manager | default [] | where { |g| $g != $group } | get -o 0
}

# the answer grows until it stops changing
def --env packProvided [units: list] {
  mut provided = {}
  loop {
    let known = $provided
    let next = ($units | where { |u|
      ($u.provides? | default [] | is-not-empty) and ($u.paths | any { |p|
        (packManagerHere $p.manager) or (packProviderOf $known $p.manager $u.group) != null
      })
    } | each { |u| $u.provides | each { |m| { manager: $m, group: $u.group } } } | flatten)
    let grown = ($next | group-by manager | transpose manager rows | reduce --fold {} { |e, acc|
      $acc | upsert $e.manager ($e.rows | get group | uniq)
    })
    if ($grown | to json) == ($known | to json) {
      break
    }
    $provided = $grown
  }
  $provided
}

# pnpm's own setup puts node down, so a pnpm install waits for it here or not
def packStaged [details: list] {
  mut staged = ($details | each { |d| $d | insert stage 0 })
  for _ in ($details | enumerate) {
    let known = $staged
    $staged = ($known | each { |d|
      let after = ($known | where group == $d.after | get -o 0.stage)
      $d | update stage (if $after == null { 0 } else { $after + 1 })
    })
  }
  $staged
}

# one that waited is checked again, since what it waited for may have failed
def --env packStageId [d: record] {
  if not $d.waits or (packManagerHere $d.manager) {
    return $d.id
  }
  let alt = ($d.alts | where { |a| packManagerHere $a.manager } | get -o 0)
  if $alt == null {
    opPrintWarn $"($d.group) skipped: ($d.manager) is not here"
    return null
  }
  opPrintWarn $"($d.group): ($d.manager) is not here, using ($alt.manager)"
  $alt.id
}

def --env packPlanRun [] {
  wutAppsLoad (packAppCmds)
  packManagerCheck
  let units = ($env.PACK_PLAN? | default '[]' | from json)

  let provided = (packProvided $units)
  mut detail = []
  mut served = []
  for unit in $units {
    let paths = (packPickPaths $unit $provided)
    if ($paths | is-not-empty) {
      $served = ($served | append $unit.name)
      for path in $paths {
        let here = (packManagerHere $path.manager)
        let alts = ($unit.paths | skip until { |p| $p.id == $path.id } | skip 1 | each { |p| { id: $p.id, manager: $p.manager } })
        $detail = ($detail | append {
          manager: (if $here { packManagerBest $path.manager } else { $path.manager }), group: $unit.group, id: $path.id,
          names: $path.names, pre: ($unit.pre? | default []), post: ($unit.post? | default []),
          files: ($unit.files? | default null),
          after: (packProviderOf $provided $path.manager $unit.group), waits: (not $here), alts: $alts,
        })
      }
    }
  }
  let planned = (packStaged $detail)

  let fellThrough = ($units | each { |u| $u.name } | uniq | where { |n| $n not-in $served })
  let loose = ((packNameList 'PACK_ADD_NAMES') ++ (packNameList 'PACK_REMOVE_NAMES') ++ (packNameList 'PACK_RENEW_NAMES') ++ (packNameList 'PACK_SYNC_NAMES') ++ $fellThrough | uniq)

  # add's search is a round trip per manager per name, so it waits behind '?' until something is picked
  mut resolved = {}
  mut unresolved = []
  if (packOpAsksInstalled) and ($loose | is-not-empty) {
    let here = (packManagersHere)
    for name in $loose {
      let winners = (packClaimsAll $here $name)
      if ($winners | is-empty) {
        $unresolved = ($unresolved | append $name)
      } else {
        for winner in $winners {
          $resolved = ($resolved | upsert $winner (($resolved | get -o $winner | default []) | append $name))
        }
      }
    }
  }
  let looseFor = $resolved
  let deferred = if (packOpAsksInstalled) { [] } else { $loose }
  if ($unresolved | is-not-empty) {
    load-env {PACK_UNSERVED: (($env.PACK_UNSERVED? | default []) | append $unresolved)}
  }

  let planManagers = (($planned | each { |d| $d.manager }) ++ ($looseFor | columns) | uniq)
  if ($planManagers | is-empty) and ($deferred | is-empty) {
    packReport
    if ($unresolved | is-empty) {
      opPrintWarn 'nothing to do'
    }
    return
  }

  if 'PACK_PRINTED' in $env and ($planManagers | is-not-empty) {
    opPrint ''
  }
  for m in $planManagers {
    opPrint $m
    for d in ($planned | where manager == $m) {
      opPrint $"  ($d.group)"
      for step in (packPlanSteps $d) {
        opPrint $"    - ($step)"
      }
    }
    let own = ($looseFor | get -o $m | default [])
    if ($own | is-not-empty) {
      opPrint $"  ($own | str join ', ')"
    }
  }

  mut rows = []
  for m in $planManagers {
    for g in ($planned | where manager == $m | get group | uniq) {
      $rows = ($rows | append { manager: $m, group: $g, package: null })
    }
    for n in ($looseFor | get -o $m | default []) {
      $rows = ($rows | append { manager: $m, group: null, package: $n })
    }
  }
  for n in $deferred {
    $rows = ($rows | append { manager: '?', group: null, package: $n })
  }
  let choices = $rows
  opPrint ''
  wutTable ['manager' 'group' 'package'] ($choices | enumerate | each { |c|
    [$"($c.index + 1)\) ($c.item.manager)", ($c.item.group | default ''), ($c.item.package | default '')]
  })
  let picked = (wutSelectRead ($choices | length))
  if $picked == null {
    return
  }
  $env.WUT_STEP_ASKED = '1'
  let chosenRows = ($picked | each { |i| $choices | get ($i - 1) })
  let chosenLoose = ($chosenRows | where package != null)

  $env.PACK_AGREED = '1'
  wutLockHold
  $env.YES = '1'
  let picked = ($planned | where { |d| $chosenRows | any { |r| $r.manager == $d.manager and $r.group == $d.group } })
  packRunScripts 'pre' ($picked | each { |d| $d.pre } | flatten | uniq-by id)
  if $env.PACK_OP == 'remove' {
    packRunFiles ($picked | get files | compact | uniq-by key)
  }

  mut running = ($chosenLoose | where manager != '?' | group-by manager | transpose manager rows | each { |e|
    { manager: $e.manager, names: ($e.rows | get package) }
  })
  let searched = ($chosenLoose | where manager == '?' | get package)
  if ($searched | is-not-empty) {
    packRefreshAll
    $running = ($running ++ (packSearchPick $searched | transpose manager names))
  }
  let looseRuns = $running

  # post scripts are what put the language itself down
  let stages = ($picked | get stage | uniq | sort)
  let order = if $env.PACK_OP == 'remove' { $stages | reverse } else { $stages }
  mut ranPosts = []
  mut first = true
  for stage in $order {
    if not $first {
      wutPathRefresh
    }
    mut posts = []
    mut files = []
    let inStage = ($picked | where stage == $stage)
    let ordered = if $env.PACK_OP == 'sync' { ($inStage | where manager != 'script') ++ ($inStage | where manager == 'script') } else { $inStage }
    mut filesDone = false
    for d in $ordered {
      if $env.PACK_OP == 'sync' and $d.manager == 'script' and not $filesDone {
        packRunFiles ($files | uniq-by key)
        $filesDone = true
      }
      let id = (packStageId $d)
      if $id == null {
        continue
      }
      wutStep $"($d.manager) ($d.group)"
      let failedBefore = ($env.PACK_FAILED? | default [] | length)
      try {
        packRunUnit $id
      } catch { |e|
        packMarkFailed $id $e
      }
      if ($env.PACK_FAILED? | default [] | length) == $failedBefore {
        $posts = ($posts | append $d.post)
        if $d.files != null {
          $files = ($files | append $d.files)
        }
      }
    }
    if $first {
      for entry in $looseRuns {
        load-env {PACK_LOOSE_NAMES: $entry.names}
        wutStep $"($entry.manager) ($entry.names | str join ', ')"
        try {
          packRunLoose $entry.manager
        } catch { |e|
          packMarkFailed ($entry.names | str join ', ') $e
        }
      }
    }
    $first = false
    if $env.PACK_OP in ['add', 'sync'] and not $filesDone and ($files | is-not-empty) {
      wutPathRefresh
      packRunFiles ($files | uniq-by key)
    }
    let ran = $ranPosts
    let due = ($posts | uniq-by id | where { |p| $p.id not-in $ran })
    if ($due | is-not-empty) {
      wutPathRefresh
      packRunScripts 'post' $due
      $ranPosts = ($ranPosts ++ ($due | get id))
    }
  }
  if ($looseRuns | is-not-empty) and ($picked | is-empty) {
    for entry in $looseRuns {
      load-env {PACK_LOOSE_NAMES: $entry.names}
      wutStep $"($entry.manager) ($entry.names | str join ', ')"
      try {
        packRunLoose $entry.manager
      } catch { |e|
        packMarkFailed ($entry.names | str join ', ') $e
      }
    }
  }
  packReport
}

def packPlanSteps [d: record] {
  let verb = match $env.PACK_OP { add => 'install', remove => 'remove', renew => 'reinstall', _ => $env.PACK_OP }
  let names = if $d.manager == 'script' { $"run (packScriptsShown $d.names $d.group)" } else { $"($verb) ($d.names | str join ', ')" }
  let files = if $d.files != null and $env.PACK_OP in ['add', 'sync', 'remove'] {
    let shown = ($d.files.pairs | each { |p| fileField $p 2 | path basename } | uniq | str join ', ')
    [(if $env.PACK_OP == 'remove' { $"remove ($shown)" } else { $"write ($shown)" })]
  } else { [] }
  let scripts = { |list| if ($list | is-empty) { [] } else { [$"run (packScriptsShown ($list | get id) $d.group)"] } }
  let wait = if $d.waits { [$"after ($d.after)"] } else { [] }
  if $env.PACK_OP == 'remove' {
    (do $scripts $d.pre) ++ $files ++ [$names] ++ (do $scripts $d.post)
  } else {
    $wait ++ (do $scripts $d.pre) ++ [$names] ++ $files ++ (do $scripts $d.post)
  }
}

def packScriptsShown [ids: list<string>, group: string] {
  let own = ($group | split row '/' | last)
  $ids | each { |id|
    let parts = ($id | split row '/')
    if ($parts | length) == 2 and ($parts | first) == $own { $parts | last } else { $id }
  } | str join ', '
}

def --env packRunFiles [files: list] {
  if ($files | is-not-empty) {
    wutStep 'file'
  }
  for f in $files {
    if $env.PACK_OP == 'remove' {
      fileRemoveTool $f.key $f.pairs $f.dirs ($f.links? | default [])
      continue
    }
    if not (fileBinHere $f.key) {
      opPrintWarn $"($f.key) files skipped: ($f.key) not found"
      continue
    }
    try {
      fileSyncTool $f.key $f.pairs $f.dirs $f.perms ($f.links? | default [])
    } catch { |e|
      packMarkFailed $"($f.key) files" $e
    }
  }
}

# the server already dropped one whose desktop is wrong
def packScriptNeeded [s: record] {
  scriptNeeded (packScriptGates $s)
}

def packScriptGates [s: record] {
  {cmds: [], noCmds: [], svcs: [], noSvcs: [], paths: [], noSsh: false} | merge $s | upsert desktop ''
}

def packScriptSkipped [s: record] {
  let short = (scriptShort (packScriptGates $s))
  if ($short | is-not-empty) {
    $"($short | each { |names| $names | str join ' or ' } | str join '; ') not found"
  } else {
    scriptSkip (packScriptGates $s)
  }
}

# gates are asked only when a script is about to run: the install is what put the command there
def --env packRunScripts [stage: string, scripts: list] {
  mut failed = []
  for s in $scripts {
    let tool = ($s.id | split row '/' | first)
    if $stage == 'post' and $tool in $failed {
      opPrintWarn $"($s.id) skipped: an earlier post-install step failed"
      continue
    }
    if not (packScriptNeeded $s) {
      opPrintWarn $"($s.id) skipped: (packScriptSkipped $s)"
      continue
    }
    let parts = ($s.id | split row '/')
    wutStep $"($parts | last) ($parts | drop | str join '/')"
    let succeeded = try {
      packRunUnit $s.id
      true
    } catch { |e|
      packMarkFailed $s.id $e
      false
    }
    if not $succeeded {
      $failed = ($failed | append $tool)
    }
  }
}

def --env packTermPlanRun [names_key: string] {
  packManagerCheck
  let names = (packNameList $names_key)
  if ($names | is-empty) {
    packManagerPlanRun
    return
  }
  let here = (packManagersHere)
  if ($here | is-empty) {
    opPrintWarn 'no manager installed'
    return
  }

  # a term starts a word rather than being a name: `go` under gitbin is goup
  mut hits = {}
  mut entries = {}
  for m in $here {
    let lines = (packInCopy $m { packListedRaw (packCopyBase $m) })
    let matched = ($names | where { |n| packLinesLike $lines $n })
    if ($matched | is-not-empty) {
      $hits = ($hits | upsert $m $matched)
      let shown = ($lines | where { |l| $matched | any { |n| wutWordMatch $l $n } } | each { |l|
        $l | str trim | str replace --all --regex '\s+' ' '
      })
      $entries = ($entries | upsert $m $shown)
    }
  }
  let found = $hits
  let shown = $entries
  let managers = ($found | columns)
  let missing = ($names | where { |n| not ($managers | any { |m| $n in ($found | get $m) }) })

  if ($managers | is-empty) {
    opPrintWarn $"no manager has installed: ($names | str join ', ')"
    return
  }

  if 'PACK_PRINTED' in $env {
    opPrint ''
  }
  for m in $managers {
    opPrint $m
    for e in ($shown | get $m) {
      opPrint $"  ($e)"
    }
  }
  if ($missing | is-not-empty) {
    opPrintWarn $"no manager has installed: ($missing | str join ', ')"
  }

  opPrint ''
  wutTable ['manager'] ($managers | enumerate | each { |m| [$"($m.index + 1)\) ($m.item)"] })
  let picked = (wutSelectRead ($managers | length))
  if $picked == null {
    return
  }
  let chosen = ($picked | each { |i| $managers | get ($i - 1) })

  $env.PACK_AGREED = '1'
  wutLockHold
  for m in $chosen {
    load-env {($names_key): ($found | get $m)}
    try {
      packCallManager $m
    } catch { |e|
      packMarkFailed $m $e
    }
  }
  packReport
}

# never by what its name resolves to, which can be another manager's copy. a refused self update is how a copy something else owns answers
def --env packSelfUpdate [what: string, path: string, args: list<string>] {
  let bin = $path
  if not ($bin | path exists) {
    return
  }
  $env.PACK_PRINTED = '1'
  opPrintCmd $bin ...$args
  if 'DRYRUN' in $env {
    return
  }
  let updated = (try { run-external $bin ...$args; true } catch { |e| opRethrowInterrupt $e; false })
  if not $updated {
    opPrintWarn $"($what) did not update itself: its self update may be off, or it refused"
  }
}

def packAppCmds [] {
  let files = ($env.PACK_FILES? | default '[]' | from json | each { |f| $f.key })
  let plan = ($env.PACK_PLAN? | default '[]' | from json)
  let scripts = ($env.PACK_SCRIPTS? | default '[]' | from json)
  $files ++ (wutGateCmds $plan) ++ (wutGateCmds $scripts) | uniq
}

def packScriptsHere [] {
  $env.PACK_SCRIPTS? | default '[]' | from json | where { |s| packScriptNeeded $s }
}

def packScriptRow [s: record, rows: list<string>] {
  if ($env.PACK_OP? | default '') != 'sync' {
    return null
  }
  let copies = ($rows | where { |id| (packCopyBase $id) in ($s.provides? | default []) })
  let dir = (scriptExistingPath ...$s.paths | default '' | path dirname)
  $copies | where { |id| ($dir | is-not-empty) and ((packCopyAt $id | path expand) == $dir) } | get -o 0 | default ($copies | get -o 0)
}

def --env packManagerPlanRun [] {
  wutAppsLoad (packAppCmds)
  packManagerCheck
  let managers = (packManagersHere)
  let scripts = (packScriptsHere)
  let inRows = ($scripts | where { |s| packScriptRow $s $managers | is-not-empty })
  let rest = ($scripts | where { |s| $s not-in $inRows })
  let files = ($env.PACK_FILES? | default '[]' | from json | where { |f| fileBinHere $f.key })
  let here = ($managers ++ (if ($files | is-empty) { [] } else { ['file'] }) ++ (if ($rest | is-empty) { [] } else { ['script'] }))
  if ($here | is-empty) {
    opPrintWarn 'no manager installed'
    return
  }

  if 'PACK_PRINTED' in $env {
    opPrint ''
  }
  mut chosen = $here
  if 'PACK_AGREED' not-in $env {
    let summary = ($here | each { |m|
      let lines = match $m {
        'script' => [($rest | get id | each { |id| $id | split row '/' | first } | sort | str join ', ')],
        'file' => [($files | get key | sort | str join ', ')],
        _ => (if ($inRows | any { |s| (packScriptRow $s $managers) == $m }) { ['updates itself first'] } else { [] }),
      }
      if ($lines | is-empty) { null } else { {row: (packCopyBase $m), lines: $lines} }
    } | compact)
    if ($summary | is-not-empty) {
      for e in $summary {
        opPrint $e.row
        for l in $e.lines {
          opPrint $"  ($l)"
        }
      }
      opPrint ''
    }
    let home = ($env.HOME? | default $nu.home-dir)
    wutTable ['manager' 'path'] ($here | enumerate | each { |m|
      if $m.item in ['script' 'file'] {
        [$"($m.index + 1)\) ($m.item)", '']
      } else {
        let at = (packCopyAt $m.item)
        [$"($m.index + 1)\) (packCopyBase $m.item)", (if ($at | str starts-with $home) { $at | str replace $home '~' } else { $at })]
      }
    })
    let picked = (wutSelectRead ($here | length))
    if $picked == null {
      return
    }
    $chosen = ($picked | each { |i| $here | get ($i - 1) })
    $env.WUT_STEP_ASKED = '1'
  }

  $env.PACK_AGREED = '1'
  wutLockHold
  if ($scripts | is-not-empty) {
    $env.YES = '1'
  }
  for m in $chosen {
    if $m == 'file' {
      packRunFiles $files
      continue
    }
    if $m == 'script' {
      packRunScripts $env.PACK_OP $rest
      continue
    }
    packRunScripts $env.PACK_OP ($inRows | where { |s| (packScriptRow $s $managers) == $m })
    wutStep (packCopyBase $m)
    load-env {PACK_MANAGER: $m}
    try {
      if $env.PACK_OP == 'pull' { packPull $m } else { packCallManager $m }
    } catch { |e|
      packMarkFailed $m $e
    }
    hide-env PACK_MANAGER
  }
  packReport
}

def packSkip [declared: string, probe?: string] {
  # the outer parens are load-bearing: a bare multi-line expression ends at the first newline
  (
    (which ($probe | default $declared) | is-empty) or
    ('PACK_MANAGER' in $env and $env.PACK_MANAGER != $declared) or
    ('PACK_OP' not-in $env) or
    (packNothingToDo)
  )
}

# gitbin states its own, narrower rule
def --env packRefreshForOp [manager: string] {
  if $env.PACK_OP in ['add', 'info', 'outdated', 'renew', 'sync'] {
    packRefresh $manager
  }
}

def packNothingToDo [] {
  match $env.PACK_OP {
    add => ((packNameList 'PACK_ADD_NAMES') | is-empty),
    remove => ((packNameList 'PACK_REMOVE_NAMES') | is-empty),
    renew => ((packNameList 'PACK_RENEW_NAMES') | is-empty),
    _ => false,
  }
}

def --env packMutate [names_key: string, cmds: list<string>, each: bool] {
  let names = (packNameList $names_key)
  if ($names | is-empty) {
    return
  }
  for g in (packNameGroups $names) {
    if $each {
      for n in $g.names { packOpStrict ($cmds ++ $g.flags ++ [$n]) }
    } else {
      packOpStrict ($cmds ++ $g.flags ++ $g.names)
    }
  }
  load-env {($names_key): []}
}

def --env packMarkFailed [what: string, e: record] {
  opRethrowInterrupt $e
  load-env {PACK_FAILED: (($env.PACK_FAILED? | default []) | append $"($what): ($e.msg | lines | first)")}
}

def packReport [] {
  let unserved = ($env.PACK_UNSERVED? | default [])
  let failed = ($env.PACK_FAILED? | default [])
  if ($unserved | is-not-empty) {
    if (packOpAsksInstalled) {
      opPrintWarn $"no manager has installed: ($unserved | str join ', ')"
    } else {
      opPrintWarn $"no manager had: ($unserved | str join ', ')"
    }
  }
  if ($failed | is-not-empty) {
    opPrintErr 'failed:'
    for f in $failed { opPrintErr $"  ($f)" }
  }
  if ($failed | is-not-empty) {
    exit 1
  }
}

# an install that fails has to reach the caller
def --env packOpStrict [cmds: list<string>] {
  $env.PACK_PRINTED = '1'
  opPrintMaybeRunCmd ...$cmds
}

def --env packOp [cmds: list<string>] {
  $env.PACK_PRINTED = '1'
  opPrintCmd try '{' ...$cmds '}'
  opMaybeRunCmd try '{' ...$cmds '}' $PACK_TRY_CATCH
}

def --env packOpAdd [cmds: list<string>, --each] {
  packMutate PACK_ADD_NAMES $cmds $each
}

def --env packInfoNames [] {
  let map = ($env.PACK_INFO_MAP? | default '{}' | from json)
  let manager = ($env.PACK_MANAGER? | default '')
  let keys = (if $manager in $PACK_PACMAN_FAMILY { $PACK_PACMAN_FAMILY } else { [$manager] })
  mut declared = []
  for k in $keys {
    $declared = ($declared ++ ($map | get -o $k | default []))
  }
  ($declared | uniq) ++ (packNameList 'PACK_INFO_NAMES')
}

def --env packOpInfo [cmds: list<string>] {
  for term in (packInfoNames) {
    packDo ($cmds ++ [$term])
  }
}

def --env packOpList [cmds: list<string>] {
  packFiltered $cmds (packNameList 'PACK_LIST_NAMES')
}

def --env packOpOutdated [cmds: list<string>] {
  packFiltered $cmds (packNameList 'PACK_OUTDATED_NAMES')
}

def --env packOpRemove [cmds: list<string>, --each] {
  packMutate PACK_REMOVE_NAMES $cmds $each
}

def --env packOpRenew [cmds: list<string>, --each] {
  packMutate PACK_RENEW_NAMES $cmds $each
}

# `deno install --force`, `pacman --sync --needed` and `choco upgrade` install a name they do not find
def --env packSyncNames [] {
  let names = (packNameList 'PACK_SYNC_NAMES')
  let manager = ($env.PACK_MANAGER? | default '')
  if ($names | is-empty) or ($manager | is-empty) {
    return $names
  }
  mut held = []
  for n in $names {
    if (packInstalled $manager $n) {
      $held = ($held | append $n)
    }
  }
  $held
}

def --env packOpSync [cmdsNoArgs: list<string>, cmds: list<string>, --each] {
  let asked = (packNameList 'PACK_SYNC_NAMES')
  if ($asked | is-empty) {
    packOp $cmdsNoArgs
    return
  }
  for g in (packNameGroups (packSyncNames)) {
    if $each {
      for n in $g.names {
        packOp ($cmds ++ $g.flags ++ [$n])
      }
    } else {
      packOp ($cmds ++ $g.flags ++ $g.names)
    }
  }
}

