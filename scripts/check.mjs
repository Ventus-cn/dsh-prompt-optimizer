#!/usr/bin/env node
/**
 * Repository self-check for the prompt-optimizer bundle.
 *
 * Verifies what DSH's loader and plugin manager rely on, so a broken manifest,
 * a stale detail document, or an accidentally committed secret fails here
 * instead of at install time:
 *
 *   - manifest shape (dsh.bundle.patch, dsh.client) and export targets
 *   - every `files` entry resolves to something real
 *   - the loader id, the patch row name, and the package name agree
 *   - JS syntax of both halves
 *   - locale metadata and the single-image detail document
 *   - icon presence, format, and size
 *   - common secret patterns anywhere in the tree
 *
 * No dependencies, no network. Exit code 1 on any failure.
 */

import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage'])
const ICON_MAX_BYTES = 256 * 1024
const DETAIL_IMAGE_MAX_BYTES = 5 * 1024 * 1024

let failures = 0
let checks = 0

/** Record one check result. */
function check(ok, label, detail) {
  checks += 1
  if (ok) {
    console.log(`[ok]   ${label}`)
    return true
  }
  failures += 1
  console.log(`[fail] ${label}${detail === undefined ? '' : ` — ${detail}`}`)
  return false
}

/** Read a UTF-8 file, or undefined when it does not exist. */
function readIfPresent(path) {
  try {
    if (!statSync(path).isFile()) return undefined
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/** Whether a path resolves to a regular file. */
function isFile(path) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Walk the tree, skipping vendor and VCS directories. */
function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      walk(join(dir, entry.name), out)
    } else if (entry.isFile()) {
      out.push(join(dir, entry.name))
    }
  }
  return out
}

