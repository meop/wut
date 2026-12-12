import { assertEquals } from '@std/assert'

import { evaluateGate } from './gate.ts'

const ctx = (extra: Record<string, string>) => ({ req_orig: 'http://x', req_path: '/', req_srch: '', ...extra })

Deno.test('gate / sys_gpu matches any gpu maker here', () => {
  const hybrid = ctx({ sys_gpu: 'intel_nvidia' })
  assertEquals(evaluateGate({ sys_gpu: ['nvidia'] }, hybrid), true)
  assertEquals(evaluateGate({ sys_gpu: ['intel'] }, hybrid), true)
  assertEquals(evaluateGate({ sys_gpu: ['amd'] }, hybrid), false)
  assertEquals(evaluateGate({ sys_gpu: ['amd', 'nvidia'] }, ctx({ sys_gpu: 'amd' })), true)
})

Deno.test('gate / sys_gpu is not met with no gpu', () => {
  assertEquals(evaluateGate({ sys_gpu: ['nvidia'] }, ctx({})), false)
})

Deno.test('gate / sys_os_like still matches part of a family name', () => {
  assertEquals(evaluateGate({ sys_os_like: ['debian'] }, ctx({ sys_os_like: 'ubuntu_debian' })), true)
  assertEquals(evaluateGate({ sys_os_like: ['arch'] }, ctx({ sys_os_like: 'fedora' })), false)
})
