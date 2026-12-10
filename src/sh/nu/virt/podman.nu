
def virtPodmanAddressRows [pod: string] {
  let inspected = ^sudo podman pod inspect $pod | complete
  if $inspected.exit_code != 0 { return [] }
  let podInfo = ($inspected.stdout | from json | first)
  let infra = ($podInfo.InfraContainerID? | default '')
  if $infra == '' { return [] }
  virtInspectAddressRows podman [$infra] | update instance $pod
}

# podman network create's arguments for a network podman.yaml defines; a key it leaves out is left to podman's default
def virtPodmanNetworkArgs [network: string, networkDef: record] {
  [
    ['network', 'create'],
    (if ($networkDef | get driver? | is-not-empty) { ['--driver', $networkDef.driver] } else { [] }),
    (if ($networkDef | get interface? | is-not-empty) { ['--interface-name', $networkDef.interface] } else { [] }),
    (if ($networkDef | get ipam? | is-not-empty) { ['--ipam-driver', $networkDef.ipam] } else { [] }),
    (if ($networkDef | get dns? | default true) == false { ['--disable-dns'] } else { [] }),
    ($networkDef | get options? | default {} | transpose key value | each { |opt| ['--opt', $"($opt.key)=($opt.value)"] } | flatten),
    [$network],
  ] | flatten
}

# the keys of a podman.yaml network that the network podman holds no longer matches, as podman network inspect shows
# it. podman changes none of them in place, so a network that differs is made again. interface and ipam are compared
# when the definition names them, since podman picks its own otherwise; an unnamed driver is a bridge, and dns runs
# only on a bridge, as podman has them
def virtPodmanNetworkDrift [networkDef: record, inspected: record] {
  let driver = $networkDef | get driver? | default 'bridge'
  let interface = $networkDef | get interface? | default ''
  let ipam = $networkDef | get ipam? | default ''
  let dns = ($networkDef | get dns? | default true) and $driver == 'bridge'
  # podman holds every option as a string
  let options = $networkDef
    | get options?
    | default {}
    | transpose key value
    | reduce --fold {} { |opt, acc| $acc | upsert $opt.key ($opt.value | into string) }
  [
    [driver ($driver != ($inspected | get driver? | default ''))]
    [interface ($interface != '' and $interface != ($inspected | get network_interface? | default ''))]
    [ipam ($ipam != '' and $ipam != ($inspected.ipam_options?.driver? | default ''))]
    [dns ($dns != ($inspected | get dns_enabled? | default false))]
    [options ($options != ($inspected | get options? | default {}))]
  ] | where { |kv| $kv.1 } | each { |kv| $kv.0 }
}

