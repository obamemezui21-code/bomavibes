const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const admin = require("../config/firebaseAdmin");
const {
    normalizeEmail,
    normalizeCode,
    makeCode,
    hashPassword,
    verifyPassword,
    signPayload,
    verifyPayload,
    getEncryptionKey,
    encryptFaceTemplate,
    decryptFaceTemplate,
    findFaceMatch,
} = require("./security");
const { getTokenSecret } = require("./auth");
const { extractFaceEmbedding } = require("./faceRecognition");

const db = admin.firestore();
const FIELD = admin.firestore.FieldValue;
const TOKEN_LIFETIME_MS = 8 * 60 * 60 * 1000;
const QR_LIFETIME_MS = 45 * 1000;
const CLAIM_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const FACE_MATCH_THRESHOLD = 0.5;
const FACE_MATCH_MARGIN = 0.08;
const MAX_CLASS_SIZE = 400;

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function text(value, maxLength) {
    return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function validPassword(value) {
    return typeof value === "string" && value.length >= 12 && value.length <= 200;
}

function attendanceTokenSecret() {
    try {
        return getTokenSecret();
    } catch (error) {
        throw httpError(503, error.message);
    }
}

function issueLogin(member, kind) {
    const now = Date.now();
    const token = signPayload(
        { kind, sub: member.id, schoolId: member.schoolId, role: member.role || kind, iat: now, exp: now + TOKEN_LIFETIME_MS },
        attendanceTokenSecret(),
    );
    return {
        token,
        expiresAt: now + TOKEN_LIFETIME_MS,
        member: { id: member.id, kind, role: member.role || kind, schoolId: member.schoolId, name: member.name, studentCode: member.studentCode || null },
    };
}

async function withErrors(res, action) {
    try {
        const value = await action();
        if (value !== undefined) res.json(value);
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error("Portail scolaire :", error);
        return res.status(500).json({ message: "Une erreur est survenue dans le portail scolaire." });
    }
}

function ensureFaceKeys() {
    try {
        getEncryptionKey();
        attendanceTokenSecret();
    } catch (error) {
        throw httpError(503, error.message);
    }
    const modelDirectory = path.join(__dirname, "..", "..", "models");
    if (!fs.existsSync(path.join(modelDirectory, "attendance-face-recognition-sface-int8.onnx")) || !fs.existsSync(path.join(modelDirectory, "attendance-face-detector-yunet.onnx"))) {
        throw httpError(503, "Les modèles locaux de reconnaissance faciale ne sont pas installés.");
    }
}

async function publicStatus(req, res) {
    return withErrors(res, async () => {
        const setup = await db.collection("schoolAttendanceSettings").doc("main").get();
        const modelDirectory = path.join(__dirname, "..", "..", "models");
        const faceKeyConfigured = /^[a-f0-9]{64}$/i.test(process.env.SCHOOL_ATTENDANCE_FACE_KEY || "");
        return {
            configured: setup.exists,
            setupAvailable: !setup.exists && !!process.env.SCHOOL_ATTENDANCE_SETUP_KEY,
            faceAvailable: faceKeyConfigured && (process.env.SCHOOL_ATTENDANCE_TOKEN_SECRET || "").length >= 32 && fs.existsSync(path.join(modelDirectory, "attendance-face-recognition-sface-int8.onnx")) && fs.existsSync(path.join(modelDirectory, "attendance-face-detector-yunet.onnx")),
        };
    });
}

async function setupSchool(req, res) {
    return withErrors(res, async () => {
        if (!process.env.SCHOOL_ATTENDANCE_SETUP_KEY) throw httpError(503, "Configure SCHOOL_ATTENDANCE_SETUP_KEY avant de créer le premier établissement.");
        if (req.body?.setupKey !== process.env.SCHOOL_ATTENDANCE_SETUP_KEY) throw httpError(403, "Clé d’installation invalide.");
        getTokenSecret();
        const schoolName = text(req.body?.schoolName, 120);
        const teacherName = text(req.body?.teacherName, 100);
        const email = normalizeEmail(req.body?.email);
        const password = req.body?.password;
        if (!schoolName || !teacherName || !email.includes("@") || !validPassword(password)) {
            throw httpError(400, "Renseigne l’établissement, le nom, un e-mail valide et un mot de passe d’au moins 12 caractères.");
        }
        const passwordRecord = await hashPassword(password);
        const settingsRef = db.collection("schoolAttendanceSettings").doc("main");
        const schoolRef = db.collection("schoolAttendanceSchools").doc();
        const teacherRef = db.collection("schoolAttendanceTeachers").doc();
        const now = FIELD.serverTimestamp();
        await db.runTransaction(async (transaction) => {
            const current = await transaction.get(settingsRef);
            if (current.exists) throw httpError(409, "Le portail scolaire est déjà initialisé.");
            transaction.create(schoolRef, { name: schoolName, createdAt: now, active: true });
            transaction.create(teacherRef, {
                name: teacherName,
                email,
                ...passwordRecord,
                schoolId: schoolRef.id,
                role: "admin",
                active: true,
                createdAt: now,
            });
            transaction.create(settingsRef, { schoolId: schoolRef.id, createdAt: now });
        });
        return issueLogin({ id: teacherRef.id, schoolId: schoolRef.id, name: teacherName, role: "admin" }, "teacher");
    });
}

async function teacherLogin(req, res) {
    return withErrors(res, async () => {
        const email = normalizeEmail(req.body?.email);
        const password = req.body?.password;
        if (!email.includes("@") || typeof password !== "string") throw httpError(400, "E-mail ou mot de passe invalide.");
        const matches = await db.collection("schoolAttendanceTeachers").where("email", "==", email).limit(1).get();
        const doc = matches.docs[0];
        if (!doc || !doc.data().active || !(await verifyPassword(password, doc.data().salt, doc.data().hash))) {
            throw httpError(401, "E-mail ou mot de passe invalide.");
        }
        return issueLogin({ id: doc.id, ...doc.data() }, "teacher");
    });
}

async function createTeacher(req, res) {
    return withErrors(res, async () => {
        if (req.schoolMember.role !== "admin") throw httpError(403, "Seul le responsable de l’établissement peut créer un compte enseignant.");
        const name = text(req.body?.name, 100);
        const email = normalizeEmail(req.body?.email);
        const password = req.body?.password;
        if (!name || !email.includes("@") || !validPassword(password)) throw httpError(400, "Renseigne le nom, un e-mail valide et un mot de passe d’au moins 12 caractères.");
        const duplicate = await db.collection("schoolAttendanceTeachers").where("email", "==", email).limit(1).get();
        if (!duplicate.empty) throw httpError(409, "Cet e-mail possède déjà un compte enseignant.");
        const credential = await hashPassword(password);
        const ref = db.collection("schoolAttendanceTeachers").doc();
        await ref.create({ name, email, ...credential, schoolId: req.schoolMember.schoolId, role: "teacher", active: true, createdAt: FIELD.serverTimestamp() });
        return { id: ref.id, name, email, role: "teacher" };
    });
}

async function createClass(req, res) {
    return withErrors(res, async () => {
        const name = text(req.body?.name, 80);
        const grade = text(req.body?.grade, 50);
        if (!name) throw httpError(400, "Le nom de la classe est obligatoire.");
        const ref = db.collection("schoolAttendanceClasses").doc();
        await ref.create({ name, grade, schoolId: req.schoolMember.schoolId, active: true, createdAt: FIELD.serverTimestamp() });
        return { id: ref.id, name, grade };
    });
}

async function listClasses(req, res) {
    return withErrors(res, async () => {
        const snapshot = await db.collection("schoolAttendanceClasses").where("schoolId", "==", req.schoolMember.schoolId).get();
        return { classes: snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) };
    });
}

