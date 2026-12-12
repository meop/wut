import { assertEquals } from '@std/assert'

import { req } from '../_test.ts'
import { runSrv } from '../srv.ts'

// a prompt must sit inside a def, since only a plan runner reaches one after filtering
// `file` routes every op through one def whose sync and find arms both prompt, so `file list` not asking is not checkable
// a script's own 'setup cargo - ...' question is allowed inline, so the inline check looks for the 'use <cmd>' gate

const PROMPT = /\[y,\[n\]\]|enter number\\?\(s\\?\)/
const GATE = /use \w+ \[y,\[n\]\]|enter number\\?\(s\\?\)/

function defBodies(body: string): Map<string, string> {
  const out = new Map<string, string>()
  let name: string | null = null
  let buf: Array<string> = []
  for (const line of body.split('\n')) {
    if (name === null) {
      const m = /^def\s+(?:--env\s+)?([A-Za-z][\w-]*)/.exec(line)
      if (m) {
        name = m[1]
        buf = []
      }
    } else if (line === '}') {
      out.set(name, buf.join('\n'))
      name = null
    } else {
      buf.push(line)
    }
  }
  return out
}

function topLevel(body: string): string {
  const keep: Array<string> = []
  let inDef = false
  for (const line of body.split('\n')) {
    if (!inDef && /^def\s/.test(line)) {
      inDef = true
    }
    if (!inDef) {
      keep.push(line)
    }
    if (inDef && line === '}') {
      inDef = false
    }
  }
  return keep.join('\n')
}

const calls = (text: string, name: string) => new RegExp(`(?:^|[\\n{;|(])\\s*${name}\\b`).test(text)

// a plan runner asks through wutSelectRead
function promptingDefs(body: string): Set<string> {
  const defs = defBodies(body)
  const prompting = new Set([...defs].filter(([, b]) => PROMPT.test(b)).map(([n]) => n))
  for (let changed = true; changed;) {
    changed = false
    for (const [n, b] of defs) {
      if (!prompting.has(n) && [...prompting].some((p) => calls(b, p))) {
        prompting.add(n)
        changed = true
      }
    }
  }
  return prompting
}

function asks(body: string): boolean {
  return [...promptingDefs(body)].some((n) => calls(topLevel(body), n))
}

const ASKING = [
  'pack/add/nu',
  'pack/remove/nu',
  'pack/list',
  'pack/outdated',
  'pack/info',
  'pack/sync',
  'pack/tidy',
  'pack/pull',
  'pack/renew/nu',
  'file/sync/zsh',
  'file/outdated/zsh',
  'file/remove/zsh',
  'script/exec/setup',
  'virt/list',
  'virt/add/qemu',
  'virt/remove/qemu',
  'virt/run/test',
  'virt/sync',
  'virt/tidy',
]

const SHOWING = [
  'pack/find',
  'pack/find/nu',
  'file/find',
  'script/find',
  'virt/find',
]

const PARAMS = 'sysOsPlat=linux&sysOs=arch&sysHost=host&wutNuPinned=1'

Deno.test('no op prompts inline: a prompt is only ever reached through a def', async () => {
  const inline: Array<string> = []
  for (const path of [...ASKING, ...SHOWING]) {
    const body = await (await runSrv(req(`/sh/nu/${path}?${PARAMS}`))).text()
    if (GATE.test(topLevel(body))) {
      inline.push(path)
    }
  }
  assertEquals(inline, [])
})

Deno.test('every op that acts on the machine asks first', async () => {
  const silent: Array<string> = []
  for (const path of ASKING) {
    const body = await (await runSrv(req(`/sh/nu/${path}?${PARAMS}`))).text()
    if (!asks(body)) {
      silent.push(path)
    }
  }
  assertEquals(silent, [])
})

Deno.test('a find shows what it knows and stops', async () => {
  const asking: Array<string> = []
  for (const path of SHOWING) {
    const body = await (await runSrv(req(`/sh/nu/${path}?${PARAMS}`))).text()
    if (asks(body)) {
      asking.push(path)
    }
  }
  assertEquals(asking, [])
})

Deno.test('pack find gates the search it has left to do', async () => {
  const body = await (await runSrv(req(`/sh/nu/pack/find/nu/nosuchpkg?${PARAMS}`))).text()
  assertEquals(asks(body), true)
})
