import { assertEquals } from '@std/assert'
import { assertSnapshot } from '@std/testing/snapshot'

import { checkSyntax, req } from '../_test.ts'
import { runSrv } from '../srv.ts'

Deno.test('nu / alpine / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=linux&sysOs=alpine'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / alpine / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=linux&sysOs=alpine'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / alpine / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=linux&sysOs=alpine'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / alpine / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=linux&sysOs=alpine'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / alpine / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=linux&sysOs=alpine'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / alpine / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&sysOs=alpine'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / alpine / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&sysOs=alpine'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / arch / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / arch / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / arch / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / arch / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / arch / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / arch / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / arch / add (shell group) — wide', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/shell?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / arch / rem (shell group) — pinpoint', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/shell?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / arch / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / rocky / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=linux&sysOs=rocky'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / rocky / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=linux&sysOs=rocky'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / rocky / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=linux&sysOs=rocky'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / rocky / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=linux&sysOs=rocky'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / rocky / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=linux&sysOs=rocky'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / rocky / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&sysOs=rocky'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / rocky / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&sysOs=rocky'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / ubuntu / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=linux&sysOs=ubuntu'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / ubuntu / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=linux&sysOs=ubuntu'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / ubuntu / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=linux&sysOs=ubuntu'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / ubuntu / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=linux&sysOs=ubuntu'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / ubuntu / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=linux&sysOs=ubuntu'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / ubuntu / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&sysOs=ubuntu'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / ubuntu / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&sysOs=ubuntu'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / void / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=linux&sysOs=void'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / void / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=linux&sysOs=void'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / void / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=linux&sysOs=void'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / void / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=linux&sysOs=void'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / void / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=linux&sysOs=void'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / void / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&sysOs=void'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / void / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&sysOs=void'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / gentoo / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=linux&sysOs=gentoo'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / gentoo / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=linux&sysOs=gentoo'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / gentoo / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=linux&sysOs=gentoo'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / gentoo / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=linux&sysOs=gentoo'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / gentoo / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=linux&sysOs=gentoo'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / gentoo / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&sysOs=gentoo'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / gentoo / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&sysOs=gentoo'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / nixos / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=linux&sysOs=nixos'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / nixos / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=linux&sysOs=nixos'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / nixos / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=linux&sysOs=nixos'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / nixos / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=linux&sysOs=nixos'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / nixos / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=linux&sysOs=nixos'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / nixos / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&sysOs=nixos'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / nixos / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&sysOs=nixos'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / suse / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=linux&sysOs=suse'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / suse / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=linux&sysOs=suse'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / suse / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=linux&sysOs=suse'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / suse / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=linux&sysOs=suse'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / suse / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=linux&sysOs=suse'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / suse / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&sysOs=suse'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / suse / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&sysOs=suse'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / darwin / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / windows / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find/firefox?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/list?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / out', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/out?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/rem/firefox?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / windows / find (no names)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / darwin / find (no names)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/find?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / darwin / add (claude)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/claude?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / windows / add (claude)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/claude?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / darwin / add (rust)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/rust?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / arch / add (nushell)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/nushell?sysOsPlat=linux&sysOs=arch'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / ubuntu / add (nushell)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/nushell?sysOsPlat=linux&sysOs=ubuntu&sysOsLike=debian'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / darwin / add (ai/code)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/ai%2Fcode?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / no-sys / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/firefox'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('nu / arch / find (no manager, pinned)', async (t) => {
  const body = await (await runSrv(
    req('/sh/nu/pack/find?sysOsPlat=linux&sysOs=arch&wutNuPinned=1'),
  )).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"shell/nu":['), true)
  assertEquals(body.includes('packPacman'), true)
})

const PIN_ARCH = 'sysOsPlat=linux&sysOs=arch&wutNuPinned=1'

// NuSh.build() wraps every script in a ctrl-c handler, which comes after its last statement
function lastStatement(body: string): string {
  return body.slice(0, body.indexOf('\n} catch { |e|')).trimEnd().replace(
    /\nwutLockScope r#'[^']*'# \{\n {2}(.*)\n\}$/,
    '\n$1',
  )
}

// an op that narrows the list states it again lower down; the last one stands
function managersOffered(body: string): Array<string> {
  const stated = [...body.matchAll(/\$env\.PACK_MANAGERS = \[(.*)\]/g)]
  const last = stated.length ? stated[stated.length - 1][1] : ''
  return [...last.matchAll(/r#'([^']+)'#/g)].map((m) => m[1])
}

Deno.test('nu / arch / add (pinned, nu group)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/add/nu?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_ADD_NAMES = [ r#'nushell'# ]"), true)
  assertEquals(body.includes('packPacman'), true)
  assertEquals(body.includes("$env.PACK_ADD_NAMES = [ r#'nu'# ]"), true)
})
Deno.test('nu / arch / rem (pinned, nu group)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/rem/nu?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_REMOVE_NAMES = [ r#'nushell'# ]"), true)
})
Deno.test('nu / arch / add (pinned, shell matches both groups)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/add/shell?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"group":"shell/nu"'), true)
  assertEquals(body.includes('"group":"shell/zsh"'), true)
})
Deno.test('nu / arch / rem (pinned, shell matches both groups, as add does)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/rem/shell?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"group":"shell/nu"'), true)
  assertEquals(body.includes('"group":"shell/zsh"'), true)
})
Deno.test('nu / ubuntu / add (pinned, rustup)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/rustup?sysOsPlat=linux&sysOs=ubuntu&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_MANAGER = r#'apt'#"), true)
  assertEquals(body.includes("$env.PACK_MANAGER = r#'brew'#"), false)
})
// a group's own add script is spawned as its own process, so it needs its shell's op preamble loaded into it
Deno.test("nu / linux / add (pinned, a group's own add script carries its own op preamble)", async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/scriptfile?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('function opPrintWarn'), true)
  assertEquals(body.includes('function opPrintMaybeRunCmd'), true)
  assertEquals(body.includes("opPrintWarn 'fixture script for buildFileRunLines regression coverage'"), true)
  const [unit] = planUnits(body)
  assertEquals(unit.paths.map((p: { manager: string; names: Array<string> }) => [p.manager, p.names]), [
    ['script', ['scriptfile/add']],
  ])
})
Deno.test("nu / linux / add (pinned, a group's own add script runs under noop and prints its own steps)", async () => {
  const body = await (await runSrv(req('/sh/nu/pack/add/scriptfile?sysOsPlat=linux&wutNuPinned=1'))).text()
  const arm = planArm(body, 'test/scriptfile|script')
  assertEquals(arm.includes('fixture script for buildFileRunLines regression coverage'), true)
  assertEquals(arm.includes("if 'NOOP' not-in $env"), false)
})
Deno.test('nu / darwin / add (pinned, an own add script gated off the platform is no path)', async () => {
  const body = await (await runSrv(req('/sh/nu/pack/add/scriptfile?sysOsPlat=darwin&wutNuPinned=1'))).text()
  assertEquals(planUnits(body), [])
})
function planArm(body: string, id: string) {
  const start = body.indexOf(`r#'${id}'# => {`)
  return start < 0 ? '' : body.slice(start).split('\n    }')[0]
}
function planUnits(body: string) {
  const line = body.split('\n').find((l) => l.startsWith("$env.PACK_PLAN = r#'"))
  return line ? JSON.parse(line.slice("$env.PACK_PLAN = r#'".length, -"'#".length)) : []
}
Deno.test('nu / add (pinned, drop-ins merge level by level into their group)', async () => {
  const names = async (query: string) => {
    const body = await (await runSrv(req(`/sh/nu/pack/add/dropin?${query}&wutNuPinned=1`))).text()
    return Object.fromEntries(
      planUnits(body)[0].paths.map((p: { manager: string; names: Array<string> }) => [p.manager, p.names]),
    )
  }
  assertEquals(await names('sysOsPlat=linux&sysOs=ubuntu&sysCpuArch=x86_64'), {
    pacman: ['dropin'],
    apt: ['dropin-base', 'dropin-linux', 'dropin-ubuntu', 'dropin-amd64'],
  })
  assertEquals((await names('sysOsPlat=linux&sysOs=debian'))['apt'], ['dropin-base', 'dropin-linux', 'dropin-debian'])
  assertEquals(await names('sysOsPlat=darwin'), {
    brew: ['dropin'],
    pacman: ['dropin'],
    apt: ['dropin-base'],
  })

  const find = await (await runSrv(req('/sh/nu/pack/find/dropin?sysOsPlat=linux&sysOs=ubuntu&wutNuPinned=1'))).text()
  const found = find.split('\n').find((l) => l.startsWith("$env.PACK_FIND = r#'"))!
  assertEquals(Object.keys(JSON.parse(found.slice("$env.PACK_FIND = r#'".length, -"'#".length)).groups), [
    'test/dropin',
  ])
  const typed = await (await runSrv(req('/sh/nu/pack/add/dropin.linux?sysOsPlat=linux&wutNuPinned=1'))).text()
  assertEquals(planUnits(typed), [])
})
Deno.test('nu / linux / add (pinned, setup precedes install, then sync runs)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/test/docker?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  const [unit] = planUnits(body)
  assertEquals(unit.pre, [{ id: 'docker/setup', cmds: [], noCmds: [], svcs: [], noSvcs: [], paths: [], noSsh: false }])
  assertEquals(unit.post, [{
    id: 'docker/sync',
    cmds: ['docker'],
    noCmds: [],
    svcs: [],
    noSvcs: [],
    paths: [],
    noSsh: false,
  }])
  assertEquals(planArm(body, 'docker/setup').includes('\n      zsh '), true)
  assertEquals(planArm(body, 'docker/sync').includes('\n      zsh '), true)
})
Deno.test('nu / darwin / add (pinned, a script gated off the platform is dropped)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/test/docker?sysOsPlat=darwin&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  const [unit] = planUnits(body)
  assertEquals(unit.pre, undefined)
  assertEquals(unit.post, undefined)
  assertEquals(planArm(body, 'docker/setup'), '')
})
Deno.test('nu / linux / add runs sync when a tool has no setup', async () => {
  const body = await (await runSrv(req('/sh/nu/pack/add/standalone?sysOsPlat=linux&wutNuPinned=1'))).text()
  const [unit] = planUnits(body)
  assertEquals(unit.post.map((s: { id: string }) => s.id), ['standalone/sync'])
  assertEquals(planArm(body, 'standalone/setup'), '')
  assertEquals(planArm(body, 'standalone/sync').length > 0, true)
})
Deno.test('nu / windows / add (pinned, a script is owned by the shell script exec would pick)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/add/test/docker?sysOsPlat=windows&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(planArm(body, 'docker/sync').includes('\n      pwsh '), true)
})
Deno.test('nu / linux / remove (pinned, a group runs its own teardown before its removal)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/remove/test/docker?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  const [unit] = planUnits(body)
  assertEquals(unit.pre, [{
    id: 'docker/teardown',
    cmds: ['docker'],
    noCmds: [],
    svcs: [],
    noSvcs: [],
    paths: [],
    noSsh: false,
  }])
  assertEquals(unit.post, undefined)
  assertEquals(planArm(body, 'docker/setup'), '')
  assertEquals(planArm(body, 'docker/teardown').includes('systemctl disable --now docker'), true)
})
Deno.test('nu / linux / add (pinned, an alias reaches no script)', async () => {
  const body = await (await runSrv(req('/sh/nu/pack/add/cargo?sysOsPlat=linux&sysOs=ubuntu&wutNuPinned=1'))).text()
  const [unit] = planUnits(body)
  assertEquals(unit.group, 'lang/rustup')
  assertEquals(unit.post, undefined)
  assertEquals(planArm(body, 'cargo/setup'), '')
})
Deno.test("nu / linux / sync (pinned, the groups' own sync scripts the client gates)", async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  const line = body.split('\n').find((l) => l.startsWith("$env.PACK_SCRIPTS = r#'"))!
  const scripts = JSON.parse(line.slice("$env.PACK_SCRIPTS = r#'".length, -"'#".length))
  assertEquals(scripts, [
    {
      group: 'test/docker',
      provides: [],
      id: 'docker/sync',
      cmds: ['docker'],
      noCmds: [],
      svcs: [],
      noSvcs: [],
      paths: [],
      noSsh: false,
    },
    {
      group: 'test/standalone',
      provides: [],
      id: 'standalone/sync',
      cmds: [],
      noCmds: [],
      svcs: [],
      noSvcs: [],
      paths: ['~/.standalone/bin/standalone', '~/.standalone/bin/standalone.exe'],
      noSsh: false,
    },
  ])
  // the preamble's own blocks end the way an arm does
  assertEquals(body.includes("r#'standalone/sync'# => {"), true)
  assertEquals(body.includes('opPrintMaybeRunCmd $bin self update'), true)
})
Deno.test("nu / linux / sync (pinned, a named group's own sync script follows its managers)", async (t) => {
  const body = await (await runSrv(req('/sh/nu/pack/sync/standalone?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  const [unit] = planUnits(body)
  assertEquals(unit.paths.map((p: { manager: string }) => p.manager), ['pacman', 'script'])
  assertEquals(body.includes("r#'test/standalone|script'# => {"), true)
  assertEquals(body.includes('opPrintMaybeRunCmd $bin self update'), true)
})
// the fixtures have no tidy scripts
Deno.test('nu / linux / tidy (pinned, only tidy scripts)', async () => {
  const body = await (await runSrv(req('/sh/nu/pack/tidy?sysOsPlat=linux&wutNuPinned=1'))).text()
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_SCRIPTS = r#'[]'#"), true)
})
Deno.test('nu / arch / sync (pinned)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/sync?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  for (const fn of ['packGitbin', 'packCargo', 'packUv', 'packPnpm', 'packBun', 'packDeno', 'packPacman']) {
    assertEquals(body.includes(fn), true)
  }
})
Deno.test('nu / arch / sync (pinned, nu group)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/sync/nu?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_SYNC_NAMES = [ r#'nushell'# ]"), true)
  assertEquals(lastStatement(body).endsWith('packPlanRun'), true)
})
Deno.test('nu / arch / sync (pinned, loose name)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/sync/nosuchpackage?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_SYNC_NAMES = [ r#'nosuchpackage'# ]"), true)
  assertEquals(body.includes("$env.PACK_PLAN = r#'[]'#"), true)
})
Deno.test('nu / arch / tidy (pinned)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/tidy?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_OP = r#'tidy'#"), true)
  assertEquals(body.includes('packPacman'), true)
  assertEquals(managersOffered(body).includes('winget'), false)
})
Deno.test('nu / arch / outdated (pinned, only managers that can answer)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/outdated?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  const offered = managersOffered(body)
  for (const m of ['bun', 'deno', 'uv']) {
    assertEquals(offered.includes(m), false, m)
  }
  assertEquals(offered.includes('cargo'), true)
  assertEquals(body.includes('$env.PACK_OUTDATED_NAMES = [  ]'), true)
})
Deno.test('nu / arch / outdated (pinned, a term resolves before the gate)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/outdated/nu?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_OUTDATED_NAMES = [ r#'nu'# ]"), true)
  assertEquals(lastStatement(body).endsWith("packTermPlanRun r#'PACK_OUTDATED_NAMES'#"), true)
})
Deno.test('nu / arch / info (pinned, each manager its own name)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/info/nu?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"pacman":["nushell"]'), true)
  assertEquals(body.includes('"gitbin":["nu"]'), true)
  assertEquals(body.includes('$env.PACK_INFO_NAMES = [  ]'), true)
  const offered = managersOffered(body)
  assertEquals(offered.includes('pacman'), true)
  assertEquals(offered.includes('uv'), false)
})
Deno.test('nu / arch / info (pinned, an unclaimed name)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/info/nosuchpackage?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_INFO_MAP = r#'{}'#"), true)
  assertEquals(body.includes("$env.PACK_INFO_NAMES = [ r#'nosuchpackage'# ]"), true)
  assertEquals(managersOffered(body).includes('uv'), true)
})
Deno.test('nu / arch / find (pinned, a claimed name skips the manager check)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/find/nu?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"shell/nu":['), true)
  assertEquals(body.includes('"remaining":[]'), true)
  assertEquals(body.includes('packPacman'), true)
})