def virtPodman [] {
  let cmd = 'podman'
  if ('VIRT_MANAGER' in $env and $env.VIRT_MANAGER != $cmd) or (which $cmd | is-empty) {
    return
  }

  def splitYamlDocs [] {
    $in
      | str replace --regex '^---\n' ''
      | split row "\n---\n"
      | each { str trim }
      | where { is-not-empty }
      | each { from yaml }
  }

  # {host}, {pod} and {instance}, and each name podman.yaml's environment gives, as {name}
  def fillVars [text: string, host: string, pod: string, instance?: string] {
    let named = ($env.VIRT_PODMAN_ENV? | default '{}' | from json | upsert host $host | upsert pod $pod)
    let named = if $instance == null { $named } else { $named | upsert instance $instance }
    $named | transpose key value | reduce --fold $text { |kv, acc| $acc | str replace --all $"{($kv.key)}" $kv.value }
  }

  def processYaml [yamlRaw, host, pod, instance] {
    mut result = []
    for doc in (fillVars $yamlRaw $host $pod $instance | splitYamlDocs) {
      if ($doc | get kind? | default '') == Build {
        # custom doc, not passed to podman
      } else {
        let doc = if ($doc | get apiVersion? | is-empty) { $doc | insert apiVersion 'v1' } else { $doc }
        $result = $result | append ($doc | to yaml)
      }
    }

    $result | str join "---\n"
  }

  def buildImage [yamlRaw, host, pod, instance, alreadyBuilt: list<string>] {
    let buildDocs = fillVars $yamlRaw $host $pod $instance
      | splitYamlDocs
      | where { |d| ($d | get kind? | default '') == Build }
    if ($buildDocs | is-empty) {
      return $alreadyBuilt
    }

    mut built = $alreadyBuilt
    for buildInfo in ($buildDocs | first | get images) {
      let image = $buildInfo.name
      if $image in $built { continue }

      let contextDirPath = $buildInfo.buildContextPath
      let containerfileUrl = $"($env.REQ_URL_CFG)($buildInfo.filePath)"

      let containerfileFilePath = ($contextDirPath | path join ($buildInfo.filePath | path basename))
      let containerfileContent = opPrintRunCmd http get --raw --redirect-mode follow $"r#'($containerfileUrl)'#"

      opPrintMaybeRunCmd sudo mkdir -p $contextDirPath
      opPrintMaybeRunCmd $"r#'($containerfileContent)'#" '|' sudo tee $containerfileFilePath '|' ignore
      opPrintMaybeRunCmd sudo podman build --file $containerfileFilePath --tag $image $contextDirPath

      $built = $built | append $image
    }
    $built
  }

  def upsertByName [existing, incoming] {
    let incomingNames = $incoming | each { |x| $x.name }
    ($existing | where { |x| not ($incomingNames | any { |n| $n == $x.name }) }) | append $incoming
  }

  # a later file's container of the same name adds to the one before: its values win, and its lists of entries
  # (volumeMounts, env, ports) are added to the earlier ones. a list of plain values (command, args) is replaced
  def mergeContainer [base: record, over: record] {
    $over | transpose key value | reduce --fold $base { |kv, acc|
      let was = $acc | get --optional $kv.key
      let isEntries = { |v| ($v | describe) =~ '^(list|table)' and ($v | all { ($in | describe) starts-with record }) }
      let merged = if $was == null {
        $kv.value
      } else if (($was | describe) starts-with record) and (($kv.value | describe) starts-with record) {
        mergeContainer $was $kv.value
      } else if (do $isEntries $was) and (do $isEntries $kv.value) {
        $was | append $kv.value | uniq
      } else {
        $kv.value
      }
      $acc | upsert $kv.key $merged
    }
  }

  def mergeContainers [existing, incoming] {
    $incoming | reduce --fold $existing { |c, acc|
      if ($acc | any { $in.name == $c.name }) {
        $acc | each { if $in.name == $c.name { mergeContainer $in $c } else { $in } }
      } else {
        $acc | append $c
      }
    }
  }

  def readKubeNetwork [kubeFilePath: string] {
    if not ($kubeFilePath | path exists) { return '' }
    let networkLines = open --raw $kubeFilePath | lines | where { $in | str starts-with 'Network=' }
    if ($networkLines | is-empty) { return '' }
    $networkLines | first | str replace 'Network=' '' | str trim
  }

  def removeNetworkIfUnused [network: string, pod: string, managedNetworks: record] {
    if ($network | is-empty) { return }
    if ($managedNetworks | get --optional $network) == null { return }
    let kubeDirPath = '/etc/containers/systemd'
    if not ($kubeDirPath | path exists) {
      opPrintMaybeRunCmd sudo podman network rm $network
      return
    }
    if not (ls $kubeDirPath
      | where name =~ '\.kube$'
      | where { |f| not ($f.name | str ends-with $"($pod).kube") }
      | each { |f| open --raw $f.name }
      | str join "\n"
      | str contains $"Network=($network)") {
      opPrintMaybeRunCmd sudo podman network rm $network
    }
  }

  # every pod added here whose .kube names the network, not only the ones an op names
  def podsOnNetwork [network: string] {
    virtListedFiles '/etc/containers/systemd' '\.kube$' { |b| $b | str replace '.kube' '' }
      | where { |p| (readKubeNetwork $"/etc/containers/systemd/($p).kube") == $network }
  }

  # a network podman.yaml now defines otherwise is made again: podman removes one only with no pod on it, so each pod on
  # it stops first. one this sync replays starts again in doAdd, and any other starts again as it was
  def remakeNetworks [synced: list<string>] {
    let networks = $env.VIRT_PODMAN_NETWORKS | from json
    for network in ($networks | columns) {
      let inspected = ^sudo podman network inspect $network | complete
      if $inspected.exit_code != 0 {
        continue
      }
      let networkDef = $networks | get $network
      let drift = virtPodmanNetworkDrift $networkDef ($inspected.stdout | from json | first)
      if ($drift | is-empty) {
        continue
      }

      let pods = podsOnNetwork $network
      opPrintInfo $"`podman` network `($network)` differs from podman.yaml in ($drift | str join ', ')"
      let stopping = if ($pods | is-empty) { '' } else { $", stopping ($pods | str join ', ') meanwhile" }
      if not (opAsk $"sync - podman ($network) - make it again($stopping)") {
        opPrintWarn $"`podman` network `($network)` keeps what it has"
        continue
      }

      let others = $pods | where { |p| $p not-in $synced } | each { |p| {pod: $p, state: (podState $p)} }
      for pod in $pods {
        opPrintMaybeRunCmd sudo systemctl stop $"($pod).service"
      }
      opPrintMaybeRunCmd sudo podman network rm $network
      opPrintMaybeRunCmd sudo podman ...(virtPodmanNetworkArgs $network $networkDef)
      for other in ($others | where { |o| $o.state.active }) {
        opPrintMaybeRunCmd sudo systemctl start $"($other.pod).service"
      }
    }
  }

  # a quadlet unit cannot be systemctl enabled: an [Install] drop-in is what starts it at boot
  def installFilePath [pod] {
    $"/etc/containers/systemd/($pod).kube.d/install.conf"
  }

  def podState [pod] {
    let kubeFilePath = $"/etc/containers/systemd/($pod).kube"
    if not ($kubeFilePath | path exists) {
      return null
    }
    {
      # a .kube written before the drop-in carried its own [Install]
      enabled: ((installFilePath $pod | path exists) or (open --raw $kubeFilePath | str contains '[Install]')),
      active: ((^systemctl is-active $"($pod).service" | complete | get stdout | str trim) == 'active'),
    }
  }

  def podInstall [pod, on: bool] {
    let filePath = installFilePath $pod
    if $on {
      opPrintMaybeRunCmd sudo mkdir -p ($filePath | path dirname)
      opPrintMaybeRunCmd $"r#'[Install]\nWantedBy=default.target\n'#" '|' sudo tee $filePath '|' ignore
    } else if ($filePath | path exists) {
      opPrintMaybeRunCmd sudo rm -rf ($filePath | path dirname)
    }
  }

  # state: podState from before a sync stopped the pod, or null for a pod new to this host
  def doAdd [pod, cmd, state] {
    let kubeDirPath = '/etc/containers/systemd'
    let networks = $env.VIRT_PODMAN_NETWORKS | from json
    let yamlFilePath = $"($kubeDirPath)/($pod).yaml"
    let kubeFilePath = $"($kubeDirPath)/($pod).kube"

    # layer 2: pod.yaml — base pod metadata (hostname, network, mac, annotations)
    let configPodRaw = opPrintRunCmd http get --raw --redirect-mode follow $"r#'($env.REQ_URL_CFG)/virt/($env.SYS_HOST)/podman/($pod).yaml'#"
    mut builtImages = buildImage $configPodRaw $env.SYS_HOST $pod '' []
    mut podDoc = fillVars $configPodRaw $env.SYS_HOST $pod
      | splitYamlDocs
      | where { |d| ($d | get kind? | default '') == Pod }
      | first

    mut configMaps = []

    # layer 3: the shared files the pod requires, then its own folder's, each overlaid onto the pod in that order
    for layerPath in ($env.VIRT_PODMAN_LAYERS | from json | get --optional $pod | default []) {
      let instance = ($layerPath | split row '/') | last
      let yamlRaw = opPrintRunCmd http get --raw --redirect-mode follow $"r#'($env.REQ_URL_CFG)/($layerPath).yaml'#"

      $builtImages = buildImage $yamlRaw $env.SYS_HOST $pod $instance $builtImages

      let instanceDocs = processYaml $yamlRaw $env.SYS_HOST $pod $instance | splitYamlDocs
      let instancePodDoc = $instanceDocs | where { |d| ($d | get kind? | default '') == Pod } | get 0? | default {}

      $podDoc = $podDoc
        | upsert metadata.annotations (virtDeepMerge ($podDoc | get --optional metadata.annotations | default {}) ($instancePodDoc | get --optional metadata.annotations | default {}))
        | upsert spec.containers (mergeContainers ($podDoc | get --optional spec.containers | default []) ($instancePodDoc | get --optional spec.containers | default []))
        | upsert spec.volumes (upsertByName ($podDoc | get --optional spec.volumes | default []) ($instancePodDoc | get --optional spec.volumes | default []))

      let instanceHostname = $instancePodDoc | get --optional spec.hostname
      if $instanceHostname != null {
        $podDoc = $podDoc | upsert spec.hostname $instanceHostname
      }

      for cm in ($instanceDocs | where { |d| ($d | get kind? | default '') == ConfigMap }) {
        $configMaps = ($configMaps | where { |m| $m.metadata.name != $cm.metadata.name }) | append $cm
      }
    }

    let annotations = $podDoc | get metadata.annotations? | default {}
    let network = $annotations | get 'io.podman.kube.network'? | default ''
    let mac = $annotations | get 'io.podman.kube.podmanargs.mac-address'? | default ''
    let containers = $podDoc | get spec.containers? | default []
    let volumes = $podDoc | get spec.volumes? | default []
    let hostname = $podDoc | get spec.hostname? | default $pod

    let networkDef = $networks | get --optional $network
    if $networkDef != null {
      if not (^sudo podman network ls --format '{{.Name}}' | lines | any { $in == $network }) {
        opPrintMaybeRunCmd sudo podman ...(virtPodmanNetworkArgs $network $networkDef)
      }
    }

    for container in $containers {
      if not ($container.image | str starts-with 'localhost/') {
        opPrintMaybeRunCmd sudo $cmd pull $container.image
      }
    }

    let allDocs = ([({
      apiVersion: 'v1',
      kind: 'Pod',
      metadata: { name: $pod, annotations: $annotations },
      spec: { hostname: $hostname, containers: $containers, volumes: $volumes },
    } | to yaml)] | append ($configMaps | each { |cm| $cm | to yaml })) | str join "---\n"

    let kubeLines = [
      ['[Unit]', $"Description=($pod) pod", '', '[Kube]', $"Yaml=($pod).yaml", $"Network=($network)"],
      (if ($mac | is-not-empty) { [$"PodmanArgs=--mac-address ($mac)"] } else { [] }),
    ] | flatten

    # the pod's own data folder, made when missing: on btrfs a subvolume, so a snapshot takes the whole pod
    let podmanEnv = ($env.VIRT_PODMAN_ENV? | default '{}' | from json)
    if 'virt_podman_dir_path' in $podmanEnv {
      let dataDirPath = $"($podmanEnv.virt_podman_dir_path)/($env.SYS_HOST)/($pod)"
      if not ($dataDirPath | path exists) {
        let parentDirPath = ($dataDirPath | path dirname)
        opPrintMaybeRunCmd sudo mkdir -p $parentDirPath
        if (^stat --file-system --format %T $parentDirPath | complete | get stdout | str trim) == 'btrfs' {
          opPrintMaybeRunCmd sudo btrfs subvolume create $dataDirPath
        } else {
          opPrintMaybeRunCmd sudo mkdir -p $dataDirPath
        }
      }
    }

    let boot = if $state == null { not (virtAddOff) } else { $state.enabled }
    opPrintMaybeRunCmd sudo mkdir -p $kubeDirPath
    opPrintMaybeRunCmd $"r#'($allDocs)'#" '|' sudo tee $yamlFilePath '|' ignore
    opPrintMaybeRunCmd $"r#'((($kubeLines | str join "\n") + "\n"))'#" '|' sudo tee $kubeFilePath '|' ignore
    podInstall $pod $boot
    opPrintMaybeRunCmd sudo systemctl daemon-reload
    if ($state == null and $boot) or ($state != null and $state.active) {
      opPrintMaybeRunCmd sudo systemctl start $"($pod).service"
    }
  }

  match $env.VIRT_OP {
    add => {
      let pods = $env.VIRT_INSTANCES | each { |p| ($p | split row '/') | first } | uniq
      for pod in $pods {
        if (^sudo systemctl is-active $"($pod).service" | complete | get stdout | str trim) == active {
          opPrintWarn $"`($cmd)` pod `($pod)` is already added"
          continue
        }

        doAdd $pod $cmd (podState $pod)
      }
    }
    on | off => {
      let on = $env.VIRT_OP == 'on'
      for pod in ($env.VIRT_INSTANCES | each { |p| ($p | split row '/') | first } | uniq) {
        podInstall $pod $on
        opPrintMaybeRunCmd sudo systemctl daemon-reload
        opPrintMaybeRunCmd sudo systemctl (if $on { 'start' } else { 'stop' }) $"($pod).service"
      }
    }
    list => {
      for pod in (virtListed $cmd $env.VIRT_INSTANCES) {
        try { opPrintRunCmd sudo systemctl status --no-pager --lines 0 $"($pod).service" } catch { |e| opRethrowInterrupt $e }
        virtPrintAddressRows (virtPodmanAddressRows $pod)
        # podman takes a pod name filter as a regex, so a bare name also listed every pod it was part of: cave and caveman
        opPrintRunCmd sudo $cmd pod list --filter $"name=^($pod)$" --format '"table {{.Name}}\t{{.Status}}\t{{.Created}}\t{{.NumberOfContainers}}"'
        opPrintRunCmd sudo $cmd container list --filter $"pod=($pod)" --format '"table {{.PodName}}\t{{.Names}}\t{{.Image}}\t{{.Ports}}\t{{.State}}\t{{.Status}}"'
      }
    }
    remove => {
      let managedNetworks = $env.VIRT_PODMAN_NETWORKS | from json
      let kubeDirPath = '/etc/containers/systemd'

      let pods = if ($env.VIRT_INSTANCES | is-not-empty) {
        $env.VIRT_INSTANCES | each { ($in | split row '/') | first } | uniq
      } else {
        if ($kubeDirPath | path exists) {
          ls $kubeDirPath
            | where name =~ '\.kube$'
            | get name
            | each { |f| $f | path basename | str replace '.kube' '' }
        } else {
          []
        }
      }
      for pod in $pods {
        let yamlFilePath = $"($kubeDirPath)/($pod).yaml"
        let kubeFilePath = $"($kubeDirPath)/($pod).kube"
        let network = readKubeNetwork $kubeFilePath
        opPrintMaybeRunCmd sudo systemctl stop $"($pod).service"
        opPrintMaybeRunCmd sudo rm -rf $yamlFilePath $kubeFilePath $"($kubeFilePath).d"
        opPrintMaybeRunCmd sudo systemctl daemon-reload
        removeNetworkIfUnused $network $pod $managedNetworks
      }
    }
    sync => {
      let pods = $env.VIRT_INSTANCES
        | each { |p| ($p | split row '/') | first }
        | uniq
        | where { |pod| virtInstanceHere $cmd $pod }
      # each pod's state is read before anything stops, since a network made again stops its pods first
      let states = $pods | reduce --fold {} { |pod, acc| $acc | upsert $pod (podState $pod) }
      remakeNetworks $pods

      for pod in $pods {
        opPrintMaybeRunCmd sudo systemctl stop $"($pod).service"
        doAdd $pod $cmd ($states | get $pod)
      }
      # each pull leaves the image it replaced untagged; drop those so they do not pile up
      opPrintMaybeRunCmd sudo $cmd image prune --force
    }
    tidy => {
      opPrintMaybeRunCmd sudo $cmd system prune --all --force
    }
  }
}
