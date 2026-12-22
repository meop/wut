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

// `which` is all these decisions read, so a PATH of stub binaries is the whole fixture
async function withManagers(present: Array<string>, probe: string): Promise<string | null> {
  return await withStubs(Object.fromEntries(present.map((n) => [n, ''])), probe)
}

// the installed checks parse a manager's listing, so these stubs print the real formats verbatim
async function withStubs(
  stubs: Record<string, string>,
  probe: string,
  managers: Array<string> = ['gitbin', 'brew', 'paru', 'yay', 'pacman', 'apt'],
  // sourced too when the test runs an op end to end
  managerFiles: Array<string> = [],
  allowFailure = false,
  // rows to pick instead of prompting, or a body that picks them
  pick?: Array<number> | string,
): Promise<string | null> {
  const dir = await Deno.makeTempDir()
  const home = await Deno.makeTempDir()
  try {
    // a stub named ~/<path> goes under the test's home, its dir ahead on PATH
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
      // the client's own op helpers; a probe hides the checks' echo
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
      // a probe that stubs a file function brings its own
      (await Deno.readTextFile(FILE_NU)).replace(
        /^def --env (fileSyncTool|fileRemoveTool) [\s\S]*?^}$/gm,
        (def, name) => probe.includes(`def --env ${name} `) ? '' : def,
      ),
      await Deno.readTextFile(PACK_NU),
      ...await Promise.all(
        managerFiles.map((m) => Deno.readTextFile(new URL(`./pack/${m}.nu`, import.meta.url).pathname)),
      ),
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

// cargo is offered only with a rustc beside it
const RUSTC = `printf 'rustc 1.99.1 (58cf8f9c3 2026-10-13)\\n'
[ "$1" = -vV ] && printf 'host: x86_64-unknown-linux-gnu\\n'
exit 0`

// trimmed to the shapes that have to parse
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
  // every check reads --parseable, one full path per line
  pnpm: `case "$*" in
  "list --global") printf '/home/x/.local/share/pnpm/global/v11 (PRIVATE)\\n\u2502\\n\u251c\u2500\u2500 node@26.2.0\\n\u2514\u2500\u2500 npm@12.0.2\\n' ;;
  "list --global --parseable") printf '/home/x/.local/share/pnpm/global/v11\\n/home/x/.local/share/pnpm/global/v11/bf5-19e/node_modules/.pnpm-tools/node\\n/home/x/.local/share/pnpm/global/v11/833-1a0/node_modules/npm\\n/home/x/.local/share/pnpm/global/v11/aa1-2b3/node_modules/@scope/tool\\n' ;;
  *) exit 1 ;;
esac`,
  // `brew list --versions <name>` resolves formulae only, so it exits 1 on an installed cask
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

// pacman exits 1 both when nothing is unrequired and when it cannot read the database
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

// a pacman entry is a repo package any of them can install; a yay entry is from the AUR
Deno.test('nu / pack / a declared manager widens to an aur helper, never narrows to pacman', async () => {
  const probe = `print ([paru yay pacman] | each { |m| (packManagerBest $m | default 'none') } | str join " ")`
  const withHelper = await withManagers(['yay', 'pacman'], probe)
  if (withHelper == null) {
    return
  }
  assertEquals(withHelper, 'yay yay yay')
  assertEquals(await withManagers(['pacman'], probe), 'none none pacman')
})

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

Deno.test('nu / pack / the listings parse to entry names, not to their detail lines', async () => {
  const probe = (manager: string, name: string) => `print (packInstalled '${manager}' '${name}')`
  const cases: Array<[string, string, string]> = [
    ['uv', 'git-filter-repo', 'true'],
    ['uv', 'hf', 'true'],
    // `- git-filter-repo` is uv restating the tool's own binary
    ['uv', 'repo', 'false'],
    ['cargo', 'cargo-update', 'true'],
    // the binaries cargo-update installs are indented under it
    ['cargo', 'cargo-install-update', 'false'],
    ['gitbin', 'nu', 'true'],
    ['pnpm', 'node', 'true'],
    ['pnpm', 'npm', 'true'],
    ['pnpm', 'nod', 'false'],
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

Deno.test('nu / pack / an installed check is exact, so a substring of a package is not that package', async () => {
  const probe = (name: string) => `print (packInstalled 'pacman' '${name}')`
  const out = await withStubs({ pacman: LISTINGS.pacman }, probe('nushell'), ['pacman'])
  if (out == null) {
    return
  }
  assertEquals(out, 'true')
  assertEquals(await withStubs({ pacman: LISTINGS.pacman }, probe('nushel'), ['pacman']), 'false')
})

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
  assertEquals(out, 'nu|gitbin')
  // add takes the first manager here, since nothing is installed yet
  assertEquals(
    await withStubs({ gitbin: LISTINGS.gitbin, cargo: LISTINGS.cargo }, probe('add'), ['cargo', 'gitbin']),
    'nu|cargo',
  )
  assertEquals(
    await withStubs({ gitbin: LISTINGS.gitbin, cargo: LISTINGS.cargo }, probe('sync'), ['cargo', 'gitbin']),
    'nu|gitbin',
  )
})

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

Deno.test('nu / pack / list matches the start of a word while remove matches exactly', async () => {
  const stubs = { uv: LISTINGS.uv }
  const like = (term: string) => `print (packLinesLike (packListedRaw 'uv') '${term}')`
  assertEquals(await withStubs(stubs, like('filter'), ['uv']), 'true')
  assertEquals(await withStubs(stubs, like('GIT-FILTER'), ['uv']), 'true')
  assertEquals(await withStubs(stubs, like('ilter'), ['uv']), 'false')
  const exact = await withStubs(stubs, `print (packInstalled 'uv' 'filter')`, ['uv'])
  if (exact == null) {
    return
  }
  assertEquals(exact, 'false')
})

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
  assertEquals(bare.split('uv tool list').length - 1, 1)
  assertEquals(bare.includes('git-filter-repo v2.47.0'), true)

  const termed = await run(
    [`$env.PACK_LIST_NAMES = ['git-filter-repo']`, `packTermPlanRun 'PACK_LIST_NAMES'`].join('\n'),
  )
  // once to answer before the gate, once to dump after
  assertEquals(termed!.split('uv tool list').length - 1, 2)
  assertEquals(termed!.includes('1) uv'), true)

  const started = await run([`$env.PACK_LIST_NAMES = ['filter']`, `packTermPlanRun 'PACK_LIST_NAMES'`].join('\n'))
  assertEquals(stripVTControlCharacters(started!).includes('git-filter-repo v2.47.0'), true)

  // the summary names what matched, never the term; hf is not shown
  const summary = stripVTControlCharacters(started!).split('1) uv')[0].split('uv tool list').slice(1).join('')
  assertEquals(summary.includes('  git-filter-repo v2.47.0'), true)
  assertEquals(summary.includes('  filter'), false)
  assertEquals(summary.includes('hf'), false)
})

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