Deno.test('nu / arch / find (pinned, by alias)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/find/nushell?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"shell/nu":['), true)
  assertEquals(body.includes('"remaining":[]'), true)
})
Deno.test('nu / arch / add (pinned, by alias installs declared names)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/add/nushell?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_ADD_NAMES = [ r#'nu'# ]"), true)
  assertEquals(body.includes("$env.PACK_ADD_NAMES = [ r#'nushell'# ]"), true)
  assertEquals(body.includes("$env.PACK_MANAGER = r#'gitbin'#"), true)
})
Deno.test('nu / arch / rem (pinned, by alias)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/rem/nushell?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"group":"shell/nu"'), true)
  assertEquals(body.includes('"group":"shell/zsh"'), false)
})

const planOf = async (path: string) => {
  const body = await (await runSrv(req(`/sh/nu/pack/${path}?${PIN_ARCH}`))).text()
  return body.split('\n').filter((l) => l.startsWith('$env.PACK_')).join('\n')
}
Deno.test('nu / arch / add, rem, sync (pinned, part of a name or an alias is not a name)', async () => {
  for (const op of ['add', 'rem', 'sync']) {
    for (const typed of ['nush', 'n', 'she', 'shell/n']) {
      const plan = await planOf(`${op}/${encodeURIComponent(typed)}`)
      assertEquals(plan.includes('"group":'), false, `${op} ${typed}`)
      assertEquals(plan.includes(`r#'${typed}'#`), true, `${op} ${typed}`)
    }
  }
})
Deno.test('nu / arch / add, rem (pinned, a package inside a group is not a name for the group)', async () => {
  for (const op of ['add', 'rem']) {
    const plan = await planOf(`${op}/zsh-completions`)
    assertEquals(plan.includes('"group":'), false, op)
    assertEquals(plan.includes("r#'zsh-completions'#"), true, op)
  }
})
Deno.test('nu / arch / add (pinned, a group by its own name, a run of its path, or a folder above it)', async () => {
  for (const typed of ['nu', 'shell/nu', 'NU']) {
    const plan = await planOf(`add/${encodeURIComponent(typed)}`)
    assertEquals(plan.includes('"group":"shell/nu"'), true, typed)
    assertEquals(plan.includes('"group":"shell/zsh"'), false, typed)
  }
})

