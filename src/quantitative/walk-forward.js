/**
 * Deterministic expanding-window walk-forward splits.
 * Observations must be ordered oldest-to-newest. No shuffling occurs.
 * An optional gap embargoes observations between training and test windows.
 */
export function generateWalkForwardFolds(observations, {
  initialTrainSize, testSize, stepSize = testSize, gap = 0,
} = {}) {
  if (!Array.isArray(observations)) {
    throw new TypeError("observations must be an array ordered oldest-to-newest");
  }
  const positiveInteger = (value, name) => {
    if (!Number.isInteger(value) || value < 1) {
      throw new RangeError(name + " must be a positive integer");
    }
  };
  positiveInteger(initialTrainSize, "initialTrainSize");
  positiveInteger(testSize, "testSize");
  positiveInteger(stepSize, "stepSize");
  if (!Number.isInteger(gap) || gap < 0) {
    throw new RangeError("gap must be a non-negative integer");
  }
  if (initialTrainSize + gap + testSize > observations.length) {
    throw new RangeError("observations do not contain a complete initial train/gap/test window");
  }
  const folds = [];
  let trainEnd = initialTrainSize;
  while (trainEnd + gap + testSize <= observations.length) {
    const testStart = trainEnd + gap;
    const testEnd = testStart + testSize;
    folds.push({
      fold: folds.length + 1,
      trainStart: 0, trainEnd, gapStart: trainEnd, gapEnd: testStart,
      testStart, testEnd,
      trainIndices: Array.from({ length: trainEnd }, (_, i) => i),
      testIndices: Array.from({ length: testSize }, (_, i) => testStart + i),
      train: observations.slice(0, trainEnd),
      test: observations.slice(testStart, testEnd),
    });
    trainEnd += stepSize;
  }
  return folds;
}
