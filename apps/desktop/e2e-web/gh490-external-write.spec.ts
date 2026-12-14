import * as fs from 'fs/promises'
import * as path from 'path'
import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'

/**
 * GH490 — une exigence modifiée, créée ou supprimée sur disque hors de l'application (serveur MCP,
 * éditeur, script) se reflète dans la vue Exigences ouverte, sans recharger la page ni relancer le
 * serveur. Trois étages étaient en cause : l'index du serveur jamais oublié sous Windows, l'arbre
 * du type non relu, et l'arbre affiché qui ignorait la relecture d'un type déjà ouvert.
 */
const s = setupSession()

interface Req { id: string; title: string }

test('exigence modifiée, créée puis supprimée sur disque : reflétée dans la vue ouverte', async () => {
  const p = s.page
  const { localPath } = s.project
  const reqs = await s.invoke<Req[]>('requirements:list', localPath)
  // Type affiché par défaut à l'ouverture de la vue Exigences de la démo : Exigence Produit (PRD).
  const target = reqs.find(r => r.id === 'PRD-0001')!
  expect(target).toBeTruthy()

  await s.openView('Exigences')
  await expect(p.getByText(target.title, { exact: true }).first()).toBeVisible()

  // Modification : seul le titre change, écrit directement dans le fichier YAML.
  const file = path.join(localPath, 'requirements', `${target.id}.yaml`)
  const yaml = await fs.readFile(file, 'utf-8')
  const renamed = 'Titre modifié hors app GH490'
  await fs.writeFile(file, yaml.replace(/^title: .*$/m, `title: ${renamed}`), 'utf-8')

  // Serveur d'abord (index du main), puis la vue (notification `repo:file-changed`).
  await expect.poll(async () => (await s.invoke<Req>('requirements:get', localPath, target.id))?.title,
    { timeout: 15_000 }).toBe(renamed)
  await expect(p.getByText(renamed, { exact: true }).first()).toBeVisible({ timeout: 15_000 })
  await expect(p.getByText(target.title, { exact: true })).toHaveCount(0)

  // Création : nouvel identifiant, même type que l'exigence modifiée (objet non classé).
  const newId = `${target.id.replace(/-\d+$/, '')}-9490`
  const newFile = path.join(localPath, 'requirements', `${newId}.yaml`)
  const created = 'Exigence créée hors app GH490'
  await fs.writeFile(newFile, yaml.replace(/^id: .*$/m, `id: ${newId}`).replace(/^title: .*$/m, `title: ${created}`), 'utf-8')
  await expect(p.getByText(created, { exact: true }).first()).toBeVisible({ timeout: 15_000 })

  // Suppression du fichier : l'objet quitte la vue.
  await fs.rm(newFile)
  await expect(p.getByText(created, { exact: true })).toHaveCount(0, { timeout: 15_000 })
})