Deno.test("nu / pack / a name's flags narrow the installed check, not just the install", async () => {
  const probe = (raw: string) => `print (packInstalled 'brew' '${raw}')`
  const out = await withStubs({ brew: LISTINGS.brew }, probe('--cask vivaldi'), ['brew'])
  if (out == null) {
    return
  }
  assertEquals(out, 'true')
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('--formula jq'), ['brew']), 'true')
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('--formula vivaldi'), ['brew']), 'false')
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('--cask jq'), ['brew']), 'false')
  assertEquals(await withStubs({ brew: LISTINGS.brew }, probe('--cask'), ['brew']), 'false')
})

// brew does not accept `uninstall --cask a --formula b`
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
  assertEquals(held.includes('1) gitbin'), true)
  assertEquals(held.includes('uv)'), false)
  assertEquals(held.includes('gitbin sync nu'), true)
  assertEquals(held.indexOf('gitbin pull') > -1 && held.indexOf('gitbin pull') < held.indexOf('gitbin sync nu'), true)
  assertEquals(held.includes('uv tool upgrade'), false)

  const absent = await run(['vlc'])
  assertEquals(absent!.includes('no manager has installed: vlc'), true)
  assertEquals(absent!.includes('gitbin sync'), false)
  assertEquals(absent!.includes('uv tool upgrade'), false)
})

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

  const single = (await run(['onlycargo'], 'if $max == 1 { [1] } else { [] }'))!
  assertEquals(single.includes('2) cargo'), false)
  assertEquals(installs(single), ['onlycargo'])
})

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

