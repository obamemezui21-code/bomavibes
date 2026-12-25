import { auth } from './config.js'

async function api(path, options = {}) {
  const user = auth.currentUser
  if (!user) throw new Error('Connecte-toi pour jouer au Défi Fiscal.')

  const idToken = await user.getIdToken()
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...options.headers,
    },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(body?.message || 'Une erreur est survenue.')
    error.status = response.status
    throw error
  }
  return body
}

export function startFiscalChallenge(level) {
  return api('/api/fiscal-challenge/start', {
    method: 'POST',
    body: JSON.stringify({ level }),
  })
}

export function submitFiscalChallengeAnswer(runId, questionId, selectedOptionIds) {
  return api('/api/fiscal-challenge/answer', {
    method: 'POST',
    body: JSON.stringify({ runId, questionId, selectedOptionIds }),
  })
}

export function getMyFiscalChallengeData() {
  return api('/api/fiscal-challenge/me')
}

export function getFiscalChallengeLeaderboard(level) {
  return api(`/api/fiscal-challenge/leaderboard?level=${encodeURIComponent(level)}`)
}
