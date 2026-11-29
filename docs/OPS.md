# Ops: one shape, one decision

Every command — `pack`, `virt`, `file`, `script` — runs the same way. This is that shape; the per-command pages
([PACK.md](PACK.md), [VIRT.md](VIRT.md), [FILE.md](FILE.md), [SCRIPT.md](SCRIPT.md)) only cover what is theirs alone.

## Who answers what

The server and the client each know half the question, and neither can answer for the other.

- **server** — what the config says. Which groups exist, which instances a host declares, which scripts a platform is
  gated for. It resolves all of that and emits it as **data**.
- **client** — what this machine actually has. Whether `pacman` is on this PATH, whether `podman` is installed, whether
  the tool a script needs exists.

So the server never pre-renders a listing. Pre-rendered text has nowhere left to apply the client's half, and the op
then offers things the machine cannot do. That is exactly how `virt find` drifted: it shipped `opPrint` lines and so
listed lxc, podman and qemu on machines that had none of them.

Each command has one client-side predicate for its half:

| Command  | Predicate         | Answers                                                     |
| -------- | ----------------- | ----------------------------------------------------------- |
| `pack`   | `packManagerHere` | is this manager on PATH                                     |
| `virt`   | `virtManagerHere` | is this manager on PATH                                     |
| `file`   | `fileBinHere`     | is this tool installed                                      |
| `script` | `scriptPlanHere`  | is a `has_` command, service or path there, a `no_` one not |

## The PATH wut checks is the one a new shell would have

Every predicate above reads PATH, and the PATH wut inherits is the calling shell's, as it was when that shell started. A
tool installed since then — by an earlier run, or by this one — lands somewhere it may not reach yet: `~/.cargo/bin`
after a first rustup, `~/.gitbin/bin` after gitbin bootstraps itself, brew's keg-only `opt` dirs. Answering "not here"
for those, or asking for a new shell, would hand work back that wut can do itself.

wut already knows where such tools land: the env stage it deploys (the files `file` syncs into `~/.zsh/env`,
`~/.pwsh/env`, `env.nu`) states every one, per platform and install approach, and adds each once it exists. So the
client asks the native shell for the PATH a new one would start with — `zsh -c`, which reads the env stage, and on
windows `pwsh -c`, joined with the Machine and User PATH the registry holds for installers — and takes it as its own
before any check runs. `pack` refreshes again after each stage of installs, before the post scripts that look for what
they put down. Everything the run spawns inherits the result, and no tool's location is stated anywhere in wut itself.

## Filter, summarise, ask once

The client then does the same three things, in this order:

1. **filter** the server's data by that predicate
2. **summarise** what is left, as a table
3. **ask once**, and run what was picked without asking again

Order matters. The filter comes first so a machine with nothing installed is _told_ — `manager not installed: ...` —
rather than asked a question whose answer changes nothing. And the ask is once, for the plan as a whole.

`pack` and `virt` ask it as a numbered selection over the summary rather than a yes/no: empty takes everything, `0`
quits, and `1 3` / `1,3` / `1-3` take a subset, in gitbin's syntax. The rows were already built and shown, so answering
them is cheaper than cancelling to re-run behind a filter flag — which is why neither command has one. `-y` takes
everything. It answers wut's question only: a tool's own prompts are the tool's, and wut never answers them for the user
(see [PACK.md](PACK.md)).

What goes where is fixed. A **summary** is the indented breakdown above the table — a manager, the groups under it, the
packages and scripts under each — and it is the only place a list is printed, so a long one wraps where wrapping reads
fine. The **table** is the choice: one row per thing the op can act on alone, a cell per field, and never a list in a
cell, so no row grows past one line however much it carries. A group is one row, its packages in the summary; a loose
name is a row of its own. All of them are drawn by one `wutTable`, in `sel.nu` beside `wutSelectRead`.

The plan travels as data and the bodies behind it as generated code — `PACK_PLAN` with `packRunUnit`, `VIRT_PLAN` with
`virtPlanRun` — so code stays code and the plan stays data.

