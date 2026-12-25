const { FISCAL_CHALLENGE_QUESTIONS } = require("../data/fiscalChallengeQuestions");

const QUESTIONS_PER_LEVEL = 10;
const POINTS_PER_CORRECT = 10;
const XP_PER_CORRECT = 10;
const LEVELS = ["beginner", "intermediate"];
const QUESTION_TYPES = ["single", "multiple", "true_false", "calculation"];

class FiscalChallengeError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function validateQuestionBank(questions) {
    if (!Array.isArray(questions) || questions.length !== QUESTIONS_PER_LEVEL * LEVELS.length) {
        throw new FiscalChallengeError(400, "La banque doit contenir exactement 20 questions.");
    }
    const ids = new Set();
    const versions = new Set();
    const counts = Object.fromEntries(LEVELS.map((level) => [level, 0]));
    for (const question of questions) {
        if (
            !question ||
            typeof question.id !== "string" ||
            !question.id.trim() ||
            ids.has(question.id) ||
            !LEVELS.includes(question.level) ||
            !QUESTION_TYPES.includes(question.type) ||
            typeof question.prompt !== "string" ||
            !question.prompt.trim() ||
            typeof question.explanation !== "string" ||
            !question.explanation.trim() ||
            typeof question.sourceReference !== "string" ||
            !question.sourceReference.trim() ||
            typeof question.contentVersion !== "string" ||
            !question.contentVersion.trim() ||
            !Array.isArray(question.options) ||
            question.options.length < 2 ||
            !Array.isArray(question.correctOptionIds)
        ) {
            throw new FiscalChallengeError(400, "Une question contient des champs manquants ou invalides.");
        }
        ids.add(question.id);
        versions.add(question.contentVersion);
        counts[question.level] += 1;
        const optionIds = question.options.map((item) => item?.id);
        if (
            question.options.some((item) => typeof item?.id !== "string" || !item.id || typeof item.text !== "string" || !item.text.trim()) ||
            new Set(optionIds).size !== optionIds.length ||
            question.correctOptionIds.length === 0 ||
            new Set(question.correctOptionIds).size !== question.correctOptionIds.length ||
            question.correctOptionIds.some((id) => !optionIds.includes(id)) ||
            (question.type === "multiple" ? question.correctOptionIds.length < 2 : question.correctOptionIds.length !== 1)
        ) {
            throw new FiscalChallengeError(400, "Les choix ou les réponses correctes d’une question sont invalides.");
        }
        if (question.type === "true_false" && (optionIds.length !== 2 || !optionIds.includes("true") || !optionIds.includes("false"))) {
            throw new FiscalChallengeError(400, "Une question vrai/faux doit proposer Vrai et Faux.");
        }
    }
    if (LEVELS.some((level) => counts[level] !== QUESTIONS_PER_LEVEL) || versions.size !== 1) {
        throw new FiscalChallengeError(400, "Chaque niveau doit avoir 10 questions portant la même version de contenu.");
    }
    return questions;
}

function questionsForLevel(level, questions = FISCAL_CHALLENGE_QUESTIONS) {
    if (!LEVELS.includes(level)) throw new FiscalChallengeError(400, "Niveau de jeu invalide.");
    validateQuestionBank(questions);
    const levelQuestions = questions.filter((item) => item.level === level);
    if (levelQuestions.length !== QUESTIONS_PER_LEVEL) {
        throw new FiscalChallengeError(503, "Le contenu de ce niveau est momentanément indisponible.");
    }
    return levelQuestions;
}

function publicQuestion(question) {
    const { correctOptionIds, explanation, ...safeQuestion } = question;
    return safeQuestion;
}

function validateSelectedOptions(question, selectedOptionIds) {
    if (!Array.isArray(selectedOptionIds) || selectedOptionIds.length === 0 || selectedOptionIds.length > question.options.length) {
        throw new FiscalChallengeError(400, "Sélectionne une réponse valide.");
    }
    if (selectedOptionIds.some((id) => typeof id !== "string") || new Set(selectedOptionIds).size !== selectedOptionIds.length) {
        throw new FiscalChallengeError(400, "La sélection de réponses est invalide.");
    }
    const validIds = new Set(question.options.map((item) => item.id));
    if (selectedOptionIds.some((id) => !validIds.has(id))) {
        throw new FiscalChallengeError(400, "La sélection contient une réponse inconnue.");
    }
    if (question.type !== "multiple" && selectedOptionIds.length !== 1) {
        throw new FiscalChallengeError(400, "Une seule réponse doit être sélectionnée.");
    }
    return [...selectedOptionIds].sort();
}

function gradeAnswer(question, selectedOptionIds) {
    const selected = validateSelectedOptions(question, selectedOptionIds);
    const correct = [...question.correctOptionIds].sort();
    return {
        selectedOptionIds: selected,
        correct: selected.length === correct.length && selected.every((id, index) => id === correct[index]),
        correctOptionIds: correct,
        explanation: question.explanation,
    };
}

function buildReview(questions, responses) {
    return questions.map((question) => {
        const response = responses.find((item) => item.questionId === question.id);
        return {
            question: publicQuestion(question),
            selectedOptionIds: response?.selectedOptionIds || [],
            correctOptionIds: question.correctOptionIds,
            correct: response?.correct === true,
            explanation: question.explanation,
        };
    });
}

module.exports = {
    QUESTIONS_PER_LEVEL,
    POINTS_PER_CORRECT,
    XP_PER_CORRECT,
    LEVELS,
    FiscalChallengeError,
    validateQuestionBank,
    questionsForLevel,
    publicQuestion,
    validateSelectedOptions,
    gradeAnswer,
    buildReview,
};
