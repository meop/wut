# cabal builds a package from hackage into its store and links the package's executables into a bin dir, so a name
# with no version installs the newest release ghc can build. -z: a cabal.project above the cwd would otherwise make
# the install about that project
def packCabalInstall [] {
  [cabal install --ignore-project --install-method=symlink]
}

# the newest release the index has, which `cabal update` refreshes. `cabal list` takes a name as a substring, oldest
# release first. empty when the index does not have it
def packCabalLatest [name: string] {
  let res = (do { cd ($env.HOME? | default $nu.home-dir); packComplete [cabal list --simple-output $name] })
  let versions = ($res.stdout | lines | parse '{name} {version}' | where name == $name | get version)
  $versions | last 1 | get -o 0 | default ''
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

# whether a tool needs building again: a newer release, or the same one built by a ghc other than this cabal's. a
# haskell executable carries the libraries its ghc built, so only a rebuild gets the new ghc's
def packCabalBehind [tool: record, latest: string, ghc: string] {
  (($latest | is-not-empty) and (packVersionNewer $latest $tool.version)) or (
    ($ghc | is-not-empty) and $tool.ghc != $ghc
  )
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
        packGhcupMove $ghcup 'ghc' $t.version $newest (do $isSet $t)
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
      packGhcupMove $ghcup $tool $current $recommended true
    }
  }
}

def --env packGhcupMove [ghcup: string, tool: string, from: string, to: string, set: bool] {
  let install = ([$ghcup install $tool $to] ++ (if $set { [--set] } else { [] }))
  packOp ($install ++ [';' $ghcup rm $tool $from])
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
        let latest = (packCabalLatest $t.package)
        if ($latest | is-not-empty) and (packVersionNewer $latest $t.version) {
          opPrint $"($t.package) ($t.version) -> ($latest)"
        } else if (packCabalBehind $t '' $ghc) {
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
      for t in $tools {
        if (packCabalBehind $t (packCabalLatest $t.package) $ghc) {
          packOp ((packCabalInstall) ++ [--overwrite-policy=always $"--installdir=($t.dir)" $t.package])
        }
      }
    }
    tidy => {
      packGhcupTidy
    }
  }
}
