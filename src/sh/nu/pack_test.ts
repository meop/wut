import { stripVTControlCharacters } from 'node:util'

import { assertEquals, assertStringIncludes } from '@std/assert'

import { runNu } from '../../_test.ts'
import { getScriptFlavorOpPreamble } from '../../sh.ts'

const LOCK_NU = new URL('./lock.nu', import.meta.url).pathname
const APP_NU = new URL('./app.nu', import.meta.url).pathname
const PACK_NU = new URL('./pack.nu', import.meta.url).pathname
const SCRIPT_NU = new URL('./script.nu', import.meta.url).pathname
const FILE_NU = new URL('./file/file.nu', import.meta.url).pathname
const SEL_NU = new URL('./sel.nu', import.meta.url).pathname
const PATH_NU = new URL('./path.nu', import.meta.url).pathname
const MATCH_NU = new URL('./match.nu', import.meta.url).pathname

// `which` is the only thing these decisions read, so a PATH of stub binaries is the whole fixture
async function withManagers(present: Array<string>, probe: string): Promise<string | null> {
  return await withStubs(Object.fromEntries(present.map((n) => [n, ''])), probe)
}

// the installed checks read what a manager says, not just that it exists, so those stubs carry a body: the real
// listing formats, verbatim, since parsing them is the thing under test
async function withStubs(
  stubs: Record<string, string>,
  probe: string,
  managers: Array<string> = ['gitbin', 'brew', 'paru', 'yay', 'pacman', 'apt'],
  // manager files to source too, when the test runs an op end to end rather than probing one decision
  managerFiles: Array<string> = [],
  allowFailure = false,
  // rows to pick instead of prompting, or a body that picks them, for a run with more than one table
  pick?: Array<number> | string,
): Promise<string | null> {
  const dir = await Deno.makeTempDir()
  const home = await Deno.makeTempDir()
  try {
    // a stub named ~/<path> is put under the test's home instead, its dir ahead of the others on PATH: where an
    // installer of its own would put it, like goup's go
    const path: Array<string> = []
    for (const [name, body] of Object.entries(stubs)) {
      const at = name.startsWith('~/') ? `${home}/${name.slice(2)}` : `${dir}/${name}`
      const atDir = at.slice(0, at.lastIndexOf('/'))
      if (atDir !== dir && !path.includes(atDir)) {
        await Deno.mkdir(atDir, { recursive: true })
        path.push(atDir)
      }
      await Deno.writeTextFile(at, `#!/bin/sh\n${body}\n`)
      await Deno.chmod(at, 0o755)
    }
    path.push(dir)
    const body = [
      // the same op helpers the client is sent, so the checks print and run exactly as they do in a real script. the
      // checks echo themselves, which is right in a run and noise in a decision probe, so a probe hides them
      (await getScriptFlavorOpPreamble('nu')).replace(
        /^def opPrintCmd --wrapped \[\.\.\.args\] \{$/m,
        '$&\n  if PROBE_QUIET in $env { return }',
      ),
      await Deno.readTextFile(PATH_NU),
      await Deno.readTextFile(MATCH_NU),
      pick == null ? await Deno.readTextFile(SEL_NU) : (await Deno.readTextFile(SEL_NU)).replace(
        /^def wutSelectRead [\s\S]*?^}$/m,
        `def wutSelectRead [max: int] { ${
          typeof pick === 'string' ? pick : JSON.stringify(pick).replaceAll(',', ' ')
        } }`,
      ),
      await Deno.readTextFile(LOCK_NU),
      await Deno.readTextFile(APP_NU),
      await Deno.readTextFile(SCRIPT_NU),
      // a probe that stubs a file function brings its own, so the real one is left out rather than defined twice
      (await Deno.readTextFile(FILE_NU)).replace(
        /^def --env (fileSyncTool|fileRemoveTool) [\s\S]*?^}$/gm,
        (def, name) => probe.includes(`def --env ${name} `) ? '' : def,
      ),
      await Deno.readTextFile(PACK_NU),
      ...await Promise.all(
        managerFiles.map((m) => Deno.readTextFile(new URL(`./pack/${m}.nu`, import.meta.url).pathname)),
      ),
      // plain rather than coloured, so an assertion can match the command a check printed
      `$env.GRAYSCALE = '1'`,
      ...(managerFiles.length ? [] : [`$env.PROBE_QUIET = '1'`]),
      `$env.HOME = '${home}'`,
      `$env.PATH = ${JSON.stringify(path).replaceAll('"', "'")}`,
      `$env.PACK_MANAGERS = ${JSON.stringify(managers).replaceAll('"', "'")}`,
      probe,
    ].join('\n')
    return await runNu(body, allowFailure)
  } finally {
    await Deno.remove(dir, { recursive: true })
    await Deno.remove(home, { recursive: true })
  }
}

// a rustc beside cargo, as every cargo has: one from another install is a split, and the cargo is not offered
const RUSTC = `printf 'rustc 1.99.1 (58cf8f9c3 2026-10-13)\\n'`

// what each manager really prints, trimmed to the shapes that have to parse correctly
const LISTINGS: Record<string, string> = {
  gitbin: `case "$*" in
  "list --long-names") printf 'bat\\nnu\\nripgrep\\n' ;;
  *) exit 1 ;;
esac`,
  cargo: `case "$*" in
  "install --list") printf 'cargo-update v22.1.1:\\n    cargo-install-update\\n    cargo-install-update-config\\n' ;;
  *) exit 1 ;;
esac`,
  uv: `case "$*" in
  "tool list") printf 'git-filter-repo v2.47.0\\n- git-filter-repo\\nhf v1.29.0\\n- hf\\n' ;;
  *) exit 1 ;;
esac`,
  // the tree is what `list` dumps; --parseable is what every check reads, one full path per line
  pnpm: `case "$*" in
  "list --global") printf '/home/x/.local/share/pnpm/global/v11 (PRIVATE)\\n\u2502\\n\u251c\u2500\u2500 node@26.2.0\\n\u2514\u2500\u2500 npm@12.0.2\\n' ;;
  "list --global --parseable") printf '/home/x/.local/share/pnpm/global/v11\\n/home/x/.local/share/pnpm/global/v11/bf5-19e/node_modules/node\\n/home/x/.local/share/pnpm/global/v11/833-1a0/node_modules/npm\\n/home/x/.local/share/pnpm/global/v11/aa1-2b3/node_modules/@scope/tool\\n' ;;
  *) exit 1 ;;
esac`,
  // brew's own two answers disagree: `list` names formulae and casks alike, `list --versions <name>` resolves
  // formulae only, so it exits 1 on a cask that is very much installed
  brew: `case "$*" in
  "list") printf 'jq\\nvivaldi\\nzstd\\n' ;;
  "list --cask") printf 'vivaldi\\n' ;;
  "list --formula") printf 'jq\\nzstd\\n' ;;
  "list --versions vivaldi") exit 1 ;;
  "list --versions jq") printf 'jq 1.8.1\\n' ;;
  *) exit 1 ;;
esac`,
  pacman: `case "$1" in
  --query) case "$2" in nushell) exit 0 ;; *) exit 1 ;; esac ;;
  *) exit 1 ;;
esac`,
}

Deno.test('nu / pack / the pacman family is offered once, widest first', async () => {
  const cases: Array<[Array<string>, string]> = [
    [['paru', 'yay', 'pacman'], 'paru'],
    [['yay', 'pacman'], 'yay'],
    [['pacman'], 'pacman'],
  ]
  for (const [present, expected] of cases) {
    const out = await withManagers(present, 'print (packManagersHere | str join " ")')
    if (out == null) {
      return
    }
    assertEquals(out, expected)
  }
})

// what nothing requires is read from the local database alone, and handed whole to a recursive remove. pacman
// exits 1 both when nothing is unrequired and when it cannot read the database, and neither may remove anything
Deno.test('nu / pack / pacman tidy removes exactly what nothing requires', async () => {
  const run = (unrequired: string, sudo = false) =>
    withStubs(
      {
        pacman: `case "$*" in
  "--query --deps --unrequired --quiet") ${unrequired} ;;
  *) exit 0 ;;
esac`,
        ...(sudo ? { sudo: 'exec "$@"' } : {}),
      },
      [`$env.PACK_OP = 'tidy'`, `$env.DRYRUN = '1'`, `$env.PACK_MANAGER = 'pacman'`, 'packPacman'].join('\n'),
      ['pacman'],
      ['pacman'],
    )
  const some = await run(`printf 'libfoo\\nlibbar\\n'`)
  if (some == null) {
    return
  }
  assertEquals(
    some.split('\n').some((l) => l.endsWith('pacman --remove --nosave --recursive libfoo libbar }')),
    true,
    some,
  )
  // the cache's empty folders are root's, so the find is elevated exactly as pacman is: by sudo where there is one
  assertEquals(some.includes('try { find /var/cache/pacman/pkg/'), true, some)
  const elevated = (await run('exit 1', true))!
  assertEquals(elevated.includes('try { sudo find /var/cache/pacman/pkg/'), true, elevated)
  assertEquals(elevated.includes('try { sudo pacman --sync --clean --clean'), true, elevated)
  for (const nothing of ['exit 1', `echo 'error: could not lock database' >&2; exit 1`]) {
    const out = (await run(nothing))!
    assertEquals(out.includes('--remove'), false, `${nothing}: ${out}`)
    assertEquals(out.includes('pacman --sync --clean --clean'), true, out)
  }
})

// which of the three a group declared only narrows what is acceptable: a pacman entry is a repo package any of
// them can install, a yay entry is from the AUR and bare pacman cannot
Deno.test('nu / pack / a declared manager widens to an aur helper, never narrows to pacman', async () => {
  const probe = `print ([paru yay pacman] | each { |m| (packManagerBest $m | default 'none') } | str join " ")`
  const withHelper = await withManagers(['yay', 'pacman'], probe)
  if (withHelper == null) {
    return
  }
  assertEquals(withHelper, 'yay yay yay')
  assertEquals(await withManagers(['pacman'], probe), 'none none pacman')
})

// the bug this covers: remove resolved a loose name with packExists, which answers whether a manager *could*
// serve it. every one of these managers could serve git-filter-repo — it is on npm, on pypi, on github — so the
// walk stopped at the first one in preference order and uninstalled from a manager that never had it
Deno.test('nu / pack / remove picks the manager that has the name, not the first that could serve it', async () => {
  const out = await withStubs(
    { gitbin: LISTINGS.gitbin, cargo: LISTINGS.cargo, uv: LISTINGS.uv },
    [
      `$env.PACK_OP = 'remove'`,
      `print (packFindFirstIn (packManagersHere) 'git-filter-repo' | default 'none')`,
    ].join('\n'),
    ['gitbin', 'cargo', 'uv'],
  )
  if (out == null) {
    return
  }
  assertEquals(out, 'uv')
})

Deno.test('nu / pack / a name no manager has installed resolves to nothing rather than to the first manager', async () => {
  const out = await withStubs(
    { gitbin: LISTINGS.gitbin, cargo: LISTINGS.cargo, uv: LISTINGS.uv },
    [
      `$env.PACK_OP = 'remove'`,
      `print (packFindFirstIn (packManagersHere) 'ripgrep-x' | default 'none')`,
    ].join('\n'),
    ['gitbin', 'cargo', 'uv'],
  )
  if (out == null) {
    return
  }
  assertEquals(out, 'none')
})

// each listing hangs detail off its entries — uv repeats the tool as `- name`, cargo indents the binaries a crate
// installs — and reading that detail as an entry is how a check starts agreeing with everything
Deno.test('nu / pack / the listings parse to entry names, not to their detail lines', async () => {
  const probe = (manager: string, name: string) => `print (packInstalled '${manager}' '${name}')`
  const cases: Array<[string, string, string]> = [
    ['uv', 'git-filter-repo', 'true'],
    ['uv', 'hf', 'true'],
    // `- git-filter-repo` is uv restating the tool's own binary, not a second tool
    ['uv', 'repo', 'false'],
    ['cargo', 'cargo-update', 'true'],
    // the binaries cargo-update installs are indented under it; neither is a crate you can uninstall
    ['cargo', 'cargo-install-update', 'false'],
    ['gitbin', 'nu', 'true'],
    ['pnpm', 'node', 'true'],
    ['pnpm', 'npm', 'true'],
    ['pnpm', 'nod', 'false'],
    // a scoped name is one name, and only the path form spells it whole
    ['pnpm', '@scope/tool', 'true'],
    ['pnpm', 'tool', 'false'],
  ]
  for (const [manager, name, expected] of cases) {
    const out = await withStubs(LISTINGS, probe(manager, name), Object.keys(LISTINGS))
    if (out == null) {
      return
    }
    assertEquals(out, expected, `${manager} / ${name}`)
  }
})

// exactly the reason packExists is exact rather than a search: pacman has nushell, not nushel
Deno.test('nu / pack / an installed check is exact, so a substring of a package is not that package', async () => {
  const probe = (name: string) => `print (packInstalled 'pacman' '${name}')`
  const out = await withStubs({ pacman: LISTINGS.pacman }, probe('nushell'), ['pacman'])
  if (out == null) {
    return
  }
  assertEquals(out, 'true')
  assertEquals(await withStubs({ pacman: LISTINGS.pacman }, probe('nushel'), ['pacman']), 'false')
})

// a group states which managers can serve it, never which one did; removing has to ask
Deno.test('nu / pack / removing a group skips a present manager that never installed it', async () => {
  const unit = JSON.stringify({
    group: 'nu',
    name: 'nu',
    paths: [
      { id: 'nu|cargo', manager: 'cargo', names: ['nu'] },
      { id: 'nu|gitbin', manager: 'gitbin', names: ['nu'] },
    ],
  })
  const probe = (op: string) =>
    [
      `$env.PACK_OP = '${op}'`,
      `print (packPickPaths (${JSON.stringify(unit)} | from json) | each { |p| $p.id } | str join ' ')`,
    ].join('\n')
  const out = await withStubs({ gitbin: LISTINGS.gitbin, cargo: LISTINGS.cargo }, probe('remove'), ['cargo', 'gitbin'])
  if (out == null) {
    return
  }
  // cargo is present and stated first, but gitbin is the one holding nu
  assertEquals(out, 'nu|gitbin')
  // adding still takes the first manager that is simply here, since nothing is installed yet to ask about
  assertEquals(
    await withStubs({ gitbin: LISTINGS.gitbin, cargo: LISTINGS.cargo }, probe('add'), ['cargo', 'gitbin']),
    'nu|cargo',
  )
  // sync asks the same installed question remove does, and being WIDE keeps every manager that answered yes
  assertEquals(
    await withStubs({ gitbin: LISTINGS.gitbin, cargo: LISTINGS.cargo }, probe('sync'), ['cargo', 'gitbin']),
    'nu|gitbin',
  )
})

// what started this: `p l <name>` found the name in uv while `p r <name>` did not, because one asked the manager's
// own listing and the other asked a registry. both now walk the same listings, so they agree by construction
Deno.test('nu / pack / list and remove agree on which manager holds a name', async () => {
  const stubs = { gitbin: LISTINGS.gitbin, cargo: LISTINGS.cargo, uv: LISTINGS.uv }
  const managers = ['gitbin', 'cargo', 'uv']
  const listed = await withStubs(
    stubs,
    `print ((packManagersHere) | where { |m| packLinesLike (packListedRaw $m) 'git-filter-repo' } | str join ' ')`,
    managers,
  )
  if (listed == null) {
    return
  }
  const removed = await withStubs(
    stubs,
    [`$env.PACK_OP = 'remove'`, `print (packFindFirstIn (packManagersHere) 'git-filter-repo' | default 'none')`].join(
      '\n',
    ),
    managers,
  )
  assertEquals(listed, 'uv')
  assertEquals(removed, 'uv')
})

// list is WIDE (substring, act on all) where remove is PINPOINT and exact — see docs/COMMANDS.md. the substring
// half is what a `p l git` has always meant, so the up-front check has to keep it
Deno.test('nu / pack / list matches the start of a word while remove matches exactly', async () => {
  const stubs = { uv: LISTINGS.uv }
  const like = (term: string) => `print (packLinesLike (packListedRaw 'uv') '${term}')`
  assertEquals(await withStubs(stubs, like('filter'), ['uv']), 'true')
  assertEquals(await withStubs(stubs, like('GIT-FILTER'), ['uv']), 'true')
  // the middle of a word is not its start
  assertEquals(await withStubs(stubs, like('ilter'), ['uv']), 'false')
  const exact = await withStubs(stubs, `print (packInstalled 'uv' 'filter')`, ['uv'])
  if (exact == null) {
    return
  }
  assertEquals(exact, 'false')
})

