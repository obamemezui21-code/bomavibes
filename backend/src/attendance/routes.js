const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const { limiter, ipKeyGenerator } = require("../middleware/rateLimits");
const { normalizeCode, normalizeEmail } = require("./security");
const { requireAttendanceAuth, requireAttendanceRole } = require("./auth");
const controller = require("./controller");

const router = express.Router();
const loginLimiter = limiter({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    message: "Trop de tentatives de connexion. Réessaie dans quelques minutes.",
    skipFailedRequests: false,
});
const identityLimiter = limiter({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: "Trop de tentatives pour ce compte ou ce code. Réessaie dans quelques minutes.",
    keyGenerator: (req) => {
        const identity = normalizeEmail(req.body?.email) || normalizeCode(req.body?.studentCode) || normalizeCode(req.body?.claimCode);
        return identity ? `school-attendance:${crypto.createHash("sha256").update(identity).digest("hex")}` : ipKeyGenerator(req.ip);
    },
});
const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 4 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => {
        if (!file.mimetype.startsWith("image/")) return callback(new Error("Le fichier doit être une image."));
        callback(null, true);
    },
});
const receiveImage = (req, res, next) => {
    imageUpload.single("photo")(req, res, (error) => {
        if (error) return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ message: error.message || "Image invalide." });
        next();
    });
};

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
router.get("/status", controller.publicStatus);
router.post("/setup", loginLimiter, controller.setupSchool);
router.post("/teacher/login", loginLimiter, identityLimiter, controller.teacherLogin);
router.post("/student/claim", loginLimiter, identityLimiter, controller.claimStudentAccount);
router.post("/student/login", loginLimiter, identityLimiter, controller.studentLogin);

router.use(requireAttendanceAuth);
router.get("/me", controller.currentMember);
router.get("/student/me", requireAttendanceRole("student"), controller.currentStudent);
router.post("/student/attendance/qr", requireAttendanceRole("student"), controller.markWithQr);
router.post("/student/face", requireAttendanceRole("student"), receiveImage, controller.enrollFace);
router.delete("/student/face", requireAttendanceRole("student"), controller.removeFace);

router.post("/teachers", requireAttendanceRole("teacher"), controller.createTeacher);
router.get("/classes", requireAttendanceRole("teacher"), controller.listClasses);
router.post("/classes", requireAttendanceRole("teacher"), controller.createClass);
router.get("/students", requireAttendanceRole("teacher"), controller.listStudents);
router.post("/students", requireAttendanceRole("teacher"), controller.addStudent);
router.patch("/students/:studentId/face-approval", requireAttendanceRole("teacher"), controller.setFaceConsentApproval);
router.post("/sessions", requireAttendanceRole("teacher"), controller.createSession);
router.get("/sessions", requireAttendanceRole("teacher"), controller.listSessions);
router.get("/sessions/:sessionId", requireAttendanceRole("teacher"), controller.getSessionForTeacher);
router.post("/sessions/:sessionId/qr", requireAttendanceRole("teacher"), controller.makeQrToken);
router.post("/sessions/:sessionId/face-match", requireAttendanceRole("teacher"), receiveImage, controller.faceMatch);
router.post("/sessions/:sessionId/attendance", requireAttendanceRole("teacher"), controller.markAttendance);
router.post("/sessions/:sessionId/close", requireAttendanceRole("teacher"), controller.closeSession);

module.exports = router;
