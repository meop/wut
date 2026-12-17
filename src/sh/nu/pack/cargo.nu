# cargo on PATH is usually rustup's proxy, so the real cargo is in a toolchain only `rustup update` moves
# a distro cargo has no rustup beside it, and is its package manager's to update
def packRustupPath [] {
  let cargo = (which cargo | get -o 0.path)
  if $cargo == null {
    return null
  }
  let ext = if $nu.os-info.name == 'windows' { '.exe' } else { '' }
  let rustup = ($cargo | path expand | path dirname | path join $"rustup($ext)")
  if ($rustup | path exists) { $rustup } else { null }
}

# a rustc PATH finds elsewhere would build what this cargo installs. compared by the dir each resolves into, since a proxy can be a link to rustup
def --env packCargoHeld [] {
  let cargo = (which cargo | get -o 0.path)
  let rustc = (which rustc | get -o 0.path)
  if $rustc == null {
    return (packHeld 'no rustc on PATH' [$"cargo ($cargo)"])
  }
  if ($rustc | path expand | path dirname) != ($cargo | path expand | path dirname) {
    return (packHeld "rustc is another install's" [$"cargo ($cargo)" $"rustc ($rustc)"])
  }
  let rustup = (packRustupPath)
  let rustupFound = (which rustup | get -o 0.path)
  if $rustup != null and $rustupFound != null and ($rustupFound | path expand) != ($rustup | path expand) {
    return (packHeld "rustup is another install's" [$"cargo ($cargo)" $"rustup ($rustupFound)"])
  }
  # the rustc PATH finds is the one beside cargo
  let res = (packAsk [rustc --version] --home)
  if $res.exit_code == null {
    return (packHeld 'rustc does not start' [$"rustc ($rustc)" $res.stderr])
  }
  if $res.exit_code != 0 {
    if $rustup != null {
      return (packHeld 'rustup has no default toolchain' ['rustup default stable'])
    }
    return (packHeld 'rustc does not run' [$"rustc ($rustc)"])
  }
  packHeld
}

def --env packRustupUpdate [] {
  let rustup = (packRustupPath)
  if $rustup != null {
    packSelfUpdate 'rustup' $rustup [update]
  }
}

# cargo-update's command is cargo-install-update
def packCargoTool [bin: string] {
  if (which $bin | is-not-empty) {
    return true
  }
  let pack = ({'cargo-install-update': 'cargo-update'} | get -o $bin | default $bin)
  opPrintWarn $"cargo: ($bin) is not installed, `wut pack add ($pack)` installs it"
  false
}

def --env packCargo [] {
  let cmd = 'cargo'
  if (packSkip $cmd) {
    return
  }


  match $env.PACK_OP {
    add => {
      # its target named, binstall runs no probe for other targets, which a binfmt handler can answer with a prompt
      if (packCargoTool 'cargo-binstall') {
        packOpAdd [$cmd binstall --locked --targets (^rustc -vV | lines | parse 'host: {h}' | get 0.h)]
      }
    }
    info => {
      packOpInfo [$cmd info]
    }
    list => {
      packOpList (packListCmd $cmd)
    }
    outdated => {
      if (packCargoTool 'cargo-install-update') {
        packOpOutdated [$cmd install-update --list]
      }
    }
    remove => {
      packOpRemove [$cmd uninstall]
    }
    renew => {
      if (packCargoTool 'cargo-binstall') {
        packOpRenew [$cmd binstall --locked --force --targets (^rustc -vV | lines | parse 'host: {h}' | get 0.h)]
      }
    }
    sync => {
      if ((packNameList 'PACK_SYNC_NAMES') | is-empty) {
        packRustupUpdate
      }
      if (packCargoTool 'cargo-install-update') {
        packOpSync [$cmd install-update --all] [$cmd install-update]
      }
    }
    tidy => {
      if (packCargoTool 'cargo-cache') {
        packOp [$cmd cache --autoclean]
      }
    }
  }
}