// `deno install --force --global vlc@latest` installs a name deno has never seen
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

  // deno is not on this PATH, so the guard is asked through gitbin
  const mixed = await run('gitbin', ['nu', 'vlc'], ['gitbin'])
  if (mixed == null) {
    return
  }
  assertEquals(mixed.includes('gitbin sync nu'), true)
  assertEquals(mixed.includes('vlc'), false)

  const none = await run('gitbin', ['vlc'], ['gitbin'])
  assertEquals(none!.includes('gitbin sync'), false)

  // the check names vlc too, so what matters is that no install line carries it
  const native = await run('pacman', ['nushell', 'vlc'], ['pacman'])
  assertEquals(native!.includes('--sync --needed nushell'), true)
  assertEquals(native!.split('\n').some((l) => l.includes('--sync --needed') && l.includes('vlc')), false)
})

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
  // the dot directory beside the shim is the only record of an install
  assertEquals(held.trim().endsWith('yarn'), true)

  const listed = await withStubs(
    { deno: '' },
    [...seed, `$env.PACK_OP = 'list'`, `$env.PACK_MANAGER = 'deno'`, 'packDeno'].join('\n'),
    ['deno'],
    ['deno'],
  )
  assertEquals(listed!.includes('yarn'), true)
  const check = await withStubs({}, [...seed, `print (packInstalled 'deno' 'yarn')`].join('\n'), ['deno'])
  assertEquals(check!.trim().endsWith('true'), true)
})

// the pypi fallback is not exercised here, since it reaches the network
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
  assertEquals(await probe('yay', map, []), 'nushell')
  assertEquals(await probe('uv', map, ['btm']), 'btm')
  assertEquals(await probe('pacman', map, ['btm']), 'nushell btm')
})

// `bun info` and `bun pm cache` read the package.json found walking up from the cwd
Deno.test('nu / pack / bun runs from its global project, whatever the cwd was', async () => {
  const run = (op: string) =>
    withStubs(
      { bun: `printf '%s\\n' "$PWD"` },
      [
        // a temp root, so the test seeds its own global project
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
  // the stub reports where bun was run from
  assertEquals(listed.includes('/bi/install/global'), true)
  assertEquals(listed.trim().endsWith('cwd kept'), true)

  const info = await run('info')
  assertEquals(info!.includes('/bi/install/global'), true)
  assertEquals(info!.trim().endsWith('cwd kept'), true)
})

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

// only reachable where sudo is on PATH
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
    assertEquals(out.includes(`sudo ${bin}`), false, `${manager}: ${out}`)
    assertEquals(out.includes('python 3.13.7'), true, `${manager}: ${out}`)
  }
})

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
  assertEquals(ran, ['rustup|pacman', 'docker|pacman', 'rustup/setup', 'cargo/setup'])
  assertEquals(out.includes('- run podman/setup'), true)
  assertEquals(ran.includes('podman/setup'), false)
  assertEquals(out.includes('docker/setup skipped: docker not found'), true)
  assertEquals(out.includes('- run setup, cargo/setup'), true)
})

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
  assertEquals(out.includes('podman/teardown skipped: podman not found'), true)
  assertEquals(out.includes('- run teardown, docker/teardown'), true)
})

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
  assertEquals(rows, [
    '1) gitbin lang/go',
    '2) gitbin lang/go/goup',
    '3) gitbin              bat',
    '4) gitbin              fd',
  ])
  assertEquals(ran(one), ['lang/go|gitbin'])
  assertEquals(uninstalls(one), [])

  const loose = (await run([4]))!
  assertEquals(ran(loose), [])
  assertEquals(uninstalls(loose), ['gitbin uninstall fd'])

  const every = (await run(undefined))!
  assertEquals(ran(every), ['lang/go|gitbin', 'lang/go/goup|gitbin'])
  assertEquals(uninstalls(every), ['gitbin uninstall bat fd'])
})

