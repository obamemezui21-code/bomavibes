const express = require("express");
const requireFirebaseAuth = require("../middleware/firebaseAuthMiddleware");
const requireContent = require("../middleware/requireContentMiddleware");
const { fiscalChallengeLimiter } = require("../middleware/rateLimits");
const {
    startChallenge,
    submitAnswer,
    getMyChallengeData,
    getLeaderboard,
    getQuestionBank,
    updateQuestionBank,
} = require("../controllers/fiscalChallengeController");

const router = express.Router();
router.use(requireFirebaseAuth, fiscalChallengeLimiter);
router.post("/start", startChallenge);
router.post("/answer", submitAnswer);
router.get("/me", getMyChallengeData);
router.get("/leaderboard", getLeaderboard);
router.get("/admin/content", requireContent, getQuestionBank);
router.put("/admin/content", requireContent, updateQuestionBank);

module.exports = router;