const foundBy = async (typed: string) => {
  const body = await (await runSrv(req(`/sh/nu/pack/find/${typed}?${PIN_ARCH}`))).text()
  const line = body.split('\n').find((l) => l.startsWith("$env.PACK_FIND = r#'"))
  return line ? JSON.parse(line.slice("$env.PACK_FIND = r#'".length, -"'#".length)) : { groups: {}, remaining: [] }
}
Deno.test('nu / arch / find (pinned, the start of a word of a name or an alias)', async () => {
  for (const typed of ['nu', 'n', 'nush', 'she', 'shell/n']) {
    assertEquals(Object.keys((await foundBy(encodeURIComponent(typed))).groups).includes('shell/nu'), true, typed)
  }
})
Deno.test('nu / arch / find (pinned, a package behind its vendor, scope or tap)', async () => {
  for (const typed of ['gopls', 'gop', 'pkg', 'vscode', 'scope', 'tools']) {
    assertEquals(Object.keys((await foundBy(typed)).groups), ['test/slashed'], typed)
  }
  assertEquals(Object.keys((await foundBy('completions')).groups), ['shell/zsh'])
})
Deno.test('nu / arch / find (pinned, a word of the description)', async () => {
  const found = await foundBy('structured')
  assertEquals(Object.keys(found.groups), ['shell/nu'])
  assertEquals(found.remaining, [])
})
Deno.test('nu / arch / find (pinned, the middle or the end of a word is not found)', async () => {
  for (const typed of ['hell', 'ools', 'ush', 'ctured']) {
    const found = await foundBy(typed)
    assertEquals(found.groups, {}, typed)
    assertEquals(found.remaining, [typed], typed)
  }
})
Deno.test('nu / arch / find (pinned, each name is its own search)', async () => {
  const found = await foundBy('nu/zsh/nosuchpackage')
  assertEquals(Object.keys(found.groups).filter((g) => g.startsWith('shell/')), ['shell/nu', 'shell/zsh'])
  assertEquals(found.remaining, ['nosuchpackage'])
})