## An op asks when work follows the answer

Every op shows what it knows first. Whether it then asks is not about whether it writes — it is about whether anything
is left to do once you answer:

| Op                                                        | Shows                    | Then asks about              |
| --------------------------------------------------------- | ------------------------ | ---------------------------- |
| `pack add`                                                | manager, group, packages | installing them, and `?`     |
| `pack remove`                                             | manager, group, packages | removing them                |
| `pack sync <names>`                                       | manager, group, packages | updating them                |
| `pack list <term>`/`outdated <term>`                      | manager, packages        | running them for those terms |
| `pack list`/`outdated`/`info`/`sync`/`tidy`               | nothing yet              | which managers to run        |
| `virt add`/`on`/`off`/`remove`/`list`/`run`/`sync`/`tidy` | manager, instances       | which managers to run        |
| `file sync`, `file outdated`, `file remove`               | tool, files              | which tools to write or read |
| `script exec`                                             | action, tool, shell      | running them                 |
| `pack find`                                               | the groups it matched    | searching for what it cannot |
| `virt find`, `file find`, `script find`                   | everything               | — nothing left, so no prompt |

A `find` already knows what it is going to say, so answering would gate nothing: it prints and stops. `pack find` is the
one that can have work left — a typed name no group claimed is only resolvable by asking managers — so the server emits
`packFindSearch` beside `packFindShow` only when there is something to search for, and that search is what the prompt
guards.

The ops with nothing to show first are the ones whose output _is_ the manager running: `info`, `tidy` and a bare `list`,
`outdated` or `sync` cannot describe a plan they have not run yet. They go straight to the table. Given a name, `list`,
`outdated` and `sync` all escape this, since a name is answerable locally — see below. The table can only ever offer
managers that can do the op at all: one whose file has no arm for it is not a choice, it is an absence.

`src/cmd/prompt_test.ts` holds this: that every op with work left reaches a prompt, that a `find` reaches none, that
`pack find` with an unresolved name does, and that a gate is never emitted inline.

Once means once for the whole run. `PACK_AGREED` and `VIRT_AGREED` carry the answer past the first question, so every
manager function downstream acts without asking again. Downstream there is nothing left that _could_ ask: the
per-manager confirms these flags used to guard are gone, rather than merely unreachable, so a manager reached by some
future path fails loudly instead of stopping a generated script on a hidden `input`.

## Cost decides which side of the gate work sits on

The gate splits an op in two, and **cost** is what decides where each piece goes. Both halves of that matter, and
getting either wrong shows up the same way: as a table nobody can act on.

**Expensive work goes behind it.** `pack add`'s loose-name lookups and `pack find`'s search reach the network, so they
run against the managers you picked rather than every one installed. A gate the expensive work happens in front of is
decoration.

**Cheap work goes in front of it**, because that is what lets the table say something. If an op can answer its own
question by reading the machine, it should have done so by the time it asks:

| Op                      | The answer                      | Read from      | So it runs |
| ----------------------- | ------------------------------- | -------------- | ---------- |
| `pack add`              | who could serve this name       | registries     | after      |
| `pack find`             | who could serve what is left    | registries     | after      |
| `pack outdated`         | what is behind upstream         | remote index   | after      |
| `pack info`             | what upstream says about a name | registries     | after      |
| `pack remove`           | who already has this name       | local listings | before     |
| `pack list <term>`      | who has anything matching       | local listings | before     |
| `file sync`, `outdated` | which tools are on this PATH    | `which`        | before     |
| `virt remove`, `sync`   | which instances were added      | local files    | before     |