// a bare `list` has nothing cheaper than the dump itself, so it keeps the plainer manager-only plan: nothing is
// run before the table. with a term there is a local answer worth having first, so the listing runs up front
Deno.test('nu / pack / list runs a listing before the gate only when it has a term to answer', async () => {
  const run = (probe: string) =>
    withStubs(
      { uv: LISTINGS.uv },
      [`$env.PACK_OP = 'list'`, `$env.YES = '1'`, probe].join('\n'),
      ['uv'],
      ['uv'],
    )

  const bare = await run(`packTermPlanRun 'PACK_LIST_NAMES'`)
  if (bare == null) {
    return
  }
  // one dump, after the gate — the table is reached without having asked uv anything
  assertEquals(bare.split('uv tool list').length - 1, 1)
  assertEquals(bare.includes('git-filter-repo v2.47.0'), true)

  const termed = await run(
    [`$env.PACK_LIST_NAMES = ['git-filter-repo']`, `packTermPlanRun 'PACK_LIST_NAMES'`].join('\n'),
  )
  // twice: once to answer before the gate, once to dump after
  assertEquals(termed!.split('uv tool list').length - 1, 2)
  assertEquals(termed!.includes('1) uv'), true)

  // the dump is filtered by the same rule that answered: a term that starts a word of a line keeps the line
  const started = await run([`$env.PACK_LIST_NAMES = ['filter']`, `packTermPlanRun 'PACK_LIST_NAMES'`].join('\n'))
  assertEquals(stripVTControlCharacters(started!).includes('git-filter-repo v2.47.0'), true)

  // the summary before the gate names what matched, never the term: `wut p l go` showed `go` under gitbin, go and
  // winget, which read as each having a package called go when they had goup, gopls and goose game. hf is not
  // shown, since filter starts no word of it
  const summary = stripVTControlCharacters(started!).split('1) uv')[0].split('uv tool list').slice(1).join('')
  assertEquals(summary.includes('  git-filter-repo v2.47.0'), true)
  assertEquals(summary.includes('  filter'), false)
  assertEquals(summary.includes('hf'), false)
})

// the bug this covers: `wut p l vivaldi` found it under brew and `wut p r vivaldi` said no manager had it, moments
// apart on the same machine. `list` reads `brew list`, which names casks; the installed check asked
// `brew list --versions vivaldi`, which resolves formulae only and exits 1 on every cask
Deno.test('nu / pack / brew has a cask that its formula-only version query cannot see', async () => {
  const probe = (name: string) => `print (packInstalled 'brew' '${name}')`
  const out = await withStubs({ brew: LISTINGS.brew }, probe('vivaldi'), ['brew'])
  if (out == null) {
    return
  }
  assertEquals(out, 'true')
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('jq'), ['brew']), 'true')
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('vivaldo'), ['brew']), 'false')
})

// vivaldi is a cask, jq a formula, and the flag on a name has to narrow the check the same way it narrows the
// install — otherwise `--formula vivaldi` would answer true off the unnarrowed listing
Deno.test("nu / pack / a name's flags narrow the installed check, not just the install", async () => {
  const probe = (raw: string) => `print (packInstalled 'brew' '${raw}')`
  const out = await withStubs({ brew: LISTINGS.brew }, probe('--cask vivaldi'), ['brew'])
  if (out == null) {
    return
  }
  assertEquals(out, 'true')
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('--formula jq'), ['brew']), 'true')
  // the flavor that is not installed, under a name that is
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('--formula vivaldi'), ['brew']), 'false')
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('--cask jq'), ['brew']), 'false')
  // a bare flag names no package at all
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('--cask'), ['brew']), 'false')
})

// the flags are not distributive over the call: `brew uninstall --cask a --formula b` is not a thing brew accepts,
// so each distinct flag set gets its own invocation, in the order the names first introduce them
Deno.test('nu / pack / names carrying different flags are issued as separate invocations', async () => {
  const out = await withStubs(
    { brew: LISTINGS.brew },
    [
      `$env.DRYRUN = '1'`,
      `$env.PACK_REMOVE_NAMES = ['--cask vivaldi', 'jq', '--cask slack', '--formula node', 'zstd']`,
      `packOpRemove [brew uninstall]`,
    ].join('\n'),
    ['brew'],
    ['brew'],
  )
  if (out == null) {
    return
  }
  const calls = out.split('\n').filter((l) => l.startsWith('brew uninstall'))
  assertEquals(calls, [
    'brew uninstall --cask vivaldi slack',
    'brew uninstall jq zstd',
    'brew uninstall --formula node',
  ])
})

// what started this: `wut p s vlc` offered all eight managers and then handed the name to each one, so a manager
// that had never heard of vlc ran an upgrade against it — and deno, whose install is its update, installed it
Deno.test('nu / pack / a named sync only runs the managers that hold the name', async () => {
  const run = (names: Array<string>) =>
    withStubs(
      { gitbin: LISTINGS.gitbin, uv: LISTINGS.uv },
      [
        `$env.PACK_OP = 'sync'`,
        `$env.YES = '1'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_PLAN = '[]'`,
        `$env.PACK_SYNC_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packPlanRun',
      ].join('\n'),
      ['gitbin', 'uv'],
      ['gitbin', 'uv'],
    )

  const held = await run(['nu'])
  if (held == null) {
    return
  }
  // gitbin has nu, uv does not: one row, one sync, and uv is never handed the name
  assertEquals(held.includes('1) gitbin'), true)
  assertEquals(held.includes('uv)'), false)
  assertEquals(held.includes('gitbin sync nu'), true)
  // its refresh brings its own wedge up to date before it syncs with it
  assertEquals(held.indexOf('gitbin pull') > -1 && held.indexOf('gitbin pull') < held.indexOf('gitbin sync nu'), true)
  assertEquals(held.includes('uv tool upgrade'), false)

  const absent = await run(['vlc'])
  // nothing has it, so there is nothing to ask about: the checks answer and the run stops
  assertEquals(absent!.includes('no manager has installed: vlc'), true)
  assertEquals(absent!.includes('gitbin sync'), false)
  assertEquals(absent!.includes('uv tool upgrade'), false)
})

// add's search asks every manager, not just the first that has a name: gitbin and cargo both have lazygit here, so the
// managers are a second pick and the name goes to the one picked. a name only one has goes there without asking,
// and -y picks every row, which is wut's order again
Deno.test('nu / pack / add picks between the managers that all have a name', async () => {
  const gitbin = `case "$*" in
  "info lazygit --non-interactive") exit 0 ;;
  "info "*) exit 1 ;;
  *) exit 0 ;;
esac`
  const cargo = `case "$*" in
  "info lazygit"|"info onlycargo") exit 0 ;;
  "info "*) exit 1 ;;
  *) exit 0 ;;
esac`
  const run = (names: Array<string>, pick: string | null) =>
    withStubs(
      { gitbin, cargo, 'cargo-binstall': '', rustc: RUSTC },
      [
        `$env.PACK_OP = 'add'`,
        ...(pick == null ? [`$env.YES = '1'`] : []),
        `$env.DRYRUN = '1'`,
        `$env.PACK_PLAN = '[]'`,
        `$env.PACK_ADD_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packPlanRun',
      ].join('\n'),
      ['gitbin', 'cargo'],
      ['gitbin', 'cargo'],
      false,
      // the first table holds only '?'; the second, gitbin then cargo, is answered with cargo
      pick ?? undefined,
    )
  const installs = (out: string) =>
    out.split('\n').filter((l) => /^(gitbin install|cargo binstall) /.test(l)).map((l) => l.split(' ').at(-1))

  const picked = await run(['lazygit'], 'if $max == 1 { [1] } else { [2] }')
  if (picked == null) {
    return
  }
  assertEquals(picked.includes('2) cargo'), true)
  assertEquals(installs(picked), ['lazygit'])
  assertEquals(picked.includes('gitbin install'), false)

  const every = (await run(['lazygit'], null))!
  assertEquals(installs(every), ['lazygit'])
  assertEquals(every.includes('gitbin install lazygit'), true)

  // one manager has it: no second table
  const single = (await run(['onlycargo'], 'if $max == 1 { [1] } else { [] }'))!
  assertEquals(single.includes('2) cargo'), false)
  assertEquals(installs(single), ['onlycargo'])
})

// add's search refreshes every manager before it asks them, and the manager it picked then runs its own add, which
// refreshes too: an index is refreshed once a run, not once for each
Deno.test('nu / pack / add refreshes each manager once, before its search and its install', async () => {
  const out = await withStubs(
    { pacman: `case "$*" in "--sync --info sl") exit 0 ;; "--sync --info "*) exit 1 ;; *) exit 0 ;; esac` },
    [
      `$env.PACK_OP = 'add'`,
      `$env.YES = '1'`,
      `$env.DRYRUN = '1'`,
      `$env.PACK_PLAN = '[]'`,
      `$env.PACK_ADD_NAMES = ['sl']`,
      'packPlanRun',
    ].join('\n'),
    ['pacman'],
    ['pacman'],
  )
  if (out == null) {
    return
  }
  const lines = out.split('\n')
  const at = (text: string) => lines.findIndex((l) => l.includes(text))
  assertEquals(lines.filter((l) => l.includes('pacman --sync --refresh')).length, 1, out)
  assertEquals(at('pacman --sync --refresh') < at('--sync --info sl'), true, out)
  assertEquals(at('--sync --info sl') < at('pacman --sync --needed sl'), true, out)
})

