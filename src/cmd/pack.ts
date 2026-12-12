import { type Cmd, CmdBase } from '@meop/shire/cmd'
import type { Ctx } from '@meop/shire/ctx'
import { type Env } from '@meop/shire/env'
import { joinKey } from '@meop/shire/reg'
import { Fmt } from '@meop/shire/serde'
import type { Sh } from '@meop/shire/sh'

import { getCfgDirDump, getCfgFileLoad } from '../cfg.ts'
import { evaluateGate } from '../gate.ts'
import { sameName, wordStartsWith } from '../match.ts'
import { lockRun, redirectCommonShell } from '../sh.ts'
import { defaultFilePlans, type FilePlan, loadFileFns, ownFilePlan } from './file.ts'
import { resolveToolScript, type ToolScript, toolsWithScript } from './script.ts'

export class PackCmd extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'pack'
    this.description = 'package manager ops'
    this.aliases = ['p', 'pa', 'pac', 'package']
    this.commands = [
      new PackCmdAdd([...this.scopes, this.name]),
      new PackCmdFind([...this.scopes, this.name]),
      new PackCmdInfo([...this.scopes, this.name]),
      new PackCmdList([...this.scopes, this.name]),
      new PackCmdOutdated([...this.scopes, this.name]),
      new PackCmdPull([...this.scopes, this.name]),
      new PackCmdRemove([...this.scopes, this.name]),
      new PackCmdRenew([...this.scopes, this.name]),
      new PackCmdSync([...this.scopes, this.name]),
      new PackCmdTidy([...this.scopes, this.name]),
    ]
  }
}

// in the order to prefer them: furthest from the system first, cargo last as nearest kin to a system installer
// which ones a machine has is the client's to answer
const PORTABLE_MANAGERS: Array<string> = [
  'gitbin',
  // ahead of deno and bun: a package bun installs runs on whatever node PATH finds
  'pnpm',
  'deno',
  'bun',
  'uv',
  // its tools find their runtime through DOTNET_ROOT rather than PATH
  'dotnet',
  'go',
  'cabal',
  'cargo',
]

const NATIVE_MANAGERS: Array<string> = [
  'brew',
  'paru',
  'yay',
  'pacman',
  'apk',
  'apt',
  'dnf',
  'emerge',
  'xbps',
  'zypper',
  // after the distro's own, or it would take every name from them
  'nix',
  'winget',
  'choco',
  'scoop',
]

const MANAGERS: Array<string> = [...PORTABLE_MANAGERS, ...NATIVE_MANAGERS]

const PACK_KEY = 'pack'
const PACK_MANAGERS_KEY = [PACK_KEY, 'managers']
const PACK_MANAGER_KEY = [PACK_KEY, 'manager']
const PACK_OP_KEY = [PACK_KEY, 'op']
const PACK_OP_NAMES_KEY = (op: string) => [PACK_KEY, op, 'names']
const PACK_PLAN_KEY = [PACK_KEY, 'plan']
const PACK_FIND_KEY = [PACK_KEY, 'find']
const PACK_INFO_MAP_KEY = [PACK_KEY, 'info', 'map']
const PACK_SCRIPTS_KEY = [PACK_KEY, 'scripts']
const PACK_FILES_KEY = [PACK_KEY, 'files']

const OWN_FILE_OPS = ['add', 'remove', 'sync']

const SCRIPT_PATH = 'script'

// an alias reaches none
const OWN_HOOKS: Record<string, { pre?: Array<string>; post?: Array<string> }> = {
  add: { pre: ['setup'], post: ['sync'] },
  remove: { pre: ['teardown'] },
}

const OWN_PATHS = ['add', 'remove', 'sync']

function groupTool(name: string): string {
  return name.split('/').at(-1) ?? ''
}

// a group's script runs only where none of the user managers it names is here
const GROUP_ORDER: Array<string> = [...PORTABLE_MANAGERS, SCRIPT_PATH, ...NATIVE_MANAGERS]

export function groupOrdered(managers: Array<string>): Array<string> {
  const rank = (m: string) => {
    const i = GROUP_ORDER.indexOf(m)
    return i < 0 ? GROUP_ORDER.length : i
  }
  return [...managers].sort((a, b) => rank(a) - rank(b))
}

export function getSupportedManagers(): Array<string> {
  return [...MANAGERS]
}

