# Design

What the code of wut cannot say by itself: what it is for, the rules every command keeps, why they are the rules, and
what was tried and dropped. The topic pages hold the detail and are linked, never copied here.

## Purpose and scope

wut is a server that renders a complete shell script for each request. A host's shell fetches it and runs it, so every
host runs the same logic from one place, and the config it acts on lives in wut-config, a sibling repo the server reads
(`cfg.dir`, or `WUT_CFG_DIR`). The `cfg/` directory in this repo is only the fixtures the tests run against.

It has four commands: `pack` (package managers), `file` (dotfiles), `script` (scripts kept in config) and `virt`
(docker, lxc, podman and qemu, linux only). It targets linux, macos and windows, on x86_64 and aarch64, from nu, pwsh or
zsh. The shell library it is built on is shire: command parsing, per-shell syntax and the `op*` helpers the generated
scripts call.

It is for one person's machines, run by hand at a terminal. Some ops install gui tools and cannot work over ssh, and
some prompt and cannot be scripted. Nothing authenticates a client: the host groups in `host.yaml` select config for
machines that are trusted, they do not prove which machine asked ([RULES.md](RULES.md#host-groups)). The server belongs
on a trusted network.

## One request

1. The `wut` function in the user's shell (README) fetches `/sh/<shell>/<args>`, each argument percent encoded whole
   ([PACK.md](PACK.md#a-name-may-have-a-slash-of-its-own)).
2. A request that carries no `sys*` parameters gets a bootstrap: probe the machine, make sure the pinned nu is
   installed, and request again with what the probe found.
3. With that context the server resolves everything it can from config, applies the `sys_*` gates, and renders the
   script. pwsh and zsh are not given the op: they are given a hop to the pinned nu on the same URL plus
   `wutNuPinned=1`, and only that request renders the body. The logic of every command is written once, in nu, and the
   lock, the prompts and the tables hold the same from every shell. `script exec` is the exception, in that it then
   spawns each script in the shell it is written for ([SCRIPT.md](SCRIPT.md)).
4. Files a client needs at run time (containerfiles, pod yaml, file sources) come from the `/cfg` route as they are.

## The rules every command keeps

[OPS.md](OPS.md) is the full account; these are what a change must not break.

- **The server resolves, the client decides.** The server knows what the config says and the client knows what this
  machine has. The server sends data, never a rendered listing, because a rendered listing has nowhere left to apply the
  client's half. This is how `virt find` once listed managers a machine did not have.
- **Filter, summarise, ask once.** The client filters the data by what is here, shows a summary and a table, and asks
  once for the whole plan. Cheap answers come before the question and expensive ones after it. An op with nothing left
  to do after the answer (`find`) asks nothing.
- **wut gates only itself.** `-y` answers wut's one question and is never turned into a tool's own flag. A tool's
  prompts are between the user and the tool.
- **A name is matched one of two ways, set by the op.** An acting op takes a name whole, a reading op takes the start of
  a word. Nothing is ranked, normalised or matched by substring ([COMMANDS.md](COMMANDS.md)).
- **One lock for the machine.** Any run that changes the machine holds the one host lock, taken after the question and
  re-entered by the runs it starts ([OPS.md](OPS.md#one-host-lock)).
- **The PATH a check reads is the one a new shell would have.** The client refreshes it before any check, so a tool put
  down earlier in the run is found, and no tool's location is written into wut.
- **A ctrl-c stops the run.** Every `catch` in wut's nu rethrows an interrupt first; anything else that fails is
  recorded, the run goes on, and it exits non-zero ([NUSHELL.md](NUSHELL.md)).
- **Nothing is silent.** A term that matched nothing, a manager that is not installed and an instance never added each
  say so. A failure is reported at the end and never scrolls past.
- **A script's gates are stated twice**: in `script.yaml` so it is found only where it applies, and in its body so it
  cannot run where it does not ([RULES.md](RULES.md#scriptyaml-gate-enforcement)).

## The nu the clients run

Every client runs a nu of wut's own, `$WUT_HOME/vendor/nu`, at exactly the version in `src/vers.ts`, and fetches that
release when it has another. The caller's own nu is not trusted to be the version the scripts were written for. `vendor`
holds what wut needs to work, apart from anything a user put on PATH. The archive is checked against the release's
`SHA256SUMS` before it is unpacked, and installed under a lock so concurrent runs cannot race. The bootstrap exists in
nu, pwsh and zsh, since nu is what it installs.

`vers.ts` also names the oldest pwsh and zsh the scripts are written for. nu moves to a new minor release when its
features are ones wut's scripts will then use, at its `.0`; a patch is pinned only for a reason such as a fix wut needs.

Dropped: clients running the latest nu, looked up by the server daily (ec85074). It was reverted the same day for an
exact pin.

## Decisions

Each has its reasons in the page linked.

- **A pack group states only what the client cannot work out**: a name that differs by platform, a companion that ships
  separately, its own scripts, its place in a folder. Every manager's entry is the same thing in its own names, so one
  `wut p a` installs the same on each machine. A companion worth picking alone is a group of its own
  ([PACK.md](PACK.md#every-entry-is-the-same-thing)).
- **The manager order is fixed and not the yaml's to state**: user managers, then a group's own script, then the
  system's. A yaml that declared a tier could declare it wrongly, and two groups could disagree. The order is never
  alphabetical ([RULES.md](RULES.md#pack-group-structure)).
- **A numbered selection instead of a yes or no.** A yes or no could only accept or reject the whole plan, and narrowing
  it would mean cancelling and retyping. So neither `pack` nor `virt` has a filter flag, and there is no prompt per
  manager ([PACK.md](PACK.md#one-decision)).
- **Remove, and a named sync, ask who holds a name; add asks who could serve it.** Reading a name's fate off the wrong
  question put plans on managers that had nothing to do. Sync never installs
  ([PACK.md](PACK.md#add-and-remove-ask-different-questions)).
- **A run goes in stages** where a group provides the manager another group needs, so `wut p a node` can install pnpm
  and then what pnpm serves. Nothing is added that was not asked for ([PACK.md](PACK.md#one-run-in-stages)).
- **Toolchains and self-updating tools** move through their own manager, never through another's copy of a binary
  ([PACK.md](PACK.md#tools-that-update-themselves)).
- **One host lock, not one per command.** Commands call each other, so per-command locks deadlock or refuse a chain
  (227a8d6, then 508164b). The lock is a directory made by the os's `mkdir`, since `flock` is missing on macos and nu's
  `mkdir` cannot tell that it already existed. `virt run` takes none: it is a foreground session that can last hours.
- **A script has one owner shell**, chosen zsh, then pwsh, then nu, narrowed by the platform gates, so the same machine
  runs the same script whatever shell it was invoked from ([SCRIPT.md](SCRIPT.md)).
- **Scripts and files named for a pack group belong to it**, and the group's one pick covers them
  ([RULES.md](RULES.md#a-pack-groups-own-scripts), [FILE.md](FILE.md#a-packs-own-files)).
- **Server-side gates cover `sys_*`; the client answers `has_`, `no_` and `no_ssh`**, since only it knows what is
  installed ([SCRIPT.md](SCRIPT.md#the-clients-gates)).
- **Private file sources are generated on demand** by the server from `generate.yaml`, under `file/<tool>/secret/`
  ([FILE.md](FILE.md#generated-private-sources)).
- **virt keeps its layout in config paths**: `<host>/<manager>/<instance>`, so one config repo serves every host with no
  gate. A podman pod is merged from shared files and its own folder; a qemu variant is another way to configure an
  instance, not another instance ([VIRT.md](VIRT.md#instance-layout)).

## Limits

- The lock is per user, since it lives under `WUT_HOME`; two users changing one machine are not kept apart. It does not
  keep other programs' locks (unattended-upgrades, PackageKit) away from a manager, and a run that fails because of one
  reports it as failed.
- A `kill`, a crash or `exit` leaves the lock directory behind. The next run takes it as stale.
- virt is linux only, and `run` is qemu's alone.
- Links to files on windows need developer mode ([FILE.md](FILE.md#links)).
- The zsh client needs curl 8.3 or newer, for `--variable`.
- A group with no manager on the machine blocks the run until its yaml is fixed. A name nothing can serve is shown and
  the rest of the plan goes on.
- Tests cover what the server emits and what the client decides, run against stubs. What a real manager does on a real
  machine is tried by hand ([TESTS.md](TESTS.md)).

## Where it is headed

- Verifying the signature of the nu archive, once nushell signs its releases. Until then the client checks it against
  `SHA256SUMS`.

## Reading order

[OPS.md](OPS.md) first, then the page of the command being changed: [PACK.md](PACK.md), [VIRT.md](VIRT.md),
[FILE.md](FILE.md), [SCRIPT.md](SCRIPT.md). [COMMANDS.md](COMMANDS.md) for matching, [RULES.md](RULES.md) for the config
shapes, [NUSHELL.md](NUSHELL.md) before editing generated nu, [TESTS.md](TESTS.md) for the tests.
