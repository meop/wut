# cabal builds a package from hackage into its store and links the package's executables into a bin dir. -z: a
# cabal.project above the cwd would otherwise make the install about that project
def packCabalInstall [] {
  [cabal install --ignore-project --install-method=symlink]
}

# the release a sync would move a tool to, as cabal's solver picks it: the newest one newer than the tool's that this
# ghc can build, from the index `cabal update` refreshes. empty when there is none. asked with a constraint, since
# unasked the solver keeps a release already in the store. -v2 is the one output that names the release picked, even
# where the store already holds its build
def --env packCabalNewer [tool: record] {
  let cmds = [cabal install --ignore-project --dry-run -v2 --constraint $"($tool.package) > ($tool.version)" $tool.package]
  $env.PACK_PRINTED = '1'
  opPrintCmd ...$cmds
  let res = (do { cd ($env.HOME? | default $nu.home-dir); packComplete $cmds })
  if $res.exit_code != 0 {
    return ''
  }
  let pattern = $"^Component graph for ($tool.package)-\(?<version>[0-9.]+\):"
  $"($res.stdout)\n($res.stderr)" | lines | parse --regex $pattern | get -o 0.version | default ''
}

# a version as a list of numbers, so two can be put in order. ghcup spells a revision of a release with -r1
def packVersionParts [version: string] {
  $version | split row '-' | first | split row '.' | each { |p| try { $p | into int } catch { |e| opRethrowInterrupt $e; 0 } }
}

def packVersionNewer [a: string, b: string] {
  let x = (packVersionParts $a)
  let y = (packVersionParts $b)
  for i in 0..<([($x | length) ($y | length)] | math max) {
    let p = ($x | get -o $i | default 0)
    let q = ($y | get -o $i | default 0)
    if $p != $q {
      return ($p > $q)
    }
  }
  false
}

# a release built by a ghc other than this cabal's is behind as well: a haskell executable carries the libraries its
# ghc built, so only a rebuild gets the new ghc's
def packCabalRebuilt [tool: record, ghc: string] {
  ($ghc | is-not-empty) and $tool.ghc != $ghc
}