const managerAliasMap: Record<string, string> = {
  paru: 'pacman',
  yay: 'pacman',
}

function getManagerFuncName(manager: string, prefix = PACK_KEY) {
  return manager
    ? `${prefix}${manager[0].toUpperCase()}${manager.slice(1).replaceAll('-', '').replaceAll('_', '').toLowerCase()}`
    : ''
}

function getManagerCallName(manager: string): string {
  return getManagerFuncName(managerAliasMap[manager] ?? manager)
}

// derived, so a manager gaining or losing an op is one edit in one file
const ARM_OPS = ['add', 'info', 'list', 'outdated', 'remove', 'renew', 'sync', 'tidy']

// the rest fetch what they need when asked
const PULL_MANAGERS = [
  'gitbin',
  'go',
  'cabal',
  'brew',
  'paru',
  'yay',
  'pacman',
  'apk',
  'apt',
  'dnf',
  'emerge',
  'xbps',
  'zypper',
  'winget',
  'scoop',
]

function managerFileOps(content: string): Array<string> {
  return ARM_OPS.filter((op) => new RegExp(`^ {4}${op} => \\{$`, 'm').test(content))
}

async function loadManagerFiles(
  shell: Sh,
  managers: Array<string>,
) {
  let _shell = shell
    .with(await shell.fileLoad(['sel'], import.meta.resolve, ['..']))
    .with(await shell.fileLoad(['lock'], import.meta.resolve, ['..']))
    .with(await shell.fileLoad(['app'], import.meta.resolve, ['..']))
    .with(await shell.fileLoad(['match'], import.meta.resolve, ['..']))
    .with(await shell.fileLoad(['script'], import.meta.resolve, ['..']))
    .with(await loadFileFns(shell))
    .with(await shell.fileLoad([PACK_KEY], import.meta.resolve, ['..']))
  const loadedOps = new Map<string, Array<string>>()
  for (const manager of managers) {
    const fileKey = managerAliasMap[manager] ?? manager
    if (!loadedOps.has(fileKey)) {
      const content = await _shell.fileLoad(
        [PACK_KEY, fileKey],
        import.meta.resolve,
        ['..'],
      )
      _shell = _shell.with(content)
      loadedOps.set(fileKey, managerFileOps(content))
    }
  }
  const opsByManager = new Map(
    managers.map((m) => [m, loadedOps.get(managerAliasMap[m] ?? m) ?? []]),
  )
  return { shell: _shell, opsByManager }
}

function buildAndLog(shell: Sh, environment: Env) {
  const body = shell.build()
  if (environment.get(['log'])) {
    console.log(body)
  }
  return body
}

async function initOp(
  shell: Sh,
  op: string,
): Promise<
  {
    shell: Sh
    allManagers: Array<string>
  }
> {
  const supported = getSupportedManagers()
  const { shell: _shell, opsByManager } = await loadManagerFiles(
    shell.with(shell.varSetStr(PACK_OP_KEY, op)),
    supported,
  )
  // a manager with no arm for this op would be a row that ran nothing. `find` is no arm, so it keeps every manager
  const allManagers = ARM_OPS.includes(op)
    ? supported.filter((m) => opsByManager.get(m)?.includes(op))
    : op === 'pull'
    ? supported.filter((m) => PULL_MANAGERS.includes(m))
    : supported
  return { shell: _shell, allManagers }
}

// `<group>.<plat>[.<os>[.<arch>]]`
export function isDropIn(parts: Array<string>): boolean {
  return parts.at(-1)?.includes('.') ?? false
}

async function getGroupParts(): Promise<Array<Array<string>>> {
  return (await getCfgDirDump([PACK_KEY], { extension: Fmt.yaml })).filter((parts) => !isDropIn(parts))
}

// a single value both set differently is an error, since neither is more right
export function mergeDropIn(base: unknown, dropIn: unknown, where: string): unknown {
  if (Array.isArray(base) && Array.isArray(dropIn)) {
    return [...new Set([...base, ...dropIn])]
  }
  const isMap = (v: unknown): v is Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v)
  if (isMap(base) && isMap(dropIn)) {
    const merged: Record<string, unknown> = { ...base }
    for (const [key, value] of Object.entries(dropIn)) {
      merged[key] = key in base ? mergeDropIn(base[key], value, `${where}.${key}`) : value
    }
    return merged
  }
  if (base === dropIn) {
    return base
  }
  throw new Error(`drop-in sets ${where}, which its group already sets otherwise`)
}

