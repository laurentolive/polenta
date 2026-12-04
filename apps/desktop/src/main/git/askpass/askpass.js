// GH337 — askpass de Polenta (design §6). Sans dépendance : il se connecte au serveur d'identifiants
// de l'hôte (pipe nommé ou socket unix), envoie { nonce, prompt } et écrit la valeur sur stdout.
/* eslint-disable @typescript-eslint/no-require-imports -- shim sans dépendance : node le lance seul, hors bundle */
// GH482 — en cas d'échec, la raison part sur stderr : git la recopie avant son « unable to read askpass
// response », et Polenta l'affiche (le poste client n'a pas de journal).
'use strict'
const net = require('net')

const started = Date.now()
const promptText = process.argv[2] || ''
const endpoint = process.env.POLENTA_ASKPASS_PIPE
const nonce = process.env.POLENTA_ASKPASS_NONCE
let failed = false

function fail(reason) {
  if (failed) return
  failed = true
  process.stderr.write(`polenta-askpass: ${reason} (${Date.now() - started} ms)\n`)
  process.exitCode = 1
}

if (!endpoint || !nonce) {
  fail('POLENTA_ASKPASS_PIPE ou POLENTA_ASKPASS_NONCE absent')
} else {
  const sock = net.connect(endpoint)
  let connected = false
  let buf = ''
  sock.setEncoding('utf8')
  sock.on('connect', () => {
    connected = true
    sock.write(JSON.stringify({ nonce, prompt: promptText }) + '\n')
  })
  sock.on('data', chunk => { buf += chunk })
  sock.on('end', () => {
    if (failed) return
    if (!buf) return fail('connexion fermée par Polenta sans réponse')
    let value
    try {
      value = JSON.parse(buf).value || ''
    } catch {
      return fail('réponse illisible de Polenta')
    }
    process.stdout.write(value + '\n')
  })
  sock.on('error', err => {
    const code = err.code || err.message
    fail(connected ? `connexion à Polenta interrompue (${code})` : `connexion au serveur d'identifiants de Polenta impossible (${code})`)
  })
}
