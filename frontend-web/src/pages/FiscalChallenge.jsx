import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Check, ChevronRight, CircleHelp, Medal, RotateCcw, Sparkles, Trophy, X } from 'lucide-react'
import {
  getFiscalChallengeLeaderboard,
  getMyFiscalChallengeData,
  startFiscalChallenge,
  submitFiscalChallengeAnswer,
} from '../firebase/fiscalChallenge.js'

const LEVELS = [
  { id: 'beginner', label: 'Débutant', subtitle: 'Les notions fondamentales', color: 'emerald' },
  { id: 'intermediate', label: 'Intermédiaire', subtitle: 'Mises en situation et calculs', color: 'violet' },
]

const levelLabel = (level) => LEVELS.find((item) => item.id === level)?.label || level
const formatDate = (date) => (date ? new Date(date).toLocaleDateString('fr-FR') : '—')

function FiscalChallenge() {
  const navigate = useNavigate()
  const [phase, setPhase] = useState('choose')
  const [selectedLevel, setSelectedLevel] = useState('beginner')
  const [dashboard, setDashboard] = useState(null)
  const [leaderboard, setLeaderboard] = useState(null)
  const [run, setRun] = useState(null)
  const [selectedOptions, setSelectedOptions] = useState([])
  const [feedback, setFeedback] = useState(null)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([getMyFiscalChallengeData(), getFiscalChallengeLeaderboard('beginner')])
      .then(([myData, board]) => {
        if (!active) return
        setDashboard(myData)
        setLeaderboard(board)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Impossible de charger le Défi Fiscal.')
      })
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [])

  async function chooseLevel(level) {
    setSelectedLevel(level)
    setPhase('rules')
    setError('')
    try {
      setLeaderboard(await getFiscalChallengeLeaderboard(level))
    } catch (requestError) {
      setError(requestError.message || 'Le classement est momentanément indisponible.')
    }
  }

  async function beginRun() {
    setBusy(true)
    setError('')
    try {
      const newRun = await startFiscalChallenge(selectedLevel)
      setRun(newRun)
      setSelectedOptions([])
      setFeedback(null)
      setResult(null)
      setPhase('play')
    } catch (requestError) {
      setError(requestError.message || 'Impossible de démarrer la partie.')
    } finally {
      setBusy(false)
    }
  }

  function toggleOption(optionId) {
    if (feedback) return
    setSelectedOptions((current) => {
      if (run.question.type === 'multiple') {
        return current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId]
      }
      return [optionId]
    })
  }

  async function validateAnswer() {
    if (!selectedOptions.length || busy || !run || feedback) return
    setBusy(true)
    setError('')
    try {
      const response = await submitFiscalChallengeAnswer(run.runId, run.question.id, selectedOptions)
      setFeedback(response.feedback)
      if (response.result) setResult(response.result)
      else setRun((current) => ({ ...current, nextQuestion: response.nextQuestion, nextQuestionNumber: response.questionNumber }))
    } catch (requestError) {
      setError(requestError.message || 'Impossible de valider cette réponse.')
    } finally {
      setBusy(false)
    }
  }

  function continueAfterFeedback() {
    if (result) {
      setPhase('result')
      Promise.all([getMyFiscalChallengeData(), getFiscalChallengeLeaderboard(selectedLevel)])
        .then(([myData, board]) => {
          setDashboard(myData)
          setLeaderboard(board)
        })
        .catch((requestError) => setError(requestError.message || 'Impossible d’actualiser tes résultats.'))
      return
    }
    setRun((current) => ({
      ...current,
      question: current.nextQuestion,
      questionNumber: current.nextQuestionNumber,
      nextQuestion: null,
      nextQuestionNumber: null,
    }))
    setSelectedOptions([])
    setFeedback(null)
  }

  function replay() {
    setRun(null)
    setFeedback(null)
    setResult(null)
    setSelectedOptions([])
    setError('')
    setPhase('rules')
  }

  const answeredCount = feedback ? run.questionNumber : run?.questionNumber - 1
  const progress = run ? `${Math.max(0, answeredCount) * 10}%` : '0%'
  const bestScore = selectedLevel === 'beginner' ? dashboard?.stats.bestBeginner : dashboard?.stats.bestIntermediate

  return (
    <div className="min-h-svh bg-surface-soft pb-24">
      <header className="flex items-center gap-3 border-b border-ink/8 px-4 py-3">
        <button
          type="button"
          onClick={() => (phase === 'choose' ? navigate('/jeux') : phase === 'play' ? navigate('/jeux') : setPhase('choose'))}
          className="flex h-9 w-9 items-center justify-center rounded-full text-ink/80 transition hover:bg-ink/5"
          aria-label="Retour"
        >
          <ArrowLeft size={18} strokeWidth={2} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-300">Fiscalité et paie</p>
          <h1 className="truncate font-display text-lg font-bold text-ink">Défi Fiscal</h1>
        </div>
        {dashboard && (
          <span className="flex items-center gap-1.5 rounded-full bg-gold/15 px-3 py-1 text-sm font-bold text-ink">
            <Sparkles size={15} className="text-amber-500" /> {dashboard.stats.totalXp} XP
          </span>
        )}
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-5">
        {error && (
          <div role="alert" className="mb-4 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mx-auto mt-16 h-9 w-9 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" role="status" aria-label="Chargement" />
        ) : (
          <AnimatePresence mode="wait">
            {phase === 'choose' && (
              <motion.section key="choose" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <div className="rounded-[28px] bg-gradient-to-br from-emerald-950 via-emerald-800 to-teal-600 p-6 text-white shadow-xl shadow-emerald-950/15">
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-200">Mini-jeu pédagogique</p>
                  <h2 className="mt-2 font-display text-3xl font-black">Teste tes connaissances</h2>
                  <p className="mt-2 max-w-lg text-sm leading-6 text-white/80">
                    Fiscalité et gestion de la paie au Gabon : choisis ton niveau et apprends grâce aux corrections.
                  </p>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-white/12 p-3">
                      <p className="text-2xl font-black">10</p>
                      <p className="text-xs text-white/75">questions par partie</p>
                    </div>
                    <div className="rounded-2xl bg-white/12 p-3">
                      <p className="text-2xl font-black">100</p>
                      <p className="text-xs text-white/75">points maximum</p>
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {LEVELS.map((level) => {
                    const personalBest = level.id === 'beginner' ? dashboard?.stats.bestBeginner : dashboard?.stats.bestIntermediate
                    return (
                      <button
                        key={level.id}
                        type="button"
                        onClick={() => chooseLevel(level.id)}
                        className="rounded-2xl border border-ink/8 bg-surface p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600"
                      >
                        <div className="flex items-center gap-3">
                          <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${level.id === 'beginner' ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-violet-500/12 text-violet-700 dark:text-violet-300'}`}>
                            <Medal size={21} />
                          </span>
                          <span className="flex-1">
                            <span className="block font-display text-lg font-bold text-ink">{level.label}</span>
                            <span className="block text-xs text-ink-soft/70">{level.subtitle}</span>
                          </span>
                          <ChevronRight size={18} className="text-ink-soft/50" />
                        </div>
                        <p className="mt-4 text-xs font-medium text-ink-soft/70">10 questions · 10 points par bonne réponse</p>
                        <p className="mt-2 text-sm font-semibold text-ink">Meilleur score : {personalBest || 0}/100</p>
                      </button>
                    )
                  })}
                </div>

                <LeaderboardPanel leaderboard={leaderboard} level="beginner" />
                <HistoryPanel history={dashboard?.history || []} />
                <SourceNotice />
              </motion.section>
            )}

            {phase === 'rules' && (
              <motion.section key="rules" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <div className="rounded-[28px] bg-surface p-5 shadow-sm">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-300">Niveau sélectionné</p>
                  <h2 className="mt-1 font-display text-2xl font-black text-ink">{levelLabel(selectedLevel)}</h2>
                  <ul className="mt-5 space-y-3 text-sm text-ink-soft/80">
                    <li className="flex gap-2"><Check size={17} className="shrink-0 text-emerald-600" /> 10 questions, affichées une par une.</li>
                    <li className="flex gap-2"><Check size={17} className="shrink-0 text-emerald-600" /> Valide chaque réponse pour voir la correction et son explication.</li>
                    <li className="flex gap-2"><Check size={17} className="shrink-0 text-emerald-600" /> Chaque bonne réponse rapporte 10 points et 10 XP, calculés par le serveur.</li>
                    <li className="flex gap-2"><CircleHelp size={17} className="shrink-0 text-emerald-600" /> Les questions peuvent être à choix unique, choix multiples, vrai/faux ou calcul.</li>
                  </ul>
                  <div className="mt-5 rounded-2xl bg-amber-500/10 p-3 text-xs leading-5 text-ink-soft/80">
                    Ce jeu est pédagogique : les taux et règles présentés ne garantissent pas leur conformité à la réglementation actuellement en vigueur au Gabon.
                  </div>
                  <p className="mt-4 text-sm text-ink-soft/70">Ton meilleur score à ce niveau : <strong className="text-ink">{bestScore || 0}/100</strong></p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={beginRun}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 py-3.5 font-display font-bold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                  >
                    {busy ? 'Préparation…' : 'Commencer la partie'}
                    {!busy && <ChevronRight size={18} />}
                  </button>
                </div>
                <LeaderboardPanel leaderboard={leaderboard} level={selectedLevel} />
              </motion.section>
            )}

            {phase === 'play' && run && (
              <motion.section key="play" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
                <div className="mb-4 flex items-center justify-between text-sm font-semibold text-ink-soft/70">
                  <span>{levelLabel(selectedLevel)}</span>
                  <span>Question {run.questionNumber} / 10</span>
                </div>
                <div className="mb-5 h-2.5 overflow-hidden rounded-full bg-ink/10">
                  <motion.div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" animate={{ width: progress }} transition={{ duration: 0.35 }} />
                </div>

                <div className="rounded-[28px] bg-surface p-5 shadow-sm sm:p-6">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-300">
                    {run.question.type === 'multiple' ? 'Plusieurs réponses possibles' : run.question.type === 'true_false' ? 'Vrai ou faux' : run.question.type === 'calculation' ? 'Exercice de calcul' : 'Choix unique'}
                  </p>
                  <h2 className="mt-2 font-display text-xl font-bold leading-snug text-ink sm:text-2xl">{run.question.prompt}</h2>
                  <div className="mt-5 space-y-2.5">
                    {run.question.options.map((option) => {
                      const chosen = selectedOptions.includes(option.id)
                      const isCorrect = feedback?.correctOptionIds.includes(option.id)
                      const isWrongSelection = feedback && chosen && !isCorrect
                      const resultStyle = feedback
                        ? isCorrect
                          ? 'border-emerald-500 bg-emerald-500/10 text-ink'
                          : isWrongSelection
                            ? 'border-red-500 bg-red-500/10 text-ink'
                            : 'border-ink/8 bg-surface text-ink-soft/65'
                        : chosen
                          ? 'border-emerald-600 bg-emerald-500/10 text-ink ring-1 ring-emerald-600/25'
                          : 'border-ink/10 bg-surface text-ink hover:border-emerald-500/50 hover:bg-emerald-500/[0.04]'
                      return (
                        <button
                          key={option.id}
                          type="button"
                          disabled={!!feedback}
                          aria-pressed={chosen}
                          onClick={() => toggleOption(option.id)}
                          className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left text-sm transition ${resultStyle}`}
                        >
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${chosen ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-ink/20 text-ink-soft/70'}`}>
                            {feedback && isCorrect ? <Check size={15} strokeWidth={3} /> : feedback && isWrongSelection ? <X size={14} /> : String.fromCharCode(65 + run.question.options.indexOf(option))}
                          </span>
                          <span className="flex-1">{option.text}</span>
                          {feedback && isCorrect && <Check size={17} className="text-emerald-600" />}
                        </button>
                      )
                    })}
                  </div>

                  {feedback ? (
                    <div className={`mt-4 rounded-2xl p-4 ${feedback.correct ? 'bg-emerald-500/10' : 'bg-amber-500/10'}`} aria-live="polite">
                      <p className="font-display font-bold text-ink">{feedback.correct ? 'Bonne réponse !' : 'Pas tout à fait.'}</p>
                      {!feedback.correct && (
                        <p className="mt-1 text-sm text-ink-soft/80">
                          Réponse attendue : {run.question.options.filter((option) => feedback.correctOptionIds.includes(option.id)).map((option) => option.text).join(' · ')}
                        </p>
                      )}
                      <p className="mt-2 text-sm leading-6 text-ink-soft/80">{feedback.explanation}</p>
                      <button
                        type="button"
                        onClick={continueAfterFeedback}
                        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-700 px-4 py-3 font-display font-bold text-white transition hover:bg-emerald-800"
                      >
                        {result ? 'Voir mon résultat' : 'Question suivante'} <ChevronRight size={17} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!selectedOptions.length || busy}
                      onClick={validateAnswer}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 py-3.5 font-display font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {busy ? 'Vérification…' : 'Valider ma réponse'} <Check size={17} />
                    </button>
                  )}
                  <p className="mt-3 text-center text-xs text-ink-soft/55">
                    Référence pédagogique : {run.question.sourceReference}
                  </p>
                </div>
              </motion.section>
            )}

            {phase === 'result' && result && (
              <motion.section key="result" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
                <div className="rounded-[28px] bg-gradient-to-br from-emerald-950 via-emerald-800 to-teal-600 p-6 text-center text-white shadow-xl shadow-emerald-950/15">
                  <Trophy size={36} className="mx-auto text-lime-200" />
                  <p className="mt-3 text-xs font-bold uppercase tracking-[0.18em] text-lime-200">{levelLabel(result.level)} · partie terminée</p>
                  <p className="mt-2 font-display text-5xl font-black">{result.score}<span className="text-2xl text-white/70">/100</span></p>
                  <p className="mt-2 text-sm text-white/80">{result.correctCount} bonne{result.correctCount === 1 ? '' : 's'} réponse{result.correctCount === 1 ? '' : 's'} sur 10 · {result.percentage} %</p>
                  <div className="mt-5 flex justify-center gap-3">
                    <span className="rounded-full bg-white/15 px-4 py-2 text-sm font-bold">+{result.xpEarned} XP</span>
                    <span className="rounded-full bg-white/15 px-4 py-2 text-sm font-bold">Record : {result.bestScore}/100</span>
                  </div>
                  {result.isNewBest && <p className="mt-3 text-sm font-bold text-lime-200">Nouveau meilleur score !</p>}
                </div>

                <div className="mt-5 flex gap-3">
                  <button type="button" onClick={replay} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-emerald-700 px-4 py-3 font-display font-bold text-white hover:bg-emerald-800">
                    <RotateCcw size={17} /> Rejouer
                  </button>
                  <button type="button" onClick={() => navigate('/jeux')} className="flex flex-1 items-center justify-center rounded-full border border-ink/10 bg-surface px-4 py-3 font-display font-bold text-ink hover:bg-ink/5">
                    Autres jeux
                  </button>
                </div>

                <div className="mt-6">
                  <h2 className="font-display text-lg font-bold text-ink">Corrections de la partie</h2>
                  <ol className="mt-3 space-y-3">
                    {result.review.map((item, index) => (
                      <li key={item.question.id} className={`rounded-2xl border bg-surface p-4 ${item.correct ? 'border-emerald-500/20' : 'border-amber-500/25'}`}>
                        <div className="flex items-start gap-2">
                          <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${item.correct ? 'bg-emerald-500/12 text-emerald-700' : 'bg-amber-500/15 text-amber-700'}`}>
                            {item.correct ? <Check size={14} /> : <X size={14} />}
                          </span>
                          <div>
                            <p className="text-sm font-bold text-ink">{index + 1}. {item.question.prompt}</p>
                            <p className="mt-1 text-sm text-ink-soft/75">
                              Réponse correcte : {item.question.options.filter((option) => item.correctOptionIds.includes(option.id)).map((option) => option.text).join(' · ')}
                            </p>
                            <p className="mt-2 text-sm leading-5 text-ink-soft/70">{item.explanation}</p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
                <SourceNotice />
              </motion.section>
            )}
          </AnimatePresence>
        )}
      </main>
    </div>
  )
}

function LeaderboardPanel({ leaderboard, level }) {
  return (
    <section className="mt-5 rounded-2xl bg-surface p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Trophy size={18} className="text-amber-500" />
        <h2 className="flex-1 font-display font-bold text-ink">Classement · {levelLabel(level)}</h2>
      </div>
      {!leaderboard ? (
        <p className="mt-3 text-sm text-ink-soft/60">Classement indisponible pour le moment.</p>
      ) : leaderboard.top.length ? (
        <ol className="mt-3 space-y-2">
          {leaderboard.top.slice(0, 5).map((entry) => (
            <li key={`${entry.rank}-${entry.displayName}`} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${entry.isMe ? 'bg-emerald-500/10' : 'bg-ink/[0.03]'}`}>
              <span className="w-6 text-center text-sm font-black text-ink-soft/70">{entry.rank}</span>
              <span className="flex-1 truncate text-sm font-semibold text-ink">{entry.displayName}{entry.isMe ? ' (toi)' : ''}</span>
              <span className="text-sm font-bold tabular-nums text-ink">{entry.score}/100</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-ink-soft/60">Pas encore de score. Lance la première partie !</p>
      )}
      {leaderboard?.me && !leaderboard.top.some((entry) => entry.isMe) && (
        <p className="mt-3 border-t border-ink/8 pt-3 text-sm text-ink-soft/75">
          Ton rang : <strong className="text-ink">#{leaderboard.me.rank}</strong> · {leaderboard.me.score}/100
        </p>
      )}
    </section>
  )
}

function HistoryPanel({ history }) {
  return (
    <section className="mt-4 rounded-2xl bg-surface p-4 shadow-sm">
      <h2 className="font-display font-bold text-ink">Mes dernières parties</h2>
      {history.length ? (
        <ul className="mt-3 divide-y divide-ink/8">
          {history.slice(0, 5).map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="flex-1 font-medium text-ink">{levelLabel(item.level)} · {item.correctCount}/10</span>
              <span className="font-bold tabular-nums text-ink">{item.score}/100</span>
              <span className="text-xs text-ink-soft/60">{formatDate(item.playedAt)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-soft/60">Tes résultats apparaîtront ici après ta première partie.</p>
      )}
    </section>
  )
}

function SourceNotice() {
  return (
    <p className="mt-5 rounded-2xl bg-amber-500/10 p-3 text-xs leading-5 text-ink-soft/70">
      Contenu pédagogique du Défi Fiscal BomaVibes. Les taux et règles présentés ne certifient pas la réglementation gabonaise actuellement en vigueur ; vérifie les sources officielles avant tout usage professionnel.
    </p>
  )
}

export default FiscalChallenge
