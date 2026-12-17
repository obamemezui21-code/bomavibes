const TOKEN_KEY = 'school-attendance-token'

export function getSchoolAttendanceToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function saveSchoolAttendanceToken(token) {
  try {
    sessionStorage.setItem(TOKEN_KEY, token)
  } catch {
    // The session simply requires another login if storage is unavailable.
  }
}

export function clearSchoolAttendanceToken() {
  try {
    sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // The session is already gone in private browsing contexts.
  }
}

export async function schoolAttendanceCall(path, { method = 'GET', body, form, token = getSchoolAttendanceToken() } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`/api/school-attendance${path}`, {
    method,
    headers,
    body: form || (body !== undefined ? JSON.stringify(body) : undefined),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(data?.message || 'Une erreur est survenue dans le portail scolaire.')
    error.status = response.status
    throw error
  }
  return data
}
