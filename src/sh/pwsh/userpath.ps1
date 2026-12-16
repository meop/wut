# a folder put on or taken off the windows user's PATH, for an installer that leaves its own off. the value is read and
# written as stored, %VAR% entries unexpanded, so the rest of it is kept as it was. a process started from now on sees
# the change; a running process keeps the PATH it started with

function wutUserPathEntries {
  $raw = (Get-Item 'HKCU:\Environment').GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  @($raw -split ';' | Where-Object { $_ })
}

function wutUserPathIs ([string]$entry, [string]$dir) {
  [Environment]::ExpandEnvironmentVariables($entry).TrimEnd('\') -ieq $dir.TrimEnd('\')
}

function wutUserPathWrite ([string[]]$entries) {
  opPrintMaybeRunCmd New-ItemProperty -Path "'HKCU:\Environment'" -Name Path -PropertyType ExpandString -Force -Value "'$(($entries -join ';').Replace("'", "''"))'" '|' Out-Null
}

# $what names it in the output and the question: 'sync - llvm'
function wutUserPathAdd ([string]$what, [string]$dir) {
  $entries = wutUserPathEntries
  if ($entries | Where-Object { wutUserPathIs $_ $dir }) {
    opPrintInfo "on the user's PATH: $dir"
    opPrintInfo '  already applied'
    return
  }
  opPrintInfo "  to add to the user's PATH: $dir"
  if (opAsk "$what - put it on PATH (user)") {
    wutUserPathWrite (@($entries) + $dir)
  }
}

function wutUserPathRemove ([string]$what, [string]$dir) {
  $entries = wutUserPathEntries
  $kept = @($entries | Where-Object { -not (wutUserPathIs $_ $dir) })
  if ($kept.Count -eq $entries.Count) {
    opPrintInfo "not on the user's PATH: $dir"
    opPrintInfo '  already applied'
    return
  }
  opPrintInfo "  to remove from the user's PATH: $dir"
  if (opAsk "$what - take it off PATH (user)") {
    wutUserPathWrite $kept
  }
}