// a plan whose rows are all '?' has no summary above its table, so the table's blank is the only one: never two
Deno.test("nu / pack / a plan of '?' rows alone has one blank before its table", async () => {
  const out = await withStubs(
    { gitbin: LISTINGS.gitbin },
    [
      `$env.PACK_OP = 'add'`,
      `$env.YES = '1'`,
      `$env.DRYRUN = '1'`,
      `$env.PACK_PRINTED = '1'`,
      `print 'probed'`,
      `$env.PACK_PLAN = '[]'`,
      `$env.PACK_ADD_NAMES = ['nowhere']`,
      'packPlanRun',
    ].join('\n'),
    ['gitbin'],
    ['gitbin'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes('1) ?'), true)
  assertEquals(out.includes('\n\n\n'), false, out)
})

// remove and sync both offer every manager holding a name: a name two managers both hold is not settled by whichever
// sorts first, the table is where one is picked. picking uv takes hf out of uv alone
Deno.test('nu / pack / remove and sync offer every manager holding a name, and the pick decides', async () => {
  const gitbin = `case "$*" in\n  "list --long-names") printf 'hf\\n' ;;\n  *) exit 0 ;;\nesac`
  const run = (op: string, pick: Array<number>) =>
    withStubs(
      { gitbin, uv: LISTINGS.uv },
      [
        `$env.PACK_OP = '${op}'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_PLAN = '[]'`,
        `$env.PACK_${op.toUpperCase()}_NAMES = ['hf']`,
        'packPlanRun',
      ].join('\n'),
      ['gitbin', 'uv'],
      ['gitbin', 'uv'],
      false,
      pick,
    )
  const removed = await run('remove', [2])
  if (removed == null) {
    return
  }
  assertEquals(removed.includes('1) gitbin'), true)
  assertEquals(removed.includes('2) uv'), true)
  assertEquals(removed.includes('uv tool uninstall hf'), true)
  assertEquals(removed.includes('gitbin uninstall'), false)
  assertEquals((await run('remove', [1, 2]))!.includes('gitbin uninstall hf'), true)
  const synced = (await run('sync', [1, 2]))!
  assertEquals(synced.includes('gitbin sync hf'), true)
  assertEquals(synced.includes('uv tool upgrade hf'), true)
})

// a group states which managers can serve it, never which one did, so a sync of a group nothing here holds has the
// same answer a loose name does: nothing to do, said once
Deno.test('nu / pack / syncing a group no manager holds says so rather than picking one', async () => {
  const unit = JSON.stringify({
    group: 'media/vlc',
    name: 'vlc',
    paths: [
      { id: 'media/vlc|gitbin', manager: 'gitbin', names: ['vlc'] },
      { id: 'media/vlc|uv', manager: 'uv', names: ['vlc'] },
    ],
  })
  const out = await withStubs(
    { gitbin: LISTINGS.gitbin, uv: LISTINGS.uv },
    [
      `$env.PACK_OP = 'sync'`,
      `$env.YES = '1'`,
      `$env.DRYRUN = '1'`,
      `$env.PACK_PLAN = ${JSON.stringify(`[${unit}]`)}`,
      `$env.PACK_SYNC_NAMES = [  ]`,
      'packPlanRun',
    ].join('\n'),
    ['gitbin', 'uv'],
    ['gitbin', 'uv'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes('no manager has installed: vlc'), true)
  assertEquals(out.includes('gitbin sync'), false)
  assertEquals(out.includes('uv tool upgrade'), false)
})

// deno's install is its update: `deno install --force --global vlc@latest` installs a name it has never seen, so
// a sync that reaches deno with an unheld name does not update anything, it adds it
Deno.test('nu / pack / sync never installs a name the manager does not hold', async () => {
  const run = (manager: string, names: Array<string>, files: Array<string>) =>
    withStubs(
      { gitbin: LISTINGS.gitbin, uv: LISTINGS.uv, pacman: LISTINGS.pacman },
      [
        `$env.PACK_OP = 'sync'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = '${manager}'`,
        `$env.PACK_SYNC_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        `pack${manager[0].toUpperCase()}${manager.slice(1)}`,
      ].join('\n'),
      ['gitbin', 'uv', 'pacman'],
      files,
    )

  // deno is not on this PATH at all, so the guard is asked through a manager that is: gitbin holds nu, not vlc
  const mixed = await run('gitbin', ['nu', 'vlc'], ['gitbin'])
  if (mixed == null) {
    return
  }
  assertEquals(mixed.includes('gitbin sync nu'), true)
  assertEquals(mixed.includes('vlc'), false)

  // nothing asked for is held, so the manager runs nothing — never the whole-manager upgrade
  const none = await run('gitbin', ['vlc'], ['gitbin'])
  assertEquals(none!.includes('gitbin sync'), false)

  // `pacman --sync --needed` would install a name it does not find, the same way. the check that answers that
  // names vlc out loud, as every check does, so what matters is that no install line carries it
  const native = await run('pacman', ['nushell', 'vlc'], ['pacman'])
  assertEquals(native!.includes('--sync --needed nushell'), true)
  assertEquals(native!.split('\n').some((l) => l.includes('--sync --needed') && l.includes('vlc')), false)
})

// the same listing answered every name in the plan and was run — and printed — once per name
Deno.test('nu / pack / a listing is asked once a run, however many names it answers', async () => {
  const out = await withStubs(
    { uv: LISTINGS.uv },
    [
      `$env.PACK_OP = 'remove'`,
      `mut answers = []`,
      `for n in ['git-filter-repo', 'hf', 'nope'] { $answers = ($answers | append (packInstalled 'uv' $n)) }`,
      `print ($answers | str join ' ')`,
    ].join('\n'),
    ['uv'],
    ['uv'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.split('uv tool list').length - 1, 1)
  assertEquals(out.trim().endsWith('true true false'), true)
})

// three ways deno's listing came back empty: nu's `ls` hides the dot directory deno keeps beside each shim, the
// list op ran a wut function through packOp — which runs its argument in a fresh `nu -c` that has never heard of
// it, and swallowed the not-found error — and the path was built from $env.HOME, which windows does not set
Deno.test('nu / pack / deno lists the global installs it actually holds', async () => {
  const seed = [
    `mkdir ([$env.HOME '.deno' 'bin' '.yarn'] | path join)`,
    `touch ([$env.HOME '.deno' 'bin' 'yarn'] | path join)`,
    `touch ([$env.HOME '.deno' 'bin' 'deno'] | path join)`,
  ]
  const held = await withStubs({}, [...seed, `print (packDenoInstalled | str join ' ')`].join('\n'), ['deno'])
  if (held == null) {
    return
  }
  // the shim's own file is not an install, and the dot directory beside it is the only record that it is one
  assertEquals(held.trim().endsWith('yarn'), true)

  const listed = await withStubs(
    { deno: '' },
    [...seed, `$env.PACK_OP = 'list'`, `$env.PACK_MANAGER = 'deno'`, 'packDeno'].join('\n'),
    ['deno'],
    ['deno'],
  )
  assertEquals(listed!.includes('yarn'), true)
  // and the check that answers for it agrees, rather than reporting nothing installed
  const check = await withStubs({}, [...seed, `print (packInstalled 'deno' 'yarn')`].join('\n'), ['deno'])
  assertEquals(check!.trim().endsWith('true'), true)
})

// uv has no info command: it can only be asked about a tool it already has, as the venv under `uv tool dir`.
// pointing that at a name it does not have printed uv's own complaint about missing virtualenvs, so the fallback
// is pypi — not exercised here, since that half reaches the network
Deno.test('nu / pack / uv info asks the tool venv it actually has', async () => {
  const out = await withStubs(
    { uv: `case "$*" in\n  "tool dir") printf '%s/tools\\n' "$HOME" ;;\n  *) exit 1 ;;\nesac` },
    [
      `mkdir ([$env.HOME 'tools' 'hf' 'bin'] | path join)`,
      `touch ([$env.HOME 'tools' 'hf' 'bin' 'python'] | path join)`,
      `$env.PACK_OP = 'info'`,
      `$env.PACK_MANAGER = 'uv'`,
      `$env.PACK_INFO_NAMES = ['hf']`,
      'packUv',
    ].join('\n'),
    ['uv'],
    ['uv'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes('uv pip show --python'), true)
  assertEquals(out.includes('/tools/hf/bin/python hf'), true)
  assertEquals(out.includes('pypi.org'), false)
})

// a group knows each manager's own name for what was typed, and asking pacman about `nu` when the group says
// `nushell` is asking about nothing. a name no group claimed is asked as typed, of everyone
Deno.test('nu / pack / info asks each manager the name that manager declared', async () => {
  const probe = (manager: string, map: string, loose: Array<string>) =>
    withStubs(
      {},
      [
        `$env.PACK_MANAGER = '${manager}'`,
        `$env.PACK_INFO_MAP = '${map}'`,
        `$env.PACK_INFO_NAMES = ${JSON.stringify(loose).replaceAll('"', "'")}`,
        `print (packInfoNames | str join ' ')`,
      ].join('\n'),
      ['gitbin', 'pacman'],
    )
  const map = `{"gitbin":["nu"],"pacman":["nushell"]}`
  const declared = await probe('pacman', map, [])
  if (declared == null) {
    return
  }
  assertEquals(declared, 'nushell')
  assertEquals(await probe('gitbin', map, []), 'nu')
  // the aur helpers answer to what the group declared for pacman
  assertEquals(await probe('yay', map, []), 'nushell')
  // a manager the group never named has nothing declared, and only the unclaimed names to ask about
  assertEquals(await probe('uv', map, ['btm']), 'btm')
  assertEquals(await probe('pacman', map, ['btm']), 'nushell btm')
})

// bun decides what a command means by walking up from the cwd for a package.json: `bun info` fails outside a
// project and reads someone else's inside one, and `bun pm cache` — bun's own global cache — does the same. wut
// runs bun from bun's own global project, seeding the manifest bun would have written, and puts the cwd back
Deno.test('nu / pack / bun runs from its global project, whatever the cwd was', async () => {
  const run = (op: string) =>
    withStubs(
      { bun: `printf '%s\\n' "$PWD"` },
      [
        // pointed at a temp root, so the test seeds its own global project rather than the machine's
        `$env.BUN_INSTALL = ([$env.HOME 'bi'] | path join)`,
        `let before = $env.PWD`,
        `$env.PACK_OP = '${op}'`,
        `$env.PACK_MANAGER = 'bun'`,
        `$env.PACK_INFO_NAMES = ['chalk']`,
        'packBun',
        `print (if $before == $env.PWD { 'cwd kept' } else { 'cwd moved' })`,
      ].join('\n'),
      ['bun'],
      ['bun'],
    )

  const listed = await run('list')
  if (listed == null) {
    return
  }
  // the stub reports where bun was run from: the global project, not the directory wut was invoked in
  assertEquals(listed.includes('/bi/install/global'), true)
  assertEquals(listed.trim().endsWith('cwd kept'), true)

  const info = await run('info')
  assertEquals(info!.includes('/bi/install/global'), true)
  assertEquals(info!.trim().endsWith('cwd kept'), true)
})

// the same question asked from a rust project used to get the project's answer, and from a deno project an error
// about the project's node_modules setting: neither op is about a project, so neither reads one
Deno.test('nu / pack / deno asks about a package, not about the project you are standing in', async () => {
  const out = await withStubs(
    { deno: '' },
    [
      `$env.DRYRUN = '1'`,
      `$env.PACK_OP = 'info'`,
      `$env.PACK_MANAGER = 'deno'`,
      `$env.PACK_INFO_NAMES = ['chalk']`,
      'packDeno',
    ].join('\n'),
    ['deno'],
    ['deno'],
  )
  if (out == null) {
    return
  }
  for (const line of ['deno info --no-config --no-lock npm:chalk', 'deno info --no-config --no-lock jsr:chalk']) {
    assertEquals(out.includes(line), true, line)
  }
})

// the bug this covers: a plain `wut p l python` reached the table, took the pick and then died with
// `apt: Can't convert to list<string>`. the elevated managers shadowed their own name with the `sudo apt` they
// invoke, and packListCmd is keyed by the bare name, so it answered null for every one of them. only reachable
// where sudo is on PATH, which is why the listing kept working in the tests and nowhere else
Deno.test('nu / pack / an elevated manager still knows its own listing command', async () => {
  // manager, the binary its listing runs, and the arguments packListCmd states for it
  const cases: Array<[string, string, string]> = [
    ['apk', 'apk', 'list --installed'],
    ['dnf', 'dnf', 'list --installed'],
    ['emerge', 'qlist', '--installed'],
    ['xbps', 'xbps-query', '--list-pkgs'],
    ['zypper', 'zypper', '--quiet --disable-repositories packages --installed-only'],
  ]
  for (const [manager, bin, args] of cases) {
    const listing = `printf 'python 3.13.7\\n'`
    const stubs: Record<string, string> = { sudo: 'exec "$@"', [manager]: listing, [bin]: listing }
    if (manager === 'xbps') {
      stubs['xbps-install'] = ''
    }
    const out = await withStubs(
      stubs,
      [
        `$env.PACK_OP = 'list'`,
        `$env.YES = '1'`,
        `$env.PACK_LIST_NAMES = ['python']`,
        `packTermPlanRun 'PACK_LIST_NAMES'`,
      ]
        .join('\n'),
      [manager],
      [manager],
    )
    if (out == null) {
      return
    }
    assertEquals(out.includes('failed:'), false, `${manager}: ${out}`)
    assertEquals(out.includes(`${bin} ${args}`), true, `${manager}: ${out}`)
    // the dump is the manager's own listing, asked as itself: sudo belongs to the ops that change something
    assertEquals(out.includes(`sudo ${bin}`), false, `${manager}: ${out}`)
    assertEquals(out.includes('python 3.13.7'), true, `${manager}: ${out}`)
  }
})

// apt's answers come from dpkg: the listing, and whether a name is held. a package removed with its config kept is
// still in dpkg's database, so neither the listing nor the check takes it for installed, and adding asks apt itself
Deno.test('nu / pack / apt reads what it holds from dpkg, and a package with only its config left is not held', async () => {
  const dpkgQuery = `case "$*" in
  *'Status-Status}\\t'*) printf 'installed\\tzsh 5.9-8 amd64\\nconfig-files\\tchrony 4.8-2 amd64\\ninstalled\\tzsh-common 5.9-8 all\\n' ;;
  *' zsh') printf 'installed' ;;
  *' chrony') printf 'config-files' ;;
  *) exit 1 ;;
esac`
  const apt = `case "$*" in "show chrony") exit 0 ;; *) exit 100 ;; esac`
  const out = await withStubs(
    { 'dpkg-query': dpkgQuery, apt },
    [
      `$env.PROBE_QUIET = '1'`,
      `print (packInstalledCheck 'apt' 'zsh') (packInstalledCheck 'apt' 'chrony') (packInstalledCheck 'apt' 'nosuch')`,
      `print (packExists 'apt' 'chrony') (packExists 'apt' 'nosuch')`,
      `hide-env PROBE_QUIET`,
      `$env.PACK_OP = 'list'`,
      `$env.PACK_MANAGER = 'apt'`,
      `$env.PACK_LIST_NAMES = ['zsh']`,
      'packApt',
    ].join('\n'),
    ['apt'],
    ['apt'],
  )
  if (out == null) {
    return
  }
  const lines = out.split('\n')
  assertEquals(lines.slice(0, 5), ['true', 'false', 'false', 'true', 'false'], out)
  assertEquals(lines.includes('zsh 5.9-8 amd64'), true, out)
  assertEquals(lines.includes('zsh-common 5.9-8 all'), true, out)
  assertEquals(out.includes('chrony 4.8-2'), false, out)
  assertEquals(out.includes('apt list'), false, out)
})

// outdated given a term pipes apt's listing through find, and apt warns a listing not written to a terminal; wut
// turns that warning off with apt's own switch rather than hiding apt's stderr, where a real error would go too
Deno.test('nu / pack / apt outdated with a term asks apt not to warn that it is piped', async () => {
  const out = await withStubs(
    { apt: `printf 'zsh/stable 5.9-9 amd64 [upgradable from: 5.9-8]\\n'` },
    [`$env.PACK_OP = 'outdated'`, `$env.PACK_MANAGER = 'apt'`, `$env.PACK_OUTDATED_NAMES = ['zsh']`, 'packApt'].join(
      '\n',
    ),
    ['apt'],
    ['apt'],
  )
  if (out == null) {
    return
  }
  assertStringIncludes(out, 'apt -o Apt::Cmd::Disable-Script-Warning=true list --upgradable')
  assertStringIncludes(out, 'zsh/stable 5.9-9')
})

// a group's post scripts run only for groups that installed, after every install in the run, once however many
// groups name them — and their gates are asked then, since the install is what put the command there
Deno.test('nu / pack / post scripts run after the installs that succeeded, once each', async () => {
  const unit = (group: string, post: Array<[string, Array<string>]>) => ({
    group,
    name: group,
    paths: [{ id: `${group}|pacman`, manager: 'pacman', names: [group] }],
    post: post.map(([id, cmds]) => ({ id, cmds, noCmds: [], svcs: [], noSvcs: [], paths: [], noSsh: false })),
  })
  const plan = [
    unit('rustup', [['rustup/setup', ['rustup']], ['cargo/setup', ['cargo']]]),
    unit('broken', [['podman/setup', []]]),
    unit('docker', [['docker/setup', ['docker']], ['cargo/setup', ['cargo']]]),
  ]
  const out = await withStubs(
    { pacman: '', rustup: '', cargo: '' },
    [
      // the listing and the skip notice are what is under test here, not just the decision
      `hide-env PROBE_QUIET`,
      `def --env packRunUnit [id: string] {`,
      `  if $id == 'broken|pacman' { error make { msg: 'install failed' } }`,
      `  print $"ran ($id)"`,
      `}`,
      `$env.PACK_OP = 'add'`,
      `$env.YES = '1'`,
      `$env.PACK_PLAN = ${JSON.stringify(JSON.stringify(plan))}`,
      `$env.PACK_ADD_NAMES = [  ]`,
      'packPlanRun',
    ].join('\n'),
    ['pacman'],
    [],
    true,
  )
  if (out == null) {
    return
  }
  const ran = out.split('\n').filter((l) => l.startsWith('ran ')).map((l) => l.slice(4))
  // every install first, then each post script once, in the order the groups named them
  assertEquals(ran, ['rustup|pacman', 'docker|pacman', 'rustup/setup', 'cargo/setup'])
  // the group that failed to install has nothing run after it, though the plan listed it
  assertEquals(out.includes('- run podman/setup'), true)
  assertEquals(ran.includes('podman/setup'), false)
  // docker is nowhere, even after the refresh, so its post script says so rather than running
  assertEquals(out.includes('docker/setup skipped: docker not found'), true)
  // a script of the group's own tool shows by its action; another tool's keeps its tool
  assertEquals(out.includes('- run setup, cargo/setup'), true)
})

// the mirror: pre scripts run before any removal, while the commands they undo are still there
Deno.test('nu / pack / pre scripts run before the removals, once each', async () => {
  const unit = (group: string, pre: Array<[string, Array<string>]>) => ({
    group,
    name: group,
    paths: [{ id: `${group}|pacman`, manager: 'pacman', names: [group] }],
    pre: pre.map(([id, cmds]) => ({ id, cmds, noCmds: [], svcs: [], noSvcs: [], paths: [], noSsh: false })),
  })
  const plan = [
    unit('docker', [['docker/teardown', ['docker']]]),
    unit('podman', [['podman/teardown', ['podman']], ['docker/teardown', ['docker']]]),
  ]
  const out = await withStubs(
    // pacman answers that both are installed, so both are removed through it
    { pacman: 'exit 0', docker: '' },
    [
      `hide-env PROBE_QUIET`,
      `def --env packRunUnit [id: string] { print $"ran ($id)" }`,
      `$env.PACK_OP = 'remove'`,
      `$env.YES = '1'`,
      `$env.PACK_PLAN = ${JSON.stringify(JSON.stringify(plan))}`,
      `$env.PACK_REMOVE_NAMES = [  ]`,
      'packPlanRun',
    ].join('\n'),
    ['pacman'],
  )
  if (out == null) {
    return
  }
  const ran = out.split('\n').filter((l) => l.startsWith('ran ')).map((l) => l.slice(4))
  assertEquals(ran, ['docker/teardown', 'docker|pacman', 'podman|pacman'])
  // podman is already gone from this PATH, so there is nothing for its teardown to act on
  assertEquals(out.includes('podman/teardown skipped: podman not found'), true)
  assertEquals(out.includes('- run teardown, docker/teardown'), true)
})

// a folder brings its groups along — `go` is lang/go and everything under lang/go/ — so each group is a row of its
// own, and taking golangci-lint out does not take goup with it. each loose name is a row of its own too
Deno.test('nu / pack / each group and each loose name is its own row', async () => {
  const unit = (group: string, names: Array<string>) => ({
    group,
    name: 'go',
    paths: [{ id: `${group}|gitbin`, manager: 'gitbin', names }],
  })
  const plan = [unit('lang/go', ['golangci-lint']), unit('lang/go/goup', ['goup'])]
  const gitbin =
    `case "$*" in\n  "list --long-names") printf 'golangci-lint\\ngoup\\nbat\\nfd\\n' ;;\n  *) exit 0 ;;\nesac`
  const run = (pick: Array<number> | undefined) =>
    withStubs(
      { gitbin },
      [
        `def --env packRunUnit [id: string] { print $"ran ($id)" }`,
        ...(pick == null ? [`$env.YES = '1'`] : []),
        `$env.PACK_OP = 'remove'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_PLAN = ${JSON.stringify(JSON.stringify(plan))}`,
        `$env.PACK_REMOVE_NAMES = ['bat' 'fd']`,
        'packPlanRun',
      ].join('\n'),
      ['gitbin'],
      ['gitbin'],
      false,
      pick,
    )
  const ran = (out: string) => out.split('\n').filter((l) => l.startsWith('ran ')).map((l) => l.slice(4))
  const uninstalls = (out: string) => out.split('\n').filter((l) => l.startsWith('gitbin uninstall'))

  const one = await run([1])
  if (one == null) {
    return
  }
  const rows = one.split('\n').filter((l) => /^\d+\) /.test(l))
  // a row holds one thing: the summary above is where a group's packages are listed
  assertEquals(rows, [
    '1) gitbin lang/go',
    '2) gitbin lang/go/goup',
    '3) gitbin              bat',
    '4) gitbin              fd',
  ])
  assertEquals(ran(one), ['lang/go|gitbin'])
  assertEquals(uninstalls(one), [])

  // one loose name runs alone
  const loose = (await run([4]))!
  assertEquals(ran(loose), [])
  assertEquals(uninstalls(loose), ['gitbin uninstall fd'])

  // -y is still every row
  const every = (await run(undefined))!
  assertEquals(ran(every), ['lang/go|gitbin', 'lang/go/goup|gitbin'])
  assertEquals(uninstalls(every), ['gitbin uninstall bat fd'])
})

// a group's own sync script, as the server states it: gated on the file a standalone install put down, or on a command
const syncScript = (
  group: string,
  id: string,
  gates: { cmds?: Array<string>; paths?: Array<string> },
  provides: Array<string> = [],
) => ({
  group,
  provides,
  id,
  cmds: gates.cmds ?? [],
  noCmds: [],
  svcs: [],
  noSvcs: [],
  paths: gates.paths ?? [],
  noSsh: false,
})
const runStub = `def --env packRunUnit [id: string] { print $"ran script ($id)" }`

// a bare sync offers every group's own sync script whose gates are met here as the script row, after the managers,
// and one whose gate is not met is not offered at all
Deno.test('nu / pack / own sync scripts whose gates are met are the script row', async () => {
  const scripts = [
    syncScript('lang/yes', 'yes/sync', { paths: ['~/.yes/bin/yes'] }),
    syncScript('shell/tool/here', 'here/sync', { cmds: ['here'] }),
    syncScript('lang/absent', 'absent/sync', { paths: ['~/.absent/bin/absent'] }),
    syncScript('shell/tool/gone', 'gone/sync', { cmds: ['gone'] }),
  ]
  const out = await withStubs(
    { here: '' },
    [
      `hide-env PROBE_QUIET`,
      `mkdir ($env.HOME | path join .yes bin)`,
      `touch ($env.HOME | path join .yes bin yes)`,
      runStub,
      `$env.PACK_OP = 'sync'`,
      `$env.PACK_SCRIPTS = ${JSON.stringify(JSON.stringify(scripts))}`,
      'packManagerPlanRun',
      `print $"yes ($env.YES? | default '')"`,
    ].join('\n'),
    [],
    [],
    false,
    [1],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes('1) script'), true)
  // the scripts are listed above the table by tool, sorted, and the table holds no list
  assertStringIncludes(out, 'script\n  here, yes\n')
  assertEquals(out.indexOf('script\n  here, yes') < out.indexOf('1) script'), true, out)
  assertEquals(out.slice(0, out.indexOf('1) script')).includes('yes/sync'), false, out)
  const ran = out.split('\n').filter((l) => l.startsWith('ran script ')).map((l) => l.slice(11))
  assertEquals(ran, ['yes/sync', 'here/sync'])
  // the pick is the yes, so a picked script asks nothing more
  assertEquals(out.includes('yes 1'), true)
})

// a group that puts down a manager updates it right before that manager syncs, not after every other manager has run;
// a tool that is no manager waits for the script row
Deno.test('nu / pack / a manager updates itself right before its own sync', async () => {
  const scripts = [
    syncScript('ai/agent/codex', 'codex/sync', { paths: ['~/.local/bin/codex'] }),
    syncScript('sys/manager/gitbin', 'gitbin/sync', { paths: ['~/.gitbin/bin/gitbin'] }, ['gitbin']),
  ]
  const run = (pick?: Array<number>) =>
    withStubs(
      { brew: '', gitbin: '' },
      [
        `hide-env PROBE_QUIET`,
        `mkdir ($env.HOME | path join .gitbin bin) ($env.HOME | path join .local bin)`,
        `touch ($env.HOME | path join .gitbin bin gitbin) ($env.HOME | path join .local bin codex)`,
        `def --env packBrew [] { print 'ran brew' }`,
        `def --env packGitbin [] { print 'ran gitbin' }`,
        runStub,
        `$env.PACK_OP = 'sync'`,
        pick ? '' : `$env.YES = '1'`,
        `$env.PACK_SCRIPTS = ${JSON.stringify(JSON.stringify(scripts))}`,
        'packManagerPlanRun',
      ].join('\n'),
      ['brew', 'gitbin'],
      [],
      false,
      pick,
    )
  const order = (out: string) => out.split('\n').filter((l) => l.startsWith('ran '))
  const every = (await run())!
  if (every == null) {
    return
  }
  assertEquals(order(every), ['ran brew', 'ran script gitbin/sync', 'ran gitbin', 'ran script codex/sync'])
  // picking the manager alone still updates it first, and the script row is a row of its own
  const alone = (await run([2]))!
  assertEquals(alone.includes('3) script'), true)
  assertStringIncludes(alone, 'gitbin\n  updates itself first\n')
  assertEquals(order(alone), ['ran script gitbin/sync', 'ran gitbin'])
})

// goup's group provides go, so its own sync runs in the go row, before goup pulls and moves its go and the tools
// rebuild
Deno.test("nu / pack / goup's own sync runs in go's row, before go syncs", async () => {
  const scripts = [syncScript('lang/goup', 'goup/sync', { paths: ['~/.goup/bin/goup'] }, ['go'])]
  const out = await withStubs(
    { '~/.goup/bin/go': `case "$*" in "env GOVERSION") printf 'go1.27.0\\n' ;; *) exit 0 ;; esac`, goup: '' },
    [
      `touch ($env.HOME | path join .goup bin goup)`,
      runStub,
      `$env.YES = '1'`,
      `$env.PACK_OP = 'sync'`,
      `$env.DRYRUN = '1'`,
      `$env.PACK_SCRIPTS = ${JSON.stringify(JSON.stringify(scripts))}`,
      'packManagerPlanRun',
    ].join('\n'),
    ['go'],
    ['go'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes(') script'), false)
  const order = out.split('\n').filter((l) => /ran script|goup (pull|sync)/.test(l))
    .map((l) => l.startsWith('ran ') ? l : l.split('/').pop())
  assertEquals(order, ['ran script goup/sync', 'try { goup pull }', 'goup sync'], out)
})

// dotnetup's group provides dotnet, so its own sync runs in the dotnet row, before dotnetup moves its SDKs and the tools
// update
Deno.test("nu / pack / dotnetup's own sync runs in dotnet's row, before dotnet syncs", async () => {
  const scripts = [syncScript('lang/dotnetup', 'dotnetup/sync', { paths: ['~/.dotnetup/dotnetup'] }, ['dotnet'])]
  const out = await withStubs(
    {
      '~/.local/share/dotnetup/dotnet/dotnet': `case "$*" in --version) printf '10.0.100\\n' ;; *) exit 0 ;; esac`,
      dotnetup: '',
    },
    [
      `mkdir ($env.HOME | path join .dotnetup)`,
      `touch ($env.HOME | path join .dotnetup dotnetup)`,
      `$env.DOTNET_ROOT = ($env.HOME | path join .local share dotnetup dotnet)`,
      runStub,
      `$env.YES = '1'`,
      `$env.PACK_OP = 'sync'`,
      `$env.DRYRUN = '1'`,
      `$env.PACK_SCRIPTS = ${JSON.stringify(JSON.stringify(scripts))}`,
      'packManagerPlanRun',
    ].join('\n'),
    ['dotnet'],
    ['dotnet'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes(') script'), false, out)
  const order = out.split('\n').filter((l) => /ran script|dotnetup update|dotnet tool update/.test(l))
    .map((l) => l.startsWith('ran ') ? l : l.split('/').pop())
  assertEquals(
    order,
    ['ran script dotnetup/sync', 'try { dotnetup update }', 'try { dotnet tool update --global --all }'],
    out,
  )
})

// a bare tidy runs the groups' own tidy scripts in the script row, never in a manager's
Deno.test('nu / pack / own tidy scripts run in the script row', async () => {
  const scripts = [syncScript('editor/code', 'code/tidy', { cmds: ['code'] })]
  const out = await withStubs(
    { gitbin: '', code: '' },
    [
      `hide-env PROBE_QUIET`,
      `def --env packGitbin [] { print 'ran gitbin' }`,
      runStub,
      `$env.PACK_OP = 'tidy'`,
      `$env.YES = '1'`,
      `$env.PACK_SCRIPTS = ${JSON.stringify(JSON.stringify(scripts))}`,
      'packManagerPlanRun',
    ].join('\n'),
    ['gitbin'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.split('\n').filter((l) => l.startsWith('ran ')), ['ran gitbin', 'ran script code/tidy'], out)
})

// a named sync holds a group through its own sync script where that script's gates are met, as a manager holds it
// where it has the package
Deno.test('nu / pack / a named sync holds a group through its own sync script', async () => {
  const unit = (group: string, paths: Array<string>) => ({
    group,
    name: group,
    paths: [{
      id: `${group}|script`,
      manager: 'script',
      names: [`${group}/sync`],
      gates: { cmds: [], noCmds: [], svcs: [], noSvcs: [], paths, noSsh: false },
    }],
  })
  const plan = [unit('yes', ['~/.yes/bin/yes']), unit('absent', ['~/.absent/bin/absent'])]
  const out = await withStubs(
    {},
    [
      `hide-env PROBE_QUIET`,
      `mkdir ($env.HOME | path join .yes bin)`,
      `touch ($env.HOME | path join .yes bin yes)`,
      `def --env packRunUnit [id: string] { print $"ran ($id)" }`,
      `$env.PACK_OP = 'sync'`,
      `$env.YES = '1'`,
      `$env.PACK_PLAN = ${JSON.stringify(JSON.stringify(plan))}`,
      `$env.PACK_SYNC_NAMES = [  ]`,
      'packPlanRun',
    ].join('\n'),
    [],
  )
  if (out == null) {
    return
  }
  assertEquals(out.split('\n').filter((l) => l.startsWith('ran ')), ['ran yes|script'])
})

// cargo on PATH is rustup's proxy when a rustup sits beside it, and the toolchains update before the crates do. a
// cargo with no rustup beside it is a distro's, and a named sync is about the crates it names
Deno.test('nu / pack / cargo updates the toolchains first only when rustup is behind it', async () => {
  const run = (stubs: Record<string, string>, names: Array<string>) =>
    withStubs(
      stubs,
      [
        `$env.PACK_OP = 'sync'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = 'cargo'`,
        `$env.PACK_SYNC_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packCargo',
      ].join('\n'),
      ['cargo'],
      ['cargo'],
    )
  const tools = { 'cargo-install-update': '' }
  const proxied = await run({ cargo: LISTINGS.cargo, rustup: '', ...tools }, [])
  if (proxied == null) {
    return
  }
  const lines = proxied.split('\n')
  const rustup = lines.findIndex((l) => l.endsWith('rustup update'))
  const crates = lines.findIndex((l) => l.includes('cargo install-update --all'))
  assertEquals(rustup > -1, true)
  assertEquals(rustup < crates, true)
  assertEquals((await run({ cargo: LISTINGS.cargo, ...tools }, []))!.includes('rustup update'), false)
  assertEquals(
    (await run({ cargo: LISTINGS.cargo, rustup: '', ...tools }, ['cargo-update']))!.includes('rustup update'),
    false,
  )
})

// a rustup toolchain's name is its pin, and rustup update moves each in place, so there is nothing for a tidy to let go:
// one a project's rust-toolchain.toml asked for is a pin as much as one installed by hand
Deno.test('nu / pack / cargo tidy leaves every rustup toolchain', async () => {
  const rustup = `case "$*" in
  "toolchain list") printf 'stable-x86_64-unknown-linux-gnu (active, default)\\n1.98-x86_64-unknown-linux-gnu\\n1.99.0-x86_64-unknown-linux-gnu\\n' ;;
  *) exit 0 ;;
esac`
  const out = await withStubs(
    { cargo: LISTINGS.cargo, rustup, 'cargo-cache': '' },
    [`$env.PACK_OP = 'tidy'`, `$env.DRYRUN = '1'`, `$env.PACK_MANAGER = 'cargo'`, 'packCargo'].join('\n'),
    ['cargo'],
    ['cargo'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes('toolchain uninstall'), false)
  assertEquals(out.includes('cargo cache --autoclean'), true)
})

// what nothing installed requires is worked out from the installed packages alone, so the listing reads no repo: one
// that fails to load, as it does for a user once the cache is cleaned, changes nothing about the answer
Deno.test('nu / pack / zypper tidy removes what nothing needs, with no repo read', async () => {
  const zypper = `case "$*" in
  *--disable-repositories*--unneeded*) printf 'S  | Repository | Name   | Version | Arch\\n---+------------+--------+---------+-------\\ni  | @System    | libjq1 | 1.8.1   | x86_64\\n' ;;
  *--unneeded*|*--orphaned*) printf 'i  | @System    | glibc  | 2.40    | x86_64\\n' ;;
  *) exit 0 ;;
esac`
  const out = await withStubs(
    { zypper },
    [`$env.PACK_OP = 'tidy'`, `$env.DRYRUN = '1'`, `$env.PACK_MANAGER = 'zypper'`, 'packZypper'].join('\n'),
    ['zypper'],
    ['zypper'],
  )
  if (out == null) {
    return
  }
  const lines = out.split('\n')
  const remove = lines.findIndex((l) => l.includes('zypper remove --clean-deps libjq1 }'))
  const clean = lines.findIndex((l) => l.includes('zypper clean --all'))
  assertEquals(remove >= 0, true, out)
  assertEquals(clean > remove, true, out)
  assertEquals(out.includes('glibc'), false)
})

// a cargo put down without its tools, as gentoo's is to build its own packages, still uninstalls; each op that needs a
// tool says which one is missing instead of failing on a subcommand cargo does not have
Deno.test('nu / pack / cargo without its tools says so, and runs no subcommand it lacks', async () => {
  const run = (op: string) =>
    withStubs(
      { cargo: LISTINGS.cargo },
      [
        `$env.PACK_OP = '${op}'`,
        `$env.DRYRUN = '1'`,
        `$env.YES = '1'`,
        `$env.PACK_MANAGER = 'cargo'`,
        `$env.PACK_ADD_NAMES = ['ripgrep']`,
        `$env.PACK_REMOVE_NAMES = ['ripgrep']`,
        'packCargo',
      ].join('\n'),
      ['cargo'],
      ['cargo'],
    )
  const cases: Array<[string, string, string]> = [
    ['add', 'cargo-binstall', 'cargo binstall'],
    ['outdated', 'cargo-install-update', 'cargo install-update'],
    ['sync', 'cargo-install-update', 'cargo install-update'],
    ['tidy', 'cargo-cache', 'cargo cache'],
  ]
  for (const [op, tool, subcommand] of cases) {
    const out = await run(op)
    if (out == null) {
      return
    }
    assertEquals(out.includes(`${tool} is not installed`), true, `${op}: ${out}`)
    assertEquals(out.includes(subcommand), false, `${op}: ${out}`)
  }
  const removed = await run('remove')
  assertEquals(removed!.includes('is not installed'), false, removed!)
})

// go has no listing or uninstall of its own: a tool is a binary in its bin dir that names the package it was built
// from, and a tool answers to its package path or its binary's name. an install always builds, so sync installs only
// what a newer release or a newer toolchain has left behind, and outdated lists the same tools
Deno.test('nu / pack / go reads its tools from the binaries it built', async () => {
  const stub = (toolchain: string) =>
    `case "$*" in
  "env GOBIN") printf '\\n' ;;
  "env GOVERSION") printf '${toolchain}\\n' ;;
  "list -m -f "*/gopls@latest) printf 'v0.23.0\\n' ;;
  "list -m -f "*/golangci-lint/v2@latest) printf 'v2.14.0\\n' ;;
  "env GOPATH") printf '%s/go\\n' "$HOME" ;;
  "version -m "*/gopls) printf '%s: go1.27.0\\n\\tpath\\tgolang.org/x/tools/gopls\\n\\tmod\\tgolang.org/x/tools/gopls\\tv0.23.0\\th1:x=\\n' "$3" ;;
  "version -m "*/golangci-lint) printf '%s: go1.27.0\\n\\tpath\\tgithub.com/golangci/golangci-lint/v2/cmd/golangci-lint\\n\\tmod\\tgithub.com/golangci/golangci-lint/v2\\tv2.13.2\\th1:x=\\n' "$3" ;;
  *) exit 0 ;;
