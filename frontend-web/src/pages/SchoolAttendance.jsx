import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Camera, Check, ChevronDown, ClipboardList, DoorOpen, GraduationCap, LockKeyhole, QrCode, ShieldCheck, UserPlus, Users, X } from 'lucide-react'
import { clearSchoolAttendanceToken, getSchoolAttendanceToken, saveSchoolAttendanceToken, schoolAttendanceCall } from '../firebase/schoolAttendance.js'

const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50'
const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-ink/10 bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-ink/5 disabled:opacity-50'
const inputClass = 'w-full rounded-xl border border-ink/12 bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-violet-500'

function Field({ label, ...props }) {
  return (
    <label className="block space-y-1.5 text-sm font-medium text-ink">
      <span>{label}</span>
      <input className={inputClass} {...props} />
    </label>
  )
}

function FaceCapture({ onCapture, disabled, label = 'Capturer le visage' }) {
  const videoRef = useRef(null)
  const [stream, setStream] = useState(null)
  const [cameraError, setCameraError] = useState('')

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream
    return () => stream?.getTracks().forEach((track) => track.stop())
  }, [stream])

  async function startCamera() {
    setCameraError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('La caméra n’est pas disponible dans ce navigateur.')
      const next = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user' } })
      setStream(next)
      if (videoRef.current) videoRef.current.srcObject = next
    } catch (error) {
      setCameraError(error.message || 'Impossible d’ouvrir la caméra. Vérifie les autorisations du navigateur.')
    }
  }

  async function capture() {
    const video = videoRef.current
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError('La caméra n’est pas encore prête.')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d').drawImage(video, 0, 0)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (!blob) {
      setCameraError('La capture n’a pas fonctionné. Réessaie.')
      return
    }
    stream?.getTracks().forEach((track) => track.stop())
    setStream(null)
    await onCapture(blob)
  }

  return (
    <div className="space-y-2">
      {stream ? (
        <div className="space-y-2">
          <video ref={videoRef} autoPlay playsInline muted className="aspect-video w-full rounded-2xl bg-black object-cover" />
          <button type="button" className={buttonClass} disabled={disabled} onClick={capture}>
            <Camera size={17} /> {label}
          </button>
        </div>
      ) : (
        <button type="button" className={secondaryClass} disabled={disabled} onClick={startCamera}>
          <Camera size={17} /> Ouvrir la caméra
        </button>
      )}
      {cameraError && <p role="alert" className="text-sm text-coral-600">{cameraError}</p>}
    </div>
  )
}

