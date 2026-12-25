const admin = require("../config/firebaseAdmin");
const {
    QUESTIONS_PER_LEVEL,
    POINTS_PER_CORRECT,
    XP_PER_CORRECT,
    FiscalChallengeError,
    questionsForLevel,
    validateQuestionBank,
    publicQuestion,
    gradeAnswer,
    buildReview,
} = require("../services/fiscalChallengeService");

const db = admin.firestore();
const { FieldValue } = admin.firestore;

function sendError(res, error, fallback) {
    if (error instanceof FiscalChallengeError) return res.status(error.status).json({ message: error.message });
    console.error(error);
    return res.status(500).json({ message: fallback });
}

function serializeTimestamp(value) {
    return value?.toDate ? value.toDate().toISOString() : null;
}

function safeDisplayName(value) {
    return typeof value === "string" && value.trim() ? value.trim().slice(0, 50) : "Membre";
}

function answerFeedback(question, response) {
    return {
        questionId: question.id,
        correct: response.correct,
        selectedOptionIds: response.selectedOptionIds,
        correctOptionIds: response.correctOptionIds,
        explanation: response.explanation,
    };
}

async function startChallenge(req, res) {
    try {
        const { level } = req.body || {};
        const bankSnap = await db.collection("fiscalChallengeContent").doc("active").get();
        const bank = bankSnap.exists ? bankSnap.data().questions : require("../data/fiscalChallengeQuestions").FISCAL_CHALLENGE_QUESTIONS;
        validateQuestionBank(bank);
        const questions = questionsForLevel(level, bank);
        const runRef = db.collection("fiscalChallengeRuns").doc();
        await runRef.create({
            uid: req.firebaseUser.uid,
            level,
            contentVersion: questions[0].contentVersion,
            questions,
            currentIndex: 0,
            responses: [],
            score: 0,
            status: "in_progress",
            startedAt: FieldValue.serverTimestamp(),
        });
        return res.json({
            runId: runRef.id,
            level,
            totalQuestions: QUESTIONS_PER_LEVEL,
            questionNumber: 1,
            question: publicQuestion(questions[0]),
        });
    } catch (error) {
        return sendError(res, error, "Impossible de démarrer la partie.");
    }
}

async function getQuestionBank(req, res) {
    try {
        const bankSnap = await db.collection("fiscalChallengeContent").doc("active").get();
        const questions = bankSnap.exists ? bankSnap.data().questions : require("../data/fiscalChallengeQuestions").FISCAL_CHALLENGE_QUESTIONS;
        validateQuestionBank(questions);
        return res.json({ questions, contentVersion: questions[0].contentVersion });
    } catch (error) {
        return sendError(res, error, "Impossible de charger la banque de questions.");
    }
}

async function updateQuestionBank(req, res) {
    try {
        const { questions: requestedQuestions, contentVersion } = req.body || {};
        if (
            typeof contentVersion !== "string" ||
            !contentVersion.trim() ||
            contentVersion.length > 50 ||
            !Array.isArray(requestedQuestions)
        ) {
            throw new FiscalChallengeError(400, "Fournis les questions et une version de contenu valide.");
        }
        const questions = requestedQuestions.map((question) => ({ ...question, contentVersion: contentVersion.trim() }));
        validateQuestionBank(questions);
        const contentRef = db.collection("fiscalChallengeContent").doc("active");
        const previous = await contentRef.get();
        const oldVersion = previous.exists
            ? previous.data().contentVersion
            : require("../data/fiscalChallengeQuestions").CONTENT_VERSION;
        if (contentVersion.trim() === oldVersion) {
            throw new FiscalChallengeError(400, "Augmente la version de contenu avant d’enregistrer des changements.");
        }
        await contentRef.set({
            questions,
            contentVersion: contentVersion.trim(),
            updatedAt: FieldValue.serverTimestamp(),
            updatedBy: req.firebaseUser.uid,
        });
        return res.json({ saved: true, contentVersion: contentVersion.trim(), questionCount: questions.length });
    } catch (error) {
        return sendError(res, error, "Impossible d’enregistrer la banque de questions.");
    }
}

