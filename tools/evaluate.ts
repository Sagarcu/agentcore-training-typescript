import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  GetBatchEvaluationCommand, StartBatchEvaluationCommand, type StartBatchEvaluationCommandInput,
} from "@aws-sdk/client-bedrock-agentcore";
import { runtimeEndpointName } from "../shared/contracts.js";
import { evaluationCases, type EvaluationCase } from "./evaluation-cases.js";
import { createInvocationClient, invokeClippy, loadDeployment } from "./invoke.js";

const help = `Evaluate Clippy Ultra with AgentCore Evaluations:
  npm run evaluate -- --profile profile-name

Runs every case in tools/evaluation-cases.ts against your deployed agent, each with a fresh group,
waits until the traces are available, and scores every case with AgentCore Evaluations.
This takes about 5-10 minutes and is billable.`;

// Where AgentCore Evaluations finds the traces of this agent.
export function evaluationSource(runtimeArn: string) {
  const runtimeId = /:runtime\/([A-Za-z0-9_-]+)$/.exec(runtimeArn)?.[1];
  if (!runtimeId) throw new Error(`Unexpected Runtime ARN: ${runtimeArn}`);
  // The Runtime ID is "<agent name>-<suffix>"; agent names contain no hyphens.
  const agentName = runtimeId.replace(/-[^-]+$/, "");
  return {
    agentName,
    serviceName: `${agentName}.${runtimeEndpointName}`,
    logGroupNames: ["aws/spans", `/aws/bedrock-agentcore/runtimes/${runtimeId}-${runtimeEndpointName}`],
  };
}

export function batchEvaluationRequest(testCase: EvaluationCase, sessionId: string, source: ReturnType<typeof evaluationSource>): StartBatchEvaluationCommandInput {
  return {
    batchEvaluationName: `clippy_${source.agentName}_${testCase.id}_${Math.floor(Date.now() / 1000).toString(36)}`,
    evaluators: [
      { evaluatorId: "Builtin.GoalSuccessRate" },
      ...(testCase.expectedTools ? [{ evaluatorId: "Builtin.TrajectoryExactOrderMatch" }] : []),
    ],
    dataSourceConfig: {
      cloudWatchLogs: {
        serviceNames: [source.serviceName],
        logGroupNames: source.logGroupNames,
        filterConfig: { sessionIds: [sessionId] },
      },
    },
    evaluationMetadata: {
      sessionMetadata: [{
        sessionId,
        testScenarioId: testCase.id,
        groundTruth: { inline: {
          assertions: testCase.assertions.map(text => ({ text })),
          ...(testCase.expectedTools ? { expectedTrajectory: { toolNames: testCase.expectedTools } } : {}),
        } },
      }],
    },
  };
}

function parseProfile(args: string[]) {
  if (args.includes("--help") || args.includes("-h")) return { help: true as const };
  const index = args.indexOf("--profile");
  if (index === -1) {
    if (args.length > 0) throw new Error("Usage: npm run evaluate -- [--profile profile-name]");
    return {};
  }
  const profile = args[index + 1];
  if (!profile || profile.startsWith("-") || args.length !== 2) throw new Error("Usage: npm run evaluate -- [--profile profile-name]");
  return { profile };
}

async function main() {
  const options = parseProfile(process.argv.slice(2));
  if ("help" in options) {
    console.log(help);
    return;
  }
  const deployment = loadDeployment();
  const source = evaluationSource(deployment.runtimeArn);
  const client = createInvocationClient(deployment.region, options.profile);
  try {
    const runs: { testCase: EvaluationCase; sessionId: string }[] = [];
    for (const testCase of evaluationCases) {
      const sessionId = randomUUID();
      const actor = `eval-${randomUUID().slice(0, 8)}`;
      console.log(`\n[${testCase.id}] ${testCase.prompt}  (group ${actor}, session ${sessionId})`);
      try {
        const result = await invokeClippy(client, deployment.runtimeArn, testCase.prompt, actor, sessionId);
        console.log(`Clippy: ${String(result.message)}`);
      } catch (error) {
        console.log(`Invocation failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      runs.push({ testCase, sessionId });
    }

    console.log("\nWaiting 3 minutes until the traces are available in CloudWatch...");
    await sleep(180_000);

    const jobs = [];
    for (const { testCase, sessionId } of runs) {
      const started = await client.send(new StartBatchEvaluationCommand(batchEvaluationRequest(testCase, sessionId, source)));
      jobs.push({ testCase, id: started.batchEvaluationId });
    }

    console.log("Evaluating...");
    for (const job of jobs) {
      let evaluation;
      for (let attempt = 0; attempt < 60; attempt++) {
        evaluation = await client.send(new GetBatchEvaluationCommand({ batchEvaluationId: job.id }));
        if (!["PENDING", "IN_PROGRESS"].includes(evaluation.status ?? "")) break;
        await sleep(10_000);
      }
      console.log(`\n[${job.testCase.id}] status: ${evaluation?.status}`);
      for (const summary of evaluation?.evaluationResults?.evaluatorSummaries ?? []) {
        console.log(`  ${summary.evaluatorId}: score ${summary.statistics?.averageScore ?? "-"} (evaluated ${summary.totalEvaluated ?? 0}, failed ${summary.totalFailed ?? 0})`);
      }
      if (evaluation?.evaluationResults?.numberOfSessionsIgnored) {
        console.log("  The session was ignored: its traces were not found. Wait a few minutes and run again, or ask your instructor whether Transaction Search is enabled.");
      }
    }
    console.log("\nScores run from 0 to 1. Open Amazon Bedrock AgentCore → Evaluations in the console for the explanation per case.");
  } finally {
    client.destroy();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
    process.exitCode = 1;
  });
}