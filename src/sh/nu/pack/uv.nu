# each install, then again for every link to it, under the install's key
def --env packUvListing [] {
  let res = (packAsk [uv python list --only-installed --managed-python --output-format json])
  if $res.exit_code != 0 {
    return []
  }
  $res.stdout | from json
}

def --env packUvPythons [] {
  packUvListing | uniq-by key
}

# `python` follows the newest python, `python3` the newest 3, `python3.14` the newest 3.14; one naming a patch stays on it
# a link uv does not own is not listed
def --env packUvLinks [listing: list<any>] {
  let bin = (packAsk [uv python dir --bin] | get stdout | str trim)
  if ($bin | is-empty) {
    return []
  }
  let at = ($bin | path expand)
  $listing | where { |p| ($p.path | path dirname | path expand) == $at } | each { |p|
    let name = ($p.path | path basename)
    let m = ($name | parse --regex '^python(?<pin>\d+(?:\.\d+){0,2})?(?:\.exe)?$' | get -o 0)
    if $m == null {
      null
    } else {
      let pin = ($m.pin | default '' | split row '.' | where { |s| $s | is-not-empty } | into int)
      { name: $name, pin: $pin, key: $p.key, version: $p.version_parts }
    }
  } | compact
}

# the home its pyvenv.cfg names
def --env packUvToolHomes [] {
  let dir = (packAsk [uv tool dir] | get stdout | str trim)
  if ($dir | is-empty) or not ($dir | path exists) {
    return []
  }
  ls $dir | where type == dir | each { |d|
    let cfg = ($d.name | path join pyvenv.cfg)
    let home = if ($cfg | path exists) {
      open --raw $cfg | lines | parse --regex '^home\s*=\s*(?<v>.+)$' | get -o 0.v | default '' | str trim
    } else { '' }
    { name: ($d.name | path basename), home: $home }
  }
}

# a tool on a distro's python moves with the distro, and breaks when the distro moves its minor
def --env packUvHeld [] {
  let pythons = (packAsk [uv python dir] | get stdout | str trim)
  let off = (packUvToolHomes | where { |t| not (packUnder $t.home $pythons) })
  if ($off | is-not-empty) {
    let what = if ($off | length) == 1 { 'a tool runs' } else { 'tools run' }
    return (packHeld $"($what) on a python uv does not manage" [
      ...($off | each { |t| $"($t.name) ($t.home)" })
      $"uv tool install --reinstall --managed-python ($off | get name | str join ' ')"
    ])
  }
  packHeld
}

# a venv uv made runs through the minor's own link (cpython-3.14-...); what a project's venv rests on is not known, so a python with a link stays
def --env packUvPythonTidy [] {
  let dir = (packAsk [uv python dir] | get stdout | str trim | path expand --no-symlink)
  let listing = (packUvListing)
  let linked = ($listing | where { |p|
    not ($p.path | path expand --no-symlink | str starts-with (($dir | path join $p.key) + (char path_sep)))
  } | get key)
  for p in ($listing | uniq-by key | where { |p| $p.key not-in $linked }) {
    packOp [uv python uninstall $p.key]
  }
}

# asked of the downloads list, so a dry run plans what the sync will do
def --env packUvReleases [] {
  let res = (packAsk [uv python list --output-format json])
  if $res.exit_code != 0 {
    return []
  }
  $res.stdout | from json | default []
    | where { |p| $p.implementation == 'cpython' and $p.variant == 'default' and $p.version =~ '^\d+\.\d+\.\d+$' }
    | get version_parts
}

def packUvOrder [v: record] {
  [$v.major $v.minor $v.patch] | each { |n| $n | fill --alignment right --character '0' --width 6 } | str join
}

def packUvAhead [releases: list<any>, link: record] {
  let newest = ($releases
    | where { |v| $link.pin | enumerate | all { |e| ([$v.major $v.minor $v.patch] | get $e.index) == $e.item } }
    | sort-by { |v| packUvOrder $v } | last 1 | get -o 0)
  if $newest != null and (packUvOrder $newest) > (packUvOrder $link.version) { $newest } else { null }
}

# null where there is none
def --env packUvTopMinor [] {
  let top = (packUvLinks (packUvListing) | where { |l| $l.pin | is-empty } | get -o 0)
  if $top == null { null } else { $"($top.version.major).($top.version.minor)" }
}

# a pythonX link moves only through `install --default`, which takes the bare link along, so the bare link is set last. a pythonX with no bare link was taken apart by hand, and is left
def --env packUvMoveLinks [] {
  packOp [uv python upgrade]
  let links = (packUvLinks (packUvListing))
  if ($links | is-empty) {
    return null
  }
  let releases = (packUvReleases)
  let top = ($links | where { |l| $l.pin | is-empty } | get -o 0)
  let majors = ($links | where { |l| ($l.pin | length) == 1 } | each { |l|
    let to = (packUvAhead $releases $l)
    if $to == null { null } else { $l | insert to $to }
  } | compact | sort-by { |l| $l.to.major })
  if $top == null {
    return null
  }
  let topTo = (packUvAhead $releases $top | default $top.version)
  for l in ($majors | where { |l| $l.to.major != $topTo.major }) {
    packOp [uv python install --default $"($l.to.major).($l.to.minor)"]
  }
  if ($majors | is-not-empty) or (packUvOrder $topTo) != (packUvOrder $top.version) {
    packOp [uv python install --default $"($topTo.major).($topTo.minor)"]
  }
  $"($topTo.major).($topTo.minor)"
}

def --env packUv [] {
  let cmd = 'uv'
  if (packSkip $cmd) {
    return
  }


  # uv has no per-tool info, but each tool is a venv under `uv tool dir`/<name>, so pip show on its interpreter reports what is installed
  def getToolPython [name: string] {
    let dir = [(^$cmd tool dir | str trim) $name] | path join
    if $nu.os-info.name == windows {
      [$dir Scripts python.exe] | path join
    } else {
      [$dir bin python] | path join
    }
  }

  match $env.PACK_OP {
    add => {
      # never a distro's python, which would move under the tool
      packOpAdd [$cmd tool install --managed-python] --each
    }
    info => {
      for term in (packInfoNames) {
        let python = (getToolPython $term)
        if ($python | path exists) {
          packOp [$cmd pip show --python $python $term]
        } else {
          packPypiInfo $term
        }
      }
    }
    list => {
      packOpList (packListCmd $cmd)
    }
    remove => {
      packOpRemove [$cmd tool uninstall]
    }
    renew => {
      packOpRenew [$cmd tool install --reinstall --managed-python] --each
    }
    sync => {
      # a tool's venv stays on its python through `tool upgrade` unless given another. a machine with no python of uv's is not given one
      let bare = ((packNameList 'PACK_SYNC_NAMES') | is-empty)
      let minor = if $bare { packUvMoveLinks } else { packUvTopMinor }
      let upgrade = if $minor == null { [] } else { [--managed-python --python $minor] }
      packOpSync [$cmd tool upgrade --all ...$upgrade] [$cmd tool upgrade ...$upgrade]
    }
    tidy => {
      packUvPythonTidy
      packOp [$cmd cache clean]
    }
  }
}
