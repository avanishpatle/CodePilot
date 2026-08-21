const FALLBACK_NOTICE = 'Demo/Fallback response. Gemini was not used.'

function annotate(result, reason) {
  return {
    ...result,
    source: 'fallback',
    fallbackNotice: FALLBACK_NOTICE,
    fallbackReason: reason,
  }
}

function suppliedPaths(files) {
  return files.map((file) => file.path)
}

function findFile(files, pattern) {
  return files.find((file) => pattern.test(file.path)) || null
}

function matchingLines(content, pattern, limit = 4) {
  return String(content || '')
    .split(/\r?\n/)
    .map((line, index) => ({ line: line.trim(), number: index + 1 }))
    .filter((entry) => pattern.test(entry.line))
    .slice(0, limit)
}

function collectObservations(files) {
  const observations = []

  for (const file of files) {
    const content = file.content || ''
    const path = file.path

    if (/jwt\.verify/.test(content)) {
      observations.push({
        path,
        kind: 'jwt-verify',
        detail: 'Verifies a JWT before allowing the request to continue.',
        lines: matchingLines(content, /jwt\.verify/),
      })
    }
    if (/jwt\.sign/.test(content)) {
      observations.push({
        path,
        kind: 'jwt-sign',
        detail: 'Signs a JWT during login.',
        lines: matchingLines(content, /jwt\.sign/),
      })
    }
    if (/JWT_SECRET/.test(content) && /your_super_secret/.test(content)) {
      observations.push({
        path,
        kind: 'hardcoded-secret',
        detail: 'Uses process.env.JWT_SECRET with a hardcoded fallback secret.',
        lines: matchingLines(content, /JWT_SECRET|your_super_secret/),
      })
    }
    if (/status\(401\)/.test(content)) {
      observations.push({
        path,
        kind: 'status-401',
        detail: 'Returns HTTP 401 on an authentication failure path.',
        lines: matchingLines(content, /status\(401\)/),
      })
    }
    if (/status\(403\)/.test(content) && /token|authoris|authoriz/i.test(content)) {
      observations.push({
        path,
        kind: 'status-403',
        detail: 'Returns HTTP 403 when token verification throws.',
        lines: matchingLines(content, /status\(403\)/),
      })
    }
    if (/header\(["']Authorization["']\)/.test(content)) {
      observations.push({
        path,
        kind: 'authorization-header',
        detail: 'Reads the Authorization header and rejects the request when it is missing.',
        lines: matchingLines(content, /Authorization/),
      })
    }
    if (/bcrypt\.compare/.test(content)) {
      observations.push({
        path,
        kind: 'password-compare',
        detail: 'Compares the submitted password with a stored hash.',
        lines: matchingLines(content, /bcrypt\.compare/),
      })
    }
  }

  return observations
}

function formatEvidence(observations) {
  if (observations.length === 0) {
    return 'No authentication-specific evidence was found in the supplied files.'
  }

  return observations
    .slice(0, 8)
    .map((item) => {
      const snippet = item.lines[0] ? ` Line ${item.lines[0].number}: ${item.lines[0].line}` : ''
      return `- ${item.path}: ${item.detail}${snippet}`
    })
    .join('\n')
}

export function buildFallbackChat({ question, files, reason }) {
  const observations = collectObservations(files)
  const authFile = findFile(files, /auth/i)
  const references = files
    .filter((file) => /auth|user|server\.js|login/i.test(file.path))
    .map((file) => ({ path: file.path }))

  const answer = [
    FALLBACK_NOTICE,
    '',
    '1. Direct answer',
    authFile
      ? `Authentication can fail in the supplied ${authFile.path} when the Authorization header is missing (401) or JWT verification throws (currently 403). Login can also return 401 for an incorrect password. A hardcoded JWT secret fallback can reject otherwise-valid tokens if sign and verify do not use the same secret.`
      : 'The supplied files do not include an obvious auth middleware. The answer below is limited to patterns found in the provided context.',
    '',
    '2. Reasoning/evidence',
    formatEvidence(observations),
    '',
    `Question analyzed: ${question}`,
    '',
    '3. Relevant file references',
    ...(references.length ? references.map((item) => `- ${item.path}`) : suppliedPaths(files).map((path) => `- ${path}`)),
    '',
    '4. Suggested next debugging step',
    'Confirm the client sends `Authorization: Bearer <token>` and that login and middleware use the same JWT_SECRET. This is a local Demo/Fallback response, not a Gemini response.',
  ].join('\n')

  return annotate(
    {
      answer,
      references: references.length ? references : files.slice(0, 4).map((file) => ({ path: file.path })),
    },
    reason
  )
}

export function buildFallbackDebug({ question, files, reason }) {
  const observations = collectObservations(files)
  const authFile = findFile(files, /auth/i)
  const controller = findFile(files, /usercontroller|authcontroller/i)
  const relevantFiles = [authFile, controller, findFile(files, /usermodel/i), findFile(files, /userroute/i)]
    .filter(Boolean)
    .map((file) => file.path)

  const missingHeader = observations.find((item) => item.kind === 'authorization-header')
  const verifyFail = observations.find((item) => item.kind === 'status-403' || item.kind === 'jwt-verify')
  const hardcoded = observations.find((item) => item.kind === 'hardcoded-secret')

  return annotate(
    {
      problem:
        question ||
        'Users receive 401 even with valid credentials.',
      likelyRootCause: hardcoded
        ? 'Login and auth middleware both fall back to a hardcoded JWT secret. If JWT_SECRET differs between processes, jwt.verify rejects a token that was just issued. Missing Bearer tokens also return 401 from auth middleware; password mismatches return 401 from login.'
        : 'The supplied auth code rejects requests with a missing Authorization header (401) or a token that jwt.verify cannot validate.',
      evidence: formatEvidence(observations),
      relevantFiles: relevantFiles.length ? relevantFiles : suppliedPaths(files).slice(0, 4),
      debuggingSteps: [
        'Inspect the actual status body: middleware returns 401 only when the Authorization header is missing.',
        missingHeader
          ? `Confirm the client sends Authorization on the failing request (${missingHeader.path}).`
          : 'Confirm the client sends an Authorization header.',
        verifyFail
          ? 'If a token is present, log jwt.verify errors. Expired or mismatched-secret tokens currently surface as 403 from the catch block.'
          : 'Check how failed token verification is handled.',
        'Compare the secret used by jwt.sign during login with the secret used by jwt.verify in middleware.',
      ],
      confidence: authFile ? 'medium' : 'low',
    },
    reason
  )
}

export function buildFallbackFix({ files, reason }) {
  const authFile = findFile(files, /authmiddleware|auth\.middleware|middleware\/auth/i)
  const changes = []

  if (authFile) {
    const shopCoOld = `    const verifiedToken = jwt.verify(token, process.env.JWT_SECRET || "your_super_secret_key_12345");
    req.user = verifiedToken;
    next();
  } catch (error) {
    return res.status(403).json({ msg: "Bad Authorisation! Token Expired!!!" });
  }`

    const shopCoNew = `    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ msg: "Server misconfigured: JWT_SECRET is missing." });
    }

    const verifiedToken = jwt.verify(token, process.env.JWT_SECRET);
    req.user = verifiedToken;
    next();
  } catch (error) {
    return res.status(401).json({
      msg: error.name === "TokenExpiredError" ? "Token expired. Please log in again." : "Invalid token.",
    });
  }`

    if (authFile.content.includes(shopCoOld)) {
      changes.push({
        path: authFile.path,
        oldCode: shopCoOld,
        newCode: shopCoNew,
        reason:
          'The hardcoded JWT fallback can reject valid tokens if login and middleware use different secrets. Token failures currently return 403 instead of a clear 401.',
      })
    } else {
      const secretLine = matchingLines(authFile.content, /JWT_SECRET\s*\|\|/, 1)[0]
      if (secretLine && authFile.content.includes(secretLine.line)) {
        changes.push({
          path: authFile.path,
          oldCode: secretLine.line,
          newCode: secretLine.line.replace(
            /process\.env\.JWT_SECRET\s*\|\|\s*["'][^"']+["']/,
            'process.env.JWT_SECRET'
          ),
          reason:
            'Remove the hardcoded JWT secret fallback so sign and verify use the same environment secret.',
        })
      }
    }
  }

  return annotate(
    {
      summary: changes.length
        ? 'Demo/Fallback response: proposed a focused auth middleware change from the supplied source. Gemini was not used.'
        : 'Demo/Fallback response: no safe verbatim snippet was found in the supplied files. Gemini was not used.',
      changes,
    },
    reason
  )
}
