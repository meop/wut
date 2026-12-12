import { assertEquals } from '@std/assert'
import { assertSnapshot } from '@std/testing/snapshot'

import { checkSyntax, req } from '../_test.ts'
import { runSrv } from '../srv.ts'

Deno.test('nu / linux / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/script/find?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / find', async (t) => {
  const body = await (await runSrv(req('/sh/nu/script/find?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})

Deno.test('pwsh / windows / find', async (t) => {
  const body = await (await runSrv(req('/sh/pwsh/script/find?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('pwsh', body)
})
Deno.test('zsh / darwin / find', async (t) => {
  const body = await (await runSrv(req('/sh/zsh/script/find?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('zsh', body)
})

Deno.test('zsh / linux / find', async (t) => {
  const body = await (await runSrv(req('/sh/zsh/script/find?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('zsh', body)
})
Deno.test('zsh / linux / find (install filter)', async (t) => {
  const body = await (await runSrv(req('/sh/zsh/script/find/install?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('zsh', body)
})

// no fixture declares an install action, so these are the no match path
Deno.test('nu / linux / exec (no match, warns)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/script/exec/install?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('no script matched: install'), true)
})
Deno.test('nu / windows / exec (no match, warns)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/script/exec/install?sysOsPlat=windows&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('pwsh / windows / exec', async (t) => {
  const body = await (await runSrv(req('/sh/pwsh/script/exec/install?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('pwsh', body)
})
Deno.test('zsh / darwin / exec (no match, docker not gated for darwin)', async (t) => {
  const body = await (await runSrv(req('/sh/zsh/script/exec/setup/docker?sysOsPlat=darwin'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('zsh', body)
})
Deno.test('zsh / linux / exec (overlay stays in the calling shell)', async (t) => {
  const body = await (await runSrv(req('/sh/zsh/script/exec/setup/docker?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('zsh', body)
})

Deno.test('nu / linux / exec (overlay, already nu)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/script/exec/setup/cargo?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
})
Deno.test('zsh / linux / exec (overlay stays in the calling shell, cargo)', async (t) => {
  const body = await (await runSrv(req('/sh/zsh/script/exec/setup/cargo?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('zsh', body)
})
Deno.test('pwsh / windows / exec (overlay stays in the calling shell)', async (t) => {
  const body = await (await runSrv(req('/sh/pwsh/script/exec/setup/cargo?sysOsPlat=windows'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('pwsh', body)
})

Deno.test('zsh / linux / find (overlay dedup)', async (t) => {
  const body = await (await runSrv(req('/sh/zsh/script/find/setup?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('zsh', body)
})

Deno.test('nu / linux / find (undeclared script excluded)', async () => {
  const body = await (await runSrv(req('/sh/nu/script/find?sysOsPlat=linux'))).text()
  assertEquals(body.includes('orphan'), false)
})
Deno.test('nu / linux / exec (undeclared script not runnable)', async () => {
  const body = await (await runSrv(req('/sh/nu/script/exec/setup/orphan?sysOsPlat=linux&wutNuPinned=1'))).text()
  assertEquals(body.includes('this script is intentionally undeclared'), false)
})

Deno.test('nu / linux / exec (trailing args after -- are written in zsh syntax)', async () => {
  const body = await (await runSrv(
    req('/sh/nu/script/exec/setup/cargo/--/foo/bar?sysOsPlat=linux&wutNuPinned=1'),
  )).text()
  assertEquals(body.includes(`WUT_ARGS=( 'foo' 'bar' )`), true)
  await checkSyntax('nu', body)
})
Deno.test('nu / windows / exec (trailing args after -- are written in pwsh syntax)', async () => {
  const body = await (await runSrv(
    req('/sh/nu/script/exec/setup/cargo/--/foo/bar?sysOsPlat=windows&wutNuPinned=1'),
  )).text()
  assertEquals(body.includes(`$WUT_ARGS = @( 'foo', 'bar' )`), true)
  await checkSyntax('nu', body)
})

Deno.test('nu / linux / exec (action only, one plan, no hop)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/script/exec/setup?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('/sh/zsh/script/exec'), false)
  assertEquals(body.includes('/sh/pwsh/script/exec'), false)
  assertEquals(body.includes('"tool":"cargo"'), true)
  assertEquals(body.includes('"tool":"docker"'), true)
})
Deno.test('zsh / linux / exec (redirects to nu)', async (t) => {
  const body = await (await runSrv(req('/sh/zsh/script/exec/setup?sysOsPlat=linux'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('zsh', body)
  assertEquals(body.includes('/sh/nu/script/exec/setup?sysOsPlat=linux&wutNuPinned=1'), true)
})

Deno.test('nu / linux / find (client side listing)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/script/find?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"tool":"cargo","shell":"zsh","cmds":["cargo"],"noCmds":[]'), true)
  assertEquals(body.includes('def --env scriptRunUnit'), false)
  assertEquals(body.includes('scriptFindRun'), true)
})
Deno.test('nu / linux / exec (action only, carries has_cmd into the plan)', async (t) => {
  const body = await (await runSrv(req('/sh/nu/script/exec/setup?sysOsPlat=linux&wutNuPinned=1'))).text()
  await assertSnapshot(t, body)
  await checkSyntax('nu', body)
  assertEquals(body.includes('"cmds":["cargo"]'), true)
})
Deno.test('nu / linux / exec (named tool is not gated)', async () => {
  const body = await (await runSrv(req('/sh/nu/script/exec/setup/cargo?sysOsPlat=linux&wutNuPinned=1'))).text()
  assertEquals(body.includes('"cmds":[],"noCmds":[]'), true)
  assertEquals(body.includes("opPrintWarn 'cargo is not installed'"), true)
  await checkSyntax('nu', body)
})

Deno.test('nu / linux / find (a desktop script is marked by the desktop reported)', async () => {
  const find = async (query: string) =>
    await (await runSrv(req(`/sh/nu/script/find?sysOsPlat=linux${query}&wutNuPinned=1`))).text()
  const desktop = '"tool":"desktop","shell":"zsh","cmds":[],"noCmds":[],"svcs":[],"noSvcs":[],"paths":[],"desktop":'
  assertEquals((await find('')).includes(`${desktop}"none"`), true)
  assertEquals((await find('&sysOsDe=gnome')).includes(`${desktop}""`), true)
  assertEquals((await find('&sysOsDe=plasma')).includes(`${desktop}"other"`), true)
})
Deno.test('nu / linux / find (no_ssh travels with the plan)', async () => {
  const body = await (await runSrv(req('/sh/nu/script/find?sysOsPlat=linux&wutNuPinned=1'))).text()
  assertEquals(body.includes('"tool":"local","shell":"zsh"'), true)
  assertEquals(body.includes('"paths":[],"desktop":"","noSsh":true'), true)
})
Deno.test('nu / linux / find (has_path travels with the plan)', async () => {
  const body = await (await runSrv(req('/sh/nu/script/find?sysOsPlat=linux&wutNuPinned=1'))).text()
  assertEquals(
    body.includes(
      '"tool":"distro","shell":"zsh","cmds":[],"noCmds":[],"svcs":[],"noSvcs":[],"paths":["/etc/wsl.conf"]',
    ),
    true,
  )
})
Deno.test('nu / linux / exec (named desktop script is not gated)', async () => {
  const body = await (await runSrv(req('/sh/nu/script/exec/setup/desktop?sysOsPlat=linux&wutNuPinned=1'))).text()
  assertEquals(body.includes('"desktop":"","noSsh":false'), true)
  assertEquals(body.includes("opPrintWarn 'script is for gnome desktop environment'"), true)
  await checkSyntax('nu', body)
})
