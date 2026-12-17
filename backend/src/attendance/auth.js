const admin = require("../config/firebaseAdmin");
const { verifyPayload } = require("./security");

const db = admin.firestore();

function getTokenSecret() {
    const secret = process.env.SCHOOL_ATTENDANCE_TOKEN_SECRET;
    if (!secret || secret.length < 32) throw new Error("SCHOOL_ATTENDANCE_TOKEN_SECRET doit contenir au moins 32 caractères.");
    return secret;
}

async function requireAttendanceAuth(req, res, next) {
    const token = req.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.status(401).json({ message: "Connecte-toi au portail scolaire." });

    try {
        const payload = verifyPayload(token, getTokenSecret());
        if (!payload || !["teacher", "student"].includes(payload.kind) || !payload.sub || !payload.schoolId) {
            return res.status(401).json({ message: "Session scolaire invalide ou expirée." });
        }
        const collection = payload.kind === "teacher" ? "schoolAttendanceTeachers" : "schoolAttendanceStudents";
        const snapshot = await db.collection(collection).doc(payload.sub).get();
        const member = snapshot.data();
        if (!snapshot.exists || !member?.active || member.schoolId !== payload.schoolId) {
            return res.status(401).json({ message: "Ce compte scolaire est désactivé." });
        }
        req.schoolMember = { ...payload, ...member, id: payload.sub };
        next();
    } catch (error) {
        console.error("Authentification scolaire :", error.message);
        res.status(503).json({ message: error.message || "Le portail scolaire est momentanément indisponible." });
    }
}

function requireAttendanceRole(kind) {
    return (req, res, next) => {
        if (req.schoolMember?.kind !== kind) return res.status(403).json({ message: "Cette action n’est pas autorisée pour ce compte." });
        next();
    };
}

module.exports = { getTokenSecret, requireAttendanceAuth, requireAttendanceRole };