// a group's own sync script, as the server states it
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
  assertStringIncludes(out, 'script\n  here, yes\n')
  assertEquals(out.indexOf('script\n  here, yes') < out.indexOf('1) script'), true, out)
  assertEquals(out.slice(0, out.indexOf('1) script')).includes('yes/sync'), false, out)
  const ran = out.split('\n').filter((l) => l.startsWith('ran script ')).map((l) => l.slice(11))
  assertEquals(ran, ['yes/sync', 'here/sync'])
  assertEquals(out.includes('yes 1'), true)
})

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
  const alone = (await run([2]))!
  assertEquals(alone.includes('3) script'), true)
  assertStringIncludes(alone, 'gitbin\n  updates itself first\n')
  assertEquals(order(alone), ['ran script gitbin/sync', 'ran gitbin'])
})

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
  assertEquals(installs(bare), [both[0]])
  assertEquals(installs((await run('sync', ['gopls']))!), [])
  assertEquals(installs((await run('sync', [], 'go1.27.1'))!).sort(), both)
  assertEquals(installs((await run('sync', ['gopls'], 'go1.27.1'))!), ['golang.org/x/tools/gopls@latest'])
  // a tool a downloaded toolchain built is ahead of this one; an rc of the same release is not a move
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
  assertEquals(pull > -1, true)
  assertEquals(pull < goup, true)
  assertEquals(goup > -1, true)
  assertEquals(tools > -1, true)
  assertEquals(goup < tools, true)
  assertEquals((await run({ go }, []))!.includes('goup sync'), false)
  assertEquals((await run({ go, goup: '' }, []))!.includes('goup sync'), false)
  assertEquals((await run({ '~/.goup/bin/go': go, goup: '' }, ['gopls']))!.includes('goup sync'), false)
})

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

const CABAL = (ghc = 'ghc-9.10.3') =>
  `case "$*" in
  "path") printf 'compiler-id: ${ghc}\\nstore-dir: %s/store\\ninstalldir: %s/.local/bin\\n' "$HOME" "$HOME" ;;
  "install --ignore-project --dry-run -v2 --constraint hscolour > 1.24.4 hscolour") printf 'Component graph for hscolour-1.25: component exe:HsColour\\n' ;;
  "install --ignore-project --dry-run -v2 --constraint "*) exit 1 ;;
  *) exit 0 ;;
esac`

// as `cabal install --install-method=symlink` leaves it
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
        // a copy, and a link not into the store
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
  // the solver names the newest release this ghc can build: hello has none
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
  assertEquals(
    /^cabal install --ignore-project --install-method=symlink --overwrite-policy=always --installdir=\S+\/\.local\/bin hscolour-1\.25$/
      .test(installs(synced)[0]),
    true,
    synced,
  )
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
    // ghcup would skip the install of an installed ghc, --set and all
    'ghcup install ghc 9.8.4 ; ghcup rm ghc 9.8.2',
    'ghcup set ghc 9.10.4 ; ghcup rm ghc 9.10.3',
    'ghcup install cabal 3.18.2.0 --set ; ghcup rm cabal 3.16.1.0',
  ])
  assertEquals(managed.includes('install hls'), false)
  assertEquals((await run({ cabal: CABAL(), ghc: '', ghcup: GHCUP }, []))!.includes('upgrade'), false)
  assertEquals((await run(owned, ['hello']))!.includes('upgrade'), false)
})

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

