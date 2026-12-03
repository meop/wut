import { assertEquals } from '@std/assert'

import { runNu } from '../../_test.ts'
import { getScriptFlavorOpPreamble } from '../../sh.ts'

const APP_NU = new URL('./app.nu', import.meta.url).pathname

async function nu(lines: Array<string>): Promise<string | null> {
  return await runNu([await getScriptFlavorOpPreamble('nu'), await Deno.readTextFile(APP_NU), ...lines].join('\n'))
}

const entry = (body: string) => `wutDesktopEntryCmd r#'${body}'#`

Deno.test('nu / app / a desktop entry names its command', async () => {
  const cases: Array<[string, string]> = [
    ['[Desktop Entry]\nName=Konsole\nExec=konsole --workdir %u\n', 'konsole'],
    ['[Desktop Entry]\nTryExec=/usr/bin/ghostty\nExec=ghostty --gtk-single-instance=true\n', 'ghostty'],
    [
      '[Desktop Entry]\nExec=/usr/bin/flatpak run --branch=stable --arch=x86_64 --command=zeditor dev.zed.Zed %U\n',
      'zeditor',
    ],
    ['[Desktop Entry]\nExec=env GDK_BACKEND=x11 /opt/app/bin/thing %F\n', 'thing'],
    ['[Desktop Entry]\nExec=konsole\n[Desktop Action new]\nExec=other\n', 'konsole'],
    ['[Desktop Entry]\nExec=gone\nHidden=true\n', ''],
  ]
  for (const [body, want] of cases) {
    const out = await nu([`print (${entry(body)})`])
    if (out != null) {
      assertEquals(out, want, body)
    }
  }
})

Deno.test('nu / app / the commands a plan gates on, wherever they sit', async () => {
  const plan = [
    { id: 'a', cmds: ['ghostty'], noCmds: [] },
    { id: 'b', paths: [{ gates: { cmds: ['utm'], noCmds: ['winget'] } }] },
  ]
  const out = await nu([`print (wutGateCmds ('${JSON.stringify(plan)}' | from json) | str join ' ')`])
  if (out != null) {
    assertEquals(out, 'ghostty utm winget')
  }
})

// the desktop's list is only read when a command is not on PATH, and then an app's command is as good as one there
Deno.test('nu / app / a tool off PATH is here when a desktop entry names it', async () => {
  const data = await Deno.makeTempDir()
  try {
    await Deno.mkdir(`${data}/applications/sub`, { recursive: true })
    await Deno.writeTextFile(`${data}/applications/sub/g.desktop`, '[Desktop Entry]\nTryExec=Wut-Test-App\n')
    const out = await nu([
      `$env.SYS_OS_PLAT = 'linux'`,
      `$env.HOME = '${data}'`,
      `$env.XDG_DATA_HOME = '${data}/'`,
      `$env.XDG_DATA_DIRS = '${data}/none'`,
      `wutAppsLoad ['ls']`,
      `print ('WUT_APP_CMDS' in $env)`,
      `wutAppsLoad ['wut-test-app']`,
      `print ([(wutHas wut-test-app) (wutHas no-such-app-wut) (wutHas ls)] | str join ' ')`,
    ])
    if (out != null) {
      assertEquals(out, 'false\ntrue false true')
    }
  } finally {
    await Deno.remove(data, { recursive: true })
  }
})
