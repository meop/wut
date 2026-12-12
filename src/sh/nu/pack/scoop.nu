def --env packScoop [] {
  let bin = 'scoop'
  let cmd = (packScoopCmd)
  if (packSkip $bin) {
    return
  }


  packRefreshForOp $bin

  # a bucket qualifies a name for install alone
  if $env.PACK_OP in ['remove', 'renew', 'sync'] {
    let key = $"PACK_($env.PACK_OP | str uppercase)_NAMES"
    load-env {$key: ($env | get -o $key | default [] | each { |n| packScoopApp $n })}
  }

  match $env.PACK_OP {
    add => {
      packScoopBuckets $cmd
      packOpAdd ($cmd ++ [install])
    }
    info => {
      packOpInfo ($cmd ++ [info])
    }
    list => {
      packOpList (packListCmd 'scoop')
    }
    outdated => {
      packOpOutdated ($cmd ++ [status])
    }
    remove => {
      packOpRemove ($cmd ++ [uninstall --purge])
    }
    renew => {
      # --force updates an app though it is current, which installs it again
      packOpRenew ($cmd ++ [update --force])
    }
    sync => {
      packOpSync ($cmd ++ [update --all]) ($cmd ++ [update])
    }
    tidy => {
      packOp ($cmd ++ [cache rm --all])
      packOp ($cmd ++ [cleanup --all])
    }
  }
}

# scoop installs from a bucket it has, and adds a known one by name; a bucket is a directory under its buckets dir
def --env packScoopBuckets [cmd: list<string>] {
  let root = ($env.SCOOP? | default ([($env.HOME? | default $nu.home-dir) scoop] | path join))
  let wanted = ($env.PACK_ADD_NAMES? | default [] | each { |raw| (packNameParts $raw).name }
    | where { |n| $n | str contains '/' } | each { |n| $n | split row '/' | first } | uniq)
  for bucket in $wanted {
    if not ([$root buckets $bucket] | path join | path exists) {
      packOpStrict ($cmd ++ [bucket add $bucket])
    }
  }
}

# games/xemu is xemu
def packScoopApp [raw: string] {
  let parts = (packNameParts $raw)
  [...$parts.flags ($parts.name | split row '/' | last)] | str join ' '
}