/** Turn a manifest glob into a matcher over package-relative POSIX paths. */
function globToRegExp(pattern) {
  const escaped = pattern
    .split('/')
    .map(segment => segment.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*'))
    .join('/')
  return new RegExp(`^${escaped}$`)
}

console.log('prompt-optimizer: repository check\n')

// ---------------------------------------------------------------- manifest
const manifestRaw = readIfPresent(join(ROOT, 'package.json'))
let manifest
try {
  manifest = JSON.parse(manifestRaw ?? '')
} catch (error) {
  check(false, 'package.json parses', error instanceof Error ? error.message : String(error))
  manifest = undefined
}

if (manifest !== undefined && check(true, 'package.json parses')) {
  check(typeof manifest.name === 'string' && manifest.name !== '', 'package name is set')
  check(typeof manifest.version === 'string' && /^\d+\.\d+\.\d+/.test(manifest.version), 'version is semver', manifest.version)
  check(typeof manifest.description === 'string' && manifest.description.length > 20, 'description explains the plugin')
  check(manifest.type === 'module', 'type is "module"')

  const patchPath = manifest?.dsh?.bundle?.patch
  check(typeof patchPath === 'string' && isFile(resolve(ROOT, patchPath)), 'dsh.bundle.patch points at a file', patchPath)

  const client = manifest?.dsh?.client
  check(client?.platform === 'web', 'dsh.client.platform is "web"')
  check(Array.isArray(client?.inject) && client.inject.length > 0, 'dsh.client.inject declares the UI package')

  // Every export target must exist; a pattern needs at least one match.
  const files = walk(ROOT)
  const relFiles = files.map(file => relative(ROOT, file).split(sep).join('/'))
  for (const [key, target] of Object.entries(manifest.exports ?? {})) {
    if (typeof target !== 'string') continue
    if (target.includes('*')) {
      const matcher = globToRegExp(target.replace(/^\.\//, ''))
      check(relFiles.some(file => matcher.test(file)), `export "${key}" matches files`, target)
    } else {
      check(isFile(resolve(ROOT, target)), `export "${key}" exists`, target)
    }
  }

  // `files` must not name anything that is missing.
  for (const entry of manifest.files ?? []) {
    const clean = entry.replace(/^\.\//, '')
    if (clean.includes('*')) {
      const matcher = globToRegExp(clean)
      check(relFiles.some(file => matcher.test(file)), `files entry "${entry}" matches`, clean)
    } else {
      const absolute = resolve(ROOT, clean)
      let exists = false
      try {
        exists = statSync(absolute).isDirectory() || statSync(absolute).isFile()
      } catch {
        exists = false
      }
      check(exists, `files entry "${entry}" exists`, clean)
    }
  }

  // ------------------------------------------------- loader id consistency
  const patchText = readIfPresent(resolve(ROOT, manifest.dsh?.bundle?.patch ?? 'cordis.patch.yml')) ?? ''
  const patchName = /^\s*(?:-\s*)?name:\s*['"]?([^'"\n]+?)['"]?\s*$/m.exec(patchText)?.[1]
  check(
    patchName === manifest.name,
    'patch row name matches the package name',
    `patch="${patchName ?? 'none'}" package="${manifest.name}"`,
  )

  const clientText = readIfPresent(join(ROOT, 'client.js')) ?? ''
  const clientId = /__ModuleLoader__\.load\(\{\s*id:\s*['"]([^'"]+)['"]/.exec(clientText)?.[1]
  check(
    clientId === manifest.name,
    'client module id matches the package name',
    `client="${clientId ?? 'none'}" package="${manifest.name}"`,
  )

  // --------------------------------------------------------------- syntax
  for (const file of ['index.js', 'client.js', 'lib/pure.js']) {
    const absolute = join(ROOT, file)
    if (!check(isFile(absolute), `${file} exists`)) continue
    const result = spawnSync(process.execPath, ['--check', absolute], { stdio: 'inherit' })
    check(result.status === 0, `${file} parses`)
  }

  // -------------------------------------------------------------- locales
  const localeDir = join(ROOT, 'locale')
  const locales = (() => {
    try {
      return readdirSync(localeDir).filter(name => name.endsWith('.json'))
    } catch {
      return []
    }
  })()
  check(locales.length > 0, 'at least one locale file exists')

  for (const name of locales) {
    const label = `locale/${name}`
    let meta
    try {
      meta = JSON.parse(readFileSync(join(localeDir, name), 'utf8'))?.meta
    } catch (error) {
      check(false, `${label} parses`, error instanceof Error ? error.message : String(error))
      continue
    }
    check(typeof meta?.title === 'string' && meta.title.trim() !== '', `${label} has meta.title`)
    check(
      typeof meta?.description === 'string' && meta.description.length > 40,
      `${label} has a descriptive meta.description`,
    )

    const detail = meta?.detail
    if (detail === undefined) continue
    if (!check(typeof detail === 'string' && !detail.startsWith('/') && !detail.includes('..'), `${label} meta.detail is a relative path`, String(detail))) continue
    const detailPath = resolve(ROOT, detail)
    if (!check(isFile(detailPath), `${label} detail document exists`, detail)) continue

    // DSH renders exactly one feature image per detail page.
    const lines = readFileSync(detailPath, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(line => line !== '')
    check(lines.length === 1, `${label} detail document is a single image line`, `${lines.length} line(s)`)
    const image = /^!\[[^\]]*\]\(([^)\s]+)\)$/.exec(lines[0] ?? '')
    if (!check(image !== null, `${label} detail line is a markdown image`)) continue
    const imagePath = resolve(dirname(detailPath), image[1])
    if (!check(isFile(imagePath), `${label} detail image exists`, image[1])) continue
    const imageBytes = statSync(imagePath).size
    check(imageBytes <= DETAIL_IMAGE_MAX_BYTES, `${label} detail image is within size budget`, `${imageBytes} bytes`)
  }

  // ----------------------------------------------------------------- icon
  const iconPath = join(ROOT, 'icon.svg')
  if (check(isFile(iconPath), 'icon.svg exists')) {
    const bytes = statSync(iconPath).size
    check(bytes <= ICON_MAX_BYTES, 'icon.svg is under 256 KiB', `${bytes} bytes`)
    const head = readFileSync(iconPath, 'utf8').replace(/^\uFEFF/, '').trimStart()
    check(head.startsWith('<svg'), 'icon.svg starts with an <svg> element')
  }

  // ---------------------------------------------------------------- docs
  check(isFile(join(ROOT, 'README.md')), 'README.md exists')
  check(isFile(join(ROOT, 'LICENSE')), 'LICENSE exists')
}

// ------------------------------------------------------------- secret scan
const SECRET_PATTERNS = [
  ['OpenAI-style key', /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ['GitHub PAT (classic)', /\bghp_[A-Za-z0-9]{30,}\b/],
  ['GitHub PAT (fine-grained)', /\bgithub_pat_[A-Za-z0-9_]{40,}\b/],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
  ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['Assigned credential', /\b(?:api[_-]?key|apikey|secret|password|auth[_-]?token)\b\s*[:=]\s*['"][^'"\s]{16,}['"]/i],
  ['Bearer token literal', /\bBearer\s+[A-Za-z0-9._-]{20,}\b/],
]

const scanned = walk(ROOT).filter(file => {
  const rel = relative(ROOT, file).split(sep).join('/')
  return !/\.(?:png|jpe?g|webp|gif|ico|woff2?|ttf)$/i.test(rel)
})

const hits = []
for (const file of scanned) {
  if (statSync(file).size > 2 * 1024 * 1024) continue
  const text = readFileSync(file, 'utf8')
  for (const [label, pattern] of SECRET_PATTERNS) {
    const match = pattern.exec(text)
    if (match !== null) hits.push(`${relative(ROOT, file).split(sep).join('/')}: ${label}`)
  }
}

check(hits.length === 0, `no secret patterns in ${scanned.length} scanned files`, hits.join('; '))

const strayEnv = scanned.filter(file => /(^|\/)\.env(\.|$)/.test(relative(ROOT, file).split(sep).join('/')))
check(strayEnv.length === 0, 'no .env files in the tree', strayEnv.join(', '))

// ---------------------------------------------------------------- summary
console.log('')
if (failures === 0) {
  console.log(`PASS — ${checks} checks`)
} else {
  console.log(`FAIL — ${failures} of ${checks} checks failed`)
  process.exitCode = 1
}