async function addStudent(req, res) {
    return withErrors(res, async () => {
        const classId = text(req.body?.classId, 80);
        const name = text(req.body?.name, 100);
        if (!classId || !name) throw httpError(400, "Le nom de l’élève et sa classe sont obligatoires.");
        const classDoc = await db.collection("schoolAttendanceClasses").doc(classId).get();
        if (!classDoc.exists || classDoc.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Classe introuvable.");
        const roster = await db.collection("schoolAttendanceStudents").where("classId", "==", classId).get();
        if (roster.size >= MAX_CLASS_SIZE) throw httpError(400, `Une classe ne peut pas contenir plus de ${MAX_CLASS_SIZE} élèves.`);
        const claimCode = makeCode("INS");
        const studentCode = makeCode("ELV");
        const ref = db.collection("schoolAttendanceStudents").doc();
        await ref.create({
            name,
            studentCode,
            studentCodeNorm: normalizeCode(studentCode),
            claimHash: crypto.createHash("sha256").update(normalizeCode(claimCode)).digest("hex"),
            claimExpiresAt: Date.now() + CLAIM_LIFETIME_MS,
            classId,
            schoolId: req.schoolMember.schoolId,
            active: true,
            claimed: false,
            faceConsent: false,
            faceOptInAllowed: false,
            createdAt: FIELD.serverTimestamp(),
        });
        return { id: ref.id, studentCode, name, claimCode, classId };
    });
}

async function claimStudentAccount(req, res) {
    return withErrors(res, async () => {
        const claimCode = normalizeCode(req.body?.claimCode);
        const password = req.body?.password;
        if (!claimCode || !validPassword(password)) throw httpError(400, "Saisis ton code d’activation et un mot de passe d’au moins 12 caractères.");
        const claimHash = crypto.createHash("sha256").update(claimCode).digest("hex");
        const matches = await db.collection("schoolAttendanceStudents").where("claimHash", "==", claimHash).limit(1).get();
        const studentDoc = matches.docs[0];
        if (!studentDoc || studentDoc.data().claimExpiresAt < Date.now() || studentDoc.data().claimed) throw httpError(400, "Code d’activation invalide ou expiré.");
        const credential = await hashPassword(password);
        await db.runTransaction(async (transaction) => {
            const latest = await transaction.get(studentDoc.ref);
            if (!latest.exists || latest.data().claimed || latest.data().claimHash !== claimHash || latest.data().claimExpiresAt < Date.now()) {
                throw httpError(400, "Code d’activation invalide ou expiré.");
            }
            transaction.update(studentDoc.ref, {
                ...credential,
                claimed: true,
                claimedAt: FIELD.serverTimestamp(),
                claimHash: FIELD.delete(),
                claimExpiresAt: FIELD.delete(),
            });
        });
        return issueLogin({ id: studentDoc.id, ...studentDoc.data(), ...credential }, "student");
    });
}

async function studentLogin(req, res) {
    return withErrors(res, async () => {
        const studentCode = normalizeCode(req.body?.studentCode);
        const password = req.body?.password;
        if (!studentCode || typeof password !== "string") throw httpError(400, "Identifiant ou mot de passe invalide.");
        const matches = await db.collection("schoolAttendanceStudents").where("studentCodeNorm", "==", studentCode).limit(1).get();
        const doc = matches.docs[0];
        if (!doc || !doc.data().claimed || !doc.data().active || !(await verifyPassword(password, doc.data().salt, doc.data().hash))) {
            throw httpError(401, "Identifiant ou mot de passe invalide.");
        }
        return issueLogin({ id: doc.id, ...doc.data() }, "student");
    });
}

async function listStudents(req, res) {
    return withErrors(res, async () => {
        const classId = text(req.query.classId, 80);
        if (!classId) throw httpError(400, "La classe est obligatoire.");
        const classDoc = await db.collection("schoolAttendanceClasses").doc(classId).get();
        if (!classDoc.exists || classDoc.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Classe introuvable.");
        const snapshot = await db.collection("schoolAttendanceStudents").where("classId", "==", classId).get();
        return {
            students: snapshot.docs
                .map((doc) => ({ id: doc.id, name: doc.data().name, studentCode: doc.data().studentCode, claimed: !!doc.data().claimed, faceEnabled: !!doc.data().faceConsent, faceApproved: !!doc.data().faceOptInAllowed }))
                .sort((a, b) => a.name.localeCompare(b.name, "fr")),
        };
    });
}

async function enrollFace(req, res) {
    return withErrors(res, async () => {
        ensureFaceKeys();
        if (!req.file) throw httpError(400, "Prends une photo de ton visage pour l’inscription.");
        if (req.body?.guardianConsent !== "true") throw httpError(400, "L’accord du parent ou du représentant légal est obligatoire pour activer cette option.");
        if (!req.schoolMember.faceOptInAllowed) throw httpError(403, "Demande d’abord à l’établissement de vérifier l’accord parental pour cette option.");
        const embedding = await extractFaceEmbedding(req.file.buffer);
        const encrypted = encryptFaceTemplate(embedding);
        await db.collection("schoolAttendanceStudents").doc(req.schoolMember.id).update({
            faceTemplate: encrypted,
            faceConsent: true,
            faceConsentAt: FIELD.serverTimestamp(),
            faceConsentVersion: 1,
        });
        return { enabled: true, message: "Gabarit enregistré de façon chiffrée. L’image n’est pas conservée." };
    });
}

async function setFaceConsentApproval(req, res) {
    return withErrors(res, async () => {
        const studentRef = db.collection("schoolAttendanceStudents").doc(req.params.studentId);
        const student = await studentRef.get();
        if (!student.exists || student.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Élève introuvable.");
        if (!student.data().claimed || !student.data().active) throw httpError(409, "L’élève doit d’abord activer son compte scolaire.");
        const approved = req.body?.approved === true;
        await studentRef.update({
            faceOptInAllowed: approved,
            faceConsentApprovedBy: approved ? req.schoolMember.id : FIELD.delete(),
            faceConsentApprovedAt: approved ? FIELD.serverTimestamp() : FIELD.delete(),
            ...(!approved ? { faceTemplate: FIELD.delete(), faceConsent: false, faceConsentAt: FIELD.delete(), faceConsentVersion: FIELD.delete() } : {}),
        });
        return { studentId: student.id, approved };
    });
}

async function removeFace(req, res) {
    return withErrors(res, async () => {
        await db.collection("schoolAttendanceStudents").doc(req.schoolMember.id).update({
            faceTemplate: FIELD.delete(),
            faceConsent: false,
            faceConsentAt: FIELD.delete(),
            faceConsentVersion: FIELD.delete(),
            faceConsentVersion: FIELD.delete(),
        });
        return { enabled: false };
    });
}

async function createSession(req, res) {
    return withErrors(res, async () => {
        const classId = text(req.body?.classId, 80);
        const subject = text(req.body?.subject || "Présence", 100);
        if (!classId) throw httpError(400, "La classe est obligatoire.");
        const classDoc = await db.collection("schoolAttendanceClasses").doc(classId).get();
        if (!classDoc.exists || classDoc.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Classe introuvable.");
        const roster = await db.collection("schoolAttendanceStudents").where("classId", "==", classId).get();
        if (roster.empty) throw httpError(400, "Ajoute d’abord les élèves à cette classe.");
        if (roster.size > MAX_CLASS_SIZE) throw httpError(400, `Une séance ne peut pas contenir plus de ${MAX_CLASS_SIZE} élèves.`);
        const ref = db.collection("schoolAttendanceSessions").doc();
        const batch = db.batch();
        batch.create(ref, {
            schoolId: req.schoolMember.schoolId,
            classId,
            className: classDoc.data().name,
            subject,
            createdBy: req.schoolMember.id,
            status: "open",
            createdAt: FIELD.serverTimestamp(),
        });
        for (const student of roster.docs) {
            batch.create(ref.collection("attendance").doc(student.id), {
                studentId: student.id,
                studentName: student.data().name,
                studentCode: student.data().studentCode,
                status: "absent",
                method: "default",
                updatedAt: FIELD.serverTimestamp(),
            });
        }
        await batch.commit();
        return { id: ref.id, classId, className: classDoc.data().name, subject, status: "open" };
    });
}

async function listSessions(req, res) {
    return withErrors(res, async () => {
        const snapshot = await db.collection("schoolAttendanceSessions").where("schoolId", "==", req.schoolMember.schoolId).get();
        return { sessions: snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)) };
    });
}

async function getSessionForTeacher(req, res) {
    return withErrors(res, async () => {
        const ref = db.collection("schoolAttendanceSessions").doc(req.params.sessionId);
        const session = await ref.get();
        if (!session.exists || session.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Séance introuvable.");
        const attendance = await ref.collection("attendance").get();
        return {
            session: { id: session.id, ...session.data() },
            attendance: attendance.docs.map((doc) => ({ id: doc.id, ...doc.data() })).sort((a, b) => a.studentName.localeCompare(b.studentName, "fr")),
        };
    });
}

async function makeQrToken(req, res) {
    return withErrors(res, async () => {
        const session = await db.collection("schoolAttendanceSessions").doc(req.params.sessionId).get();
        if (!session.exists || session.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Séance introuvable.");
        if (session.data().status !== "open") throw httpError(409, "Cette séance est fermée.");
        const expiresAt = Date.now() + QR_LIFETIME_MS;
        const token = signPayload(
            { kind: "attendance-qr", sessionId: session.id, schoolId: req.schoolMember.schoolId, nonce: crypto.randomBytes(12).toString("base64url"), exp: expiresAt },
            attendanceTokenSecret(),
        );
        return { token, expiresAt };
    });
}

async function markWithQr(req, res) {
    return withErrors(res, async () => {
        const payload = verifyPayload(req.body?.token, attendanceTokenSecret());
        if (!payload || payload.kind !== "attendance-qr") throw httpError(400, "Ce QR code est expiré ou invalide. Demande à l’enseignant de l’actualiser.");
        const sessionRef = db.collection("schoolAttendanceSessions").doc(payload.sessionId);
        const attendanceRef = sessionRef.collection("attendance").doc(req.schoolMember.id);
        const result = await db.runTransaction(async (transaction) => {
            const [session, record] = await Promise.all([transaction.get(sessionRef), transaction.get(attendanceRef)]);
            if (!session.exists || session.data().schoolId !== req.schoolMember.schoolId || payload.schoolId !== req.schoolMember.schoolId) throw httpError(404, "Séance introuvable.");
            if (session.data().status !== "open") throw httpError(409, "Cette séance est fermée.");
            if (session.data().classId !== req.schoolMember.classId) throw httpError(403, "Cette séance n’est pas destinée à ta classe.");
            if (!record.exists) throw httpError(404, "Tu ne figures pas dans la liste de cette séance.");
            transaction.set(attendanceRef, { status: "present", method: "qr", updatedAt: FIELD.serverTimestamp() }, { merge: true });
            return { status: "present", alreadyPresent: record.data().status === "present" };
        });
        return result;
    });
}

async function markAttendance(req, res) {
    return withErrors(res, async () => {
        const status = req.body?.status;
        const method = req.body?.method === "face" ? "face" : "manual";
        const studentId = text(req.body?.studentId, 100);
        if (!["present", "absent", "excused"].includes(status) || !studentId) throw httpError(400, "Élève ou statut invalide.");
        const sessionRef = db.collection("schoolAttendanceSessions").doc(req.params.sessionId);
        const session = await sessionRef.get();
        if (!session.exists || session.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Séance introuvable.");
        if (session.data().status !== "open") throw httpError(409, "Cette séance est fermée.");
        const recordRef = sessionRef.collection("attendance").doc(studentId);
        const record = await recordRef.get();
        if (!record.exists) throw httpError(404, "Élève introuvable dans cette séance.");
        if (method === "face" && status === "present") {
            const student = await db.collection("schoolAttendanceStudents").doc(studentId).get();
            if (!student.exists || !student.data().faceConsent || !student.data().faceTemplate) throw httpError(409, "Cet élève n’a pas activé la reconnaissance faciale.");
        }
        await recordRef.update({ status, method, updatedAt: FIELD.serverTimestamp(), markedBy: req.schoolMember.id });
        return { studentId, status, method };
    });
}

async function faceMatch(req, res) {
    return withErrors(res, async () => {
        ensureFaceKeys();
        if (!req.file) throw httpError(400, "Capture un visage pour lancer la comparaison.");
        const session = await db.collection("schoolAttendanceSessions").doc(req.params.sessionId).get();
        if (!session.exists || session.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Séance introuvable.");
        if (session.data().status !== "open") throw httpError(409, "Cette séance est fermée.");
        const [embedding, roster] = await Promise.all([
            extractFaceEmbedding(req.file.buffer),
            db.collection("schoolAttendanceStudents").where("classId", "==", session.data().classId).get(),
        ]);
        const candidates = [];
        for (const student of roster.docs) {
            const data = student.data();
            if (!data.active || !data.faceConsent || !data.faceTemplate) continue;
            const template = decryptFaceTemplate(data.faceTemplate);
            candidates.push({ id: student.id, name: data.name, embedding: template });
        }
        const best = findFaceMatch(embedding, candidates, { threshold: FACE_MATCH_THRESHOLD, margin: FACE_MATCH_MARGIN });
        if (!best) {
            return { matched: false, message: "Aucune correspondance assez certaine. Utilise le QR code ou le pointage manuel." };
        }
        const record = await db.collection("schoolAttendanceSessions").doc(session.id).collection("attendance").doc(best.id).get();
        if (!record.exists) throw httpError(404, "Élève introuvable dans cette séance.");
        return { matched: true, studentId: best.id, name: best.name, score: Math.round(best.score * 100) / 100, message: "Correspondance proposée — confirme l’identité avant d’enregistrer la présence." };
    });
}

async function closeSession(req, res) {
    return withErrors(res, async () => {
        const ref = db.collection("schoolAttendanceSessions").doc(req.params.sessionId);
        const session = await ref.get();
        if (!session.exists || session.data().schoolId !== req.schoolMember.schoolId) throw httpError(404, "Séance introuvable.");
        await ref.update({ status: "closed", closedAt: FIELD.serverTimestamp(), closedBy: req.schoolMember.id });
        return { id: session.id, status: "closed" };
    });
}

async function currentStudent(req, res) {
    return withErrors(res, async () => {
        const student = await db.collection("schoolAttendanceStudents").doc(req.schoolMember.id).get();
        return {
            member: { id: student.id, name: student.data().name, studentCode: student.data().studentCode, classId: student.data().classId, faceEnabled: !!student.data().faceConsent },
        };
    });
}

async function currentMember(req, res) {
    return withErrors(res, async () => ({
        member: {
            id: req.schoolMember.id,
            kind: req.schoolMember.kind,
            role: req.schoolMember.role,
            schoolId: req.schoolMember.schoolId,
            name: req.schoolMember.name,
            studentCode: req.schoolMember.studentCode || null,
            classId: req.schoolMember.classId || null,
            faceEnabled: !!req.schoolMember.faceConsent,
            faceApproved: !!req.schoolMember.faceOptInAllowed,
        },
    }));
}

module.exports = {
    publicStatus,
    setupSchool,
    teacherLogin,
    createTeacher,
    createClass,
    listClasses,
    addStudent,
    claimStudentAccount,
    studentLogin,
    listStudents,
    enrollFace,
    setFaceConsentApproval,
    removeFace,
    createSession,
    listSessions,
    getSessionForTeacher,
    makeQrToken,
    markWithQr,
    markAttendance,
    faceMatch,
    closeSession,
    currentStudent,
    currentMember,
};