esac`
  const run = (op: string, names: Array<string>, toolchain = 'go1.27.0') =>
    withStubs(
      { go: stub(toolchain) },
      [
        `mkdir ($env.HOME | path join go bin)`,
        `touch ($env.HOME | path join go bin gopls) ($env.HOME | path join go bin golangci-lint)`,
        `$env.PACK_OP = '${op}'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = 'go'`,
        `$env.PACK_${op.toUpperCase()}_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packGo',
      ].join('\n'),
      ['go'],
      ['go'],
    )
  const installs = (out: string) =>
    out.split('\n').filter((l) => l.includes('go install')).map((l) => l.split(' ').find((t) => t.endsWith('@latest')))
  const bare = await run('sync', [])
  if (bare == null) {
    return
  }
  const both = [
    'github.com/golangci/golangci-lint/v2/cmd/golangci-lint@latest',
    'golang.org/x/tools/gopls@latest',
  ]
  // gopls is at its latest release and built by this toolchain: only the tool with a newer release installs
  assertEquals(installs(bare), [both[0]])
  assertEquals(installs((await run('sync', ['gopls']))!), [])
  // a newer toolchain rebuilds a tool whose release has not moved, and no version has to be looked up to know it
  assertEquals(installs((await run('sync', [], 'go1.27.1'))!).sort(), both)
  assertEquals(installs((await run('sync', ['gopls'], 'go1.27.1'))!), ['golang.org/x/tools/gopls@latest'])
  // older, not different: a tool a downloaded toolchain built is ahead of this one, and an experiment or a release
  // candidate of the same release is not a move
  assertEquals(installs((await run('sync', ['gopls'], 'go1.26.9'))!), [])
  assertEquals(installs((await run('sync', ['gopls'], 'go1.27.0-X:nodwarf5'))!), [])
  assertEquals(installs((await run('sync', ['gopls'], 'go1.27rc1'))!), [])
  assertEquals(installs((await run('sync', ['gopls'], 'go1.100.0'))!), ['golang.org/x/tools/gopls@latest'])
  const outdated = (l: string) => l.includes(' -> ')
  assertEquals((await run('outdated', []))!.split('\n').filter(outdated), [
    'github.com/golangci/golangci-lint/v2/cmd/golangci-lint v2.13.2 -> v2.14.0',
  ])
  assertEquals((await run('outdated', [], 'go1.27.1'))!.split('\n').filter(outdated), [
    'github.com/golangci/golangci-lint/v2/cmd/golangci-lint v2.13.2 -> v2.14.0',
    'golang.org/x/tools/gopls v0.23.0 go1.27.0 -> go1.27.1',
  ])
  assertEquals(installs((await run('add', ['golang.org/x/tools/gopls']))!), ['golang.org/x/tools/gopls@latest'])
  const removed = (await run('remove', ['golang.org/x/tools/gopls']))!
  assertEquals(removed.split('\n').filter((l) => l.includes('rm ')).length, 1)
  assertEquals(removed.includes('/go/bin/gopls'), true)
  const listed = (await run('list', []))!
  assertEquals(listed.includes('golang.org/x/tools/gopls v0.23.0'), true)
})

// goup is to go what rustup is to cargo: where it is on PATH, a bare go sync has it move its go before the tools
// rebuild against it. a go with no goup is another manager's, and a named sync is about the tools it names
Deno.test('nu / pack / go has goup move its go first, only where goup is', async () => {
  const go = `case "$*" in
  "env GOBIN") printf '\\n' ;;
  "env GOVERSION") printf 'go1.27.0\\n' ;;
  "env GOPATH") printf '%s/go\\n' "$HOME" ;;
  "version -m "*/gopls) printf '%s: go1.26.0\\n\\tpath\\tgolang.org/x/tools/gopls\\n\\tmod\\tgolang.org/x/tools/gopls\\tv0.23.0\\th1:x=\\n' "$3" ;;
  *) exit 0 ;;
esac`
  const run = (stubs: Record<string, string>, names: Array<string>) =>
    withStubs(
      stubs,
      [
        `mkdir ($env.HOME | path join go bin)`,
        `touch ($env.HOME | path join go bin gopls)`,
        `$env.PACK_OP = 'sync'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = 'go'`,
        `$env.PACK_SYNC_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packGo',
      ].join('\n'),
      ['go'],
      ['go'],
    )
  const managed = await run({ '~/.goup/bin/go': go, goup: '' }, [])
  if (managed == null) {
    return
  }
  const lines = managed.split('\n')
  const pull = lines.findIndex((l) => l.includes('goup pull'))
  const goup = lines.findIndex((l) => l.endsWith('goup sync'))
  const tools = lines.findIndex((l) => l.includes('go install golang.org/x/tools/gopls@latest'))
  // the wedge it stamps the new go's shims with is the latest
  assertEquals(pull > -1, true)
  assertEquals(pull < goup, true)
  assertEquals(goup > -1, true)
  assertEquals(tools > -1, true)
  assertEquals(goup < tools, true)
  assertEquals((await run({ go }, []))!.includes('goup sync'), false)
  // a goup on PATH is not behind a go it did not put down
  assertEquals((await run({ go, goup: '' }, []))!.includes('goup sync'), false)
  assertEquals((await run({ '~/.goup/bin/go': go, goup: '' }, ['gopls']))!.includes('goup sync'), false)
})

// goup keeps its downloaded archives until its own tidy runs, so a go tidy asks it first, only where goup is
Deno.test('nu / pack / go tidy has goup tidy its toolchains, only where goup is', async () => {
  const run = (stubs: Record<string, string>) =>
    withStubs(
      stubs,
      [`$env.PACK_OP = 'tidy'`, `$env.DRYRUN = '1'`, `$env.PACK_MANAGER = 'go'`, 'packGo'].join('\n'),
      ['go'],
      ['go'],
    )
  const managed = await run({ go: '', goup: '' })
  if (managed == null) {
    return
  }
  const lines = managed.split('\n')
  const goup = lines.findIndex((l) => l.includes('goup tidy'))
  const cache = lines.findIndex((l) => l.includes('go clean -modcache'))
  assertEquals(goup > -1, true)
  assertEquals(cache > -1, true)
  assertEquals(goup < cache, true)
  const unmanaged = (await run({ go: '' }))!
  assertEquals(unmanaged.includes('goup tidy'), false)
  assertEquals(unmanaged.includes('go clean -modcache'), true)
})

// cabal keeps no record of what it installed: a package's executables are links into its store, and each build there
// names its package and the ghc that built it in a cabal-hash.txt. links in its installdir and beside cabal itself are
// its tools, a copied executable is not, and a tool is behind when the index has a newer release or another ghc built it
const CABAL = (ghc = 'ghc-9.10.3') =>
  `case "$*" in
  "path") printf 'compiler-id: ${ghc}\\nstore-dir: %s/store\\ninstalldir: %s/.local/bin\\n' "$HOME" "$HOME" ;;
  "install --ignore-project --dry-run -v2 --constraint hscolour > 1.24.4 hscolour") printf 'Component graph for hscolour-1.25: component exe:HsColour\\n' ;;
  "install --ignore-project --dry-run -v2 --constraint "*) exit 1 ;;
  *) exit 0 ;;