function SchoolAttendance() {
  const location = useLocation()
  const qrToken = new URLSearchParams(location.search).get('qr')
  const [status, setStatus] = useState(null)
  const [member, setMember] = useState(null)
  const [token, setToken] = useState(() => getSchoolAttendanceToken())
  const [mode, setMode] = useState(() => (qrToken ? 'student' : 'teacher'))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [classes, setClasses] = useState([])
  const [students, setStudents] = useState([])
  const [sessions, setSessions] = useState([])
  const [selectedClassId, setSelectedClassId] = useState('')
  const [selectedSession, setSelectedSession] = useState(null)
  const [attendance, setAttendance] = useState([])
  const [qrImage, setQrImage] = useState('')
  const [qrExpiresAt, setQrExpiresAt] = useState(0)
  const [faceConsent, setFaceConsent] = useState(false)
  const [faceMatch, setFaceMatch] = useState(null)
  const [forms, setForms] = useState({ setupKey: '', schoolName: '', teacherName: '', email: '', password: '', studentCode: '', claimCode: '' })
  const [newStudentCode, setNewStudentCode] = useState(null)
  const qrAttempted = useRef(false)

  async function call(path, options = {}) {
    return schoolAttendanceCall(path, { ...options, token })
  }

  async function perform(action) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      return await action()
    } catch (caught) {
      setError(caught.message || 'Une erreur est survenue. Réessaie.')
      return null
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    schoolAttendanceCall('/status', { token: null })
      .then(setStatus)
      .catch((caught) => {
        setError(caught.message)
        setStatus({ configured: false, setupAvailable: false, faceAvailable: false })
      })
  }, [])

  useEffect(() => {
    if (!token) return
    schoolAttendanceCall('/me', { token })
      .then((data) => setMember(data.member))
      .catch((caught) => {
        clearSchoolAttendanceToken()
        setToken(null)
        setMember(null)
        setError(caught.message)
      })
  }, [token])

  useEffect(() => {
    if (member?.kind !== 'teacher') return
    Promise.all([
      call('/classes').then((data) => {
        setClasses(data.classes)
        if (!selectedClassId && data.classes[0]) setSelectedClassId(data.classes[0].id)
      }),
      call('/sessions').then((data) => setSessions(data.sessions)),
    ]).catch((caught) => setError(caught.message))
  // The token and role identify the signed-in school account.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.kind, token])

  useEffect(() => {
    if (member?.kind !== 'teacher' || !selectedClassId) return
    call(`/students?classId=${encodeURIComponent(selectedClassId)}`)
      .then((data) => setStudents(data.students))
      .catch((caught) => setError(caught.message))
  // The token and class identify the roster.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.kind, selectedClassId, token])

  useEffect(() => {
    if (member?.kind !== 'teacher' || selectedSession?.status !== 'open') return
    const timer = setInterval(() => {
      schoolAttendanceCall(`/sessions/${selectedSession.id}`, { token })
        .then((data) => {
          setSelectedSession(data.session)
          setAttendance(data.attendance)
        })
        .catch((caught) => setError(caught.message))
    }, 5000)
    return () => clearInterval(timer)
  }, [member?.kind, selectedSession?.id, selectedSession?.status, token])

  useEffect(() => {
    if (member?.kind !== 'student' || !qrToken || qrAttempted.current) return
    qrAttempted.current = true
    perform(async () => {
      const result = await call('/student/attendance/qr', { method: 'POST', body: { token: qrToken } })
      setNotice(result.alreadyPresent ? 'Ta présence était déjà enregistrée.' : 'Présence enregistrée avec le QR de la séance.')
    })
  // A QR token is handled once after the student signs in.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.kind, qrToken, token])

  function setField(name) {
    return (event) => setForms((current) => ({ ...current, [name]: event.target.value }))
  }

  async function authenticate(path, payload) {
    const result = await perform(() => schoolAttendanceCall(path, { method: 'POST', body: payload, token: null }))
    if (!result) return
    try {
      saveSchoolAttendanceToken(result.token)
      setToken(result.token)
      setMember(result.member)
      setError('')
      setNotice(`Bienvenue ${result.member.name}.`)
    } catch {
      setError('Impossible de conserver la session dans ce navigateur. Autorise le stockage de session puis reconnecte-toi.')
    }
  }

  function logout() {
    clearSchoolAttendanceToken()
    setToken(null)
    setMember(null)
    setSelectedSession(null)
    setAttendance([])
    setQrImage('')
    qrAttempted.current = false
  }

  async function refreshSession(sessionId) {
    const result = await call(`/sessions/${sessionId}`)
    setSelectedSession(result.session)
    setAttendance(result.attendance)
    setFaceMatch(null)
  }

  async function openSession(session) {
    await perform(() => refreshSession(session.id))
  }

  async function makeQr() {
    if (!selectedSession) return
    const result = await perform(() => call(`/sessions/${selectedSession.id}/qr`, { method: 'POST', body: {} }))
    if (!result) return
    const qrModule = await import('qrcode')
    const QRCode = qrModule.default ?? qrModule
    const url = new URL('/ecole', window.location.origin)
    url.searchParams.set('qr', result.token)
    setQrImage(await QRCode.toDataURL(url.toString(), { width: 360, margin: 1 }))
    setQrExpiresAt(result.expiresAt)
  }

  async function captureStudentFace(blob) {
    const form = new FormData()
    form.append('photo', blob, 'face.jpg')
    form.append('guardianConsent', 'true')
    const result = await perform(() => call('/student/face', { method: 'POST', form }))
    if (result) {
      setMember((current) => ({ ...current, faceEnabled: true }))
      setFaceConsent(false)
      setNotice(result.message)
      if (status) setStatus({ ...status, faceAvailable: true })
    }
  }

  async function removeStudentFace() {
    const result = await perform(() => call('/student/face', { method: 'DELETE' }))
    if (result) {
      setMember((current) => ({ ...current, faceEnabled: false }))
      setNotice('Le gabarit facial a été supprimé. Tu peux toujours pointer par QR.')
    }
  }

  async function captureTeacherFace(blob) {
    if (!selectedSession) return
    const form = new FormData()
    form.append('photo', blob, 'face.jpg')
    const result = await perform(() => call(`/sessions/${selectedSession.id}/face-match`, { method: 'POST', form }))
    if (result) {
      setFaceMatch(result)
      if (!result.matched) setNotice(result.message)
    }
  }

  async function markAttendance(studentId, nextStatus, method = 'manual') {
    const result = await perform(() =>
      call(`/sessions/${selectedSession.id}/attendance`, { method: 'POST', body: { studentId, status: nextStatus, method } }),
    )
    if (result) {
      await refreshSession(selectedSession.id)
      setNotice(`${result.status === 'present' ? 'Présence' : result.status === 'excused' ? 'Absence excusée' : 'Absence'} enregistrée.`)
    }
  }

  async function addClass(event) {
    event.preventDefault()
    const form = event.currentTarget
    const result = await perform(() => call('/classes', { method: 'POST', body: { name: form.name.value, grade: form.grade.value } }))
    if (result) {
      setClasses((current) => [...current, result])
      setSelectedClassId(result.id)
      form.reset()
      setNotice('Classe créée.')
    }
  }

  async function addStudent(event) {
    event.preventDefault()
    const form = event.currentTarget
    const result = await perform(() => call('/students', { method: 'POST', body: { name: form.name.value, classId: selectedClassId } }))
    if (result) {
      setStudents((current) => [...current, result].sort((a, b) => a.name.localeCompare(b.name, 'fr')))
      setNewStudentCode(result)
      form.reset()
    }
  }

  async function setStudentFaceApproval(student, approved) {
    const result = await perform(() =>
      call(`/students/${student.id}/face-approval`, { method: 'PATCH', body: { approved } }),
    )
    if (result) {
      setStudents((current) => current.map((item) => (item.id === student.id ? { ...item, faceApproved: result.approved, faceEnabled: result.approved ? item.faceEnabled : false } : item)))
      setNotice(approved ? `Accord parental vérifié pour ${student.name}.` : `Option faciale désactivée pour ${student.name}.`)
    }
  }

  async function createSession(event) {
    event.preventDefault()
    const form = event.currentTarget
    const result = await perform(() => call('/sessions', { method: 'POST', body: { classId: selectedClassId, subject: form.subject.value } }))
    if (result) {
      setSessions((current) => [result, ...current])
      await refreshSession(result.id)
      form.reset()
    }
  }

  async function closeSession() {
    if (!selectedSession) return
    const result = await perform(() => call(`/sessions/${selectedSession.id}/close`, { method: 'POST', body: {} }))
    if (result) {
      await refreshSession(selectedSession.id)
      setSessions((current) => current.map((item) => (item.id === result.id ? { ...item, status: 'closed' } : item)))
      setQrImage('')
      setNotice('Séance clôturée.')
    }
  }

  async function addTeacher(event) {
    event.preventDefault()
    const form = event.currentTarget
    const result = await perform(() => call('/teachers', { method: 'POST', body: { name: form.name.value, email: form.email.value, password: form.password.value } }))
    if (result) {
      form.reset()
      setNotice(`Compte enseignant créé pour ${result.name}.`)
    }
  }

  if (!status) {
    return <main className="grid min-h-svh place-items-center bg-surface-soft p-6 text-sm text-ink-soft">Chargement du portail scolaire…</main>
  }

  return (
    <main className="min-h-svh bg-surface-soft px-4 py-6 text-ink sm:px-6">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-violet-600/10 text-violet-700"><GraduationCap size={25} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[.15em] text-violet-700">Module indépendant</p>
              <h1 className="font-display text-2xl font-bold">Présences scolaires</h1>
            </div>
          </div>
          {member && <button type="button" onClick={logout} className={secondaryClass}><DoorOpen size={16} /> Déconnexion</button>}
        </header>

        {error && <p role="alert" className="mb-4 rounded-xl border border-coral-500/20 bg-coral-500/8 p-3 text-sm text-coral-700">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/8 p-3 text-sm text-emerald-700">{notice}</p>}

        {!member && !status.configured && status.setupAvailable && (
          <section className="mx-auto max-w-xl rounded-3xl border border-ink/8 bg-surface p-5 shadow-sm">
            <h2 className="font-display text-xl font-bold">Initialiser le premier établissement</h2>
            <p className="mb-4 mt-2 text-sm text-ink-soft">La clé d’installation est configurée par l’administrateur du serveur et n’est utilisée qu’une fois.</p>
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); authenticate('/setup', { setupKey: forms.setupKey, schoolName: forms.schoolName, teacherName: forms.teacherName, email: forms.email, password: forms.password }) }}>
              <Field label="Clé d’installation" type="password" autoComplete="off" value={forms.setupKey} onChange={setField('setupKey')} required />
              <Field label="Nom de l’établissement" value={forms.schoolName} onChange={setField('schoolName')} required />
              <Field label="Nom du responsable" value={forms.teacherName} onChange={setField('teacherName')} required />
              <Field label="E-mail enseignant" type="email" autoComplete="username" value={forms.email} onChange={setField('email')} required />
              <Field label="Mot de passe (12 caractères minimum)" type="password" autoComplete="new-password" value={forms.password} onChange={setField('password')} required minLength={12} />
              <button className={buttonClass} disabled={busy}><LockKeyhole size={16} /> Créer le portail</button>
            </form>
          </section>
        )}

        {!member && status.configured && (
          <section className="mx-auto max-w-xl rounded-3xl border border-ink/8 bg-surface p-5 shadow-sm">
            <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-ink/5 p-1">
              <button type="button" onClick={() => setMode('teacher')} className={`rounded-xl px-3 py-2 text-sm font-semibold ${mode === 'teacher' ? 'bg-surface text-violet-700 shadow-sm' : 'text-ink-soft'}`}>Enseignant</button>
              <button type="button" onClick={() => setMode('student')} className={`rounded-xl px-3 py-2 text-sm font-semibold ${mode === 'student' ? 'bg-surface text-violet-700 shadow-sm' : 'text-ink-soft'}`}>Élève</button>
            </div>
            {mode === 'teacher' ? (
              <>
                <h2 className="font-display text-xl font-bold">Connexion enseignant</h2>
                <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); authenticate('/teacher/login', { email: forms.email, password: forms.password }) }}>
                  <Field label="E-mail" type="email" autoComplete="username" value={forms.email} onChange={setField('email')} required />
                  <Field label="Mot de passe" type="password" autoComplete="current-password" value={forms.password} onChange={setField('password')} required />
                  <button className={buttonClass} disabled={busy}><LockKeyhole size={16} /> Se connecter</button>
                </form>
              </>
            ) : (
              <>
                <h2 className="font-display text-xl font-bold">Connexion élève</h2>
                <p className="mt-1 text-sm text-ink-soft">{qrToken ? 'Après connexion, le QR de la séance sera validé automatiquement.' : 'Tu peux aussi ouvrir le lien QR fourni par ton enseignant.'}</p>
                <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); authenticate('/student/login', { studentCode: forms.studentCode, password: forms.password }) }}>
                  <Field label="Identifiant scolaire" value={forms.studentCode} onChange={setField('studentCode')} required autoComplete="username" />
                  <Field label="Mot de passe" type="password" value={forms.password} onChange={setField('password')} required autoComplete="current-password" />
                  <button className={buttonClass} disabled={busy}><LockKeyhole size={16} /> Se connecter</button>
                </form>
                <details className="mt-5 border-t border-ink/8 pt-4">
                  <summary className="cursor-pointer text-sm font-semibold text-violet-700">Activer un compte élève</summary>
                  <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); authenticate('/student/claim', { claimCode: forms.claimCode, password: forms.password }) }}>
                    <Field label="Code remis par l’établissement" value={forms.claimCode} onChange={setField('claimCode')} required autoComplete="one-time-code" />
                    <Field label="Créer un mot de passe (12 caractères minimum)" type="password" value={forms.password} onChange={setField('password')} required minLength={12} autoComplete="new-password" />
                    <button className={secondaryClass} disabled={busy}><Check size={16} /> Activer mon compte</button>
                  </form>
                </details>
              </>
            )}
          </section>
        )}

        {!member && !status.configured && !status.setupAvailable && (
          <section className="rounded-3xl border border-ink/8 bg-surface p-5 text-sm text-ink-soft">
            Le portail n’est pas initialisé. L’administrateur doit configurer <code>SCHOOL_ATTENDANCE_SETUP_KEY</code> sur le serveur.
          </section>
        )}

        {member?.kind === 'teacher' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink/8 bg-surface px-4 py-3">
              <p className="font-semibold">{member.name} <span className="ml-1 text-xs font-normal text-ink-soft">{member.role === 'admin' ? '· Responsable' : '· Enseignant'}</span></p>
              <span className="inline-flex items-center gap-1 text-xs text-ink-soft"><ShieldCheck size={15} /> Portail scolaire indépendant</span>
            </div>

            {member.role === 'admin' && (
              <details className="rounded-3xl border border-ink/8 bg-surface p-4">
                <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold"><UserPlus size={18} /> Créer un compte enseignant <ChevronDown size={16} className="ml-auto" /></summary>
                <form className="mt-4 grid gap-3 sm:grid-cols-3" onSubmit={addTeacher}>
                  <Field label="Nom" name="name" required />
                  <Field label="E-mail" name="email" type="email" required />
                  <Field label="Mot de passe temporaire (12 caractères minimum)" name="password" type="password" minLength={12} required />
                  <button className={secondaryClass + ' sm:col-span-3'} disabled={busy}><UserPlus size={16} /> Ajouter l’enseignant</button>
                </form>
              </details>
            )}

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,.8fr)]">
              <section className="space-y-4 rounded-3xl border border-ink/8 bg-surface p-4 sm:p-5">
                <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Users size={20} /> Classes et élèves</h2>
                <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={addClass}>
                  <Field label="Nouvelle classe" name="name" placeholder="Ex. 6e A" required />
                  <Field label="Niveau (facultatif)" name="grade" placeholder="Ex. 6e" />
                  <button className={buttonClass + ' self-end'} disabled={busy}>Créer</button>
                </form>
                {classes.length > 0 && (
                  <>
                    <label className="block space-y-1.5 text-sm font-medium">
                      <span>Classe</span>
                      <select className={inputClass} value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)}>
                        {classes.map((item) => <option key={item.id} value={item.id}>{item.name}{item.grade ? ` · ${item.grade}` : ''}</option>)}
                      </select>
                    </label>
                    <form className="grid gap-2 sm:grid-cols-[1fr_auto]" onSubmit={addStudent}>
                      <Field label="Ajouter un élève" name="name" placeholder="Nom et prénom" required disabled={!selectedClassId} />
                      <button className={secondaryClass + ' self-end'} disabled={busy || !selectedClassId}><UserPlus size={16} /> Ajouter</button>
                    </form>
                    <ul className="divide-y divide-ink/8">
                      {students.map((student) => (
                        <li key={student.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                          <span>{student.name} <span className="text-xs text-ink-soft">· {student.studentCode}</span></span>
                          <span className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                            {student.claimed ? (student.faceEnabled ? 'Compte activé · visage inscrit' : 'Compte activé') : 'Code d’activation à remettre'}
                            {student.claimed && <button type="button" className="font-semibold text-violet-700 underline" onClick={() => setStudentFaceApproval(student, !student.faceApproved)} disabled={busy}>{student.faceApproved ? 'Retirer autorisation faciale' : 'Accord parental vérifié'}</button>}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {newStudentCode && (
                      <div className="rounded-2xl border border-gold/30 bg-gold/10 p-3 text-sm">
                        <p className="font-bold">À remettre à {newStudentCode.name} (visible une seule fois)</p>
                        <p className="mt-1 font-mono text-lg tracking-wider">{newStudentCode.claimCode}</p>
                        <p className="mt-1 text-xs text-ink-soft">Identifiant scolaire : {newStudentCode.studentCode}. Le code expire dans 7 jours.</p>
                        <button type="button" className="mt-2 text-xs font-semibold underline" onClick={() => setNewStudentCode(null)}>Masquer le code</button>
                      </div>
                    )}
                  </>
                )}
              </section>

              <section className="space-y-4 rounded-3xl border border-ink/8 bg-surface p-4 sm:p-5">
                <h2 className="flex items-center gap-2 font-display text-lg font-bold"><ClipboardList size={20} /> Appel et séances</h2>
                <form className="space-y-3" onSubmit={createSession}>
                  <label className="block space-y-1.5 text-sm font-medium"><span>Classe de l’appel</span>
                    <select className={inputClass} value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)} required>
                      {classes.length ? classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>) : <option value="">Crée d’abord une classe</option>}
                    </select>
                  </label>
                  <Field label="Cours / motif" name="subject" defaultValue="Présence" required />
                  <button className={buttonClass} disabled={busy || !classes.length}><ClipboardList size={16} /> Démarrer l’appel</button>
                </form>
                <div className="space-y-2 border-t border-ink/8 pt-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">Séances récentes</p>
                  {sessions.map((session) => (
                    <button type="button" key={session.id} onClick={() => openSession(session)} className={`block w-full rounded-xl px-3 py-2 text-left text-sm ${selectedSession?.id === session.id ? 'bg-violet-600/10 text-violet-700' : 'bg-ink/5 hover:bg-ink/8'}`}>
                      <span className="font-semibold">{session.className} · {session.subject}</span>
                      <span className="block text-xs text-ink-soft">{session.status === 'open' ? 'En cours' : 'Clôturée'}</span>
                    </button>
                  ))}
                  {!sessions.length && <p className="text-xs text-ink-soft">Aucune séance pour le moment.</p>}
                </div>
              </section>
            </div>

            {selectedSession && (
              <section className="rounded-3xl border border-ink/8 bg-surface p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="font-display text-xl font-bold">{selectedSession.className} · {selectedSession.subject}</h2><p className="text-sm text-ink-soft">{attendance.filter((item) => item.status === 'present').length} présent(s) · {attendance.filter((item) => item.status === 'absent').length} absent(s)</p></div>
                  {selectedSession.status === 'open' && <button type="button" className={secondaryClass} onClick={closeSession} disabled={busy}>Clôturer</button>}
                </div>
                {selectedSession.status === 'open' && (
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="rounded-2xl border border-ink/8 p-3">
                      <h3 className="flex items-center gap-2 font-semibold"><QrCode size={18} /> Pointage QR des élèves</h3>
                      <p className="my-2 text-xs text-ink-soft">Affiche ce QR. Chaque élève le scanne avec son téléphone et se connecte au compte scolaire.</p>
                      <button type="button" className={secondaryClass} onClick={makeQr} disabled={busy}>Générer / actualiser QR (45 s)</button>
                      {qrImage && <div className="mt-3 text-center"><img src={qrImage} alt="QR temporaire de pointage" className="mx-auto w-56 rounded-xl border border-ink/10 p-2" /><p className="mt-1 text-xs text-ink-soft">Expire à {new Date(qrExpiresAt).toLocaleTimeString('fr-FR')}</p></div>}
                    </div>
                    <div className="rounded-2xl border border-ink/8 p-3">
                      <h3 className="flex items-center gap-2 font-semibold"><Camera size={18} /> Identification faciale supervisée</h3>
                      <p className="my-2 text-xs text-ink-soft">Capture un élève à la fois. Le système propose une correspondance à confirmer; QR et appel manuel restent disponibles.</p>
                      {status.faceAvailable ? <FaceCapture onCapture={captureTeacherFace} disabled={busy} label="Comparer avec la liste de la classe" /> : <p className="text-xs text-ink-soft">Modèle ou clé de chiffrement non configuré sur le serveur.</p>}
                      {faceMatch?.matched && (
                        <div className="mt-3 rounded-xl bg-emerald-500/8 p-3">
                          <p className="font-semibold">{faceMatch.name} · indice de similarité {Math.round(faceMatch.score * 100)}/100</p>
                          <p className="my-1 text-xs text-ink-soft">{faceMatch.message}</p>
                          <button type="button" className={buttonClass} disabled={busy} onClick={() => markAttendance(faceMatch.studentId, 'present', 'face')}><Check size={16} /> Confirmer présent</button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <ul className="mt-4 divide-y divide-ink/8">
                  {attendance.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div><p className="font-semibold">{item.studentName}</p><p className="text-xs text-ink-soft">{item.studentCode} · {item.method === 'qr' ? 'QR' : item.method === 'face' ? 'visage confirmé' : item.method === 'manual' ? 'manuel' : 'à pointer'}</p></div>
                      <div className="flex gap-1.5">
                        {['present', 'absent', 'excused'].map((value) => (
                          <button type="button" key={value} disabled={busy || selectedSession.status !== 'open'} onClick={() => markAttendance(item.studentId, value)} className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${item.status === value ? 'bg-violet-600 text-white' : 'bg-ink/5 text-ink-soft hover:bg-ink/10'}`}>
                            {value === 'present' ? 'Présent' : value === 'absent' ? 'Absent' : 'Excusé'}
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {member?.kind === 'student' && (
          <section className="mx-auto max-w-2xl space-y-5">
            <div className="rounded-3xl border border-ink/8 bg-surface p-5">
              <h2 className="font-display text-xl font-bold">Bonjour {member.name}</h2>
              <p className="mt-1 text-sm text-ink-soft">Identifiant scolaire : {member.studentCode}</p>
              {qrToken ? (
                <div className="mt-4 rounded-2xl bg-violet-600/8 p-4"><p className="flex items-center gap-2 font-semibold"><QrCode size={18} /> QR de séance détecté</p><p className="mt-1 text-sm text-ink-soft">Connecte-toi pour enregistrer ta présence. Le QR expire rapidement.</p></div>
              ) : (
                <p className="mt-4 rounded-2xl bg-ink/5 p-4 text-sm">Pour pointer, scanne le QR affiché par ton enseignant avec l’appareil photo de ton téléphone.</p>
              )}
            </div>
            <div className="rounded-3xl border border-ink/8 bg-surface p-5">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold"><ShieldCheck size={20} /> Reconnaissance faciale (facultative)</h2>
              <p className="my-2 text-sm text-ink-soft">Le visage n’est utilisé que pour comparer ta capture à la liste de ta classe. L’image n’est pas conservée; seul un gabarit chiffré est enregistré. Tu peux refuser ou retirer ton accord et pointer par QR ou manuellement.</p>
              {member.faceEnabled ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-500/8 p-3">
                  <span className="text-sm font-semibold text-emerald-700">Gabarit facial actif</span>
                  <button type="button" onClick={removeStudentFace} className={secondaryClass} disabled={busy}><X size={15} /> Supprimer mon gabarit</button>
                </div>
              ) : status.faceAvailable && member.faceApproved ? (
                <div className="space-y-3">
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1 accent-violet-600" checked={faceConsent} onChange={(event) => setFaceConsent(event.target.checked)} />
                    <span>Je confirme que mon parent ou représentant légal a donné son accord pour l’inscription facultative du gabarit facial chiffré.</span>
                  </label>
                  {faceConsent ? <FaceCapture onCapture={captureStudentFace} disabled={busy} label="Enregistrer mon gabarit" /> : <p className="text-xs text-ink-soft">Coche la confirmation d’accord pour activer cette option; le pointage QR reste disponible sans cela.</p>}
                </div>
              ) : status.faceAvailable ? <p className="text-xs text-ink-soft">Demande à ton enseignant d’enregistrer l’accord parental avant l’inscription faciale. Tu peux toujours pointer par QR.</p> : <p className="text-xs text-ink-soft">La reconnaissance faciale n’est pas configurée. Utilise le QR ou demande à l’enseignant de faire l’appel.</p>}
            </div>
          </section>
        )}

        <footer className="mt-8 rounded-2xl border border-ink/8 bg-surface p-4 text-xs leading-relaxed text-ink-soft">
          Les comptes élèves de ce portail sont séparés de BomaVibes. La reconnaissance faciale est facultative, son activation exige un accord parental déclaré et un enseignant confirme chaque correspondance. Aucun pointage ne dépend uniquement de la reconnaissance faciale.
        </footer>
      </div>
    </main>
  )
}

export default SchoolAttendance