// broadest first
async function loadGroupConfig(parts: Array<string>, context?: Ctx) {
  // an empty file is a group with nothing but its name: one its own scripts install
  const content = (await getCfgFileLoad([PACK_KEY, ...parts], { extension: Fmt.yaml })) ?? {}
  if (!context) {
    return content
  }
  let merged: unknown = content
  let name = parts.at(-1) ?? ''
  for (const level of [context.sys_os_plat, context.sys_os, context.sys_cpu_arch]) {
    if (!level) {
      break
    }
    name = `${name}.${level}`
    const dropInParts = [...parts.slice(0, -1), name]
    const dropIn = await getCfgFileLoad([PACK_KEY, ...dropInParts], { extension: Fmt.yaml })
    if (dropIn != null) {
      merged = mergeDropIn(merged, dropIn, groupName(dropInParts))
    }
  }
  return merged
}

// deno-lint-ignore no-explicit-any
function groupOp(content: any, op: 'add' | 'remove' | 'sync'): any {
  return content?.operation?.[op]
}

// for lookup only: managers install the names they declare
function groupAliases(content: unknown): Array<string> {
  const aliases = (content as { aliases?: unknown } | null)?.aliases
  return Array.isArray(aliases) ? aliases.filter((a): a is string => typeof a === 'string') : []
}

// deno-lint-ignore no-explicit-any
function groupPackageNames(content: any): Array<string> {
  const managerConfig = (groupOp(content, 'add')?.manager ?? {}) as Record<string, ManagerEntry>
  const names: Array<string> = []
  for (const tier of Object.keys(managerConfig)) {
    if (tier === SCRIPT_PATH) {
      continue
    }
    names.push(...(managerConfig[tier]?.names ?? []))
  }
  return names
}

function groupDescr(content: unknown): string {
  const descr = (content as { descr?: unknown } | null)?.descr
  return typeof descr === 'string' ? descr : ''
}

// levels joined by the one character a file name cannot hold, so a level may spell itself any way (`golangci-lint`)
function groupName(parts: Array<string>): string {
  return parts.join('/')
}

// `claude` is ai/agent/claude, `ai` is every group under ai/, and `c` is nothing
function matchesNameParts(groupParts: Array<string>, query: string): boolean {
  const queryParts = query.toLowerCase().split('/')
  for (let at = 0; at + queryParts.length <= groupParts.length; at++) {
    if (queryParts.every((q, i) => groupParts[at + i].toLowerCase() === q)) {
      return true
    }
  }
  return false
}

// a package a group holds is not a name for it: reaching the group through one would install everything else in it
function isGroupNamed(groupParts: Array<string>, content: unknown, query: string): boolean {
  return matchesNameParts(groupParts, query) || groupAliases(content).some((a) => sameName(a, query))
}

// a forecast, not a promise: the path that wins may put down something else, so the client still checks
function groupProvides(groupParts: Array<string>, content: unknown): Array<string> {
  const own = groupParts.at(-1) ?? ''
  return MANAGERS.filter((m) => sameName(own, m) || groupAliases(content).some((a) => sameName(a, m)))
}

function withoutFlags(name: string): string {
  return name.split(' ').filter((w) => !w.startsWith('-')).join(' ')
}

function isGroupFound(groupParts: Array<string>, content: unknown, query: string): boolean {
  return wordStartsWith(groupName(groupParts), query) ||
    groupAliases(content).some((a) => wordStartsWith(a, query)) ||
    groupPackageNames(content).some((n) => wordStartsWith(withoutFlags(n), query)) ||
    wordStartsWith(groupDescr(content), query)
}

type FindCandidate = { manager: string; pkg: string }
type FindEntry = { label: string; candidates: Array<FindCandidate> }

