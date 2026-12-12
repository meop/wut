# an install runs `exec deno run ...` on whichever deno the shell finds first
def --env packDenoHeld [] {
  let deno = (which deno | get -o 0.path)
  let shellDeno = (packShellWhich deno)
  if $shellDeno != $deno and (packDenoInstalled | is-not-empty) {
    return (packHeld 'its installs run on another deno' [$"deno ($deno)" $"PATH's deno ($shellDeno)"])
  }
  packHeld
}

def --env packDeno [] {
  let cmd = 'deno'
  if (packSkip $cmd) {
    return
  }


  match $env.PACK_OP {
    add => {
      packOpAdd [$cmd install --force --global --no-config --no-lock] --each
    }
    info => {
      for term in (packInfoNames) {
        packDo [$cmd info --no-config --no-lock $"npm:($term)"]
        packDo [$cmd info --no-config --no-lock $"jsr:($term)"]
      }
    }
    list => {
      # not packOpList: packOp runs in a fresh `nu -c` where a wut function does not exist
      let names = (packDenoInstalled)
      let terms = (packNameList 'PACK_LIST_NAMES')
      for n in $names {
        if ($terms | is-empty) or ($terms | any { |t| wutWordMatch $n $t }) {
          opPrint $n
        }
      }
    }
    remove => {
      packOpRemove [$cmd uninstall --global] --each
    }
    sync => {
      # deno's install is its update, so it would install a name it does not have
      let names = if ((packNameList 'PACK_SYNC_NAMES') | is-empty) {
        packDenoInstalled
      } else {
        packSyncNames
      }
      for n in $names {
        packOp [$cmd install --force --global --no-config --no-lock $"($n)@latest"]
      }
    }
    tidy => {
      packOp [$cmd clean]
    }
  }
}
