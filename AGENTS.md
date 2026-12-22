# AGENTS.md

wut serves shell scripts over HTTP, rendered per request for nu, pwsh and zsh. Config comes from the sibling repo
wut-config (`cfg.dir` in `settings.toml`, or `WUT_CFG_DIR`); `cfg/` here is only the fixtures the tests use. Built on
shire (`@meop/shire`). Read [docs/DESIGN.md](docs/DESIGN.md) first: it holds the rules every command keeps and the
decisions behind them.

## The live checkout

On stone, `wut.service` runs `deno run --watch src/srv.ts` in `/vol/code/meop/wut`, on port 9000, with the config in
`../wut-config/cfg`. Every host's `wut` talks to it, so any edit, staged change or branch switch in that checkout
reaches every host at once. Make changes in a worktree. To try one from a host before it is merged, run a second server
from the worktree:

1. Write a `settings.toml` in the worktree. It is gitignored. Copy the live one, but change the `port` (9010) and set
   `cfg.dir` to the config to serve: `../wut-config/cfg`, or a wut-config worktree's `cfg`.
2. Run `deno task start` in the worktree.
3. On the host, run one command with `WUT_URL=http://stone.local:9010` and a temporary `WUT_HOME`. That way the host's
   own `~/.wut` is left alone.
4. Stop the server when you're done.

## Commands

```bash
deno task check           # type check
deno task format          # apply formatting (modifies files)
deno task format:check    # verify formatting without modifying
deno task lint            # lint
deno task start           # development mode with hot reload
deno task start:systemd   # start via systemd
deno task stop:systemd    # stop via systemd
deno task test            # run tests (snapshot + syntax)
deno task test:update     # regenerate snapshots after intentional changes
deno outdated             # available dependency updates
```

After a change: `deno task check`, `deno task format`, `deno task lint` (fix and repeat), then `deno task test`. If
snapshot tests fail on intended output changes, run `deno task test:update` and review
`git diff
src/cmd/__snapshots__/`: the syntax check is automatic, but whether the output is right takes a human.
Markdown is formatted with `dprint fmt`.

Run tests through `deno task test`, never a bare `deno test`: the task sets `WUT_ENV=test`, which loads
`settings-test.toml` and the fixtures in `./cfg`. Without it the tests read the live wut-config that `settings.toml`
names and fail on its content rather than on the code. Some ops need interactive testing on a real machine and cannot be
automated. Read [docs/TESTS.md](docs/TESTS.md) before adding tests: a script snapshotted without `wutNuPinned=1` pins
the hop to nu, not the op.

## Dependencies

- `deno.lock` is written by deno alone (`deno install`, `deno update`); never edit it by hand. While `links` holds
  `../shire`, deno leaves the jsr shire entry out of the lock and puts it back once the link is gone.
- wut tracks shire's latest release: when shire releases, `deno.json` takes that version and the lock follows. The
  link's entry in the lock is the linked checkout's version, which deno rewrites on any run once shire moves on; that
  change is commit-worthy, never one to put back.

## Code conventions

- `deno fmt` settings are in `deno.json`. An `if` body always has curly braces, on its own lines.
- Imports in three groups, blank line between, each sorted by source: `node:*`, then external packages, then local
  files.
- A new name filter uses the primitives in `src/match.ts` and `src/sh/nu/match.nu`, not its own comparison.

## Places the code misleads

- `-y` answers wut's one question and is never passed on as a tool's flag (`--noconfirm`, `--yes`). Do not add flags
  that answer a tool's own prompts.
- Everything the server sends is data the client filters. Never pre-render a listing on the server.
- A request without `wutNuPinned=1` renders only the hop to the pinned nu, whatever the op. pwsh and zsh reach every
  command through it; `script exec` then spawns each script in the shell it is written for.
- Code that changes the machine runs in a `wutLockScope` and calls `wutLockHold` right before its first change, after
  any question.
- Every `catch` in wut's nu calls shire's `opRethrowInterrupt` first; `catch_test.ts` fails on one that does not.
- `src/vers.ts` is the nu every client runs, exactly, and the oldest pwsh and zsh the scripts are written for. Change it
  to a new minor release only when scripts will use its features; a patch only for a fix wut needs.

## CLI output

A blank line means the run has moved to the next step. A step prints its blank (`opPrint ''`) only once something has
printed before it (`PACK_PRINTED`), and only when it prints something itself. The steps are the probes, the listing, the
gate table, its question, and the work the question lets through; each group's block in a listing is one too.
`wutSelectRead` prints the question's blank, under `-y` too; shire's `opAsk` prints its own. Work the question lets
through opens each of its steps with `wutStep`, a blank and the step's name: each manager, the files, and each script by
action and tool.

## Read before changing

- [docs/DESIGN.md](docs/DESIGN.md): scope, invariants, decisions, limits. Any change to a rule there changes it in the
  same commit.
- [docs/OPS.md](docs/OPS.md): the shape every op shares, the prompt, the host lock, ctrl-c.
- [docs/COMMANDS.md](docs/COMMANDS.md): how a term matches a name.
- [docs/PACK.md](docs/PACK.md): packs, groups, plans, toolchain managers.
- [docs/VIRT.md](docs/VIRT.md): instances, networks, podman layers, qemu, lxc, snapshots.
- [docs/FILE.md](docs/FILE.md): file keys, sync, generated sources.
- [docs/SCRIPT.md](docs/SCRIPT.md): script ownership and client gates.
- [docs/RULES.md](docs/RULES.md): the shape of `file.yaml`, pack group yaml and `script.yaml`.
- [docs/NUSHELL.md](docs/NUSHELL.md): nu quirks that have caused bugs; read before editing `src/sh/nu/`.
- [docs/TESTS.md](docs/TESTS.md): test tiers, snapshots, adding cases.