async function groupCandidates(
  shell: Sh,
  name: string,
  // deno-lint-ignore no-explicit-any
  content: any,
  allManagers: Array<string> | null,
  context: Ctx | null,
): Promise<Array<FindCandidate> | null> {
  if (!allManagers || !context) {
    return []
  }
  const managerConfig = (groupOp(content, 'add')?.manager ?? {}) as Record<string, ManagerEntry>
  const tool = groupTool(name)
  const script = (await toolsWithScript('add')).has(tool) ? await resolveToolScript(shell, context, 'add', tool) : null
  const candidates: Array<FindCandidate> = []
  for (const tier of groupOrdered([...Object.keys(managerConfig), ...(script ? [SCRIPT_PATH] : [])])) {
    if (tier === SCRIPT_PATH) {
      candidates.push({ manager: SCRIPT_PATH, pkg: `${tool}/add` })
      continue
    }
    const entry = managerConfig[tier]
    if (!entry?.names?.length || !allManagers.includes(tier) || !evaluateGate(entry.gate, context)) {
      continue
    }
    candidates.push({ manager: tier, pkg: entry.names.join(', ') })
  }
  return candidates.length ? candidates : null
}

async function findGroups(
  shell: Sh,
  filters: Array<string> | undefined,
  allManagers: Array<string> | null,
  context: Ctx | null,
): Promise<{ entries: Array<FindEntry>; found: Array<string> }> {
  const results = await getGroupParts()
  const entries: Array<FindEntry> = []
  const found: Array<string> = []
  for (const r of results) {
    const name = groupName(r)
    const content = await loadGroupConfig(r, context ?? undefined)
    const candidates = await groupCandidates(shell, name, content, allManagers, context)
    if (candidates == null) {
      continue
    }
    if (filters?.length) {
      const matched = filters.filter((f) => isGroupFound(r, content, f))
      if (!matched.length) {
        continue
      }
      for (const f of matched) {
        if (!found.includes(f)) {
          found.push(f)
        }
      }
    }
    entries.push({ label: name, candidates })
  }
  return { entries: entries.toSorted((a, b) => a.label.localeCompare(b.label)), found }
}

function printGroups(shell: Sh, entries: Array<FindEntry>, remaining: Array<string>) {
  if (!entries.length && !remaining.length) {
    return shell
  }
  const groups = Object.fromEntries(entries.map((e) => [e.label, e.candidates]))
  return shell
    .with(shell.varSetStr(PACK_FIND_KEY, JSON.stringify({ groups, remaining })))
    .with(entries.length ? ['packFindShow'] : [])
    .with(remaining.length ? ['packFindSearch'] : [])
}

function setOpNames(shell: Sh, op: string, names: Array<string>) {
  return shell.with(
    shell.varSetArr(PACK_OP_NAMES_KEY(op), names),
  )
}

interface ManagerEntry {
  names: Array<string>
  gate?: Record<string, Array<string>>
}

function processManagerEntryLines(shell: Sh, op: string, manager: string, entry: ManagerEntry): Array<string> {
  return [
    shell.varSetStr(PACK_MANAGER_KEY, manager),
    shell.varSetArr(PACK_OP_NAMES_KEY(op), entry.names),
    getManagerCallName(manager),
    shell.varUnSet(PACK_MANAGER_KEY),
  ]
}

type ScriptGates = Omit<ToolScript, 'shell' | 'run'>

function scriptGates(script: ToolScript): ScriptGates {
  const { shell: _shell, run: _run, ...gates } = script
  return gates
}

type PlanPath = { id: string; manager: string; names: Array<string>; gates?: ScriptGates }
type PlanScript = { id: string } & ScriptGates
type PlanUnit = {
  group: string
  name: string
  paths: Array<PlanPath>
  provides?: Array<string>
  pre?: Array<PlanScript>
  post?: Array<PlanScript>
  // the group's own file.yaml key, whose name is the tool's bin
  files?: { key: string } & FilePlan
}

// its arm is keyed by tool/action alone, so the client runs each once
function scriptArm(shell: Sh, id: string, script: ToolScript): Array<string> {
  return [`    ${shell.toLiteral(id)} => {`, `      ${script.run}`, '    }']
}

