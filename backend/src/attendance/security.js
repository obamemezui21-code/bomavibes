const crypto = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);
const PASSWORD_BYTES = 64;

function normalizeEmail(value) {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function normalizeCode(value) {
    return typeof value === "string" ? value.trim().toUpperCase().replace(/[\s-]/g, "") : "";
}

function makeCode(prefix) {
    return `${prefix}-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
}

async function hashPassword(password) {
    if (typeof password !== "string" || password.length < 12 || password.length > 200) {
        throw new Error("Le mot de passe doit contenir entre 12 et 200 caractères.");
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = await scrypt(password, salt, PASSWORD_BYTES);
    return { salt, hash: hash.toString("hex") };
}

async function verifyPassword(password, salt, expectedHash) {
    if (typeof password !== "string" || password.length > 200 || typeof salt !== "string" || typeof expectedHash !== "string") return false;
    const expected = Buffer.from(expectedHash, "hex");
    if (expected.length !== PASSWORD_BYTES) return false;
    const actual = await scrypt(password, salt, PASSWORD_BYTES);
    return crypto.timingSafeEqual(actual, expected);
}

function signPayload(payload, secret) {
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
    return `${encoded}.${signature}`;
}

function verifyPayload(token, secret, now = Date.now()) {
    if (typeof token !== "string") return null;
    const [encoded, suppliedSignature, extra] = token.split(".");
    if (!encoded || !suppliedSignature || extra) return null;
    const expected = crypto.createHmac("sha256", secret).update(encoded).digest();
    let supplied;
    try {
        supplied = Buffer.from(suppliedSignature, "base64url");
    } catch {
        return null;
    }
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
    try {
        const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
        if (!payload || !Number.isFinite(payload.exp) || payload.exp <= now) return null;
        return payload;
    } catch {
        return null;
    }
}

function getEncryptionKey(value = process.env.SCHOOL_ATTENDANCE_FACE_KEY) {
    if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value)) {
        throw new Error("SCHOOL_ATTENDANCE_FACE_KEY doit contenir 64 caractères hexadécimaux.");
    }
    return Buffer.from(value, "hex");
}

function encryptFaceTemplate(template, key = getEncryptionKey()) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(template)), cipher.final()]);
    return {
        iv: iv.toString("base64"),
        tag: cipher.getAuthTag().toString("base64"),
        data: encrypted.toString("base64"),
    };
}

function decryptFaceTemplate(record, key = getEncryptionKey()) {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(record.iv, "base64"));
    decipher.setAuthTag(Buffer.from(record.tag, "base64"));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(record.data, "base64")), decipher.final()]);
    const template = JSON.parse(decrypted.toString("utf8"));
    if (!Array.isArray(template) || template.length === 0 || template.some((value) => !Number.isFinite(value))) {
        throw new Error("Gabarit facial chiffré invalide.");
    }
    return template;
}

function cosineSimilarity(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
        throw new Error("Les gabarits faciaux ne sont pas compatibles.");
    }
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) throw new Error("Le gabarit facial contient une valeur invalide.");
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    if (normA === 0 || normB === 0) throw new Error("Le gabarit facial est vide.");
    return dot / Math.sqrt(normA * normB);
}

function findFaceMatch(embedding, candidates, { threshold = 0.5, margin = 0.08 } = {}) {
    const ranked = candidates
        .map((candidate) => ({ ...candidate, score: cosineSimilarity(embedding, candidate.embedding) }))
        .sort((a, b) => b.score - a.score);
    const best = ranked[0];
    const next = ranked[1];
    if (!best || best.score < threshold || (next && best.score - next.score < margin)) return null;
    return best;
}

module.exports = {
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
    cosineSimilarity,
    findFaceMatch,
};
