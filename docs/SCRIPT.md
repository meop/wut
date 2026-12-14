# Script: ownership and client-side gates

How `script` decides which shell runs what, and why one of its gates cannot be answered on the server. The shape it
shares with every other command is in [OPS.md](OPS.md); the `script.yaml` gate types and the rule that every gate is
declared twice are in [RULES.md](RULES.md#scriptyaml-gate-enforcement).

## One shell owns each script, and nu spawns it

`script` redirects `pwsh`/`zsh` callers to nu exactly like `pack`, `file` and `virt`. nu then owns the plan, the gate
and the listing, and spawns each script in the shell it is written for — the same `execScriptShell` a `pack` group's own
scripts run through.

Every script is owned by exactly one shell, so an overlay never runs twice: ownership is `SHELL_PRIORITY` order, most
native first (zsh > pwsh > nu), narrowed by the platform gates the server already applied. It no longer depends on which
shell you typed into, so the same machine runs the same script whatever you invoke from.

What a script needs written into it — its shell's op preamble, and `WUT_ARGS` when `--` was used — is written in that
shell's own syntax, since it is read by that shell and not by the nu that spawned it. `getScriptFlavorShell` resolves
the flavor, and both the preamble and the interpreter follow it rather than the platform: `script.yaml` is free to gate
a pwsh script onto linux.

What a script reads from wut — the switches (`DRYRUN`, `YES`, …), `REQ_URL_CFG` and the `SYS_*` context — it reads from
its environment, which it inherits from the nu that spawned it: `$env.X` in nu, `$env:X` in pwsh, `$X` in zsh. The
server sets them there in every shell (shire's `envSetStr`), and shire's op helpers read them there, so nothing is
copied into a script. A pwsh `$X` is a plain variable no process inherits: it is always empty in a script.

## Tool-first config, action-first cli

The cli reads action first (`wut s e sync ptyxis`); the config tree is tool first (`ptyxis/sync.zsh`). `script` puts the
action last so both read the same way round, though a term matches whichever level it names. `exec` takes an action and
a tool whole, `find` the start of a word of either. Cardinality splits on the same argument: `wut s e setup` runs every
setup script gated for this machine, while naming a tool runs its one script — see [COMMANDS.md](COMMANDS.md).

A script file that no `script.yaml` entry names is unreachable and must not surface. `cfg/script/orphan/setup.nu` is the
fixture that holds that.

## The client's gates

`sys_*` gates are resolved on the server, from context the client sent. The rest cannot be — the server does not know
what the client has — so `script find` and `script exec` with an action alone hand the client the plan as data
(`SCRIPT_PLAN`), and `scriptPlanHere` in `src/sh/nu/script.nu` answers them:

- **has_cmd** — each of its commands is here, and of a list among them one is (`scriptCmdNeeds`): on PATH, or an app the
  desktop knows, as a file key is ([FILE.md](FILE.md#apps-the-desktop-knows)). A setup for a tool that is not there has
  nothing to set up
- **no_cmd** — none of its commands is here. An install whose tool is already in has nothing to install
- **has_svc** / **no_svc** — the same for services (`scriptHasSvc`), which is how a windows feature shows it is
  installed: `sc.exe query` on windows, a systemd unit file on linux. A windows feature's install gates on `no_svc`, and
  a setup of it on `has_svc`
- **has_path** — one of its paths exists (`scriptHasPath`), `~` being the home dir: a file the script itself works on
  that is not a command, such as a standalone install's own binary, or the macos bundle a setup reads its paths from
- **no_ssh** — the session is not ssh (`SSH_CONNECTION` is unset). Some tools (`utmctl`) only answer the desktop session
  logged in at the machine, which an ssh session is not

All are cheap, so they run before anything is shown, as
[OPS.md](OPS.md#cost-decides-which-side-of-the-gate-work-sits-on) has every op's cheap reads do. Whether a script has
more to do beyond that — whether a setup's state already matches — is not asked up front: answering it means running
each script's own checks, which is the script's work, so it happens once the script runs, and the script says
`already set` or `already installed` itself. That keeps every setup and teardown listed wherever its tool is, ready to
run again after a change to wut-config.

`script find` lists each action with the tools needed here, then the ones these gates leave out, a group per reason in
the same shape, nested one level as `virt find` nests a manager's pods. The listing is the answer, so there is no table
under it. The groups come in the order of how little it takes to make their scripts needed, so the top of the list is
what to do first:

- **unmet tool dependency** — a failed `has_` gate, and nothing else short: once the tool is in, the script is needed. A
  tool short of something its own name does not say is listed with it, as `pxe (syslinux)`,
  `wsl (LxssManager or WSLService)` and `rectangle (/Applications/Rectangle.app)` are
- **no desktop session** — the machine is right and the session is what is short: a `sys_os_de` gate with no desktop
  reported, as over ssh, or a failed `no_ssh`
- **wrong desktop session** — a `sys_os_de` gate that meets another desktop
- **found tool already** — a failed `no_` gate. The command or service the script would leave behind is here, which is
  all the gate knows, so there is nothing to put right

A script that fails more than one gate is listed under the last of these groups it belongs to: a `gnome-terminal` setup
on plasma is under `wrong desktop session` whether or not `gnome-terminal` is installed, since installing it would not
make the script needed. That is what keeps `unmet tool dependency` to the scripts a tool alone would bring in. None is
called not applicable: a script that can never run on this machine (another platform, os or cpu) was dropped by its
other `sys_*` gates on the server and is never listed. A script that does apply is always listed, or nobody would know
it is there. `script exec` with an action alone tables only what is needed, or says `nothing to do`. `script exec` with
a tool named is not gated: the run was asked for by name, so the script's own `'<tool> is not installed'` or
`'already installed'` explains a no op.

Declare `has_` only where the tool must already exist, and `no_` where a command or a service being there means the
script has run: every install today, and any other script that leaves one behind — never `has_` on an install, or it
would skip exactly when it is needed. A script that gates on something none of a command, a service or a path names (a
registry value, what a config file holds) keeps that check in its body only.

## Writing a script

Every script works out what there is to do — reading only — before its first question, and asks through shire's `opAsk`,
never its own `read`, `Read-Host` or `input`. wut does not know what an op means: the names and what each one checks
before asking belong to the config. A script asks only when there is something to do, and once per step.

## Planning

`script` plans like every other command: the server emits `SCRIPT_PLAN` as data and the bodies behind ids in a generated
`scriptRunUnit`, and `scriptPlanRun` takes what `scriptPlanHere` left, tables it, and spawns only what was picked. There
is nothing to carry across processes, because the decision is made once before any script is spawned.

`script find` prints what it matched and stops, per [OPS.md](OPS.md) — it has nothing left to do once you answer.

The scripts themselves still ask their own questions once running. Those are per action consent written into the script,
not a manager choice, and they come after the plan was agreed.

## Quoting

`opPrint*RunCmd` evals its arguments, so a value passed to one has its quoting stripped unless it is passed as
`${(qq)var}`. See [NUSHELL.md](NUSHELL.md) for the nu side of the same problem.

## A pack group's own scripts

A script directory named for a pack group is that group's own, and `pack` runs its actions around the group's ops:
`setup` before an add and `sync` after it, `teardown` before a remove, and `add`, `remove`, `sync` and `tidy` as paths
of those ops ([RULES.md](RULES.md#a-pack-groups-own-scripts)). They stay scripts like any other: `wut s e sync goup`
runs goup's sync on its own. A bare package sync also offers standalone sync scripts without a package definition, such
as Windows Terminal's, with the same platform and installed-tool gates. Standalone tidy scripts join a bare package
tidy.