async function buildGroupUnit(
  shell: Sh,
  context: Ctx,
  op: string,
  allManagers: Array<string>,
  name: string,
  cliName: string,
): Promise<{ unit: PlanUnit | null; arms: Array<string>; scriptArms: Map<string, Array<string>> }> {
  const content = await loadGroupConfig(name.split('/'), context)

  const tool = groupTool(name)
  const managerConfig = (groupOp(content, 'add')?.manager ?? {}) as Record<string, ManagerEntry>
  const own = async (action: string) =>
    (await toolsWithScript(action)).has(tool) ? await resolveToolScript(shell, context, action, tool) : null
  const script = OWN_PATHS.includes(op) ? await own(op) : null

  const paths: Array<PlanPath> = []
  const arms: Array<string> = []

  const addArm = (id: string, lines: Array<string>) => {
    arms.push(`    ${shell.toLiteral(id)} => {`, ...lines, '    }')
  }

  // a sync script comes after every manager, since what it puts back is what their update undid
  const tiers = groupOrdered([...Object.keys(managerConfig), ...(script && op !== 'sync' ? [SCRIPT_PATH] : [])])
  for (const tier of [...tiers, ...(script && op === 'sync' ? [SCRIPT_PATH] : [])]) {
    const id = `${name}|${tier}`
    if (tier === SCRIPT_PATH) {
      if (script) {
        paths.push({ id, manager: SCRIPT_PATH, names: [`${tool}/${op}`], gates: scriptGates(script) })
        addArm(id, [`      ${script.run}`])
      }
      continue
    }
    const entry = managerConfig[tier]
    if (!entry?.names?.length || !allManagers.includes(tier) || !evaluateGate(entry.gate, context)) {
      continue
    }
    paths.push({ id, manager: tier, names: entry.names })
    addArm(id, processManagerEntryLines(shell, op, tier, entry))
  }

  if (!paths.length) {
    return { unit: null, arms, scriptArms: new Map() }
  }
  const unit: PlanUnit = { group: name, name: cliName, paths }
  const files = OWN_FILE_OPS.includes(op) ? await ownFilePlan(shell, context, tool, op !== 'remove') : null
  if (files) {
    unit.files = { key: tool, ...files }
  }
  const provides = groupProvides(name.split('/'), content)
  if (provides.length) {
    unit.provides = provides
  }
  const scriptArms = new Map<string, Array<string>>()
  for (const [hook, actions] of Object.entries(OWN_HOOKS[op] ?? {}) as Array<['pre' | 'post', Array<string>]>) {
    for (const action of actions) {
      const hookScript = await own(action)
      if (!hookScript) {
        continue
      }
      const id = `${tool}/${action}`
      unit[hook] = [...(unit[hook] ?? []), { id, ...scriptGates(hookScript) }]
      scriptArms.set(id, scriptArm(shell, id, hookScript))
    }
  }
  return { unit, arms, scriptArms }
}

async function findOwnScripts(
  shell: Sh,
  context: Ctx,
  action: string,
): Promise<{ scripts: Array<{ group: string; provides: Array<string> } & PlanScript>; arms: Array<string> }> {
  const tools = await toolsWithScript(action)
  const scripts: Array<{ group: string; provides: Array<string> } & PlanScript> = []
  const arms: Array<string> = []
  const owned = new Set<string>()
  for (const parts of await getGroupParts()) {
    const name = groupName(parts)
    const tool = groupTool(name)
    if (!tools.has(tool)) {
      continue
    }
    owned.add(tool)
    const script = await resolveToolScript(shell, context, action, tool)
    if (!script) {
      continue
    }
    const id = `${tool}/${action}`
    const provides = groupProvides(parts, await loadGroupConfig(parts, context))
    scripts.push({ group: name, provides, id, ...scriptGates(script) })
    arms.push(...scriptArm(shell, id, script))
  }
  for (const tool of tools) {
    if (owned.has(tool)) {
      continue
    }
    const script = await resolveToolScript(shell, context, action, tool)
    if (!script) {
      continue
    }
    const id = `${tool}/${action}`
    scripts.push({ group: tool, provides: [], id, ...scriptGates(script) })
    arms.push(...scriptArm(shell, id, script))
  }
  return { scripts, arms }
}

async function resolveGroupName(name: string): Promise<Array<string>> {
  const results = await getGroupParts()
  const matched: Array<string> = []
  const aliasMatched: Array<string> = []
  for (const parts of results) {
    const resolvedName = groupName(parts)
    if (matched.includes(resolvedName) || aliasMatched.includes(resolvedName)) {
      continue
    }
    if (matchesNameParts(parts, name)) {
      matched.push(resolvedName)
      continue
    }
    if (isGroupNamed(parts, await loadGroupConfig(parts), name)) {
      aliasMatched.push(resolvedName)
    }
  }

  const all = [...matched, ...aliasMatched]
  for (const hit of [...all]) {
    const prefix = `${hit}/`
    for (const parts of results) {
      const resolvedName = groupName(parts)
      if (resolvedName.startsWith(prefix) && !all.includes(resolvedName)) {
        all.push(resolvedName)
      }
    }
  }
  return all
}

