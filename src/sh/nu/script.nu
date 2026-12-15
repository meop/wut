def scriptHasCmd [...cmds: string] {
  $cmds | any { |cmd| wutHas $cmd }
}

# has_cmd's entries, each as the commands any one of which meets it
def scriptCmdNeeds [cmds: list] {
  $cmds | each { |c| if ($c | describe | str starts-with 'list') { $c } else { [$c] } }
}



# sc.exe exit 1060 is no such service
def scriptHasSvc [...svcs: string] {
  $svcs | any { |s|
    match $nu.os-info.name {
      'windows' => ((^sc.exe query $s | complete | get exit_code) == 0)
      'linux' => (['/etc/systemd/system' '/usr/lib/systemd/system' '/lib/systemd/system'] | any { |d| [$d $"($s).service"] | path join | path exists })
      _ => false
    }
  }
}

# or a tool that leaves a directory and no command
def scriptHasPath [...paths: string] {
  (scriptExistingPath ...$paths) != null
}

def scriptExistingPath [...paths: string] {
  for path in $paths {
    for candidate in (scriptPaths $path) {
      if ($candidate | path exists) {
        return ($candidate | path expand)
      }
    }
  }
  null
}

def scriptPaths [path: string, platform: string = $nu.os-info.name] {
  if ($path | str starts-with '?:/') {
    if $platform != 'windows' { return [] }
    return (seq char Z A | each { |drive| $path | str replace '?' $drive })
  }
  let envPath = ($path | parse --regex '^\$(?<name>[A-Za-z_][A-Za-z0-9_]*)(?:/(?<tail>.*))?$' | get -o 0)
  if $envPath != null {
    let root = ($env | get -o $envPath.name)
    if ($root | is-empty) { return [] }
    return [([$root $envPath.tail] | path join)]
  }
  let home = ($env.HOME? | default $nu.home-dir)
  [(if $path == '~' or ($path | str starts-with '~/') { $path | str replace '~' $home } else { $path })]
}

# the least to put right first
const SCRIPT_SKIP_MISSING = 'unmet tool dependency'
const SCRIPT_SKIP_DESKTOP = 'no desktop session'
const SCRIPT_SKIP_DESKTOP_WRONG = 'wrong desktop session'
const SCRIPT_SKIP_FOUND = 'found tool already'
const SCRIPT_SKIPS = [$SCRIPT_SKIP_MISSING $SCRIPT_SKIP_DESKTOP $SCRIPT_SKIP_DESKTOP_WRONG $SCRIPT_SKIP_FOUND]

def scriptShort [u: record] {
  [
    ...(scriptCmdNeeds $u.cmds | where { |names| not (scriptHasCmd ...$names) })
    (if (($u.svcs | is-not-empty) and not (scriptHasSvc ...$u.svcs)) { $u.svcs } else { [] })
    (if (($u.paths | is-not-empty) and not (scriptHasPath ...$u.paths)) { $u.paths } else { [] })
  ] | where { |names| $names | is-not-empty }
}

# a unit that fails more than one is listed under the last of its groups, so a missing tool is said only where the tool is all that is short
def scriptSkip [u: record] {
  if (
    (($u.noCmds | is-not-empty) and (scriptHasCmd ...$u.noCmds))
    or (($u.noSvcs | is-not-empty) and (scriptHasSvc ...$u.noSvcs))
  ) {
    $SCRIPT_SKIP_FOUND
  } else if $u.desktop == 'other' {
    $SCRIPT_SKIP_DESKTOP_WRONG
  } else if $u.desktop == 'none' or ($u.noSsh and ('SSH_CONNECTION' in $env)) {
    $SCRIPT_SKIP_DESKTOP
  } else if (scriptShort $u | is-not-empty) {
    $SCRIPT_SKIP_MISSING
  } else {
    ''
  }
}

def scriptShortName [u: record] {
  let short = (scriptShort $u)
  if ($u.tool in ($short | flatten)) {
    $u.tool
  } else {
    $"($u.tool) \(($short | each { |names| $names | str join ' or ' } | str join '; ')\)"
  }
}

def scriptNeeded [u: record] {
  (scriptSkip $u) == ''
}

def scriptPlanHere [] {
  $env.SCRIPT_PLAN? | default '[]' | from json | where { |u| scriptNeeded $u }
}

def --env scriptPlanRun [] {
  wutAppsLoad (wutGateCmds ($env.SCRIPT_PLAN? | default '[]' | from json))
  let here = (scriptPlanHere)
  if ($here | is-empty) {
    opPrintWarn 'nothing to do'
    return
  }

  wutTable ['action' 'tool' 'shell'] ($here | enumerate | each { |u|
    [$"($u.index + 1)\) ($u.item.action)", $u.item.tool, $u.item.shell]
  })
  let picked = (wutSelectRead ($here | length))
  if $picked == null {
    return
  }
  $env.WUT_STEP_ASKED = '1'
  wutLockHold
  for i in $picked {
    let u = ($here | get ($i - 1))
    wutStep $"($u.action) ($u.tool)"
    scriptRunUnit $u.id
  }
}

def scriptFindRows [units: list] {
  $units
    | group-by action
    | transpose action units
    | sort-by action
    | each { |g| [$g.action, ($g.units | get tool | uniq | sort | str join ', ')] }
}

def --env scriptFindRun [] {
  wutAppsLoad (wutGateCmds ($env.SCRIPT_PLAN? | default '[]' | from json))
  let units = ($env.SCRIPT_PLAN? | default '[]' | from json | each { |u|
    let skipped = (scriptSkip $u)
    let tool = (if $skipped == $SCRIPT_SKIP_MISSING { scriptShortName $u } else { $u.tool })
    $u | insert skipped $skipped | update tool $tool
  })
  let rows = (scriptFindRows ($units | where skipped == ''))
  for r in $rows {
    opPrint ($r | get 0)
    opPrint $"  ($r | get 1)"
  }
  mut shown = ($rows | is-not-empty)
  for group in $SCRIPT_SKIPS {
    let groupRows = (scriptFindRows ($units | where skipped == $group))
    if ($groupRows | is-empty) {
      continue
    }
    if $shown {
      opPrint ''
    }
    opPrint $group
    for r in $groupRows {
      opPrint $"  ($r | get 0)"
      opPrint $"    ($r | get 1)"
    }
    $shown = true
  }
}