esac`

// a build in the store, its executables linked from a bin dir, as `cabal install --install-method=symlink` leaves it
const cabalBuild = (unit: string, pkgid: string, exes: Array<string>, bin = '.local/bin', ghc = 'ghc-9.10.3') => [
  `mkdir ($env.HOME | path join store ${ghc}-415c ${unit} bin)`,
  `$"pkgid: ${pkgid}\\ncompilerid: ${ghc}\\n" | save ($env.HOME | path join store ${ghc}-415c ${unit} cabal-hash.txt)`,
  `mkdir ($env.HOME | path join ${bin})`,
  ...exes.flatMap((e) => [
    `touch ($env.HOME | path join store ${ghc}-415c ${unit} bin ${e})`,
    `with-env { PATH: ['/usr/bin' '/bin'] } { ^ln -s ($env.HOME | path join store ${ghc}-415c ${unit} bin ${e}) ($env.HOME | path join ${bin} ${e}) }`,
  ]),
]

Deno.test('nu / pack / cabal reads its tools from the links into its store', async () => {
  const run = (op: string, names: Array<string>, ghc?: string) =>
    withStubs(
      { cabal: CABAL(ghc), ghc: '' },
      [
        ...cabalBuild('hscolour-1.24.4-e-HsColour-ab12', 'hscolour-1.24.4', ['HsColour']),
        ...cabalBuild('hello-1.0.0.2-cd34', 'hello-1.0.0.2', ['hello']),
        // a copy, and a link that is not into the store: neither says where it came from
        `touch ($env.HOME | path join .local bin copied)`,
        `touch ($env.HOME | path join elsewhere)`,
        `with-env { PATH: ['/usr/bin' '/bin'] } { ^ln -s ($env.HOME | path join elsewhere) ($env.HOME | path join .local bin other) }`,
        `$env.PACK_OP = '${op}'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = 'cabal'`,
        `$env.PACK_${op.toUpperCase()}_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packCabal',
      ].join('\n'),
      ['cabal'],
      ['cabal'],
    )
  // each install as it was said, the package last: an op that may fail is said inside its try
  const installs = (out: string) =>
    out.split('\n').filter((l) => l.includes('cabal install') && !l.includes('--dry-run')).map((l) =>
      l.replace(/^try \{ /, '').replace(/ \}$/, '')
    )
  const packages = (out: string) => installs(out).map((l) => l.split(' ').at(-1))
  const listed = await run('list', [])
  if (listed == null) {
    return
  }
  assertEquals(listed.split('\n').filter((l) => !l.startsWith('ls ')), ['hscolour 1.24.4', 'hello 1.0.0.2'])
  // the solver names the newest release this ghc can build, above the one installed: hello has none
  assertEquals((await run('outdated', []))!.split('\n').filter((l) => l.includes(' -> ')), [
    'hscolour 1.24.4 -> 1.25',
  ])
  assertEquals((await run('outdated', [], 'ghc-9.10.4'))!.split('\n').filter((l) => l.includes(' -> ')), [
    'hscolour 1.24.4 -> 1.25',
    'hello 1.0.0.2 ghc-9.10.3 -> ghc-9.10.4',
  ])
  const synced = (await run('sync', []))!
  assertEquals(synced.includes('cabal update'), true)
  assertEquals(packages(synced), ['hscolour-1.25'])
  // the release named, since unasked the solver keeps the one in the store, put back over its own link, in its dir
  assertEquals(
    /^cabal install --ignore-project --install-method=symlink --overwrite-policy=always --installdir=\S+\/\.local\/bin hscolour-1\.25$/
      .test(installs(synced)[0]),
    true,
    synced,
  )
  // another ghc rebuilds a tool whose release has not moved, and a tool answers to its executable's name too
  assertEquals(packages((await run('sync', [], 'ghc-9.10.4'))!), ['hscolour-1.25', 'hello-1.0.0.2'])
  assertEquals(packages((await run('sync', ['HsColour']))!), ['hscolour-1.25'])
  assertEquals(packages((await run('sync', ['hello']))!), [])
  assertEquals(installs((await run('add', ['hlint']))!), [
    'cabal install --ignore-project --install-method=symlink hlint',
  ])
  const removed = (await run('remove', ['HsColour']))!
  assertEquals(removed.split('\n').filter((l) => l.startsWith('rm ')).length, 1)
  assertEquals(removed.includes('.local/bin/HsColour'), true)
})

// ghcup is to cabal what goup is to go: where the cabal on PATH is ghcup's, a bare cabal sync has ghcup update itself
// and move what it put down before the tools rebuild. it keeps no channel, so each ghc follows its own release's patches
// and the rest move up to what ghcup recommends, never down from what was set by hand
const GHCUP = `case "$*" in
  "whereis bindir") printf '%s/.ghcup/bin' "$HOME" ;;
  "list --raw-format --show-criteria installed") printf 'ghc 9.8.2 base-4.19.1.0\\nghc 9.10.3 recommended,base-4.20.1.0\\nghc 9.10.4 base-4.20.2.0\\ncabal 3.16.1.0 \\nhls 2.11.0.0 \\n' ;;
  "list --raw-format --show-criteria set") printf 'ghc 9.10.3 recommended,base-4.20.1.0\\ncabal 3.16.1.0 \\nhls 2.11.0.0 \\n' ;;
  "list --raw-format --tool ghc --show-criteria available") printf 'ghc 9.8.2 base\\nghc 9.8.4 base\\nghc 9.10.3 recommended,base\\nghc 9.10.4 base\\nghc 9.12.2 latest,base\\n' ;;
  "list --raw-format --tool cabal --show-criteria available") printf 'cabal 3.16.1.0 \\ncabal 3.18.2.0 recommended,latest\\n' ;;
  "list --raw-format --tool hls --show-criteria available") printf 'hls 2.10.0.0 recommended\\nhls 2.11.0.0 latest\\n' ;;
  *) exit 0 ;;
esac`

Deno.test('nu / pack / cabal has ghcup move what it put down first, only where ghcup is', async () => {
  const run = (stubs: Record<string, string>, names: Array<string>) =>
    withStubs(
      stubs,
      [
        ...cabalBuild('hello-1.0.0.2-cd34', 'hello-1.0.0.2', ['hello']),
        `$env.PACK_OP = 'sync'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = 'cabal'`,
        `$env.PACK_SYNC_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packCabal',
      ].join('\n'),
      ['cabal'],
      ['cabal'],
    )
  const owned = { '~/.ghcup/bin/cabal': CABAL(), '~/.ghcup/bin/ghc': '', '~/.ghcup/bin/ghcup': GHCUP }
  const managed = await run(owned, [])
  if (managed == null) {
    return
  }
  const said = managed.split('\n').filter((l) =>
    /ghcup (upgrade|install|set|rm)|cabal install/.test(l) && !l.includes('--dry-run')
  )
    .map((l) => l.replace(/^try \{ /, '').replace(/ \}$/, '').replaceAll(/\S*\/\.ghcup\/bin\/ghcup/g, 'ghcup'))
  assertEquals(said, [
    'ghcup upgrade',
    // each ghc moves along its own release and leaves no old one behind. the set one stays set, and one already
    // installed is set rather than installed: ghcup would skip the install, --set and all, and the rm would leave none
    'ghcup install ghc 9.8.4 ; ghcup rm ghc 9.8.2',
    'ghcup set ghc 9.10.4 ; ghcup rm ghc 9.10.3',
    'ghcup install cabal 3.18.2.0 --set ; ghcup rm cabal 3.16.1.0',
  ])
  // hls was set past what ghcup recommends, and stays
  assertEquals(managed.includes('install hls'), false)
  // a cabal ghcup did not put down is another manager's, a ghcup beside nothing is not behind it, and a named sync
  // is about the packages it names
  assertEquals((await run({ cabal: CABAL(), ghc: '', ghcup: GHCUP }, []))!.includes('upgrade'), false)
  assertEquals((await run(owned, ['hello']))!.includes('upgrade'), false)
})

// cabal builds with the ghc beside it, and says where its store and links are only through `cabal path`, which a cabal
// before 3.12 does not have: either way a row that would list nothing it installed is not offered
Deno.test('nu / pack / cabal is split from a ghc elsewhere, or with no cabal path', async () => {
  const one = await held({ cabal: CABAL(), ghc: '' }, ['cabal'])
  if (one == null) {
    return
  }
  assertEquals(one.held.cabal, fine)
  assertEquals(
    (await held({ cabal: CABAL(), '~/other/ghc': '' }, ['cabal']))!.held.cabal.split,
    "ghc is another install's",
  )
  assertEquals(
    (await held({ cabal: 'exit 1', ghc: '' }, ['cabal']))!.held.cabal.split,
    'cabal does not say where it keeps its tools: `cabal path` is in cabal 3.12 and newer',
  )
})

Deno.test('nu / pack / ghcup tidy runs its gc, only where ghcup put cabal down', async () => {
  const run = (stubs: Record<string, string>) =>
    withStubs(
      stubs,
      [`$env.PACK_OP = 'tidy'`, `$env.DRYRUN = '1'`, `$env.PACK_MANAGER = 'cabal'`, 'packCabal'].join('\n'),
      ['cabal'],
      ['cabal'],
    )
  const managed = await run({ '~/.ghcup/bin/cabal': '', '~/.ghcup/bin/ghcup': GHCUP })
  if (managed == null) {
    return
  }
  assertEquals(/ghcup gc --cache --tmpdirs --hls-no-ghc/.test(managed), true, managed)
  assertEquals((await run({ cabal: '', ghcup: GHCUP }))!.includes(' gc '), false)
})

// nix bolds the names in its listing even into a pipe, and an escape code ahead of a name hides where its word starts:
// list and the installed check read a listing the same way, so they cannot disagree about what it holds
Deno.test('nu / pack / a coloured listing still matches, for list and for the installed check', async () => {
  const bold = (s: string) => `\\033[1m${s}\\033[0m`
  const stubs = {
    gitbin: `case "$*" in
  "list --long-names") printf '${bold('bat')}\\n${bold('ripgrep')}\\n' ;;
  "list") printf '${bold('bat')} 0.24.0\\n${bold('ripgrep')} 14.1.0\\n' ;;
  *) exit 1 ;;
esac`,
  }
  const out = await withStubs(
    stubs,
    [
      `print (packInstalled 'gitbin' 'bat')`,
      `print (packInstalled 'gitbin' 'ripgr')`,
      `$env.PACK_OP = 'list'`,
      `$env.PACK_LIST_NAMES = ['bat']`,
      `$env.PACK_MANAGER = 'gitbin'`,
      'packGitbin',
    ].join('\n'),
    ['gitbin'],
    ['gitbin'],
  )
  if (out == null) {
    return
  }
  const lines = out.split('\n').map((l) => stripVTControlCharacters(l))
  assertEquals(lines.filter((l) => l === 'true' || l === 'false'), ['true', 'false'])
  assertEquals(lines.some((l) => l.includes('bat 0.24.0')), true, out)
  assertEquals(lines.some((l) => l.includes('ripgrep')), false, out)
})

// nix has no outdated of its own: each profile element's flake is evaluated again and its store path compared
Deno.test('nu / pack / nix reports outdated from what each element evaluates to now', async () => {
  const store = (hash: string, name: string) => `/nix/store/${hash.repeat(32)}-${name}`
  const element = (attr: string, path: string, url = 'flake:nixpkgs') => ({
    attrPath: `legacyPackages.x86_64-linux.${attr}`,
    originalUrl: url,
    storePaths: [path],
  })
  const listing = JSON.stringify({
    elements: {
      ripgrep: element('ripgrep', store('a', 'ripgrep-14.1.0')),
      jq: element('jq', store('b', 'jq-1.7.1')),
      bat: element('bat', store('c', 'bat-0.24.0')),
      broken: element('broken', store('d', 'broken-1.0')),
      local: { storePaths: [store('e', 'local-1.0')] },
    },
    version: 3,
  })
  const evals: Record<string, string> = {
    ripgrep: `printf '${store('f', 'ripgrep-14.1.1')}'`,
    jq: `printf '${store('b', 'jq-1.7.1')}'`,
    bat: `printf '${store('g', 'bat-0.24.0')}'`,
    broken: `echo 'error: attribute missing' >&2; exit 1`,
  }
  const nix = [
    'case "$*" in',
    `  "profile list --json") printf '%s' '${listing}' ;;`,
    ...Object.entries(evals).map(([attr, body]) =>
      `  "eval --raw flake:nixpkgs#legacyPackages.x86_64-linux.${attr}.outPath") ${body} ;;`
    ),
    '  *) exit 1 ;;',
    'esac',
  ].join('\n')
  const run = (names: Array<string>) =>
    withStubs(
      { nix },
      [
        `$env.PACK_OP = 'outdated'`,
        `$env.PACK_OUTDATED_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        `$env.PACK_MANAGER = 'nix'`,
        'packNix',
      ].join('\n'),
      ['nix'],
      ['nix'],
    )
  const all = await run([])
  if (all == null) {
    return
  }
  // a new version, and the same version built again; jq is current, an element with no flake is not asked, and one
  // that fails to evaluate is said in its place in the profile
  assertEquals(all.split('\n'), [
    'ripgrep ripgrep-14.1.0 -> ripgrep-14.1.1',
    'bat bat-0.24.0 rebuilt',
    'nix eval flake:nixpkgs#legacyPackages.x86_64-linux.broken.outPath failed: error: attribute missing',
  ])
  assertEquals((await run(['rip']))!.split('\n').filter((l) => !l.includes('failed')), [
    'ripgrep ripgrep-14.1.0 -> ripgrep-14.1.1',
  ])
})