async function buildPlan(
  shell: Sh,
  context: Ctx,
  op: string,
  allManagers: Array<string>,
  names: Array<string>,
): Promise<{ units: Array<PlanUnit>; arms: Array<string>; claimed: Array<string> }> {
  const units: Array<PlanUnit> = []
  const arms: Array<string> = []
  const claimed: Array<string> = []
  const seen = new Set<string>()
  const scriptArms = new Map<string, Array<string>>()

  for (const name of names) {
    for (const resolvedName of await resolveGroupName(name)) {
      // a group reached twice is still installed once
      if (seen.has(resolvedName)) {
        continue
      }
      seen.add(resolvedName)
      const { unit, arms: unitArms, scriptArms: unitScriptArms } = await buildGroupUnit(
        shell,
        context,
        op,
        allManagers,
        resolvedName,
        name,
      )
      if (unit) {
        units.push(unit)
        arms.push(...unitArms)
        for (const [id, lines] of unitScriptArms) {
          scriptArms.set(id, lines)
        }
        if (!claimed.includes(name)) {
          claimed.push(name)
        }
      }
    }
  }

  return { units, arms: [...arms, ...[...scriptArms.values()].flat()], claimed }
}

async function findOwnFiles(shell: Sh, context: Ctx): Promise<Array<{ group: string; key: string } & FilePlan>> {
  const groups = new Map<string, string>()
  for (const parts of await getGroupParts()) {
    const key = groupTool(groupName(parts))
    if (!groups.has(key)) {
      groups.set(key, groupName(parts))
    }
  }
  return (await defaultFilePlans(shell, context)).map((plan) => ({ group: groups.get(plan.key) ?? plan.key, ...plan }))
}

async function withOwnScripts(shell: Sh, context: Ctx, op: string): Promise<Sh> {
  const { scripts, arms } = await findOwnScripts(shell, context, op)
  const files = op === 'sync' ? await findOwnFiles(shell, context) : []
  return shell
    .with(shell.varSetStr(PACK_FILES_KEY, JSON.stringify(files)))
    .with([
      'def --env packRunUnit [id: string] {',
      '  match $id {',
      ...arms,
      '    _ => {}',
      '  }',
      '}',
    ])
    .with(shell.varSetStr(PACK_SCRIPTS_KEY, JSON.stringify(scripts)))
    .with(lockRun(shell, `${PACK_KEY} ${op}`, ['packManagerPlanRun']))
}

