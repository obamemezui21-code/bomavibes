const test = require("node:test");
const assert = require("node:assert/strict");
const {
    hashPassword,
    verifyPassword,
    signPayload,
    verifyPayload,
    encryptFaceTemplate,
    decryptFaceTemplate,
    cosineSimilarity,
    findFaceMatch,
    normalizeCode,
} = require("./security");

test("school passwords are hashed and verified without accepting a wrong password", async () => {
    const credential = await hashPassword("Une phrase secrète longue 2026!");
    assert.notEqual(credential.hash, "Une phrase secrète longue 2026!");
    assert.equal(await verifyPassword("Une phrase secrète longue 2026!", credential.salt, credential.hash), true);
    assert.equal(await verifyPassword("autre phrase", credential.salt, credential.hash), false);
    await assert.rejects(() => hashPassword("court"), /12 et 200/);
});

test("signed tokens reject tampering and expired sessions", () => {
    const now = 1_800_000_000_000;
    const token = signPayload({ sub: "member-1", exp: now + 60_000 }, "test-secret");
    assert.deepEqual(verifyPayload(token, "test-secret", now), { sub: "member-1", exp: now + 60_000 });
    assert.equal(verifyPayload(`${token}x`, "test-secret", now), null);
    assert.equal(verifyPayload(signPayload({ sub: "member-1", exp: now }, "test-secret"), "test-secret", now), null);
});

test("face templates are encrypted at rest and authenticated on decrypt", () => {
    const key = Buffer.alloc(32, 7);
    const encrypted = encryptFaceTemplate([0.1, 0.2, 0.3], key);
    assert.equal(JSON.stringify(encrypted).includes("0.1"), false);
    assert.deepEqual(decryptFaceTemplate(encrypted, key), [0.1, 0.2, 0.3]);
    assert.throws(() => decryptFaceTemplate(encrypted, Buffer.alloc(32, 8)));
});

test("face similarity rejects mismatched vectors and calculates cosine similarity", () => {
    assert.ok(cosineSimilarity([1, 0], [0.9, 0.1]) > 0.99);
    assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
    assert.throws(() => cosineSimilarity([1], [1, 2]), /compatibles/);
    assert.equal(normalizeCode("stu-ab 12"), "STUAB12");
});

test("face matching requires both a strong score and a clear margin over other students", () => {
    const query = [1, 0];
    assert.equal(findFaceMatch(query, [{ id: "a", embedding: [0.9, 0.1] }])?.id, "a");
    assert.equal(findFaceMatch(query, [{ id: "a", embedding: [0.3, 0.95] }]), null);
    assert.equal(
        findFaceMatch(query, [
            { id: "a", embedding: [0.99, 0.1] },
            { id: "b", embedding: [0.98, 0.1] },
        ]),
        null,
    );
});
