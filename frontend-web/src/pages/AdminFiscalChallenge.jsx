import { useEffect, useState } from 'react'
import { AlertCircle, Check, Save } from 'lucide-react'
import { fetchFiscalChallengeQuestionBank, saveFiscalChallengeQuestionBank } from '../firebase/admin.js'

function editableQuestions(questions) {
  return JSON.stringify(
    questions.map((question) => Object.fromEntries(Object.entries(question).filter(([key]) => key !== 'contentVersion'))),
    null,
    2,
  )
}

function AdminFiscalChallenge() {
  const [contentVersion, setContentVersion] = useState('')
  const [questionsJson, setQuestionsJson] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    fetchFiscalChallengeQuestionBank()
      .then((bank) => {
        if (!active) return
        setContentVersion(bank.contentVersion)
        setQuestionsJson(editableQuestions(bank.questions))
      })
      .catch((requestError) => active && setError(requestError.message || 'Impossible de charger la banque de questions.'))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [])

  async function save() {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const questions = JSON.parse(questionsJson)
      const result = await saveFiscalChallengeQuestionBank({ contentVersion, questions })
      setContentVersion(result.contentVersion)
      setMessage(`Banque enregistrée · version ${result.contentVersion} · ${result.questionCount} questions.`)
    } catch (requestError) {
      setError(requestError.message || 'Le JSON est invalide ou la banque a été refusée.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-300">Gestion pédagogique</p>
        <h1 className="mt-1 font-display text-2xl font-black text-ink">Défi Fiscal · Questions</h1>
        <p className="mt-2 text-sm leading-6 text-ink-soft/75">
          Modifie la banque structurée ci-dessous. Le serveur vérifie les 20 identifiants, les niveaux, les choix et les réponses correctes avant publication. Les parties déjà commencées conservent leur copie versionnée.
        </p>
      </header>

      <div className="mt-5 rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm leading-6 text-ink-soft/80">
        Les taux et règles de cette banque sont donnés à titre pédagogique et ne certifient pas leur actualité légale. Pour enregistrer une modification, incrémente la version de contenu. Ne retire pas les champs <code className="font-mono text-xs">sourceReference</code>, <code className="font-mono text-xs">explanation</code> ou <code className="font-mono text-xs">correctOptionIds</code>.
      </div>

      {error && (
        <p role="alert" className="mt-4 flex gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
          <AlertCircle size={18} className="shrink-0" /> {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-4 flex gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">
          <Check size={18} className="shrink-0" /> {message}
        </p>
      )}

      {loading ? (
        <p className="mt-8 text-sm text-ink-soft/60">Chargement de la banque…</p>
      ) : (
        <>
          <label className="mt-5 block text-sm font-semibold text-ink" htmlFor="fiscal-content-version">Version de contenu</label>
          <input
            id="fiscal-content-version"
            value={contentVersion}
            onChange={(event) => setContentVersion(event.target.value)}
            maxLength={50}
            className="mt-2 w-full rounded-xl border border-ink/10 bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-emerald-600"
          />

          <label className="mt-5 block text-sm font-semibold text-ink" htmlFor="fiscal-questions-json">Banque des 20 questions (JSON)</label>
          <textarea
            id="fiscal-questions-json"
            value={questionsJson}
            onChange={(event) => setQuestionsJson(event.target.value)}
            spellCheck="false"
            className="mt-2 min-h-[55vh] w-full rounded-2xl border border-ink/10 bg-surface p-4 font-mono text-xs leading-5 text-ink outline-none focus:border-emerald-600"
          />
          <button
            type="button"
            disabled={saving || !contentVersion.trim() || !questionsJson.trim()}
            onClick={save}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 py-3 font-display font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 sm:ml-auto sm:w-auto"
          >
            <Save size={17} /> {saving ? 'Enregistrement…' : 'Enregistrer la nouvelle version'}
          </button>
        </>
      )}
    </main>
  )
}

export default AdminFiscalChallenge