async function execOp(
  shell: Sh,
  context: Ctx,
  environment: Env,
  op: string,
): Promise<string> {
  const redirect = await redirectCommonShell(shell, context)
  if (redirect) {
    return redirect
  }

  const { shell: _shell, allManagers } = await initOp(shell, op)
  let result = _shell

  if (allManagers.length) {
    result = result.with(result.varSetArr(PACK_MANAGERS_KEY, allManagers))
  }

  if (op === 'tidy') {
    return buildAndLog(await withOwnScripts(result, context, op), environment)
  }

  if (op === 'pull') {
    return buildAndLog(result.with(lockRun(result, `${PACK_KEY} ${op}`, ['packManagerPlanRun'])), environment)
  }

  const names = environment.getSplit(PACK_OP_NAMES_KEY(op))

  if (op === 'find') {
    const hasContext = context.sys_os_plat || context.sys_os
    const { entries: groupEntries, found } = await findGroups(
      result,
      names.length ? names : undefined,
      hasContext ? allManagers : null,
      hasContext ? context : null,
    )
    const remaining = names.filter((n) => !found.includes(n))
    result = printGroups(result, groupEntries, remaining)

    return buildAndLog(result, environment)
  } else if (op === 'add' || op === 'remove' || op === 'renew' || (op === 'sync' && names.length)) {
    const { units, arms, claimed } = await buildPlan(
      result,
      context,
      op,
      allManagers,
      names,
    )

    const loose = names.filter((n) => !claimed.includes(n))

    result = result
      .with([
        'def --env packRunUnit [id: string] {',
        '  match $id {',
        ...arms,
        '    _ => {}',
        '  }',
        '}',
      ])
      .with(result.varSetStr(PACK_PLAN_KEY, JSON.stringify(units)))
    // always stated, since the env dump has already set this key to the raw cli names
    result = result.with(result.varSetArr(PACK_OP_NAMES_KEY(op), loose))
    result = result.with(lockRun(result, `${PACK_KEY} ${op}`, ['packPlanRun']))

    return buildAndLog(result, environment)
  } else if (op === 'sync') {
    return buildAndLog(await withOwnScripts(result, context, op), environment)
  }

  if (op === 'info' && names.length) {
    const { units, claimed } = await buildPlan(result, context, op, allManagers, names)
    const declared: Record<string, Array<string>> = {}
    for (const unit of units) {
      for (const path of unit.paths) {
        declared[path.manager] = [...new Set([...(declared[path.manager] ?? []), ...path.names])]
      }
    }
    result = result.with(result.varSetStr(PACK_INFO_MAP_KEY, JSON.stringify(declared)))
    const loose = names.filter((n) => !claimed.includes(n))
    result = setOpNames(result, op, loose)
    if (!loose.length) {
      result = result.with(
        result.varSetArr(PACK_MANAGERS_KEY, allManagers.filter((m) => declared[m]?.length)),
      )
    }
    result = result.with(lockRun(result, `${PACK_KEY} ${op}`, ['packManagerPlanRun']))

    return buildAndLog(result, environment)
  }

  if (op === 'list' || op === 'outdated' || op === 'info') {
    result = setOpNames(result, op, names)
    // info reaches the network whatever it is given
    const local = op === 'list' || op === 'outdated'
    const run = local
      ? [`packTermPlanRun ${result.toLiteral(joinKey(...PACK_OP_NAMES_KEY(op)))}`]
      : ['packManagerPlanRun']
    result = result.with(op === 'list' ? run : lockRun(result, `${PACK_KEY} ${op}`, run))
  }

  return buildAndLog(result, environment)
}

export class PackCmdAdd extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'add'
    this.description = 'add on local'
    this.aliases = ['a', 'ad', 'in', 'install']
    this.arguments = [
      { name: 'names', description: 'name(s) to match', required: true },
    ]
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdFind extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'find'
    this.description = 'find from remote'
    this.aliases = ['f', 'fi', 'se', 'search']
    this.arguments = [{ name: 'names', description: 'name(s) to match' }]
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdInfo extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'info'
    this.description = 'show details for package(s) from remote'
    this.aliases = ['i', 'show']
    this.arguments = [{ name: 'names', description: 'name(s) to look up' }]
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdList extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'list'
    this.description = 'list on local'
    this.aliases = ['l', 'li', 'ls']
    this.arguments = [{ name: 'names', description: 'name(s) to match' }]
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdOutdated extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'outdated'
    this.description = 'list out of sync on local'
    this.aliases = ['o', 'ou', 'out', 'stale']
    this.arguments = [{ name: 'names', description: 'name(s) to match' }]
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdPull extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'pull'
    this.description = 'pull indexes from remote'
    this.aliases = ['p', 'pu', 'refresh', 'ref']
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdRemove extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'remove'
    this.description = 'remove on local'
    this.aliases = ['r', 'rm', 'rem', 'un', 'uninstall']
    this.arguments = [
      { name: 'names', description: 'name(s) to match', required: true },
    ]
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdRenew extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'renew'
    this.description = 'renew on local: a fresh copy of what is here'
    this.aliases = ['ren']
    this.arguments = [
      { name: 'names', description: 'name(s) to match', required: true },
    ]
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdSync extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'sync'
    this.description = 'sync from remote'
    this.aliases = ['s', 'sy', 'up', 'upd', 'update']
    this.arguments = [{ name: 'names', description: 'name(s) to match' }]
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export class PackCmdTidy extends CmdBase implements Cmd {
  constructor(scopes: Array<string>) {
    super(scopes)
    this.name = 'tidy'
    this.description = 'tidy on local'
    this.aliases = ['t', 'ti', 'cl', 'clean']
  }
  override async work(
    shell: Sh,
    context: Ctx,
    environment: Env,
  ): Promise<string> {
    return await execOp(shell, context, environment, this.name)
  }
}

export { evaluateGate } from '../gate.ts'
