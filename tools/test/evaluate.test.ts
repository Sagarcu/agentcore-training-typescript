import { strict as assert } from "node:assert";
import { test } from "node:test";
import { evaluationCases } from "../evaluation-cases.js";
import { batchEvaluationRequest, evaluationSource } from "../evaluate.js";

const runtimeArn = "arn:aws:bedrock-agentcore:eu-west-1:123456789012:runtime/mathieu_test-AbC123xYz";

test("evaluation reads the traces of this agent's training endpoint", () => {
  assert.deepEqual(evaluationSource(runtimeArn), {
    agentName: "mathieu_test",
    serviceName: "mathieu_test.training",
    logGroupNames: ["aws/spans", "/aws/bedrock-agentcore/runtimes/mathieu_test-AbC123xYz-training"],
  });
  assert.throws(() => evaluationSource("not-an-arn"), /Unexpected Runtime ARN/);
});

test("every case is evaluated for its own session against its assertions and expected tool calls", () => {
  const source = evaluationSource(runtimeArn);
  for (const testCase of evaluationCases) {
    const request = batchEvaluationRequest(testCase, "session-1", source);
    assert.match(request.batchEvaluationName ?? "", new RegExp(`^clippy_mathieu_test_${testCase.id}_[a-z0-9]{6}$`));
    assert.deepEqual(request.dataSourceConfig?.cloudWatchLogs?.filterConfig?.sessionIds, ["session-1"]);
    const metadata = request.evaluationMetadata?.sessionMetadata?.[0];
    assert.equal(metadata?.testScenarioId, testCase.id);
    assert.deepEqual(metadata?.groundTruth?.inline?.assertions, testCase.assertions.map(text => ({ text })));
    const evaluators = request.evaluators?.map(evaluator => evaluator.evaluatorId);
    assert.equal(evaluators?.includes("Builtin.TrajectoryExactOrderMatch"), testCase.expectedTools !== undefined);
  }
  assert.deepEqual(evaluationCases.map(testCase => testCase.id), ["solvable", "rejected", "unknown"]);
});