Deferring a cheap answer buys nothing and hides the one thing worth reading. That is what `pack list <term>` used to do:
it offered every manager on the box and filtered afterwards, while `pack remove` of the same name resolved it outright —
so the two disagreed about where a package lived. They now walk the same listings. See
[PACK.md](PACK.md#add-and-remove-ask-different-questions).

The test worth applying to a new op runs both ways: **if answering the prompt is the first thing that could tell you
anything, it came too early; if the work is already done by the time you are asked, it came too late.**

An op can sit on both sides, split by its argument. A bare `pack list` has nothing cheaper than the dump itself — the
answer _is_ the output — so its only question is which managers to run. Given a term, the answer is a local listing and
comes first.

`file list` is the exception that proves it: it reads what is on disk for the pairs the server already sent, so there is
no set to summarise and nothing to decide. `file outdated` reads too, but it makes the same GET per pair that `sync`
does, so it states its plan and asks first, as `pack outdated` does.

Scripts are the one place a second question is legitimate: a script's own body may ask before it acts. That is per
action consent written into the script, not a manager choice, and it happens after the plan was agreed.

## Ctrl-C stops the run

A ctrl-c is the user stopping wut, never a failure to record and step past. That holds in all three shells: zsh and pwsh
stop on it without being told to, and nu would too, except that its `try` catches it — so every catch in wut's nu hands
the error to shire's `opRethrowInterrupt` first (see [NUSHELL.md](NUSHELL.md)). A command that reads the ctrl-c itself
and exits 130 counts as one. Anything else that ends a command — a failure, or a signal aimed at that command alone — is
that command's failure: the run records it and goes on.

Stopping looks the same in every shell, too: no error output. nu gets there through shire, which wraps every nu script
it builds in one handler that exits 130, as zsh does.

How the shells around nu treat a ctrl-c, which the hop from the calling shell to nu relies on:

- zsh waits for the command it is running, then exits with that command's status, so nu's 130 reaches the prompt.
- pwsh waits only for a native command that runs standalone — its output going straight to the console, as the hop's
  does. One whose output pwsh captures (`$x = & nu …`, or piped into a cmdlet) is killed on the spot
  (`NativeCommandProcessor.StopProcessing`), which would cut nu off mid-cleanup. The hop must stay standalone.
- A pwsh script stopped by a ctrl-c exits 0 itself; at an interactive prompt, `$LASTEXITCODE` is nu's 130.

## One host lock

Anything that changes the machine can meet anything else that does: two `pack add`s race for the package database, a
`script exec` whose script runs pacman meets a `pack sync`, a script that rewrites the lxc bridge meets a `virt sync`,
and a pack op can run a script that runs another wut. So there is one lock for the whole machine, not one per command,
and every run that is about to change the machine takes it first.

It is held from where a run starts to change the machine until the run ends, never across the question before that:

- **The scope.** The server wraps an op that may change the machine in `wutLockScope` (`lockRun` in `src/sh.ts`), named
  for what a run waiting on it is told: `wutLockScope 'pack sync' { packManagerPlanRun }`. The scope takes nothing; it
  marks the run as one that may, and gives the lock back when the run ends, if the run took it.
- **The hold.** A runner calls `wutLockHold` at the point its work starts, right after its question: pack where it sets
  `PACK_AGREED`, virt where it sets `VIRT_AGREED` (`roll` and `unroll` after their own per-instance question instead),
  file where `sync` starts writing, script after its pick. Outside a scope `wutLockHold` does nothing, so a reading op
  that shares a runner with a changing one, `list` beside `outdated`, takes no lock.
- **New code that changes the machine** runs in a scope and calls `wutLockHold` before its first change, after any
  question. A hold anywhere in a run that already holds the lock does nothing, so calling it again is always safe.

Which ops run in a scope:

| Command  | In a scope                                                                       | Not                        |
| -------- | -------------------------------------------------------------------------------- | -------------------------- |
| `pack`   | `add`, `info`, `outdated`, `pull`, `remove`, `renew`, `sync`, `tidy`             | `find`, `list`             |
| `virt`   | `add`, `on`, `off`, `remove`, `snap`, `unsnap`, `roll`, `unroll`, `sync`, `tidy` | `find`, `list`, `run`      |
| `file`   | `remove`, `sync`                                                                 | `find`, `list`, `outdated` |
| `script` | `exec`                                                                           | `find`                     |

Pack's info and outdated only report, but each manager refreshes its index first, and a refresh writes the package
database as an add does. `virt run` acts but takes no lock: it is a foreground session that can last hours and touches
nothing `add` owns ([VIRT.md](VIRT.md#qemu-add-installs-run-does-not)), so holding the lock through it would block every
other change until the guest shuts down. `src/cmd/lock_test.ts` holds this table.

A second run waits for the lock, and says once what it waits on:

```
waiting for `wut pack sync` (pid 4242) to finish changing this host
```

It goes on when the holder lets go, and a ctrl-c stops the wait. It waits rather than refusing because a holder is doing
work by then, not sitting at wut's question: the wait ends when the work does. What can still hold the lock across a
prompt is a tool's own (pacman's `[Y/n]`) or a script's (`opAsk` in a setup script), asked after wut's question, while
the work runs; the waiting run's line names who it waits for.

How it holds:

- **One place, every platform.** Every command's client side runs in the pinned nu, whichever shell called wut, so the
  lock is written once, in `src/sh/nu/lock.nu`, and holds the same from zsh, pwsh and nu, on linux, macos and windows,
  on any arch. Each command's script loads it beside `sel.nu`, whether or not the op locks.
- **Atomic take.** The lock is the directory `$WUT_HOME/lock/host`, made by the os's own `mkdir` (`cmd /c mkdir` on
  windows), which fails when the directory is already there; nu's `mkdir` is `mkdir -p` and cannot tell. No `flock`,
  which macos lacks. Inside, `pid` holds the holder's pid and the time it started, and `what` the scope's name.
- **A run inside a run.** A run the holder starts — a wut a pack op chains to, a script that calls wut — is inside the
  lock rather than waiting on its own parent. It knows by the stamp the holder hands down in `WUT_LOCK_HOST`, or, when
  `sudo`, `su` or a service started it without that environment, by the holder's pid among its own ancestors (nu's `ps`,
  on every platform). A scope inside a scope keeps the outer one's name, and only the outer one gives the lock back.