async function submitAnswer(req, res) {
    const { runId, questionId, selectedOptionIds } = req.body || {};
    if (typeof runId !== "string" || !/^[A-Za-z0-9_-]{10,40}$/.test(runId)) {
        return res.status(400).json({ message: "Partie invalide." });
    }
    if (typeof questionId !== "string" || questionId.length > 50) {
        return res.status(400).json({ message: "Question invalide." });
    }

    const runRef = db.collection("fiscalChallengeRuns").doc(runId);
    const uid = req.firebaseUser.uid;
    try {
        const outcome = await db.runTransaction(async (tx) => {
            const runSnap = await tx.get(runRef);
            if (!runSnap.exists || runSnap.data().uid !== uid) {
                throw new FiscalChallengeError(404, "Partie introuvable.");
            }
            const run = runSnap.data();
            const prior = run.responses.find((response) => response.questionId === questionId);
            if (prior) {
                const question = run.questions.find((item) => item.id === questionId);
                return {
                    feedback: answerFeedback(question, prior),
                    nextQuestion: run.status === "in_progress" ? publicQuestion(run.questions[run.currentIndex]) : null,
                    questionNumber: run.status === "in_progress" ? run.currentIndex + 1 : QUESTIONS_PER_LEVEL,
                    result: run.result || null,
                    duplicate: true,
                };
            }
            if (run.status !== "in_progress") {
                throw new FiscalChallengeError(409, "Cette partie est déjà terminée.");
            }

            const question = run.questions[run.currentIndex];
            if (!question || question.id !== questionId) {
                throw new FiscalChallengeError(409, "La question a changé. Recharge la partie avant de continuer.");
            }
            const graded = gradeAnswer(question, selectedOptionIds);
            const response = { questionId, ...graded };
            const responses = [...run.responses, response];
            const correctCount = responses.filter((item) => item.correct).length;
            const nextIndex = run.currentIndex + 1;
            const updatedRun = {
                ...run,
                responses,
                currentIndex: nextIndex,
                score: correctCount * POINTS_PER_CORRECT,
            };
            const feedback = answerFeedback(question, response);

            if (nextIndex < QUESTIONS_PER_LEVEL) {
                tx.update(runRef, {
                    responses,
                    currentIndex: nextIndex,
                    score: updatedRun.score,
                });
                return {
                    feedback,
                    nextQuestion: publicQuestion(run.questions[nextIndex]),
                    questionNumber: nextIndex + 1,
                    result: null,
                    duplicate: false,
                };
            }

            const statsRef = db.collection("fiscalChallengeStats").doc(uid);
            const leaderboardRef = db.collection("fiscalChallengeLeaderboard").doc(run.level).collection("entries").doc(uid);
            const historyRef = db.collection("fiscalChallengeHistory").doc(uid).collection("runs").doc(runRef.id);
            const profileRef = db.collection("profiles").doc(uid);
            const [statsSnap, boardSnap, profileSnap] = await Promise.all([
                tx.get(statsRef),
                tx.get(leaderboardRef),
                tx.get(profileRef),
            ]);
            const stats = statsSnap.data() || {};
            const bestKey = `best${run.level === "beginner" ? "Beginner" : "Intermediate"}`;
            const oldBest = stats[bestKey] || 0;
            const score = correctCount * POINTS_PER_CORRECT;
            const xpEarned = correctCount * XP_PER_CORRECT;
            const bestScore = Math.max(oldBest, score);
            const completedAt = FieldValue.serverTimestamp();
            const result = {
                level: run.level,
                score,
                correctCount,
                totalQuestions: QUESTIONS_PER_LEVEL,
                percentage: correctCount * 10,
                xpEarned,
                bestScore,
                isNewBest: score > oldBest,
                review: buildReview(run.questions, responses),
            };
            const board = boardSnap.data() || {};

            tx.update(runRef, {
                responses,
                currentIndex: nextIndex,
                score,
                status: "complete",
                result,
                completedAt,
            });
            tx.set(statsRef, {
                [bestKey]: bestScore,
                games: (stats.games || 0) + 1,
                totalXp: (stats.totalXp || 0) + xpEarned,
                lastPlayedAt: completedAt,
            }, { merge: true });
            tx.set(leaderboardRef, {
                displayName: safeDisplayName(profileSnap.data()?.firstName),
                bestScore: Math.max(board.bestScore || 0, score),
                games: (board.games || 0) + 1,
                updatedAt: completedAt,
            }, { merge: true });
            tx.set(historyRef, {
                level: run.level,
                score,
                correctCount,
                playedAt: completedAt,
            });

            return {
                feedback,
                nextQuestion: null,
                questionNumber: QUESTIONS_PER_LEVEL,
                result,
                duplicate: false,
            };
        });

        return res.json(outcome);
    } catch (error) {
        return sendError(res, error, "Impossible de valider la réponse.");
    }
}

