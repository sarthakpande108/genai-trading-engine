import test from "node:test";
import assert from "node:assert/strict";
import { generateWalkForwardFolds } from "../walk-forward.js";

test("expanding folds preserve chronology and future-only test windows", () => {
  const folds = generateWalkForwardFolds([0,1,2,3,4,5,6,7,8,9], { initialTrainSize: 4, testSize: 2 });
  assert.equal(folds.length, 3);
  assert.deepEqual(folds.map(f => f.train), [[0,1,2,3],[0,1,2,3,4,5],[0,1,2,3,4,5,6,7]]);
  assert.deepEqual(folds.map(f => f.test), [[4,5],[6,7],[8,9]]);
  for (const fold of folds) assert.ok(Math.max(...fold.trainIndices) < Math.min(...fold.testIndices));
});

test("gap embargoes observations between training and test", () => {
  const folds = generateWalkForwardFolds([0,1,2,3,4,5,6,7], { initialTrainSize: 3, testSize: 2, stepSize: 2, gap: 1 });
  assert.deepEqual(folds[0].train, [0,1,2]);
  assert.deepEqual(folds[0].test, [4,5]);
  assert.equal(folds[0].gapStart, 3);
  assert.equal(folds[0].gapEnd, 4);
  assert.deepEqual(folds[1].test, [6,7]);
});

test("incomplete trailing test windows are omitted", () => {
  const folds = generateWalkForwardFolds([0,1,2,3,4,5,6], { initialTrainSize: 3, testSize: 2, stepSize: 2 });
  assert.equal(folds.length, 2);
  assert.deepEqual(folds.at(-1).test, [5,6]);
});

test("splitter validates dimensions and available observations", () => {
  assert.throws(() => generateWalkForwardFolds("x", {initialTrainSize:2,testSize:1}), TypeError);
  assert.throws(() => generateWalkForwardFolds([1,2,3], {initialTrainSize:0,testSize:1}), RangeError);
  assert.throws(() => generateWalkForwardFolds([1,2,3], {initialTrainSize:2,testSize:1,stepSize:0}), RangeError);
  assert.throws(() => generateWalkForwardFolds([1,2,3], {initialTrainSize:2,testSize:1,gap:-1}), RangeError);
  assert.throws(() => generateWalkForwardFolds([1,2,3], {initialTrainSize:3,testSize:1}), RangeError);
});
