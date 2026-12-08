import { assertEquals } from '@std/assert'
import { assertSnapshot } from '@std/testing/snapshot'

import { checkSyntax, req } from '../_test.ts'
import { runSrv } from '../srv.ts'

// nu × linux (docker, lxc, podman, qemu)
Deno.test('nu / linux / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/add?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/find?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/list?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/rem?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/sync?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/tidy?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

// nu × darwin (no managers on this plat)
Deno.test('nu / darwin / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/add?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/find?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/list?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/rem?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/sync?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / darwin / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/tidy?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

// nu × windows (no managers on this plat)
Deno.test('nu / windows / add', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/add?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/find?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / list', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/list?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / rem', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/rem?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / sync', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/sync?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / tidy', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/tidy?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

// nu × linux × host (with sysHost — exercises real instance config loading)
Deno.test('nu / linux / add (host)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/add?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / find (host)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/find?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / list (host)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/list?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / list (host podman)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/list/podman?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / rem (host)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/rem?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / rem (host podman) — pinpoint', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/rem/podman?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
// qemu has two instances (test, test2): naming the manager is naming both, for add and rem alike
Deno.test('nu / linux / add (host qemu)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/add/qemu?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / rem (host qemu)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/rem/qemu?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / sync (host)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/sync?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

// nu × linux × host × find with filter (the start of a word, so test finds test2 as well)
Deno.test('nu / linux / find (host test)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/find/test?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / linux / find (host test2)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/find/test2?sysOsPlat=linux&sysHost=host'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

// everything above stops at the redirect; these follow it to the body the client actually runs

const PIN = 'sysOsPlat=linux&sysHost=host&wutNuPinned=1'

Deno.test('nu / linux / find (pinned)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/find?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  // data, not printed lines: podman keeps its pod level, the others have none, and the client decides which
  // managers are actually here before any of it is shown
  assertEquals(
    body.includes('{"docker":["=svc"],"lxc":["=dev"],"podman":["web=app,avahi,hub"],"qemu":["=test,test2"]}'),
    true,
  )
  assertEquals(/^virtFindRun$/m.test(body), true)
})
Deno.test('nu / linux / find (pinned, filtered)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/find/qemu?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('{"qemu":["=test,test2"]}'), true)
  // virt.nu itself names every manager, so the filter shows in the payload, not the body
  assertEquals(body.includes('"lxc"'), false)
})
// add is WIDE: every qemu instance
Deno.test('nu / linux / add (pinned, qemu)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/qemu?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"qemu":["test","test2"]'), true)
  assertEquals(/^\s*virtPlanRun$/m.test(body), true)
})
Deno.test('nu / linux / add (pinned, lxc)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/dev?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('{"build":["dev"],"setup":["dev"]}'), true)
  assertEquals(body.includes("r#'build/dev'# => {"), true)
  assertEquals(body.includes("r#'setup/dev'# => {"), true)
  assertEquals(body.includes('def lxcSetupHolds [script: string] {'), true)
})
Deno.test('nu / linux / add (pinned, qemu): no lxc hooks', async () => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/qemu?${PIN}`))).text()
  assertEquals(body.includes('{"build":[],"setup":[]}'), true)
  assertEquals(body.includes("r#'build/dev'# => {"), false)
})
// rem fans out like add, and like `pack` and `file` do; only run pinpoints, since it runs one in the foreground
Deno.test('nu / linux / rem (pinned, qemu)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/rem/qemu?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"qemu":["test","test2"]'), true)
})
Deno.test('nu / linux / on (pinned, qemu)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/on/qemu?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.VIRT_OP = r#'on'#"), true)
  assertEquals(body.includes('"qemu":["test","test2"]'), true)
})
Deno.test('nu / linux / off (pinned, qemu)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/off/qemu?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.VIRT_OP = r#'off'#"), true)
})
Deno.test('nu / linux / add (pinned, off)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/--off/qemu?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes("$env.VIRT_OFF = r#'1'#"), true)
})
// snap, unsnap, roll and unroll act on what was added, through one handler for every manager rather than each
// manager's own arm, and hand their switches and options on as env vars
Deno.test('nu / linux / snap, unsnap, roll, unroll (pinned)', async () => {
  for (const op of ['snap', 'unsnap', 'roll', 'unroll']) {
    const body = await (await runSrv(req(`/sh/nu/virt/${op}/qemu?${PIN}`))).text()
    await checkSyntax('nu', body)
    assertEquals(body.includes(`$env.VIRT_OP = r#'${op}'#`), true, op)
    assertEquals(body.includes('"qemu":["test","test2"]'), true, op)
    assertEquals(/^\s*virtSnapRun \$manager$/m.test(body), true, op)
  }
})
Deno.test('nu / linux / snap (pinned, full, a tier)', async () => {
  const body = await (await runSrv(req(`/sh/nu/virt/snap/--full/--tier/weekly/qemu?${PIN}`))).text()
  assertEquals(body.includes("$env.VIRT_SNAP_FULL = r#'1'#"), true)
  assertEquals(body.includes("$env.VIRT_SNAP_TIER = r#'weekly'#"), true)
})
Deno.test('nu / linux / snap (pinned, manual and live unless told)', async () => {
  const body = await (await runSrv(req(`/sh/nu/virt/snap/qemu?${PIN}`))).text()
  assertEquals(body.includes('$env.VIRT_SNAP_FULL = '), false)
  assertEquals(body.includes("$env.VIRT_SNAP_TIER = r#'manual'#"), true)
})
Deno.test('nu / linux / roll and unsnap (pinned, --to)', async () => {
  for (const op of ['roll', 'unsnap']) {
    const body = await (await runSrv(req(`/sh/nu/virt/${op}/--to/20261017T0300/qemu?${PIN}`))).text()
    assertEquals(body.includes("$env.VIRT_SNAP_TO = r#'20261017T0300'#"), true, op)
  }
})
Deno.test('nu / linux / add (pinned, docker)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/docker?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"docker":["svc"]'), true)
})
// a variant folder is a way to configure an instance, not a second instance
Deno.test('nu / linux / run (pinned, qemu variant)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/run/vga?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"qemu":["test/vga"]'), true)
})
// add reaches a variant only when a filter names it
Deno.test('nu / linux / add (pinned, qemu variant named)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/test/vga?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"qemu":["test/vga"]'), true)
})
// a variant name alone must not select its instance — variant names repeat across instances
Deno.test('nu / linux / add (pinned, variant alone reaches no instance)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/vga?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('no instance matched: vga'), true)
})
// and never fans out over them otherwise, nor over an instance whose name it only starts
Deno.test('nu / linux / add (pinned, instance does not fan out over variants)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/test?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"qemu":["test"]'), true)
})
// the acting ops take a name whole, in any order, and find takes the start of one
Deno.test('nu / linux / add, rem, sync (pinned, part of a name is not a name)', async () => {
  for (const op of ['add', 'rem', 'sync']) {
    const body = await (await runSrv(req(`/sh/nu/virt/${op}/tes?${PIN}`))).text()
    assertEquals(body.includes('$env.VIRT_PLAN = '), false, op)
    assertEquals(body.includes('no instance matched: tes'), true, op)
  }
})
Deno.test('nu / linux / add (pinned, terms in any order)', async () => {
  for (const typed of ['qemu/test2', 'test2/qemu']) {
    const body = await (await runSrv(req(`/sh/nu/virt/add/${typed}?${PIN}`))).text()
    assertEquals(body.includes('"qemu":["test2"]'), true, typed)
  }
})
Deno.test('nu / linux / find (pinned, the start of a word and never its middle)', async () => {
  const found = async (typed: string) => (await (await runSrv(req(`/sh/nu/virt/find/${typed}?${PIN}`))).text())
  assertEquals((await found('te')).includes('{"qemu":["=test,test2"]}'), true)
  assertEquals((await found('vg')).includes('{"qemu":["=test"]}'), true)
  assertEquals((await found('est')).includes('$env.VIRT_FIND = '), false)
})
// rem and sync act on the installed unit, which only carries the base name
Deno.test('nu / linux / rem (pinned, qemu variant is out of reach)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/rem/test/vga?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('no instance matched: test vga'), true)
})
// only qemu has a run arm, so a plan must not name another manager
Deno.test('nu / linux / run (pinned, podman is not runnable)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/run/app?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('no instance matched: app'), true)
  assertEquals(body.includes('def virtPodman'), false)
  assertEquals(body.includes('def virtQemu'), true)
})
Deno.test('nu / linux / list (pinned)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/list?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  for (const fn of ['virtDocker', 'virtLxc', 'virtPodman', 'virtQemu']) {
    assertEquals(body.includes(fn), true)
  }
})
// podman is the one manager with a networks config to hand over
Deno.test('nu / linux / add (pinned, podman carries networks)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/podman?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('VIRT_PODMAN_NETWORKS'), true)
})
// a pod is written whole, so one container named takes the pod's every file, its required shared ones first, and a
// container both shared and the pod's own is planned once
Deno.test('nu / linux / sync (pinned, one container takes its whole pod)', async () => {
  for (const parts of ['hub', 'web/hub', 'avahi', 'web']) {
    const body = await (await runSrv(req(`/sh/nu/virt/sync/${parts}?${PIN}`))).text()
    assertEquals(body.includes('{"podman":["web/avahi","web/hub","web/app"]}'), true, parts)
    assertEquals(
      body.includes(
        '{"web":["virt/podman.d/avahi","virt/podman.d/hub","virt/host/podman/web/app","virt/host/podman/web/hub"]}',
      ),
      true,
      parts,
    )
  }
})
// a filter that matched nothing is a no op, and says so rather than running silently
Deno.test('nu / linux / add (pinned, no match)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/nosuchthing?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('no instance matched: nosuchthing'), true)
  // the driver is always defined; nothing calls it
  assertEquals(/^\s*virtPlanRun$/m.test(body), false)
})
// darwin supports no virt manager at all
Deno.test('nu / darwin / find (pinned, no managers)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/virt/find?sysOsPlat=darwin&sysHost=host&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  // virt.nu reads VIRT_FIND, so the absence to check is the assignment, not the name
  assertEquals(body.includes('$env.VIRT_FIND = '), false)
  assertEquals(/^virtFindRun$/m.test(body), false)
})

// virt plans like pack: which manager takes which instances, decided once
Deno.test('nu / linux / add (pinned, emits a plan for the client to run)', async (t) => {
  const body = await (await runSrv(req(`/sh/nu/virt/add/podman?${PIN}`))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('$env.VIRT_PLAN'), true)
  assertEquals(/^\s*virtPlanRun$/m.test(body), true)
  // no per manager prompting left in the emission
  assertEquals(body.includes("input r#'use podman"), false)
})