// nix bolds names even into a pipe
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
  assertEquals(await withStubs({ nix: 'exit 1' }, `print (packNixHas 'ripgrep')`, ['nix'], ['nix']), 'false')
})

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
  assertEquals(out.split('\n').slice(-4), ['manager failed', 'outer false true', 'body failed', 'outer false true'])
})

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

Deno.test('nu / pack / pnpm sets its runtimes to latest and updates its packages', async () => {
  const pnpm = `case "$*" in
  "list --global --parseable") printf '/h/global/v11\\n/h/global/v11/a/node_modules/.pnpm-tools/node\\n/h/global/v11/b/node_modules/npm\\n/h/global/v11/c/node_modules/deno\\n' ;;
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
      // only the env stage knows where rustup lands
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

// the installs that put pnpm where only the env stage knows are stubbed like rustup's above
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
    ['pnpm'],
  )
}
const ranOf = (out: string) => out.split('\n').filter((l) => l.startsWith('ran ')).map((l) => l.slice(4))

Deno.test('nu / pack / a group waits for the group that puts its manager down', async () => {
  const out = await runStaged(['pnpm'], true)
  if (out == null) {
    return
  }
  assertEquals(out.includes('pnpm\n  lang/node/node-gyp\n    - after lang/node\n    - install node-gyp\n'), true)
  assertEquals(out.includes('2) pnpm   lang/node/node-gyp'), true)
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
  // the server never sends a post script with a remove
  assertEquals(ranOf(out).filter((r) => r.includes('|')), ['lang/node/node-gyp|pnpm', 'lang/node|gitbin'])
})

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
  assertEquals(rows.some((l) => /^1\) cargo\s+\S+$/.test(l)), true, out)
  assertEquals(rows.some((l) => /^2\) go\s+~\/\.goup\/bin$/.test(l)), true, out)
})

Deno.test('nu / pack / cargo is split from a rustc or rustup another install put on PATH', async () => {
  const one = await held({ cargo: '', rustc: RUSTC }, ['cargo'])
  if (one == null) {
    return
  }
  assertEquals(one.held.cargo, fine)
  assertEquals(one.said, ['rustc --version'])

  const ahead = (await held({ '~/other/rustc': RUSTC, cargo: '', rustc: RUSTC }, ['cargo']))!
  assertEquals(ahead.held.cargo, fine)

  const apart = (await held({ '~/other/rustc': RUSTC, cargo: '' }, ['cargo']))!
  assertEquals(apart.held.cargo.split, "rustc is another install's")
  assertEquals(apart.said[0], "cargo skipped: rustc is another install's")
  assertEquals(/^ {2}cargo \/.+\/cargo$/.test(apart.said[1]), true)
  assertEquals(/^ {2}rustc \/.+\/other\/rustc$/.test(apart.said[2]), true)

  // rustup's rustc proxy fails with no toolchain to run
  const empty = (await held({ cargo: '', rustc: 'exit 1', rustup: '' }, ['cargo']))!
  assertEquals(empty.held.cargo.split, 'rustup has no default toolchain')
  assertEquals(empty.held.cargo.detail, ['rustup default stable'])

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

  const both = (await held({ go: GO.replace('go1.27.0', 'go1.26.0'), '~/.goup/bin/go': GO }, ['go'], [
    `$env.PATH = ($env.PATH | reverse)`,
  ]))!
  assertEquals(both.held, { go: fine })
  assertEquals(both.said, ['go env GOVERSION'])
  const gofmt = (await held({ '~/sys/bin/gofmt': '', go: GO }, ['go']))!
  assertEquals(gofmt.held.go.split, "gofmt is another install's")
})

const PNPM = (listed: Array<string>) =>
  `case "$*" in
  "list --global --parseable") printf '${
    listed.map((n) => `/g/node_modules/${n === 'node' ? '.pnpm-tools/node' : n}\\n`).join('')
  }' ;;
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
  assertEquals(own.said, ['pnpm bin --global', 'pnpm list --global --parseable'])
  assertEquals((await held({ pnpm: PNPM([]) }, ['pnpm']))!.held.pnpm, fine)

  const none = (await held({ pnpm: PNPM(['npm']), node: NODE }, ['pnpm']))!
  assertEquals(none.held.pnpm.split, 'pnpm holds no node for its packages')
  assertEquals(none.held.pnpm.detail, ['pnpm runtime set node latest --global'])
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