Deno.test('nu / arch / find (pinned, unknown name)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/find/nosuchpackage?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"groups":{}'), true)
  assertEquals(body.includes('"remaining":["nosuchpackage"]'), true)
  assertEquals(body.includes('packPacman'), true)
})

Deno.test('nu / arch / find (pinned, candidates travel to the client)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/find?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(
    body.includes('"shell/nu":[{"manager":"gitbin","pkg":"nu"},{"manager":"cargo","pkg":"nu"}'),
    true,
  )
})

Deno.test('nu / arch / find (pinned, an own add script is a candidate)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/find/rustup?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"lang/rustup":[{"manager":"script","pkg":"rustup/add"}'), true)
  assertEquals(body.includes('"remaining":[]'), true)
})

Deno.test('nu / darwin / add (pinned, manager entry gate keeps it off this platform)', async (t) => {
  const body = await (await runSrv(
    req('/sh/nu/pack/add/rustup?sysOsPlat=darwin&sysOs=darwin&wutNuPinned=1'),
  )).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.PACK_ADD_NAMES = [ r#'rustup'# ]"), true)
})

Deno.test('nu / arch / add (pinned, emits a plan and a dispatcher)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/add/nu?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('def --env packRunUnit [id: string] {'), true)
  assertEquals(body.includes('"group":"shell/nu"'), true)
  assertEquals(body.includes('"name":"nu"'), true)
  assertEquals(body.includes('packPlanRun'), true)
  assertEquals(body.includes("input r#'use gitbin"), false)
})
Deno.test('nu / arch / add (pinned, units carry their cli name)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/add/shell?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"group":"shell/nu","name":"shell"'), true)
  assertEquals(body.includes('"group":"shell/zsh","name":"shell"'), true)
})
// stated even when empty, since the env dump pre-sets the key
Deno.test('nu / arch / add (pinned, claimed names are not left loose)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/pack/add/nu?${PIN_ARCH}`))).text()
  await assertSnapshot(t, body)
  assertEquals(body.includes('$env.PACK_ADD_NAMES = [  ]'), true)
})

