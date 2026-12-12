# `go install` refuses a bare path outside a module, so a name with no version gets @latest
def packGoVersioned [name: string] {
  if ($name | str contains '@') { $name } else { $"($name)@latest" }
}

# empty when the proxy cannot say
def packGoLatest [tool: record] {
  ^go list -m -f '{{.Version}}' $"($tool.module)@latest" | complete | get stdout | str trim
}

# asked from the home dir: go answers for a go.mod above the cwd, which `go install path@latest` does not read
def packGoToolchain [] {
  do { cd ($env.HOME? | default $nu.home-dir); ^go env GOVERSION | complete | get stdout | str trim }
}

# an experiment (go1.27.2-X:nodwarf5) is not part of its release, an rc comes before its release, and a devel build is 0
def packGoRelease [toolchain: string] {
  let m = ($toolchain | parse --regex '^go(?<major>\d+)\.(?<minor>\d+)(?:\.(?<patch>\d+))?(?<pre>rc|beta)?' | get -o 0)
  if $m == null {
    return 0
  }
  let release = (($m.major | into int) * 1000000 + ($m.minor | into int) * 1000 + ($m.patch | default '0' | into int))
  $release * 2 + (if $m.pre == null { 1 } else { 0 })
}

# older, not different: with GOTOOLCHAIN=auto a tool may be built by a newer toolchain go downloaded
def packGoOlder [built: string, toolchain: string] {
  let release = (packGoRelease $built)
  $release > 0 and $release < (packGoRelease $toolchain)
}

def packGoupGo [] {
  let ext = if $nu.os-info.name == 'windows' { '.exe' } else { '' }
  [($env.HOME? | default $nu.home-dir) .goup bin $"go($ext)"] | path join
}

# by the directory PATH found it in, not by what it links to: goup's go is a shim
def packGoOwned [] {
  let go = (which go | get -o 0.path)
  $go != null and ($go | path dirname) == (packGoupGo | path dirname)
}

def --env packGoHeld [] {
  let go = (which go | get -o 0.path)
  let gofmt = (which gofmt | get -o 0.path)
  if $gofmt != null and ($gofmt | path dirname) != ($go | path dirname) {
    return (packHeld "gofmt is another install's" [$"go ($go)" $"gofmt ($gofmt)"])
  }
  let res = (packAsk [go env GOVERSION] --home)
  if $res.exit_code != 0 {
    return (packHeld 'go does not run' [$"go ($go)"])
  }
  packHeld
}

# a go another manager delivered is that manager's to update, even with a goup on PATH beside it
def --env packGoupUpdate [] {
  let goup = (which goup | get -o 0.path)
  if $goup != null and (packGoOwned) {
    packRefresh 'goup'
    packSelfUpdate 'goup' $goup [sync]
  }
}

# goup keeps its downloads and failed installs' leftovers until its own tidy
def --env packGoupTidy [] {
  if (which goup | is-not-empty) {
    packOp [goup tidy]
  }
}

def --env packGo [] {
  let cmd = 'go'
  if (packSkip $cmd) {
    return
  }


  match $env.PACK_OP {
    add => {
      for n in (packNameList 'PACK_ADD_NAMES') {
        packOpStrict [$cmd install (packGoVersioned $n)]
      }
      load-env {PACK_ADD_NAMES: []}
    }
    info => {
      let tools = (packGoTools)
      for term in (packInfoNames) {
        let tool = ($tools | where { |t| packGoNamed $t $term } | get -o 0)
        if $tool != null {
          packDo [$cmd version -m $tool.bin]
        } else {
          packDo [$cmd list -m -json (packGoVersioned $term)]
        }
      }
    }
    list => {
      # a wut function does not exist in the fresh `nu -c` packOpList runs
      let terms = (packNameList 'PACK_LIST_NAMES')
      for t in (packGoTools) {
        if ($terms | is-empty) or ($terms | any { |term| wutWordMatch $t.path $term }) {
          opPrint $"($t.path) ($t.version)"
        }
      }
    }
    outdated => {
      let terms = (packNameList 'PACK_OUTDATED_NAMES')
      let toolchain = (packGoToolchain)
      for t in (packGoTools) {
        if ($terms | is-not-empty) and not ($terms | any { |term| wutWordMatch $t.path $term }) {
          continue
        }
        let latest = (packGoLatest $t)
        if ($latest | is-not-empty) and $latest != $t.version {
          opPrint $"($t.path) ($t.version) -> ($latest)"
        } else if (packGoOlder $t.go $toolchain) {
          opPrint $"($t.path) ($t.version) ($t.go) -> ($toolchain)"
        }
      }
    }
    remove => {
      let tools = (packGoTools)
      for n in (packNameList 'PACK_REMOVE_NAMES') {
        for t in ($tools | where { |t| packGoNamed $t $n }) {
          packOpStrict [rm $t.bin]
        }
      }
      load-env {PACK_REMOVE_NAMES: []}
    }
    sync => {
      # go's install is its update, so it would install a name it does not have
      let asked = (packNameList 'PACK_SYNC_NAMES')
      if ($asked | is-empty) {
        packGoupUpdate
      }
      let tools = (packGoTools | where { |t| ($asked | is-empty) or ($asked | any { |n| packGoNamed $t $n }) })
      # a build is free only while go's caches hold the last one, so a current tool is left alone; one an older toolchain built is not, since only a rebuild gets go's standard library fixes
      let toolchain = (packGoToolchain)
      for t in $tools {
        if not (packGoOlder $t.go $toolchain) and (packGoLatest $t) == $t.version {
          continue
        }
        packOp [$cmd install $"($t.path)@latest"]
      }
    }
    tidy => {
      packGoupTidy
      # the build cache trims itself; the module cache keeps every download until cleaned
      packOp [$cmd clean -modcache]
    }
  }
}