// as `uv python list --only-installed --managed-python --output-format json` names them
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
// the stub's PATH holds only stubs, so printf splices in $HOME, repeating '%s' over every argument
const UV_PRINTF = (value: unknown) =>
  `printf '%s' ${JSON.stringify(value).split('@HOME@').map((part) => `'${part}'`).join(' "$HOME" ')}`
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

Deno.test('nu / pack / uv sync moves each python link as far as its pin allows', async () => {
  const downloads = ['3.16.0a1', '3.15.0', '3.14.8', '3.13.2']
  const links = { python: '3.14.8', python3: '3.14.8', 'python3.14': '3.14.8', 'python3.13': '3.13.2' }
  const synced = await uvRun(UV(['3.14.5', '3.14.8', '3.13.2'], downloads, links), 'sync', [])
  if (synced == null) {
    return
  }
  const at = (text: string) => synced.split('\n').findIndex((l) => l.includes(text))
  assertEquals(uvLines(synced, 'uv python install').map((l) => l.split(' ').at(-2)), ['3.15'])
  assertEquals(at('uv python upgrade') < at('uv python install --default 3.15'), true)
  assertEquals(
    at('uv python install --default 3.15') < at('uv tool upgrade --all --managed-python --python 3.15'),
    true,
  )
  assertEquals(uvUninstalls(synced), [])

  const current = (await uvRun(UV(['3.15.0'], downloads, { python: '3.15.0', python3: '3.15.0' }), 'sync', []))!
  assertEquals(uvLines(current, 'uv python install'), [])
  assertEquals(current.includes('uv tool upgrade --all --managed-python --python 3.15'), true)

  const named = (await uvRun(UV(['3.14.8'], downloads, links), 'sync', ['ruff']))!
  assertEquals(named.includes('python upgrade'), false)
  assertEquals(uvLines(named, 'uv python install'), [])
  assertEquals(named.includes('uv tool upgrade --managed-python --python 3.14 ruff'), true)
})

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
  // never the bun root of the machine running the tests
  const path = [`$env.PATH = ($env.PATH | append ['/usr/bin' '/bin'])`, 'hide-env -i BUN_INSTALL XDG_CACHE_HOME']
  const fineBun = await held({ bun: '' }, ['bun'], [...path, ...link('tsx-like', 'own', '#!/usr/bin/env bun')])
  if (fineBun == null) {
    return
  }
  assertEquals(fineBun.held.bun, fine)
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
  assertEquals((await dirs({ '~/a/dotnet': '', '~/b/dotnet': '', dotnet: '' }))!.map((d) => d.split('/').at(-1)), [
    'a',
    'b',
  ])
})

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
  assertEquals(
    (await held({ dotnet: DOTNET }, ['dotnet'], ['hide-env -i DOTNET_ROOT']))!.held.dotnet,
    fine,
  )
  const offPath = (await held({ dotnet: DOTNET }, ['dotnet'], [
    'hide-env -i DOTNET_ROOT',
    `mkdir ($env.HOME | path join .dotnet tools .store dotnetsay)`,
  ]))!
  assertEquals(offPath.held.dotnet.split, "dotnet's tools dir is not on PATH")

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

// a group's own files, as the server states them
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