# windows makes a link for anyone but an administrator only with developer mode on
def --env packWindowsLinks [] {
  let res = (packAsk [reg query 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' /v AllowDevelopmentWithoutDevLicense])
  $res.exit_code == 0 and ($res.stdout | str contains '0x1')
}

# cabal and the ghc it builds with are one install: ghcup's side by side in its bin dir, or a distro's. compared by the
# dir PATH found each in, since ghcup's are links into versioned dirs of their own
def --env packCabalHeld [] {
  let cabal = (which cabal | get -o 0.path)
  let ghc = (which ghc | get -o 0.path)
  if $ghc == null {
    return (packHeld 'no ghc on PATH' [$"cabal ($cabal)"])
  }
  if ($ghc | path dirname) != ($cabal | path dirname) {
    return (packHeld "ghc is another install's" [$"cabal ($cabal)" $"ghc ($ghc)"])
  }
  let res = (packAsk [ghc --numeric-version] --home)
  if $res.exit_code != 0 {
    return (packHeld 'ghc does not run' [$"ghc ($ghc)"])
  }
  # where cabal keeps its store and links is its own answer, and only `cabal path` gives it
  if (packAsk [cabal path] --home).exit_code != 0 {
    return (packHeld 'cabal does not say where it keeps its tools: `cabal path` is in cabal 3.12 and newer' [
      $"cabal ($cabal)"
    ])
  }
  if $nu.os-info.name == 'windows' and not (packWindowsLinks) {
    return (packHeld 'cabal links its tools, and windows makes links only with developer mode on' [
      'Settings > System > For developers > Developer Mode'
    ])
  }
  packHeld
}

# ghcup's raw listing: one tool version a line, its tags after it
def --env packGhcupList [ghcup: string, args: list<string>] {
  let res = (packComplete ([$ghcup list --raw-format] ++ $args))
  $res.stdout | lines | each { |l| $l | str trim | split row ' ' } | where { |f| ($f | length) >= 2 } | each { |f|
    { tool: ($f | get 0), version: ($f | get 1), tags: ($f | get -o 2 | default '' | split row ',') }
  }
}

# ghcup, where the cabal on PATH is one it put down: in the bin dir ghcup says is its own. by the dir PATH found cabal
# in, not by what it links to: ghcup's cabal is a link into ghcup's own tree, and a ghcup beside a distro's cabal has
# a bin dir of its own somewhere else
def --env packGhcupPath [] {
  let cabal = (which cabal | get -o 0.path)
  let ghcup = (which ghcup | get -o 0.path)
  if $cabal == null or $ghcup == null {
    return null
  }
  let res = (packComplete [$ghcup whereis bindir])
  let bindir = ($res.stdout | str trim)
  if $res.exit_code == 0 and ($bindir | is-not-empty) and ($bindir | path expand) == ($cabal | path dirname | path expand) {
    $ghcup
  } else {
    null
  }
}

# ghcup is to cabal what goup is to go: it puts down ghc, cabal, hls and stack, and is no package manager. it keeps no
# channel, so where the cabal on PATH is its own, each installed ghc moves to the newest patch of its own release, the
# way rustup moves a 1.99 toolchain, and the one that was set stays set. cabal, hls and stack move up to the version
# ghcup recommends, never down from one set newer by hand. each moves in place: the version it moved from goes, and
# only once the new one is in
def --env packGhcupUpdate [] {
  let ghcup = (packGhcupPath)
  if $ghcup == null {
    return
  }
  packSelfUpdate 'ghcup' $ghcup [upgrade]
  $env.PACK_PRINTED = '1'
  opPrintCmd $ghcup list --raw-format --show-criteria installed
  let installed = (packGhcupList $ghcup [--show-criteria installed])
  let set = (packGhcupList $ghcup [--show-criteria set])
  let isSet = { |t| $set | any { |s| $s.tool == $t.tool and $s.version == $t.version } }
  let ghcs = ($installed | where tool == ghc)
  if ($ghcs | is-not-empty) {
    opPrintCmd $ghcup list --raw-format --tool ghc --show-criteria available
    let available = (packGhcupList $ghcup [--tool ghc --show-criteria available] | get version)
    for t in $ghcs {
      let release = ($t.version | split row '.' | first 2 | str join '.')
      let newest = (
        $available | where { |v| ($v | split row '.' | first 2 | str join '.') == $release }
          | reduce --fold $t.version { |v, best| if (packVersionNewer $v $best) { $v } else { $best } }
      )
      if $newest != $t.version {
        packGhcupMove $ghcup 'ghc' $t.version $newest (do $isSet $t) ($installed | any { |i| $i.tool == ghc and $i.version == $newest })
      }
    }
  }
  for tool in [cabal hls stack] {
    let current = ($set | where tool == $tool | get -o 0.version)
    if $current == null {
      continue
    }
    let recommended = (
      packGhcupList $ghcup [--tool $tool --show-criteria available] | where { |a| 'recommended' in $a.tags }
        | get -o 0.version
    )
    if $recommended != null and (packVersionNewer $recommended $current) {
      packGhcupMove $ghcup $tool $current $recommended true ($installed | any { |i| $i.tool == $tool and $i.version == $recommended })
    }
  }
}

# a version already installed is set rather than installed again: ghcup skips an install it already has, --set and all
def --env packGhcupMove [ghcup: string, tool: string, from: string, to: string, set: bool, have: bool] {
  let put = if not $have {
    [$ghcup install $tool $to] ++ (if $set { [--set] } else { [] }) ++ [';']
  } else if $set {
    [$ghcup set $tool $to ';']
  } else {
    []
  }
  packOp ($put ++ [$ghcup rm $tool $from])
}

# ghcup keeps its downloads, a failed install's leftovers, and an hls for a ghc that is gone until its own gc
def --env packGhcupTidy [] {
  let ghcup = (packGhcupPath)
  if $ghcup != null {
    packOp [$ghcup gc --cache --tmpdirs --hls-no-ghc]
  }
}

def --env packCabal [] {
  let cmd = 'cabal'
  if (packSkip $cmd) {
    return
  }

  packRefreshForOp $cmd

  match $env.PACK_OP {
    add => {
      for n in (packNameList 'PACK_ADD_NAMES') {
        packOpStrict ((packCabalInstall) ++ [$n])
      }
      load-env {PACK_ADD_NAMES: []}
    }
    info => {
      for term in (packInfoNames) {
        packDoIn ($env.HOME? | default $nu.home-dir) [$cmd info $term]
      }
    }
    list => {
      let terms = (packNameList 'PACK_LIST_NAMES')
      for t in (packCabalTools | uniq-by package dir) {
        if ($terms | is-empty) or ($terms | any { |term| wutWordMatch $t.package $term }) {
          opPrint $"($t.package) ($t.version)"
        }
      }
    }
    outdated => {
      let terms = (packNameList 'PACK_OUTDATED_NAMES')
      let ghc = (packCabalPaths | get -o compiler-id | default '')
      for t in (packCabalTools | uniq-by package dir) {
        if ($terms | is-not-empty) and not ($terms | any { |term| wutWordMatch $t.package $term }) {
          continue
        }
        let newer = (packCabalNewer $t)
        if ($newer | is-not-empty) {
          opPrint $"($t.package) ($t.version) -> ($newer)"
        } else if (packCabalRebuilt $t $ghc) {
          opPrint $"($t.package) ($t.version) ($t.ghc) -> ($ghc)"
        }
      }
    }
    remove => {
      # cabal has no uninstall: a package's executables are links into its store, which keeps the build
      let tools = (packCabalTools)
      for n in (packNameList 'PACK_REMOVE_NAMES') {
        for t in ($tools | where { |t| packCabalNamed $t $n }) {
          packOpStrict [rm $t.bin]
        }
      }
      load-env {PACK_REMOVE_NAMES: []}
    }
    sync => {
      # an install is cabal's update, so the packages are what its links say it holds, narrowed by what was asked
      # for, each put back in the dir its links are in
      let asked = (packNameList 'PACK_SYNC_NAMES')
      if ($asked | is-empty) {
        packGhcupUpdate
      }
      let ghc = (packCabalPaths | get -o compiler-id | default '')
      let tools = (
        packCabalTools | where { |t| ($asked | is-empty) or ($asked | any { |n| packCabalNamed $t $n }) }
          | uniq-by package dir
      )
      # the release is named, since unasked the solver keeps the one the store already has
      for t in $tools {
        let newer = (packCabalNewer $t)
        if ($newer | is-not-empty) or (packCabalRebuilt $t $ghc) {
          let release = if ($newer | is-not-empty) { $newer } else { $t.version }
          packOp ((packCabalInstall) ++ [--overwrite-policy=always $"--installdir=($t.dir)" $"($t.package)-($release)"])
        }
      }
    }
    tidy => {
      packGhcupTidy
    }
  }
}