Deno.test('nu / pack / nix takes a bare name as nixpkgs and asks the profile by attribute', async () => {
  const listing = JSON.stringify({ elements: { ripgrep: { storePaths: [] } }, version: 3 })
  const out = await withStubs(
    { nix: `case "$*" in\n  "profile list --json") printf '%s' '${listing}' ;;\n  *) exit 1 ;;\nesac` },
    [
      `print (packNixInstallable 'ripgrep')`,
      `print (packNixInstallable '--impure github:owner/repo#tool fd')`,
      `print (packNixHas 'nixpkgs#ripgrep') (packNixHas 'ripgrep') (packNixHas 'fd')`,
    ].join('\n'),
    ['nix'],
    ['nix'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.split('\n'), [
    'nixpkgs#ripgrep',
    '--impure github:owner/repo#tool nixpkgs#fd',
    'true',
    'true',
    'false',
  ])
  // a profile nix cannot list holds nothing, rather than failing the check
  assertEquals(await withStubs({ nix: 'exit 1' }, `print (packNixHas 'ripgrep')`, ['nix'], ['nix']), 'false')
})

// an empty profile has nothing to upgrade, and nix warns twice to say so: a bare sync leaves it alone
Deno.test('nu / pack / nix sync upgrades a profile only when it holds something', async () => {
  const run = (elements: Record<string, unknown>) => {
    const listing = JSON.stringify({ elements, version: 3 })
    return withStubs(
      { nix: `case "$*" in\n  "profile list --json") printf '%s' '${listing}' ;;\n  *) exit 0 ;;\nesac` },
      [`$env.PACK_OP = 'sync'`, `$env.DRYRUN = '1'`, `$env.PACK_MANAGER = 'nix'`, 'packNix'].join('\n'),
      ['nix'],
      ['nix'],
    )
  }
  const empty = await run({})
  if (empty == null) {
    return
  }
  assertEquals(empty.includes('profile upgrade'), false, empty)
  assertEquals((await run({ ripgrep: { storePaths: [] } }))!.includes('nix profile upgrade --all'), true)
})

// a manager that fails is reported and the run goes on to the next, so the copy it ran in has to be left behind: a
// failure that kept PACK_COPY had the next manager's checks asking about a copy that was not theirs
Deno.test('nu / pack / a manager that fails leaves its copy behind', async () => {
  const out = await withStubs(
    { gitbin: 'exit 1' },
    [
      `$env.PACK_OP = 'add'`,
      `$env.PACK_ADD_NAMES = ['bat']`,
      `$env.PACK_MANAGER = 'gitbin'`,
      `$env.PACK_COPY = 'outer'`,
      'let path = $env.PATH',
      `try { packCallManager gitbin } catch { |e| print 'manager failed' }`,
      `let state = { [$env.PACK_COPY ('PACK_SHELL_PATH' in $env) ($env.PATH == $path)] | str join ' ' }`,
      'print (do $state)',
      `try { packInCopy gitbin { error make {msg: 'boom'} } } catch { |e| print 'body failed' }`,
      'print (do $state)',
    ].join('\n'),
    ['gitbin'],
    ['gitbin'],
  )
  if (out == null) {
    return
  }
  // the copy's id, the PATH wut came in with and the PATH it runs on are all as they were before the copy
  assertEquals(out.split('\n').slice(-4), ['manager failed', 'outer false true', 'body failed', 'outer false true'])
})

// a tidy's command is the last thing its manager runs, so it is what the manager returns: run inside a copy, that
// came back as a value nobody read, and `wut p t` showed the command but never what it said
Deno.test("nu / pack / a manager's tidy says what it did", async () => {
  const out = await withStubs(
    { gitbin: `echo 'nothing to tidy'` },
    [`$env.PACK_OP = 'tidy'`, `$env.PACK_MANAGER = 'gitbin'`, 'packCallManager gitbin'].join('\n'),
    ['gitbin'],
    ['gitbin'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.split('\n'), ['try { gitbin tidy }', 'nothing to tidy'])
})

// pnpm records a runtime as the exact version it installed, so `update` cannot move it: a runtime is set again at its
// latest release, and packages update to latest. a named sync touches only what it names
Deno.test('nu / pack / pnpm sets its runtimes to latest and updates its packages', async () => {
  const pnpm = `case "$*" in
  "list --global --parseable") printf '/h/global/v11\\n/h/global/v11/a/node_modules/node\\n/h/global/v11/b/node_modules/npm\\n/h/global/v11/c/node_modules/deno\\n' ;;
  "list --global --json") printf '[{"dependencies":{"node":{"version":"26.2.0"},"npm":{"version":"12.0.2"},"deno":{"version":"2.9.7"}}}]' ;;
  *) exit 1 ;;
esac`
  const run = (names: Array<string>) =>
    withStubs(
      { pnpm },
      [
        `$env.PACK_OP = 'sync'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = 'pnpm'`,
        `$env.PACK_SYNC_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packPnpm',
      ].join('\n'),
      ['pnpm'],
      ['pnpm'],
    )
  const bare = await run([])
  if (bare == null) {
    return
  }
  assertEquals(bare.includes('pnpm runtime set node latest --global'), true)
  assertEquals(bare.includes('pnpm runtime set deno latest --global'), true)
  assertEquals(bare.includes('pnpm update --global --latest npm'), true)
  assertEquals(bare.includes('--latest node'), false)
  const named = await run(['npm'])
  assertEquals(named!.includes('runtime set'), false)
  assertEquals(named!.includes('pnpm update --global --latest npm'), true)
})

// uv manages pythons as well as tools: a bare sync moves the pythons first, and a named sync is about the tools named
Deno.test('nu / pack / uv upgrades its pythons before its tools on a bare sync', async () => {
  const run = (names: Array<string>) =>
    withStubs(
      { uv: LISTINGS.uv },
      [
        `$env.PACK_OP = 'sync'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = 'uv'`,
        `$env.PACK_SYNC_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packUv',
      ].join('\n'),
      ['uv'],
      ['uv'],
    )
  const bare = await run([])
  if (bare == null) {
    return
  }
  const lines = bare.split('\n')
  const pythons = lines.findIndex((l) => l.includes('uv python upgrade'))
  const tools = lines.findIndex((l) => l.includes('uv tool upgrade --all'))
  assertEquals(pythons > -1, true)
  assertEquals(pythons < tools, true)
  assertEquals((await run(['hf']))!.includes('python upgrade'), false)
})

// the run's PATH starts as the one a new shell would have: the env stage adds each place a tool lands once it exists,
// so a command installed since the calling shell started — or by this run — is found without that shell reopening
Deno.test('nu / pack / a refreshed PATH reaches what the env stage adds', async () => {
  const zsh = new Deno.Command('sh', { args: ['-c', 'command -v zsh'], stdout: 'piped' }).outputSync()
  if (!zsh.success) {
    return
  }
  const out = await withStubs(
    {},
    [
      `$env.SYS_OS_PLAT = 'linux'`,
      `mkdir ($env.HOME | path join .tool bin)`,
      `'path=($HOME/.tool/bin $path)' | save ($env.HOME | path join .zshenv)`,
      `$env.PATH = ($env.PATH | append ['/usr/bin' '/bin'])`,
      `print $"before: ($env.PATH | any { |p| $p | str ends-with '.tool/bin' })"`,
      'wutPathRefresh',
      `print $"after: ($env.PATH | any { |p| $p | str ends-with '.tool/bin' })"`,
      `print $"kept: ('/usr/bin' in $env.PATH)"`,
    ].join('\n'),
    [],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes('before: false'), true)
  assertEquals(out.includes('after: true'), true)
  assertEquals(out.includes('kept: true'), true)
})

// a post script whose command an install just put somewhere the calling shell never reached still runs
Deno.test('nu / pack / a post script finds what the run just installed', async () => {
  const zsh = new Deno.Command('sh', { args: ['-c', 'command -v zsh'], stdout: 'piped' }).outputSync()
  if (!zsh.success) {
    return
  }
  const plan = [{
    group: 'lang/rust/rustup',
    name: 'rustup',
    paths: [{ id: 'lang/rust/rustup|pacman', manager: 'pacman', names: ['rustup'] }],
    post: [{ id: 'rustup/setup', cmds: ['rustup'] }],
  }]
  const out = await withStubs(
    { pacman: '' },
    [
      `hide-env PROBE_QUIET`,
      `$env.SYS_OS_PLAT = 'linux'`,
      `$env.PATH = ($env.PATH | append ['/usr/bin' '/bin'])`,
      `'path=($HOME/.cargo/bin $path)' | save ($env.HOME | path join .zshenv)`,
      // the install is what puts rustup where only the env stage knows to look
      `def --env packRunUnit [id: string] {`,
      `  if $id == 'lang/rust/rustup|pacman' {`,
      `    mkdir ($env.HOME | path join .cargo bin)`,
      `    "#!/bin/sh\\n" | save ($env.HOME | path join .cargo bin rustup)`,
      `    ^/bin/chmod +x ($env.HOME | path join .cargo bin rustup)`,
      `  }`,
      `  print $"ran ($id)"`,
      `}`,
      `$env.PACK_OP = 'add'`,
      `$env.YES = '1'`,
      `$env.PACK_PLAN = ${JSON.stringify(JSON.stringify(plan))}`,
      `$env.PACK_ADD_NAMES = [  ]`,
      'packPlanRun',
    ].join('\n'),
    ['pacman'],
  )
  if (out == null) {
    return
  }
  assertEquals(out.includes('ran rustup/setup'), true)
  assertEquals(out.includes('skipped'), false)
})

// a tool whose manager the same run puts down waits for the group that puts it down, and for that group's post
// scripts, which are what put the language itself down: `wut p a node` on a machine with no pnpm yet still ends with
// node-gyp. the installs that put pnpm somewhere only the env stage knows are stubbed the way rustup's is above
const STAGED_PLAN = (gypPaths: Array<string>) => [
  {
    group: 'lang/node',
    name: 'node',
    provides: ['pnpm'],
    paths: [{ id: 'lang/node|gitbin', manager: 'gitbin', names: ['pnpm'] }],
    post: [{ id: 'pnpm/setup', cmds: ['pnpm'] }],
  },
  {
    group: 'lang/node/node-gyp',
    name: 'node',
    paths: gypPaths.map((m) => ({ id: `lang/node/node-gyp|${m}`, manager: m, names: ['node-gyp'] })),
  },
]
async function runStaged(gypPaths: Array<string>, putsPnpm: boolean, op = 'add', stubs: Record<string, string> = {}) {
  const zsh = new Deno.Command('sh', { args: ['-c', 'command -v zsh'], stdout: 'piped' }).outputSync()
  if (!zsh.success) {
    return null
  }
  return await withStubs(
    { gitbin: '', ...stubs },
    [
      `$env.SYS_OS_PLAT = 'linux'`,
      `$env.PATH = ($env.PATH | append ['/usr/bin' '/bin'])`,
      `'path=($HOME/.pnpm $path)' | save ($env.HOME | path join .zshenv)`,
      `def --env packRunUnit [id: string] {`,
      ...(putsPnpm
        ? [
          `  if $id == 'lang/node|gitbin' {`,
          `    mkdir ($env.HOME | path join .pnpm)`,
          `    "#!/bin/sh\\n" | save ($env.HOME | path join .pnpm pnpm)`,
          `    ^/bin/chmod +x ($env.HOME | path join .pnpm pnpm)`,
          `  }`,
        ]
        : []),
      `  print $"ran ($id)"`,
      `}`,
      `$env.PACK_OP = '${op}'`,
      `$env.YES = '1'`,
      `$env.PACK_PLAN = ${JSON.stringify(JSON.stringify(STAGED_PLAN(gypPaths)))}`,
      `$env.PACK_${op.toUpperCase()}_NAMES = [  ]`,
      'packPlanRun',
    ].join('\n'),
    ['gitbin', 'pnpm'],
    // a pnpm here is asked what it runs on, as every client is sent each manager's file
    ['pnpm'],
  )
}
const ranOf = (out: string) => out.split('\n').filter((l) => l.startsWith('ran ')).map((l) => l.slice(4))

Deno.test('nu / pack / a group waits for the group that puts its manager down', async () => {
  const out = await runStaged(['pnpm'], true)
  if (out == null) {
    return
  }
  // the summary says what it waits for; the row is still one group under the manager it will run through
  assertEquals(out.includes('pnpm\n  lang/node/node-gyp\n    - after lang/node\n    - install node-gyp\n'), true)
  assertEquals(out.includes('2) pnpm   lang/node/node-gyp'), true)
  // pnpm, then its setup, then what pnpm serves
  assertEquals(ranOf(out), ['lang/node|gitbin', 'pnpm/setup', 'lang/node/node-gyp|pnpm'])
})

Deno.test('nu / pack / a group whose manager never turns up falls to the next one here, and says so', async () => {
  const fell = await runStaged(['pnpm', 'gitbin'], false)
  if (fell == null) {
    return
  }
  assertEquals(fell.includes('lang/node/node-gyp: pnpm is not here, using gitbin'), true)
  assertEquals(ranOf(fell), ['lang/node|gitbin', 'lang/node/node-gyp|gitbin'])

  const none = (await runStaged(['pnpm'], false))!
  assertEquals(none.includes('lang/node/node-gyp skipped: pnpm is not here'), true)
  assertEquals(ranOf(none), ['lang/node|gitbin'])
})

// removing walks the stages the other way: node-gyp goes while pnpm is still there to take it out
Deno.test('nu / pack / remove takes a tool out before the group that put its manager down', async () => {
  const out = await runStaged(['pnpm'], false, 'remove', {
    gitbin: `case "$*" in\n  "list --long-names") printf 'pnpm\\n' ;;\n  *) exit 0 ;;\nesac`,
    pnpm:
      `case "$*" in\n  "list --global --parseable") printf '/g/node_modules/node\\n/g/node_modules/node-gyp\\n' ;;\n  "bin --global") printf '%s\\n' "\${0%/*}" ;;\n  *) exit 0 ;;\nesac`,
    node: `printf 'v26.12.0\\n'`,
  })
  if (out == null) {
    return
  }
  // the fixture's post script is add's; the server never sends it with a remove, so only the units matter here
  assertEquals(ranOf(out).filter((r) => r.includes('|')), ['lang/node/node-gyp|pnpm', 'lang/node|gitbin'])
})

// a manager and what it runs on come from one install. what each runs on is its row's toolchain, and one that is split
// across two installs is said once and not offered
const held = async (
  stubs: Record<string, string>,
  managers: Array<string>,
  setup: Array<string> = [],
  op = 'sync',
) => {
  const out = await withStubs(
    stubs,
    [...setup, `$env.PACK_OP = '${op}'`, 'packManagerCheck', `print ($env.PACK_HELD? | default {} | to json --raw)`]
      .join('\n'),
    managers,
    managers,
  )
  if (out == null) {
    return null
  }
  const lines = out.split('\n')
  // what was said before the answer: the checks it ran, then each split and the lines under it
  return { said: lines.slice(0, -1), held: JSON.parse(lines.at(-1)!) }
}
const fine = { split: '', detail: [] }

const GO = `case "$*" in
  "env GOVERSION") printf 'go1.27.0\\n' ;;
  *) exit 0 ;;
esac`

Deno.test('nu / pack / the manager table is a row per install, by where it is', async () => {
  const out = await withStubs(
    { cargo: LISTINGS.cargo, rustc: RUSTC, rustup: '', '~/.goup/bin/go': GO },
    [`$env.PACK_OP = 'sync'`, 'packManagerPlanRun'].join('\n'),
    ['cargo', 'go'],
    ['cargo', 'go'],
    false,
    'null',
  )
  if (out == null) {
    return
  }
  const rows = stripVTControlCharacters(out).split('\n')
  assertEquals(rows.some((l) => /^manager\s+path$/.test(l)), true, out)
  // a row per install, told apart by where it is, and nothing else: no version, which is outdated's question
  assertEquals(rows.some((l) => /^1\) cargo\s+\S+$/.test(l)), true, out)
  assertEquals(rows.some((l) => /^2\) go\s+~\/\.goup\/bin$/.test(l)), true, out)
})

Deno.test('nu / pack / cargo is split from a rustc or rustup another install put on PATH', async () => {
  const one = await held({ cargo: '', rustc: RUSTC }, ['cargo'])
  if (one == null) {
    return
  }
  assertEquals(one.held.cargo, fine)
  // the check is shown, as every check is
  assertEquals(one.said, ['rustc --version'])

  // cargo runs inside its own dir, so a rustc further up PATH is not the one it builds with
  const ahead = (await held({ '~/other/rustc': RUSTC, cargo: '', rustc: RUSTC }, ['cargo']))!
  assertEquals(ahead.held.cargo, fine)

  // with none beside it, it would build with another install's
  const apart = (await held({ '~/other/rustc': RUSTC, cargo: '' }, ['cargo']))!
  assertEquals(apart.held.cargo.split, "rustc is another install's")
  // the reason is one short line, and what to look at is under it
  assertEquals(apart.said[0], "cargo skipped: rustc is another install's")
  assertEquals(/^ {2}cargo \/.+\/cargo$/.test(apart.said[1]), true)
  assertEquals(/^ {2}rustc \/.+\/other\/rustc$/.test(apart.said[2]), true)

  // rustup's rustc proxy fails when there is no toolchain for it to run
  const empty = (await held({ cargo: '', rustc: 'exit 1', rustup: '' }, ['cargo']))!
  assertEquals(empty.held.cargo.split, 'rustup has no default toolchain')
  assertEquals(empty.held.cargo.detail, ['rustup default stable'])

  // only an install or a sync builds on it: the read ops, and a remove that undoes a split, still reach it
  assertEquals((await held({ '~/other/rustc': RUSTC, cargo: '' }, ['cargo'], [], 'remove'))!.held, {})
})

Deno.test('nu / pack / a split manager is not offered', async () => {
  const out = await withStubs(
    { '~/other/rustc': RUSTC, cargo: LISTINGS.cargo, gitbin: '' },
    [`$env.PACK_OP = 'sync'`, 'packManagerPlanRun'].join('\n'),
    ['gitbin', 'cargo'],
    ['cargo'],
    false,
    'null',
  )
  if (out == null) {
    return
  }
  const rows = stripVTControlCharacters(out).split('\n')
  assertEquals(rows.filter((l) => l.includes('skipped:')).length, 1)
  assertEquals(rows.some((l) => /^1\) gitbin/.test(l)), true)
  assertEquals(rows.some((l) => /^\d\) cargo/.test(l)), false)
})

Deno.test('nu / pack / of the gos here, the local one is the row, asked inside its own copy', async () => {
  const owned = await held({ '~/.goup/bin/go': GO }, ['go'])
  if (owned == null) {
    return
  }
  assertEquals(owned.held.go, fine)
  assertEquals(owned.said, ['go env GOVERSION'])
  assertEquals((await held({ go: GO }, ['go']))!.held.go, fine)

  // a distro's go ahead of goup's on PATH is the system's install, and not used where one in the home is: goup's is
  // the row, and answers with its own toolchain though PATH finds the other first
  const both = (await held({ go: GO.replace('go1.27.0', 'go1.26.0'), '~/.goup/bin/go': GO }, ['go'], [
    `$env.PATH = ($env.PATH | reverse)`,
  ]))!
  assertEquals(both.held, { go: fine })
  assertEquals(both.said, ['go env GOVERSION'])
  const gofmt = (await held({ '~/sys/bin/gofmt': '', go: GO }, ['go']))!
  assertEquals(gofmt.held.go.split, "gofmt is another install's")
})

