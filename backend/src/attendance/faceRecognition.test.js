const test = require("node:test");
const assert = require("node:assert/strict");
const { decodeFaces, alignmentTransform } = require("./faceRecognition");

function outputsWithSingleFace() {
    const outputs = {};
    for (const [stride, cells] of [[8, 6400], [16, 1600], [32, 400]]) {
        outputs[`cls_${stride}`] = { data: new Float32Array(cells) };
        outputs[`obj_${stride}`] = { data: new Float32Array(cells) };
        outputs[`bbox_${stride}`] = { data: new Float32Array(cells * 4) };
        outputs[`kps_${stride}`] = { data: new Float32Array(cells * 10) };
    }
    const index = 20 * 80 + 20;
    outputs.cls_8.data[index] = 1;
    outputs.obj_8.data[index] = 1;
    outputs.bbox_8.data.set([0.5, 0.5, Math.log(16), Math.log(20)], index * 4);
    const points = [[140, 145], [180, 145], [160, 165], [145, 190], [175, 190]];
    outputs.kps_8.data.set(points.flatMap(([x, y]) => [x / 8 - 20, y / 8 - 20]), index * 10);
    return outputs;
}

test("YuNet output decoding recovers a face box and its five landmarks", () => {
    const [face] = decodeFaces(outputsWithSingleFace());
    assert.equal(face.score, 1);
    assert.ok(Math.abs(face.x - 100) < 0.001);
    assert.ok(Math.abs(face.y - 84) < 0.001);
    assert.ok(Math.abs(face.width - 128) < 0.001);
    assert.ok(Math.abs(face.height - 160) < 0.001);
    assert.deepEqual(face.points[0], [140, 145]);
});

test("face alignment transform maps the five source landmarks to SFace's reference", () => {
    const target = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
    const source = target.map(([x, y]) => [2 * x + 12, 2 * y + 8]);
    const transform = alignmentTransform(source);
    for (let i = 0; i < target.length; i++) {
        const x = transform.a * source[i][0] - transform.b * source[i][1] + transform.tx;
        const y = transform.b * source[i][0] + transform.a * source[i][1] + transform.ty;
        assert.ok(Math.abs(x - target[i][0]) < 0.001);
        assert.ok(Math.abs(y - target[i][1]) < 0.001);
    }
});
