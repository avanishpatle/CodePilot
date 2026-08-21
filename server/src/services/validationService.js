import { GitHubError } from '../utils/github.js'

const SAFE_SCRIPTS = ['test', 'lint', 'build']

function parsePackageScripts(files = []) {
  const packageFile = files.find((file) => {
    const name = file.path.split('/').pop()
    return name === 'package.json'
  })

  if (!packageFile?.content) {
    return { packagePath: null, scripts: {} }
  }

  try {
    const parsed = JSON.parse(packageFile.content)
    return {
      packagePath: packageFile.path,
      scripts: parsed.scripts && typeof parsed.scripts === 'object' ? parsed.scripts : {},
    }
  } catch {
    throw new GitHubError(
      `Unable to parse ${packageFile.path}. Treat repository files as untrusted input.`,
      400
    )
  }
}

export function validateAcceptedChanges({ files = [], changes = [] }) {
  const safeFiles = Array.isArray(files) ? files : []
  const safeChanges = Array.isArray(changes) ? changes : []
  const { packagePath, scripts } = parsePackageScripts(safeFiles)
  const detectedScripts = SAFE_SCRIPTS.filter((name) => typeof scripts[name] === 'string').map(
    (name) => ({
      name,
      command: name === 'test' ? 'npm test' : `npm run ${name}`,
    })
  )

  const staticChecks = []

  if (packagePath) {
    staticChecks.push({
      ok: true,
      message: `Found ${packagePath}.`,
    })
  } else {
    staticChecks.push({
      ok: false,
      message: 'No package.json was included in the current context.',
    })
  }

  for (const change of safeChanges) {
    if (!change?.path || !change.oldCode || !change.newCode) {
      staticChecks.push({
        ok: false,
        message: 'A proposed change is missing path, oldCode, or newCode.',
      })
      continue
    }

    const current = safeFiles.find((file) => file.path === change.path)
    if (!current) {
      staticChecks.push({
        ok: false,
        message: `"${change.path}" is not in the current in-memory context.`,
      })
      continue
    }

    if (!current.content.includes(change.oldCode)) {
      staticChecks.push({
        ok: false,
        message: `"${change.path}" no longer contains the expected old code.`,
      })
    } else {
      staticChecks.push({
        ok: true,
        message: `"${change.path}" still matches the accepted change.`,
      })
    }
  }

  return {
    success: staticChecks.every((check) => check.ok || check.message.includes('No package.json')),
    staticChecks,
    detectedScripts,
    wouldRun: detectedScripts.map((script) => script.command),
    executed: false,
    message:
      'Safe scripts were detected but not executed. CodePilot does not run untrusted repository commands automatically.',
  }
}
