import { execFileSync } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'
import { LABELS } from './support/ui'

/**
 * GH485 — pendant « Publier », la popup ne doit ni afficher « L'état a changé », ni perdre son
 * encadré « branche hors intégration » ni sa liste « Repos publiés » : la publication modifie elle-même
 * les dépôts (commit), et les relectures d'état (3 s) voient ce changement.
 *
 * Déterministe : depuis une branche de travail (`dev-gh485`), la publication commite puis attend
 * `sync:merge-into`. Ce channel est retenu ~4 s (au moins deux relectures `sync:status`) pendant que
 * la popup est observée à chaque mutation du DOM. Pas de branche éphémère ici : un changement de
 * branche referme la popup (comportement distinct, non traité par GH485).
 */
const s = setupSession()

const repo = () => s.project.localPath
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo(), encoding: 'utf8' })

test('GH485 — publication en cours : popup stable, aucun « L\'état a changé »', async () => {
  const p = s.page
  const title = 'GH485 modification pendant la publication'
  git('checkout', '-b', 'dev-gh485')
  const file = path.join(repo(), 'gh485', 'modif.txt')
  await fs.promises.mkdir(path.dirname(file), { recursive: true })
  await fs.promises.writeFile(file, 'GH485\n')
  // Écriture sur disque : l'état des dépôts est relu au rechargement.
  await p.reload()
  await p.waitForLoadState('networkidle')
  await s.openView('Exigences')

  // Chaque changement de ce que la popup affiche est noté (`stale`, encadré hors intégration, liste).
  await p.evaluate((staleSource: string) => {
    const w = window as unknown as { __popup: string[] }
    const stale = new RegExp(staleSource)
    const box = /You are on|Vous êtes sur/
    const list = /Repos to publish|Repos publiés/
    w.__popup = []
    const sample = () => {
      const text = document.body.textContent ?? ''
      const state = `stale=${stale.test(text)} box=${box.test(text)} list=${list.test(text)}`
      if (w.__popup[w.__popup.length - 1] !== state) w.__popup.push(state)
    }
    new MutationObserver(sample).observe(document.body, { subtree: true, childList: true, characterData: true })
    sample()
  }, LABELS.staleState.source)

  await p.getByRole('button', { name: LABELS.publish }).first().click()
  await p.getByPlaceholder(LABELS.changeTitle).fill(title)
  await expect.poll(() => p.evaluate(() => (window as unknown as { __popup: string[] }).__popup.at(-1) ?? '')).toContain('box=true')

  // Publication retenue après le commit (branche dev-gh485 : le commit est en tête).
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  await p.route(/\/rpc\/sync(?:%3A|:)merge-into$/, async route => { await held; await route.continue() }, { times: 1 })
  await p.getByRole('button', { name: LABELS.publish }).last().click()
  await expect.poll(() => git('log', '-1', '--format=%s').trim()).toBe(title)
  // Au moins deux relectures `sync:status` (3 s) pendant la publication retenue.
  await p.waitForTimeout(4000)
  await expect(p.getByRole('button', { name: /^(Publication…|Publishing…)$/ })).toBeVisible()

  const during = await p.evaluate(() => (window as unknown as { __popup: string[] }).__popup)
  expect(during.some(state => state.includes('stale=true')), `affiché pendant la publication : ${during.join(' → ')}`).toBe(false)
  const firstBox = during.findIndex(state => state.includes('box=true'))
  expect(firstBox, `encadré jamais affiché : ${during.join(' → ')}`).toBeGreaterThanOrEqual(0)
  expect(during.slice(firstBox).some(state => state.includes('box=false')), `encadré retiré pendant la publication : ${during.join(' → ')}`).toBe(false)
  const firstList = during.findIndex(state => state.includes('list=true'))
  expect(during.slice(firstList).some(state => state.includes('list=false')), `liste retirée pendant la publication : ${during.join(' → ')}`).toBe(false)

  release()
  await expect(p.getByPlaceholder(LABELS.changeTitle)).toHaveCount(0, { timeout: 30_000 })
  // La publication a réussi : le commit est dans la branche d'intégration.
  const { configured } = await s.invoke<{ configured: string }>('integration:state', repo())
  expect(execFileSync('git', ['log', configured, '--format=%s'], { cwd: repo(), encoding: 'utf8' })).toContain(title)
})