async function getMyChallengeData(req, res) {
    const uid = req.firebaseUser.uid;
    try {
        const [statsSnap, runsSnap] = await Promise.all([
            db.collection("fiscalChallengeStats").doc(uid).get(),
            db.collection("fiscalChallengeHistory").doc(uid).collection("runs").orderBy("playedAt", "desc").limit(10).get(),
        ]);
        const stats = statsSnap.data() || {};
        const history = runsSnap.docs
            .map((doc) => {
                const run = doc.data();
                return {
                    id: doc.id,
                    level: run.level,
                    score: run.score,
                    correctCount: run.correctCount,
                    playedAt: serializeTimestamp(run.playedAt),
                };
            });
        return res.json({
            stats: {
                bestBeginner: stats.bestBeginner || 0,
                bestIntermediate: stats.bestIntermediate || 0,
                games: stats.games || 0,
                totalXp: stats.totalXp || 0,
            },
            history,
        });
    } catch (error) {
        return sendError(res, error, "Impossible de charger votre historique.");
    }
}

async function getLeaderboard(req, res) {
    const { level } = req.query || {};
    if (!["beginner", "intermediate"].includes(level)) {
        return res.status(400).json({ message: "Niveau de classement invalide." });
    }
    const uid = req.firebaseUser.uid;
    try {
        const entriesRef = db.collection("fiscalChallengeLeaderboard").doc(level).collection("entries");
        const [topSnap, mineSnap] = await Promise.all([
            entriesRef.orderBy("bestScore", "desc").limit(20).get(),
            entriesRef.doc(uid).get(),
        ]);
        const ordered = topSnap.docs
            .map((doc) => ({ id: doc.id, ...doc.data() }))
            .sort((a, b) => b.bestScore - a.bestScore || a.displayName.localeCompare(b.displayName, "fr"));
        let previousScore = null;
        let rank = 0;
        const top = ordered.map((entry, index) => {
            if (entry.bestScore !== previousScore) rank = index + 1;
            previousScore = entry.bestScore;
            return { rank, isMe: entry.id === uid, displayName: entry.displayName, score: entry.bestScore };
        });
        let me = top.find((entry) => entry.isMe) || null;
        if (!me && mineSnap.exists) {
            const mine = mineSnap.data();
            const ahead = await entriesRef.where("bestScore", ">", mine.bestScore || 0).count().get();
            me = {
                rank: ahead.data().count + 1,
                isMe: true,
                displayName: mine.displayName || "Membre",
                score: mine.bestScore || 0,
            };
        }
        return res.json({ level, top, me });
    } catch (error) {
        return sendError(res, error, "Impossible de charger le classement.");
    }
}

module.exports = { startChallenge, submitAnswer, getMyChallengeData, getLeaderboard, getQuestionBank, updateQuestionBank };