// pnpm's bin dir holds its runtimes beside its packages' commands, which run on the node there before any on PATH
const PNPM = (listed: Array<string>) =>
  `case "$*" in
  "list --global --parseable") printf '${listed.map((n) => `/g/node_modules/${n}\\n`).join('')}' ;;
  "bin --global") printf '%s\\n' "\${0%/*}" ;;
  *) exit 0 ;;
esac`
const NODE = `printf 'v26.12.0\\n'`

Deno.test('nu / pack / pnpm is split when its packages would run on a node it does not hold', async () => {
  const own = await held({ pnpm: PNPM(['node', 'npm']), node: NODE }, ['pnpm'])
  if (own == null) {
    return
  }
  assertEquals(own.held.pnpm, fine)
  // its runtimes are named from what it holds: no version is asked
  assertEquals(own.said, ['pnpm bin --global', 'pnpm list --global --parseable'])
  // nothing held, nothing to run: a pnpm with no packages is not split
  assertEquals((await held({ pnpm: PNPM([]) }, ['pnpm']))!.held.pnpm, fine)

  const none = (await held({ pnpm: PNPM(['npm']), node: NODE }, ['pnpm']))!
  assertEquals(none.held.pnpm.split, 'pnpm holds no node for its packages')
  assertEquals(none.held.pnpm.detail, ['pnpm runtime set node latest --global'])
  // its packages run on the node beside them, so another node ahead on PATH takes nothing from it
  const shadowed =
    (await held({ '~/sys/bin/node': `printf 'v20.0.0\\n'`, pnpm: PNPM(['node']), node: NODE }, ['pnpm']))!
  assertEquals(shadowed.held.pnpm, fine)
})

Deno.test('nu / pack / pnpm puts its own node down before its first package', async () => {
  const run = (listed: Array<string>, names: Array<string>) =>
    withStubs(
      { pnpm: PNPM(listed) },
      [
        `$env.PACK_OP = 'add'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_MANAGER = 'pnpm'`,
        `$env.PACK_ADD_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
        'packPnpm',
      ].join('\n'),
      ['pnpm'],
      ['pnpm'],
    )
  const bare = await run([], ['npm'])
  if (bare == null) {
    return
  }
  const lines = bare.split('\n')
  const node = lines.findIndex((l) => l.includes('pnpm runtime set node latest --global'))
  const pkg = lines.findIndex((l) => l.includes('pnpm add --global npm'))
  assertEquals(node > -1 && pkg > -1 && node < pkg, true)
  assertEquals((await run(['node'], ['npm']))!.includes('runtime set node'), false)
  assertEquals((await run([], ['node']))!.includes('runtime set node'), false)
})

// uv's own pythons, as `uv python list --only-installed --managed-python --output-format json` names them: each once
// for the install, and again for every link to it, under the install's key
const UV_PYTHON = (version: string, path = '') => {
  const [major, minor, patch] = version.split('.').map((n) => parseInt(n))
  const key = `cpython-${version}-linux-x86_64-gnu`
  return {
    key,
    version,
    version_parts: { major, minor, patch },
    path: path || `@HOME@/py/${key}/bin/python${major}.${minor}`,
    os: 'linux',
    arch: 'x86_64',
    libc: 'gnu',
    variant: 'default',
    implementation: 'cpython',
  }
}
// a stub's printf of json that names paths under the test's home: the stub's PATH holds only stubs, so $HOME is spliced
// in by printf itself, which repeats '%s' over every argument
const UV_PRINTF = (value: unknown) =>
  `printf '%s' ${JSON.stringify(value).split('@HOME@').map((part) => `'${part}'`).join(' "$HOME" ')}`
// downloads are what uv could install beside what is in: the newest patch of each minor, a pre-release among them.
// links are what uv's bin dir holds, by name, each to the install it reaches: one named by a path under home is
// elsewhere, as a minor's own link in uv's python dir is
const UV = (pythons: Array<string>, downloads: Array<string> = [], links: Record<string, string> = {}) =>
  `case "$*" in
  "tool dir") printf '%s\\n' "$HOME/tools" ;;
  "tool list") printf 'ruff v0.15.0\\n- ruff\\n' ;;
  "python dir") printf '%s\\n' "$HOME/py" ;;
  "python dir --bin") printf '%s\\n' "$HOME/bin" ;;
  "python list --only-installed --managed-python --output-format json") ${
    UV_PRINTF(
      [
        ...pythons.map((v) => UV_PYTHON(v)),
        ...Object.entries(links).map(([name, v]) =>
          UV_PYTHON(v, name.includes('/') ? `@HOME@/${name}` : `@HOME@/bin/${name}`)
        ),
      ],
    )
  } ;;
  "python list --output-format json") ${
    UV_PRINTF(
      [
        ...downloads.map((v) => UV_PYTHON(v)),
        ...downloads.map((v) => ({ ...UV_PYTHON(v), variant: 'freethreaded' })),
        ...pythons.map((v) => UV_PYTHON(v)),
      ],
    )
  } ;;
  *) exit 0 ;;
esac`
// a tool's venv, made on the python at home
const UV_TOOL = (name: string, home: string) => [
  `mkdir ($env.HOME | path join tools ${name})`,
  `$"home = (${home})\\n" | save ($env.HOME | path join tools ${name} pyvenv.cfg)`,
]

Deno.test('nu / pack / uv is split when a tool runs on a python uv does not manage', async () => {
  const setup = [
    `mkdir ($env.HOME | path join py cpython-3.14-linux-x86_64-gnu bin)`,
    ...UV_TOOL('ruff', `$env.HOME | path join py cpython-3.14-linux-x86_64-gnu bin`),
  ]
  const own = await held({ uv: UV(['3.14.8', '3.13.2']) }, ['uv'], setup)
  if (own == null) {
    return
  }
  assertEquals(own.held.uv, fine)

  const off = (await held({ uv: UV(['3.14.8']) }, ['uv'], [...setup, ...UV_TOOL('hf', `'/usr/bin'`)]))!
  assertEquals(off.held.uv.split, 'a tool runs on a python uv does not manage')
  assertEquals(off.held.uv.detail, ['hf /usr/bin', 'uv tool install --reinstall --managed-python hf'])
})

const uvRun = (stub: string, op: string, names: Array<string>, setup: Array<string> = []) =>
  withStubs(
    { uv: stub },
    [
      ...setup,
      `$env.PACK_OP = '${op}'`,
      `$env.DRYRUN = '1'`,
      `$env.PACK_MANAGER = 'uv'`,
      `$env.PACK_${op.toUpperCase()}_NAMES = ${JSON.stringify(names).replaceAll('"', "'")}`,
      'packUv',
    ].join('\n'),
    ['uv'],
    ['uv'],
  )
const uvLines = (out: string, text: string) => out.split('\n').filter((l) => l.includes(text)).map((l) => l.trim())
const uvUninstalls = (out: string) => uvLines(out, 'uv python uninstall').map((l) => l.split(' ').at(-2))

// each link in uv's bin dir is a pin, as a gitbin name is: python follows the newest stable python, python3 the newest
// 3, python3.14 the newest 3.14 patch. the tools follow the bare link, and sync lets nothing go: that is tidy's
Deno.test('nu / pack / uv sync moves each python link as far as its pin allows', async () => {
  const downloads = ['3.16.0a1', '3.15.0', '3.14.8', '3.13.2']
  const links = { python: '3.14.8', python3: '3.14.8', 'python3.14': '3.14.8', 'python3.13': '3.13.2' }
  const synced = await uvRun(UV(['3.14.5', '3.14.8', '3.13.2'], downloads, links), 'sync', [])
  if (synced == null) {
    return
  }
  const at = (text: string) => synced.split('\n').findIndex((l) => l.includes(text))
  // one --default moves python and python3 together, onto the newest stable minor rather than the pre-release
  assertEquals(uvLines(synced, 'uv python install').map((l) => l.split(' ').at(-2)), ['3.15'])
  assertEquals(at('uv python upgrade') < at('uv python install --default 3.15'), true)
  assertEquals(
    at('uv python install --default 3.15') < at('uv tool upgrade --all --managed-python --python 3.15'),
    true,
  )
  assertEquals(uvUninstalls(synced), [])

  // already at the newest: the minors move to their newest patches and nothing more comes in
  const current = (await uvRun(UV(['3.15.0'], downloads, { python: '3.15.0', python3: '3.15.0' }), 'sync', []))!
  assertEquals(uvLines(current, 'uv python install'), [])
  assertEquals(current.includes('uv tool upgrade --all --managed-python --python 3.15'), true)

  // a named sync leaves the links alone, and the tools it names move to the minor the bare link has now
  const named = (await uvRun(UV(['3.14.8'], downloads, links), 'sync', ['ruff']))!
  assertEquals(named.includes('python upgrade'), false)
  assertEquals(uvLines(named, 'uv python install'), [])
  assertEquals(named.includes('uv tool upgrade --managed-python --python 3.14 ruff'), true)
})

// --default sets the bare link too, so a pythonX below the newest major moves first and the bare link is set back
// after it. a pythonX with no bare link was taken apart by hand and is left, and a link naming a patch never moves
Deno.test('nu / pack / uv moves a major link without taking the bare link off the newest', async () => {
  const below = await uvRun(
    UV(['4.0.1', '3.14.8'], ['4.0.1', '3.15.0', '3.14.8'], { python: '4.0.1', python4: '4.0.1', python3: '3.14.8' }),
    'sync',
    [],
  )
  if (below == null) {
    return
  }
  assertEquals(uvLines(below, 'uv python install').map((l) => l.split(' ').at(-2)), ['3.15', '4.0'])
  assertEquals(below.includes('uv tool upgrade --all --managed-python --python 4.0'), true)

  const alone = (await uvRun(UV(['3.14.8'], ['3.15.0', '3.14.8'], { python3: '3.14.8' }), 'sync', []))!
  assertEquals(uvLines(alone, 'uv python install'), [])
  assertEquals(alone.includes('uv tool upgrade --all'), true)
  assertEquals(alone.includes('--python'), false)

  const patch = (await uvRun(UV(['3.14.5'], ['3.15.0', '3.14.8'], { 'python3.14.5': '3.14.5' }), 'sync', []))!
  assertEquals(uvLines(patch, 'uv python install'), [])
})

// tidy lets a python go once nothing links to it, as gitbin lets go of a release no pin is on: a link in uv's bin dir
// keeps one, a minor's own link in uv's python dir keeps one, and an old minor that still has a link is uv's to drop
Deno.test('nu / pack / uv tidy lets go of every python nothing links to', async () => {
  const pythons = ['3.16.0a1', '3.15.0', '3.14.5', '3.14.8', '3.13.0', '3.13.2']
  const links = {
    python: '3.15.0',
    python3: '3.15.0',
    'python3.15': '3.15.0',
    'python3.14': '3.14.8',
    'py/cpython-3.13-linux-x86_64-gnu/bin/python3.13': '3.13.2',
  }
  const tidied = await uvRun(UV(pythons, [], links), 'tidy', [])
  if (tidied == null) {
    return
  }
  assertEquals(uvUninstalls(tidied), [
    'cpython-3.16.0a1-linux-x86_64-gnu',
    'cpython-3.14.5-linux-x86_64-gnu',
    'cpython-3.13.0-linux-x86_64-gnu',
  ])
  assertEquals(tidied.includes('uv cache clean'), true)
  assertEquals((await uvRun(UV(['3.14.8']), 'add', ['ruff']))!.includes('uv tool install --managed-python ruff'), true)
})

// bun links a package's own command into its bin dir, and one that starts `#!/usr/bin/env node` runs on whichever
// node PATH finds, not on bun
Deno.test('nu / pack / bun is split when a package it holds runs on node', async () => {
  const link = (pkg: string, bin: string, shebang: string) => [
    `mkdir ($env.HOME | path join .bun install global node_modules ${pkg} bin)`,
    `'${shebang}\nconsole.log(1)\n' | save ($env.HOME | path join .bun install global node_modules ${pkg} bin ${bin}.js)`,
    `mkdir ($env.HOME | path join .bun bin)`,
    `^ln -s ($env.HOME | path join .bun install global node_modules ${pkg} bin ${bin}.js) ($env.HOME | path join .bun bin ${bin})`,
  ]
  const ln = new Deno.Command('sh', { args: ['-c', 'command -v ln'], stdout: 'piped' }).outputSync()
  if (!ln.success) {
    return
  }
  // bun's root is the test home's ~/.bun, never one the machine running the tests points it at
  const path = [`$env.PATH = ($env.PATH | append ['/usr/bin' '/bin'])`, 'hide-env -i BUN_INSTALL XDG_CACHE_HOME']
  const fineBun = await held({ bun: '' }, ['bun'], [...path, ...link('tsx-like', 'own', '#!/usr/bin/env bun')])
  if (fineBun == null) {
    return
  }
  assertEquals(fineBun.held.bun, fine)
  // nothing installed globally yet: no bin dir to read, and nothing to say
  assertEquals((await held({ bun: '' }, ['bun']))!.held.bun, fine)

  const onNode = (await held({ bun: '' }, ['bun'], [
    ...path,
    ...link('semver', 'semver', '#!/usr/bin/env node'),
    ...link('@scope/tool', 'tool', '#!/usr/bin/env node'),
  ]))!
  assertEquals(onNode.held.bun.split, 'packages run on node, not bun')
  assertEquals(onNode.held.bun.detail, [
    '@scope/tool semver',
    'bun remove --global @scope/tool semver',
    'pnpm add --global @scope/tool semver',
  ])
})

// every copy of a manager is a row, and a row runs its manager with that copy's dir first on PATH: what it reaches for
// by name is its own install's, and nothing it runs is another copy's
Deno.test('nu / pack / the copy kept runs inside itself, though PATH finds another first', async () => {
  const out = await withStubs(
    { go: '', '~/.goup/bin/go': '' },
    [
      `$env.PATH = ($env.PATH | reverse)`,
      `def --env packGoHeld [] { packHeld }`,
      `def --env packGo [] { print $"ran (which go | get 0.path)" }`,
      `hide-env PROBE_QUIET`,
      `$env.PACK_OP = 'sync'`,
      'packManagerPlanRun',
    ].join('\n'),
    ['go'],
    [],
    false,
    [1],
  )
  if (out == null) {
    return
  }
  const lines = stripVTControlCharacters(out).split('\n')
  assertEquals(lines.filter((l) => /^\d\) go\s/.test(l)).length, 1)
  const ran = lines.filter((l) => l.startsWith('ran ')).map((l) => l.slice(4))
  assertEquals(ran.length, 1)
  assertEquals(ran[0].endsWith('/.goup/bin/go'), true)
})

