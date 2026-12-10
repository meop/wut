import { assertEquals } from '@std/assert'

import { runNu } from '../../../_test.ts'

const SOURCES = ['../virt.nu', './podman.nu', './docker.nu', './qemu.nu']

async function probe(commands: Record<string, string>, expression: string): Promise<unknown> {
  const dir = await Deno.makeTempDir()
  try {
    for (const [name, body] of Object.entries({ sudo: 'exec "$@"', ...commands })) {
      await Deno.writeTextFile(`${dir}/${name}`, `#!/bin/sh\n${body}\n`)
      await Deno.chmod(`${dir}/${name}`, 0o755)
    }
    const sources = await Promise.all(SOURCES.map((p) => Deno.readTextFile(new URL(p, import.meta.url))))
    const out = await runNu([
      ...sources,
      `$env.PATH = ['${dir}']`,
      `print (${expression} | to json --raw)`,
    ].join('\n'))
    return out == null ? null : JSON.parse(out)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

const CONTAINER = {
  Name: '/web',
  NetworkSettings: {
    Networks: {
      lan: { IPAddress: '192.168.0.30', GlobalIPv6Address: '2001:db8::30' },
      private: { IPAddress: '10.88.0.2' },
      host: {},
    },
  },
}

Deno.test('virt addresses - container inspection keeps each network and both address families', async () => {
  const out = await probe(
    {},
    `virtContainerAddressRows ('${JSON.stringify([CONTAINER, { Name: '/stopped' }])}' | from json)`,
  )
  if (out != null) {
    assertEquals(out, [
      { instance: 'web', network: 'lan', ipv4: '192.168.0.30', ipv6: '2001:db8::30' },
      { instance: 'web', network: 'private', ipv4: '10.88.0.2', ipv6: '' },
    ])
  }
})

Deno.test('virt addresses - podman inspects the infra container and labels its addresses with the pod', async () => {
  const out = await probe({
    podman: `case "$*" in
      "pod inspect cave") printf '%s' '[{"InfraContainerID":"infra-id"}]' ;;
      "container inspect infra-id") printf '%s' '${JSON.stringify([CONTAINER])}' ;;
      *) exit 1 ;;
    esac`,
  }, 'virtPodmanAddressRows cave')
  if (out != null) {
    assertEquals(out, [
      { instance: 'cave', network: 'lan', ipv4: '192.168.0.30', ipv6: '2001:db8::30' },
      { instance: 'cave', network: 'private', ipv4: '10.88.0.2', ipv6: '' },
    ])
  }
})

Deno.test('virt addresses - docker inspects only containers labeled for the exact compose project', async () => {
  const out = await probe({
    docker: `case "$*" in
      "container ls --all --filter label=com.docker.compose.project=web --quiet") printf '%s\\n' 'web-id' ;;
      "container inspect web-id") printf '%s' '${JSON.stringify([CONTAINER])}' ;;
      *) exit 1 ;;
    esac`,
  }, 'virtDockerAddressRows web')
  if (out != null) {
    assertEquals((out as Array<{ instance: string }>).map((r) => r.instance), ['web', 'web'])
  }
})

Deno.test('virt addresses - absent pods, missing infra, stopped containers and failed inspection have no addresses', async () => {
  for (
    const [command, expression] of [
      ['exit 1', 'virtPodmanAddressRows absent'],
      [`printf '%s' '[{}]'`, 'virtPodmanAddressRows no-infra'],
      [`printf '%s' '{"InfraContainerID":"gone"}'; exit 1`, 'virtPodmanAddressRows gone'],
      [
        `printf '%s' '[{"Name":"stopped","NetworkSettings":{"Networks":null}}]'`,
        'virtInspectAddressRows docker [stopped]',
      ],
      ['exit 1', 'virtInspectAddressRows docker [gone]'],
      ['exit 1', 'virtDockerAddressRows absent'],
      ["printf ''", 'virtDockerAddressRows empty'],
    ]
  ) {
    const out = await probe({ docker: command, podman: command }, expression)
    if (out != null) assertEquals(out, [])
  }
})

Deno.test('virt addresses - qemu resolves a running guest with a timeout and deduplicates socket types', async () => {
  const out = await probe({
    systemctl: 'printf active',
    timeout: 'test "$1" = 3s || exit 1; shift; exec "$@"',
    getent: `test "$2" = "glass.local" || exit 1
      printf '%s\\n' '192.168.0.42 STREAM glass.local' '192.168.0.42 DGRAM' '2001:db8::42 STREAM' '::1 STREAM' '127.0.0.1 STREAM'`,
  }, 'virtQemuAddressRows glass')
  if (out != null) {
    assertEquals(out, [{ instance: 'glass', network: 'hostname', ipv4: '192.168.0.42', ipv6: '2001:db8::42' }])
  }
})

Deno.test('virt addresses - qemu leaves stopped, unresolved and unsupported guests without addresses', async () => {
  const cases: Array<Record<string, string>> = [
    { systemctl: 'printf inactive' },
    { systemctl: 'printf active' },
    { systemctl: 'printf active', timeout: 'exit 124', getent: 'exit 1' },
  ]
  for (const commands of cases) {
    const out = await probe(commands, 'virtQemuAddressRows shard')
    if (out != null) assertEquals(out, [])
  }
})
