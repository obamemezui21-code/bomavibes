const test = require("node:test");
const assert = require("node:assert/strict");
const { FISCAL_CHALLENGE_QUESTIONS } = require("../data/fiscalChallengeQuestions");
const {
    QUESTIONS_PER_LEVEL,
    POINTS_PER_CORRECT,
    XP_PER_CORRECT,
    FiscalChallengeError,
    validateQuestionBank,
    questionsForLevel,
    publicQuestion,
    gradeAnswer,
    buildReview,
} = require("./fiscalChallengeService");

test("the official bank contains exactly ten versioned questions per level", () => {
    for (const level of ["beginner", "intermediate"]) {
        const questions = questionsForLevel(level);
        assert.equal(questions.length, QUESTIONS_PER_LEVEL);
        assert.equal(new Set(questions.map((question) => question.id)).size, QUESTIONS_PER_LEVEL);
        assert.ok(questions.every((question) => question.contentVersion && question.sourceReference));
        assert.ok(questions.every((question) => !/document pédagogique|selon le document|dans le document/i.test(
            `${question.prompt} ${question.explanation} ${question.sourceReference}`,
        )));
    }
    assert.equal(new Set(FISCAL_CHALLENGE_QUESTIONS.map((question) => question.id)).size, 20);
});

test("calculation answers match the arithmetic in the provided question bank", () => {
    const getQuestion = (id) => FISCAL_CHALLENGE_QUESTIONS.find((question) => question.id === id);
    const calculations = [
        ["beginner-03", 11484],
        ["intermediate-01", 7500],
        ["intermediate-04", 20000],
        ["intermediate-07", 400000],
    ];
    for (const [id, expected] of calculations) {
        const item = getQuestion(id);
        const correctOption = item.options.find((option) => item.correctOptionIds.includes(option.id));
        assert.equal(Number(correctOption.text.replace(/[^\d]/g, "")), expected);
        assert.equal(gradeAnswer(item, item.correctOptionIds).correct, true);
    }
});

test("grades single, multiple and true/false answers exactly and rejects malformed submissions", () => {
    const single = FISCAL_CHALLENGE_QUESTIONS[0];
    const multiple = FISCAL_CHALLENGE_QUESTIONS.find((question) => question.type === "multiple");
    const boolean = FISCAL_CHALLENGE_QUESTIONS.find((question) => question.type === "true_false");

    assert.equal(gradeAnswer(single, ["a"]).correct, true);
    assert.equal(gradeAnswer(single, ["b"]).correct, false);
    assert.equal(gradeAnswer(multiple, ["c", "a", "b"]).correct, true);
    assert.equal(gradeAnswer(multiple, ["a", "b"]).correct, false);
    assert.equal(gradeAnswer(boolean, ["true"]).correct, true);
    assert.throws(() => gradeAnswer(single, ["a", "a"]), FiscalChallengeError);
    assert.throws(() => gradeAnswer(single, ["not-an-option"]), FiscalChallengeError);
    assert.throws(() => gradeAnswer(single, []), FiscalChallengeError);
    assert.throws(() => questionsForLevel("unknown"), FiscalChallengeError);
});

test("public question projection never sends corrections before answer validation", () => {
    const question = FISCAL_CHALLENGE_QUESTIONS[0];
    const safe = publicQuestion(question);
    assert.equal("correctOptionIds" in safe, false);
    assert.equal("explanation" in safe, false);
    assert.equal(safe.sourceReference, question.sourceReference);
    assert.equal(safe.contentVersion, question.contentVersion);
});

test("question-bank edits must preserve IDs, answers, sources, versioning and ten questions per level", () => {
    const changed = FISCAL_CHALLENGE_QUESTIONS.map((question) => ({ ...question, contentVersion: "2026-12-25.2" }));
    assert.equal(validateQuestionBank(changed).length, 20);
    assert.throws(() => validateQuestionBank(changed.slice(1)), FiscalChallengeError);
    assert.throws(() => validateQuestionBank([...changed, changed[0]]), FiscalChallengeError);
    assert.throws(() => validateQuestionBank(changed.map((question, index) => index ? question : { ...question, sourceReference: "" })), FiscalChallengeError);
    assert.throws(() => validateQuestionBank(changed.map((question, index) => index ? question : { ...question, correctOptionIds: ["unknown"] })), FiscalChallengeError);
    assert.throws(() => validateQuestionBank(changed.map((question, index) => index ? question : { ...question, contentVersion: "mixed-version" })), FiscalChallengeError);
});

test("review includes explanations and the server-defined 100-point cap", () => {
    const questions = questionsForLevel("beginner");
    const responses = questions.map((question) => ({
        questionId: question.id,
        correct: true,
        selectedOptionIds: question.correctOptionIds,
    }));
    const review = buildReview(questions, responses);
    assert.equal(review.length, 10);
    assert.ok(review.every((entry) => entry.correct && entry.explanation));
    assert.equal(10 * POINTS_PER_CORRECT, 100);
    assert.equal(10 * XP_PER_CORRECT, 100);
});
