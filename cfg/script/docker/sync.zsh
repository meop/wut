function () {
  if ! type docker > /dev/null; then
    opPrintWarn 'docker is not installed'
    return
  fi
  if systemctl is-enabled --quiet docker 2> /dev/null; then
    opPrintInfo 'docker service already enabled'
  elif opAsk 'sync - docker - enable service (system)'; then
    opPrintMaybeRunCmd sudo systemctl enable --now docker
  fi
  print 'docker settings aligned'
}
