import type { Ctx } from '@meop/shire/ctx'

// what a gate value asks of the context: sys_os_like is a family any part of whose name will do, sys_gpu every gpu
// maker here joined with _, any of which will do, and the rest one value
export function gateMatches(key: string, values: Array<string>, ctxVal: string): boolean {
  if (key === 'sys_os_like') {
    return values.some((v) => ctxVal.includes(v))
  }
  if (key === 'sys_gpu') {
    return ctxVal.split('_').some((v) => values.includes(v))
  }
  return values.includes(ctxVal)
}

export function evaluateGate(
  gate: Record<string, Array<string>> | null | undefined,
  context: Ctx,
): boolean {
  if (!gate) {
    return true
  }
  for (const [key, values] of Object.entries(gate)) {
    const ctxVal = context[key as keyof Ctx] as string | undefined
    if (!ctxVal) {
      return false
    }
    if (!gateMatches(key, values, ctxVal)) {
      return false
    }
  }
  return true
}