- **Stale is free.** A holder whose pid is gone, or whose pid now belongs to a process that started at another time, is
  not holding anything: its directory is removed and taken, without a word. A directory with no `pid` yet is a run
  between its `mkdir` and its write, and is waited on for up to 5s before it counts as stale.
- **Released however it ends.** A run that ends, fails or is stopped by a ctrl-c gives the lock back first: the catch
  around the scope releases, then hands the error on through `opRethrowInterrupt`, so a ctrl-c still stops the run
  (above). nu cannot catch an `exit`, and a run that recorded failures ends on `exit 1`; that leaves the directory with
  a holder that is gone, which the next run takes as stale. A kill, a crash, or a second ctrl-c landing during the
  release leave the same.
- **Per machine, per user.** The lock lives under `WUT_HOME`, which is per user. wut runs as the user and reaches root
  through `sudo`, so in practice that is per machine; two users changing one machine at once are not kept apart.
- **wut's runs only.** The lock keeps wut's own runs apart. Another program holding a manager's own lock
  (unattended-upgrades, PackageKit) still makes that manager fail, and wut reports it as failed.

Two runs that find the same stale lock at the same moment both try to take it; the `mkdir` lets one through, and each
checks the holder again just before removing, so neither removes the other's fresh lock outside a window of
microseconds.

## Nothing matched, nothing installed

Different absences, different messages:

- a filter that matched nothing → `no instance matched: ...` / `no file matched: ...` / `no script matched: ...`, per
  [COMMANDS.md](COMMANDS.md#nothing-matched). `find` is exempt: an empty search result is an answer.
- everything matched but nothing is installed → `manager not installed: ...`, from the client's filter.
- a `virt remove` or `sync` whose manager is here but whose instances were never added → `instance not added: ...`
  ([VIRT.md](VIRT.md#remove-and-sync-act-on-what-was-added)).

None is an error. Each is said out loud rather than emitting a body that quietly does nothing.