// a pnpm 10 and a pnpm 12 keep separate global dirs, so a remove asks each copy what it holds and only the one that has
// the name takes it out. both are in the home, and the one ahead on PATH is the plain name
Deno.test('nu / pack / a name is claimed by the copy that holds it', async () => {
  const claims = async (name: string) => {
    const out = await withStubs(
      { '~/old/bin/pnpm': PNPM(['ten']), '~/new/bin/pnpm': PNPM(['node', 'twelve']), node: NODE },
      [`$env.PACK_OP = 'remove'`, `print (packClaimsAll (packManagersHere) '${name}' | to json --raw)`].join('\n'),
      ['pnpm'],
    )
    return out == null ? null : JSON.parse(out.split('\n').at(-1)!)
  }
  const ten = await claims('ten')
  if (ten == null) {
    return
  }
  assertEquals(ten, ['pnpm'])
  const twelve = (await claims('twelve'))!
  assertEquals(twelve.length, 1)
  assertEquals(/^pnpm@\//.test(twelve[0]), true)
})

// copies are the best kind of install there is, as add prefers the most portable manager: one in the home over one a
// native manager keeps in its own tree (scoop's here), and either over the system's, which is used only alone
Deno.test('nu / pack / the copies used are the best kind of install here', async () => {
  const dirs = async (stubs: Record<string, string>) => {
    const out = await withStubs(stubs, `print (packCopies 'dotnet' | each { |id| packCopyAt $id } | to json --raw)`, [
      'dotnet',
    ])
    return out == null ? null : (JSON.parse(out.split('\n').at(-1)!) as Array<string>)
  }
  const all = await dirs({ '~/dn/dotnet': '', '~/scoop/shims/dotnet': '', dotnet: '' })
  if (all == null) {
    return
  }
  assertEquals(all.length, 1)
  assertEquals(all[0].endsWith('/dn'), true)
  const native = (await dirs({ '~/scoop/shims/dotnet': '', dotnet: '' }))!
  assertEquals(native.length, 1)
  assertEquals(native[0].endsWith('/scoop/shims'), true)
  const system = (await dirs({ dotnet: '' }))!
  assertEquals(system.length, 1)
  assertEquals(system[0].includes('/scoop/') || system[0].endsWith('/dn'), false)
  // two of the best kind are both used, in PATH order
  assertEquals((await dirs({ '~/a/dotnet': '', '~/b/dotnet': '', dotnet: '' }))!.map((d) => d.split('/').at(-1)), [
    'a',
    'b',
  ])
})

// every cargo installs into ~/.cargo, so a second copy holds nothing the first does not: a listing or a remove asks
// one, while sync and add still reach both, one at a time, each doing what its own toolchain calls for
Deno.test('nu / pack / copies that share a package home are asked once, but each is synced', async () => {
  const here = async (op: string) => {
    const out = await withStubs(
      { '~/other/bin/cargo': '', '~/.cargo/bin/cargo': '' },
      [`$env.PACK_OP = '${op}'`, `print (packManagersHere | where { |id| (packCopyBase $id) == 'cargo' } | length)`]
        .join('\n'),
      ['cargo'],
    )
    return out == null ? null : Number(out.split('\n').at(-1))
  }
  const remove = await here('remove')
  if (remove == null) {
    return
  }
  assertEquals(remove, 1)
  assertEquals(await here('list'), 1)
  assertEquals(await here('sync'), 2)
  assertEquals(await here('add'), 2)
})

// a command the os will not start answers as a failed one with no exit code, so the manager it belongs to is skipped
// or listed as empty rather than ending the run
Deno.test('nu / pack / a command that cannot start answers rather than throws', async () => {
  const out = await withStubs(
    {},
    [`print (packComplete ['/no/such/dir/cargo' 'install' '--list'] | to json --raw)`].join('\n'),
    [],
  )
  if (out == null) {
    return
  }
  const res = JSON.parse(out.split('\n').at(-1)!)
  assertEquals(res.exit_code, null)
  assertEquals(res.stdout, '')
  assertEquals(res.stderr.length > 0, true)
})

// a bun or deno install runs on whichever bun or deno PATH finds first. the copy in the home is the one used, and a
// system one beside it is left alone; but where PATH finds that one first, the copy used is updating what it runs
Deno.test('nu / pack / a bun or deno is split when its packages run on another copy', async () => {
  const ln = new Deno.Command('sh', { args: ['-c', 'command -v ln'], stdout: 'piped' }).outputSync()
  if (!ln.success) {
    return
  }
  const bunSetup = (reversed: boolean) => [
    ...(reversed ? [`$env.PATH = ($env.PATH | reverse)`] : []),
    `$env.PATH = ($env.PATH | append ['/usr/bin' '/bin'])`,
    'hide-env -i BUN_INSTALL XDG_CACHE_HOME',
    `mkdir ($env.HOME | path join .bun install global node_modules tool bin) ($env.HOME | path join .bun bin)`,
    `'#!/usr/bin/env bun' | save ($env.HOME | path join .bun install global node_modules tool bin tool.js)`,
    `^ln -s ($env.HOME | path join .bun install global node_modules tool bin tool.js) ($env.HOME | path join .bun bin tool)`,
  ]
  const bun = await held({ '~/first/bun': '', bun: '' }, ['bun'], bunSetup(false))
  if (bun == null) {
    return
  }
  // the other bun is not a row, and nothing is said about it
  assertEquals(bun.held, { bun: fine })
  assertEquals(bun.said.some((l) => l.includes('skipped')), false)
  const shadowed = (await held({ '~/first/bun': '', bun: '' }, ['bun'], bunSetup(true)))!
  assertEquals(Object.keys(shadowed.held), ['bun'])
  assertEquals(shadowed.held.bun.split, 'its packages run on another bun')
  assertEquals(shadowed.said[0], 'bun skipped: its packages run on another bun')

  const denoSetup = [`mkdir ($env.HOME | path join .deno bin .tool)`]
  const deno = (await held({ '~/first/deno': '', deno: '' }, ['deno'], denoSetup))!
  assertEquals(deno.held, { deno: fine })
  const denoShadowed = (await held({ '~/first/deno': '', deno: '' }, ['deno'], [
    `$env.PATH = ($env.PATH | reverse)`,
    ...denoSetup,
  ]))!
  assertEquals(Object.keys(denoShadowed.held), ['deno'])
  assertEquals(denoShadowed.held.deno.split, 'its installs run on another deno')
})

// a dotnet tool finds its runtime through DOTNET_ROOT, and with it unset, through the system's dotnet location
const DOTNET = `case "$*" in
  "--version") printf '10.0.402\\n' ;;
  "tool list --global --format json") printf '%s' '{"version":1,"data":[{"packageId":"dotnetsay","version":"3.0.3","commands":["dotnetsay"]}]}' ;;
  *) exit 0 ;;
esac`
const dotnetTools = [
  `$env.PATH = ($env.PATH | append ($env.HOME | path join .dotnet tools))`,
  'hide-env -i DOTNET_ROOT',
]

Deno.test('nu / pack / dotnet is one install with its tools when DOTNET_ROOT names it', async () => {
  const system = await held({ dotnet: DOTNET }, ['dotnet'], dotnetTools)
  if (system == null) {
    return
  }
  assertEquals(system.held.dotnet, fine)
  assertEquals(system.said, ['dotnet --version'])

  // a dotnet under the home that DOTNET_ROOT does not name: its tools would run on the system's
  const local = (await held({ '~/dn/dotnet': DOTNET }, ['dotnet'], dotnetTools))!
  assertEquals(local.held.dotnet.split, "DOTNET_ROOT is not set, so its tools run on the system's dotnet")
  assertEquals(/^DOTNET_ROOT=\/.+\/dn$/.test(local.held.dotnet.detail[0]), true)
  const named = (await held({ '~/dn/dotnet': DOTNET }, ['dotnet'], [
    ...dotnetTools,
    `$env.DOTNET_ROOT = ($env.HOME | path join dn)`,
  ]))!
  assertEquals(named.held.dotnet, fine)
  const other = (await held({ dotnet: DOTNET }, ['dotnet'], [...dotnetTools, `$env.DOTNET_ROOT = '/opt/dotnet'`]))!
  assertEquals(other.held.dotnet.split, "DOTNET_ROOT is another install's")
  // its tools dir off PATH matters once it holds a tool, and not before
  assertEquals(
    (await held({ dotnet: DOTNET }, ['dotnet'], ['hide-env -i DOTNET_ROOT']))!.held.dotnet,
    fine,
  )
  const offPath = (await held({ dotnet: DOTNET }, ['dotnet'], [
    'hide-env -i DOTNET_ROOT',
    `mkdir ($env.HOME | path join .dotnet tools .store dotnetsay)`,
  ]))!
  assertEquals(offPath.held.dotnet.split, "dotnet's tools dir is not on PATH")

  // a second dotnet, a system install ahead on PATH, is not used where one in the home is: it is left alone, unchecked
  // and unsaid, and the one DOTNET_ROOT names is the row, asked inside its own dir
  const beside = (await held({ '~/dn/dotnet': DOTNET, dotnet: DOTNET.replace('10.0.402', '6.0.428') }, ['dotnet'], [
    `$env.PATH = ($env.PATH | reverse)`,
    ...dotnetTools,
    `$env.DOTNET_ROOT = ($env.HOME | path join dn)`,
  ]))!
  assertEquals(beside.held, { dotnet: fine })
  assertEquals(beside.said, ['dotnet --version'])

  const listed = await withStubs({ dotnet: DOTNET }, `print (packDotnetInstalled | str join ' ')`, ['dotnet'], [
    'dotnet',
  ])
  assertEquals(listed!.split('\n').at(-1), 'dotnetsay')
})

// an add through dnf on the centos family enables epel and crb first, since that is where a group's rpm names are
// there; dnf on fedora is left as it is
Deno.test('nu / pack / dnf on centos enables epel and crb before it adds', async () => {
  const run = (like: string) =>
    withStubs(
      { rpm: 'exit 1', dnf: `printf 'repo id   repo name\\nbaseos    BaseOS\\n'` },
      [
        `$env.SYS_OS_LIKE = '${like}'`,
        `$env.DRYRUN = '1'`,
        `$env.PACK_OP = 'add'`,
        `$env.PACK_MANAGER = 'dnf'`,
        `$env.PACK_ADD_NAMES = ['plasma']`,
        'packDnf',
      ].join('\n'),
      ['dnf'],
      ['dnf'],
    )
  const centos = await run('rhel centos fedora')
  if (centos == null) {
    return
  }
  const steps = centos.split('\n').filter((l) => /(^| )dnf (install|config-manager)/.test(l)).map((l) =>
    l.replace(/^.*dnf /, 'dnf ')
  )
  assertEquals(steps, [
    'dnf install epel-release',
    'dnf install dnf-plugins-core',
    'dnf config-manager --set-enabled crb',
    'dnf install plasma',
  ], centos)
  const fedora = (await run('fedora'))!
  assertEquals(fedora.includes('epel-release'), false, fedora)
  assertEquals(fedora.includes('dnf install plasma'), true, fedora)
})

// a name its bucket qualifies has that bucket added first, once, and not at all when the bucket is already there
Deno.test('nu / pack / scoop adds the bucket a name is qualified by', async () => {
  const out = await withStubs(
    { scoop: '', powershell: '' },
    [
      `$env.SCOOP = ($env.HOME | path join scoop)`,
      `mkdir ($env.SCOOP | path join buckets extras)`,
      `$env.DRYRUN = '1'`,
      `$env.PACK_OP = 'add'`,
      `$env.PACK_MANAGER = 'scoop'`,
      `$env.PACK_ADD_NAMES = ['games/xemu' 'games/pcsx2' 'extras/vscode' 'git']`,
      'packScoop',
    ].join('\n'),
    ['scoop'],
    ['scoop'],
  )
  if (out == null) {
    return
  }
  const steps = out.split('\n').filter((l) => / scoop (bucket|install)/.test(l)).map((l) =>
    l.replace(/^.*scoop /, 'scoop ')
  )
  assertEquals(steps, ['scoop bucket add games', 'scoop install games/xemu games/pcsx2 extras/vscode git'], out)
})

// scoop takes a bucket's name for install alone: a removal names the app as scoop knows it once installed
Deno.test('nu / pack / scoop removes an app by its own name, without its bucket', async () => {
  const out = await withStubs(
    { scoop: '', powershell: '' },
    [
      `$env.DRYRUN = '1'`,
      `$env.PACK_OP = 'remove'`,
      `$env.PACK_MANAGER = 'scoop'`,
      `$env.PACK_REMOVE_NAMES = ['games/xemu' 'git']`,
      'packScoop',
    ].join('\n'),
    ['scoop'],
    ['scoop'],
  )
  if (out == null) {
    return
  }
  assertStringIncludes(out, 'scoop uninstall --purge xemu git')
})

// pull is each picked manager's refresh asked for by itself, and only that: no install, upgrade or listing follows
Deno.test('nu / pack / pull refreshes each manager and does nothing more', async () => {
  const out = await withStubs(
    { gitbin: '', pacman: '' },
    [
      `$env.PACK_OP = 'pull'`,
      `$env.YES = '1'`,
      `$env.DRYRUN = '1'`,
      'packManagerPlanRun',
    ].join('\n'),
    ['gitbin', 'pacman'],
    ['gitbin', 'pacman'],
  )
  if (out == null) {
    return
  }
  assertStringIncludes(out, 'gitbin pull')
  assertStringIncludes(out, 'pacman --sync --refresh')
  assertEquals(out.includes('--sysupgrade'), false, out)
})

// renew installs again what a manager already holds, though it is current: pacman's --sync without --needed
Deno.test('nu / pack / renew installs a held package again', async () => {
  const out = await withStubs(
    { pacman: 'exit 0' },
    [
      `$env.PACK_OP = 'renew'`,
      `$env.DRYRUN = '1'`,
      `$env.PACK_MANAGER = 'pacman'`,
      `$env.PACK_RENEW_NAMES = ['zsh']`,
      'packPacman',
    ].join('\n'),
    ['pacman'],
    ['pacman'],
  )
  if (out == null) {
    return
  }
  assertStringIncludes(out, 'pacman --sync zsh')
  assertEquals(out.includes('--needed'), false, out)
})

// a group's own files, as the server states them on its unit
const ownFiles = (key: string) => ({ key, pairs: [`${key}|${key}/config|{HOME}/.${key}/config`], dirs: [], perms: [] })
const fileStubs = [
  `def --env fileSyncTool [tool: string, pairs: list, dirs: list, perms: list, links: list = []] { print $"ran files ($tool)" }`,
  `def --env fileRemoveTool [tool: string, pairs: list, dirs: list, links: list = []] { print $"ran unfiles ($tool)" }`,
  `def --env packRunUnit [id: string] { print $"ran ($id)" }`,
]
const ranLines = (out: string) => out.split('\n').filter((l) => l.startsWith('ran ')).map((l) => l.slice(4))

Deno.test('nu / pack / failed setup skips its sync and continues with other tools', async () => {
  const out = await withStubs(
    {},
    [
      `def --env packRunUnit [id: string] { print $"ran ($id)"; if $id == 'one/setup' { error make {msg: 'setup failed'} } }`,
      `$env.PACK_FAILED = []`,
      `packRunScripts 'post' [{id: 'one/setup', cmds: []} {id: 'one/sync', cmds: []} {id: 'two/sync', cmds: []}]`,
      `print ($env.PACK_FAILED | length)`,
    ].join('\n'),
  )
  if (out == null) return
  assertEquals(ranLines(out), ['one/setup', 'two/sync'])
  assertStringIncludes(out, 'one/sync skipped')
  assertEquals(out.trimEnd().endsWith('1'), true, out)
})

// add writes a group's files after its install and before its setup, which may read them; remove takes them out after
// its teardown and before the removal; a sync writes them after the managers and before its own sync script
Deno.test('nu / pack / a group writes its own files between its install and its setup', async () => {
  const plan = (_op: string, extra: Record<string, unknown>) => [{
    group: 'shell/zellij',
    name: 'zellij',
    paths: [{ id: 'shell/zellij|pacman', manager: 'pacman', names: ['zellij'] }],
    files: ownFiles('zellij'),
    ...extra,
  }]
  const run = (op: string, units: unknown) =>
    withStubs(
      { pacman: 'exit 0', zellij: '' },
      [
        ...fileStubs,
        `$env.PACK_OP = '${op}'`,
        `$env.YES = '1'`,
        `$env.PACK_PLAN = ${JSON.stringify(JSON.stringify(units))}`,
        `$env.PACK_${op.toUpperCase()}_NAMES = [  ]`,
        'packPlanRun',
      ].join('\n'),
      ['pacman'],
    )
  const add = await run(
    'add',
    plan('add', {
      post: [{ id: 'zellij/setup', cmds: [] }, { id: 'zellij/sync', cmds: [] }],
    }),
  )
  if (add == null) {
    return
  }
  assertEquals(ranLines(add), ['shell/zellij|pacman', 'files zellij', 'zellij/setup', 'zellij/sync'], add)
  assertStringIncludes(add, '  shell/zellij\n    - install zellij\n    - write config\n    - run setup, sync\n')
  const remove = (await run('remove', plan('remove', { pre: [{ id: 'zellij/teardown', cmds: [] }] })))!
  assertEquals(ranLines(remove), ['zellij/teardown', 'unfiles zellij', 'shell/zellij|pacman'], remove)
  // the listing is the steps in the order the run takes them
  assertStringIncludes(remove, '  shell/zellij\n    - run teardown\n    - remove config\n    - remove zellij\n')
  const sync = (await run('sync', [{
    ...plan('sync', {})[0],
    paths: [
      { id: 'shell/zellij|pacman', manager: 'pacman', names: ['zellij'] },
      {
        id: 'shell/zellij|script',
        manager: 'script',
        names: ['zellij/sync'],
        gates: { cmds: [], noCmds: [], svcs: [], noSvcs: [], paths: [], noSsh: false },
      },
    ],
  }]))!
  assertEquals(ranLines(sync), ['shell/zellij|pacman', 'files zellij', 'shell/zellij|script'], sync)
  assertStringIncludes(sync, 'script\n  shell/zellij\n    - run sync\n')
})

// a bare sync writes again the files of every group whose tool is here, as a row after the managers and before the
// scripts, and offers none for a tool that is not here
Deno.test('nu / pack / a bare sync has a file row for the tools here', async () => {
  const out = await withStubs(
    { gitbin: '', zellij: '' },
    [
      ...fileStubs,
      `def --env packGitbin [] { print 'ran gitbin' }`,
      `$env.PACK_OP = 'sync'`,
      `$env.YES = '1'`,
      `$env.PACK_FILES = ${JSON.stringify(JSON.stringify([ownFiles('zellij'), ownFiles('tmux')]))}`,
      `$env.PACK_SCRIPTS = ${
        JSON.stringify(JSON.stringify([syncScript('shell/tool/zellij', 'zellij/sync', { cmds: ['zellij'] })]))
      }`,
      'packManagerPlanRun',
    ].join('\n'),
    ['gitbin'],
  )
  if (out == null) {
    return
  }
  assertStringIncludes(out, '2) file')
  assertStringIncludes(out, 'file\n  zellij\n')
  assertEquals(/2\) file +\S/.test(out), false, out)
  assertEquals(out.includes('tmux'), false, out)
  assertEquals(ranLines(out), ['gitbin', 'files zellij', 'zellij/sync'], out)
})

Deno.test('nu / pack / standalone files and settings sync without a package manager', async () => {
  const out = await withStubs(
    { wt: '' },
    [
      ...fileStubs,
      `$env.PACK_OP = 'sync'`,
      `$env.YES = '1'`,
      `$env.PACK_FILES = ${JSON.stringify(JSON.stringify([ownFiles('wt')]))}`,
      `$env.PACK_SCRIPTS = ${JSON.stringify(JSON.stringify([syncScript('wt', 'wt/sync', { cmds: ['wt'] })]))}`,
      'packManagerPlanRun',
    ].join('\n'),
    [],
  )
  if (out == null) return
  assertEquals(ranLines(out), ['files wt', 'wt/sync'], out)
})
