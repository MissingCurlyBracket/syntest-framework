/*
 * Copyright 2020-2025 SynTest contributors
 *
 * This file is part of SynTest Framework.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { LLMTypeInferenceApproach } from "./approaches/LLMTypeInferenceApproach";
import { ProbabilisticTypeInferenceApproach } from "./approaches/ProbabilisticTypeInferenceApproach";
import { RandomTypeInferenceApproach } from "./approaches/RandomTypeInferenceApproach";
import { TestCaseLoader } from "./test-cases/TestCaseLoader";
import { TypeInferenceEvaluator } from "./TypeInferenceEvaluator";

/**
 * Demo script showing how to use the type inference evaluation framework
 */
async function runEvaluationDemo(): Promise<void> {
  console.log("Starting Type Inference Evaluation Demo");
  console.log("======================================\n");

  const evaluator = new TypeInferenceEvaluator();

  // Register approaches
  const randomApproach = new RandomTypeInferenceApproach();
  evaluator.registerApproach(randomApproach);

  const probabilisticApproach = new ProbabilisticTypeInferenceApproach();
  evaluator.registerApproach(probabilisticApproach);

  // Note: LLM approach requires OpenAI API key in config
  const llmApproach = new LLMTypeInferenceApproach();
  evaluator.registerApproach(llmApproach);

  console.log("Registered approaches:", evaluator.getRegisteredApproaches());

  const testCases = TestCaseLoader.getSampleTestCases();
  console.log(`\nLoaded ${testCases.length} test cases:`);
  for (const testCase of testCases) {
    console.log(`  - ${testCase.name}`);
  }

  // Configure approaches
  const configByApproach = new Map<string, Record<string, unknown>>();
  configByApproach.set("Random Type Inference", {
    availableTypes: [
      "boolean",
      "string",
      "number",
      "object",
      "array",
      "function",
    ],
    randomTypeProbability: 1,
  });
  configByApproach.set("Probabilistic Type Inference", {});

  // LLM approach configuration - requires OpenAI API key
  // To use this approach, set the OPENAI_API_KEY environment variable
  configByApproach.set("LLM Type Inference", {
    openaiApiKey: process.env["OPENAI_API_KEY"] || "", // Will skip if no API key
    model: "gpt-3.5-turbo",
    temperature: 0.1,
    maxTokens: 2000,
  });

  // Evaluate all approaches
  console.log("\nStarting evaluation...\n");
  const results = await evaluator.evaluateAllApproaches(
    testCases,
    configByApproach,
  );

  evaluator.printResults(results);

  const randomResult = results.get("Random Type Inference");
  if (randomResult) {
    console.log("\nDetailed metrics for Random Type Inference:");
    console.log("-".repeat(50));
    console.log(`Total predictions: ${randomResult.totalPredictions}`);
    console.log(`Correct predictions: ${randomResult.correctPredictions}`);
    console.log(
      `Overall accuracy: ${(randomResult.accuracy * 100).toFixed(2)}%`,
    );

    console.log(`\nExecution time: ${randomResult.executionTime}ms`);
  }

  const probabilisticResult = results.get("Probabilistic Type Inference");
  if (probabilisticResult) {
    console.log("\nDetailed metrics for Probabilistic Type Inference:");
    console.log("-".repeat(52));
    console.log(`Total predictions: ${probabilisticResult.totalPredictions}`);
    console.log(
      `Correct predictions: ${probabilisticResult.correctPredictions}`,
    );
    console.log(
      `Overall accuracy: ${(probabilisticResult.accuracy * 100).toFixed(2)}%`,
    );

    console.log(`\nExecution time: ${probabilisticResult.executionTime}ms`);
  }

  const llmResult = results.get("LLM Type Inference");
  if (llmResult) {
    console.log("\nDetailed metrics for LLM Type Inference:");
    console.log("-".repeat(42));
    console.log(`Total predictions: ${llmResult.totalPredictions}`);
    console.log(`Correct predictions: ${llmResult.correctPredictions}`);
    console.log(`Overall accuracy: ${(llmResult.accuracy * 100).toFixed(2)}%`);

    console.log(`\nExecution time: ${llmResult.executionTime}ms`);
  } else {
    console.log(
      "\nLLM Type Inference: Skipped (likely missing OpenAI API key)",
    );
  }

  console.log("\nEvaluation complete!");
}

export { runEvaluationDemo };
