const Module = require("node:module");
const test = require("node:test");
const assert = require("node:assert/strict");
const { FISCAL_CHALLENGE_QUESTIONS } = require("../data/fiscalChallengeQuestions");

function createFirestoreMock() {
    const records = new Map();
    let autoId = 0;
    const makeRef = (path) => ({
        path,
        id: path.split("/").pop(),
        create: async (data) => {
            if (records.has(path)) throw new Error("already exists");
            records.set(path, data);
        },
        get: async () => ({ exists: records.has(path), data: () => records.get(path) }),
        collection: (name) => makeCollection(`${path}/${name}`),
    });
    const makeCollection = (path) => ({
        doc: (id) => makeRef(`${path}/${id || `run${++autoId}abcdefghijk`}`),
    });
    const db = {
        collection: makeCollection,
        runTransaction: (callback) => callback({
            get: (ref) => ref.get(),
            update: (ref, data) => records.set(ref.path, { ...records.get(ref.path), ...data }),
            set: (ref, data, options) => {
                const prior = records.get(ref.path) || {};
                records.set(ref.path, options?.merge ? { ...prior, ...data } : data);
            },
        }),
    };
    return { db, records };
}

function mockResponse() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

test("duplicate submissions are idempotent and a completed run awards XP once", async () => {
    const { db, records } = createFirestoreMock();
    records.set("profiles/player-1", { firstName: "Aïcha" });
    function firestore() {
        return db;
    }
    firestore.FieldValue = { serverTimestamp: () => ({ serverTimestamp: true }) };

    const adminPath = require.resolve("../config/firebaseAdmin");
    const previousAdmin = require.cache[adminPath];
    const fakeModule = new Module(adminPath, module);
    fakeModule.filename = adminPath;
    fakeModule.loaded = true;
    fakeModule.exports = { firestore };
    require.cache[adminPath] = fakeModule;
    const controllerPath = require.resolve("./fiscalChallengeController");
    delete require.cache[controllerPath];
    const controller = require("./fiscalChallengeController");

    try {
        const startRes = mockResponse();
        await controller.startChallenge(
            { firebaseUser: { uid: "player-1" }, body: { level: "beginner" } },
            startRes,
        );
        assert.equal(startRes.statusCode, 200);
        const { runId } = startRes.body;
        const questions = FISCAL_CHALLENGE_QUESTIONS.filter((question) => question.level === "beginner");

        const firstBody = {
            runId,
            questionId: questions[0].id,
            selectedOptionIds: questions[0].correctOptionIds,
        };
        const firstRes = mockResponse();
        await controller.submitAnswer({ firebaseUser: { uid: "player-1" }, body: firstBody }, firstRes);
        assert.equal(firstRes.body.feedback.correct, true);

        const duplicateRes = mockResponse();
        await controller.submitAnswer({ firebaseUser: { uid: "player-1" }, body: firstBody }, duplicateRes);
        assert.equal(duplicateRes.body.duplicate, true);
        assert.equal(records.has("fiscalChallengeStats/player-1"), false);

        let finalResponse;
        for (const question of questions.slice(1)) {
            const response = mockResponse();
            await controller.submitAnswer({
                firebaseUser: { uid: "player-1" },
                body: { runId, questionId: question.id, selectedOptionIds: question.correctOptionIds },
            }, response);
            assert.equal(response.statusCode, 200);
            finalResponse = response;
        }

        assert.equal(finalResponse.body.result.score, 100);
        assert.equal(finalResponse.body.result.xpEarned, 100);
        assert.equal(records.get("fiscalChallengeStats/player-1").totalXp, 100);
        assert.equal(records.get("fiscalChallengeStats/player-1").games, 1);
        assert.equal(records.get("fiscalChallengeLeaderboard/beginner/entries/player-1").games, 1);

        const duplicateFinal = mockResponse();
        await controller.submitAnswer({
            firebaseUser: { uid: "player-1" },
            body: { runId, questionId: questions[9].id, selectedOptionIds: questions[9].correctOptionIds },
        }, duplicateFinal);
        assert.equal(duplicateFinal.body.duplicate, true);
        assert.equal(records.get("fiscalChallengeStats/player-1").totalXp, 100);
        assert.equal(records.get("fiscalChallengeStats/player-1").games, 1);
        assert.equal(records.get("fiscalChallengeLeaderboard/beginner/entries/player-1").games, 1);
        assert.equal(records.get("fiscalChallengeHistory/player-1/runs/" + runId).correctCount, 10);
    } finally {
        delete require.cache[controllerPath];
        if (previousAdmin) require.cache[adminPath] = previousAdmin;
        else delete require.cache[adminPath];
    }
});