Deno.test('nu / arch / add (pinned, a group named for a manager provides it)', async () => {
  const plan = await planOf('add/rustup')
  assertEquals(plan.includes('"group":"lang/rustup"'), true)
  assertEquals(plan.includes('"provides":["cargo"]'), true)
  assertEquals((await planOf('add/nu')).includes('"provides"'), false)
})

Deno.test('nu / arch / renew and pull offer only the managers that can', async () => {
  const managers = async (path: string) => {
    const body = await (await runSrv(req(`/sh/nu/pack/${path}?${PIN_ARCH}`))).text()
    await checkSyntax('nu', body)
    const line = body.split('\n').find((l) => l.startsWith('$env.PACK_MANAGERS = '))!
    return line
  }
  const renew = await managers('renew/zsh')
  assertEquals(renew.includes("r#'pacman'#"), true)
  assertEquals(renew.includes("r#'deno'#"), false)
  const pull = await managers('pull')
  assertEquals(pull.includes("r#'apt'#"), true)
  assertEquals(pull.includes("r#'cargo'#"), false)
})

Deno.test('nu / arch / a group carries its own files', async () => {
  const unit = async (op: string) => planUnits(await (await runSrv(req(`/sh/nu/pack/${op}/zsh?${PIN_ARCH}`))).text())[0]
  const add = await unit('add')
  assertEquals(add.files.key, 'zsh')
  assertEquals(add.files.pairs.includes('zsh|zsh/zshrc|{HOME}/.zshrc'), true)
  assertEquals((await unit('remove')).files.key, 'zsh')
  assertEquals((await unit('renew')).files, undefined)
  const sync = await (await runSrv(req(`/sh/nu/pack/sync?${PIN_ARCH}`))).text()
  await checkSyntax('nu', sync)
  const line = sync.split('\n').find((l) => l.startsWith('$env.PACK_FILES = '))!
  const files = JSON.parse(line.match(/^\$env\.PACK_FILES = r(#+)'(.*)'\1$/)![2])
  assertEquals(files.map((f: { key: string }) => f.key).toSorted(), ['git', 'nu', 'pwsh', 'ssh', 'zsh'])
  assertEquals(files.find((f: { key: string }) => f.key === 'ssh').group, 'ssh')
})

Deno.test('nu / windows / bare sync reaches a terminal with no package definition', async () => {
  const body = await (await runSrv(req('/sh/nu/pack/sync?sysOsPlat=windows&wutNuPinned=1'))).text()
  await checkSyntax('nu', body)
  const line = body.split('\n').find((l) => l.startsWith("$env.PACK_SCRIPTS = r#'"))!
  const scripts = JSON.parse(line.slice("$env.PACK_SCRIPTS = r#'".length, -"'#".length))
  const wt = scripts.find((s: { id: string }) => s.id === 'wt/sync')
  assertEquals(wt.group, 'wt')
  assertEquals(wt.cmds, ['wt'])
  assertEquals(wt.provides, [])
  assertEquals(body.includes('terminal settings aligned'), true)
})
