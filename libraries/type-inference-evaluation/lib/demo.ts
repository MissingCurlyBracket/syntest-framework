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

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { setupLogger } from "@syntest/logging";

import { ProbabilisticTypeInferenceApproach } from "./approaches/ProbabilisticTypeInferenceApproach";
import { RandomTypeInferenceApproach } from "./approaches/RandomTypeInferenceApproach";
import { GroundTruthExtractor } from "./packages/GroundTruthExtractor";
import { PackageLoader } from "./packages/PackageLoader";
import { TypeInferenceEvaluator } from "./TypeInferenceEvaluator";

// Constants
const RANDOM_APPROACH_NAME = "Random Type Inference";
const PROBABILISTIC_APPROACH_NAME = "Probabilistic Type Inference";

/**
 * Demo script showing how to use the enhanced type inference evaluation framework
 * with RootContext integration and package-based evaluation
 */
async function runEvaluationDemo(): Promise<void> {
  // Initialize logger before using any SynTest components
  setupLogger("log", [], "info");

  console.log("🚀 Type Inference Evaluation Demo - RootContext Integration");
  console.log("============================================================\n");

  // Package-based evaluation (if packages are available)
  console.log("📦 Demo: Package-based Evaluation");
  console.log("-".repeat(60));
  await runPackageEvaluation();
}

/**
 * Demonstrates package-based evaluation
 */
async function runPackageEvaluation(): Promise<void> {
  try {
    const packagesRoot = join(process.cwd(), "packages");
    const packageLoader = new PackageLoader(packagesRoot);
    const availablePackages = packageLoader.getAvailablePackages();

    if (availablePackages.length === 0) {
      console.log("📋 No evaluation packages found.");
      console.log(
        "💡 Run 'npm run setup-packages' to set up evaluation packages",
      );
      console.log(
        "   (Express.js and Lodash with their TypeScript definitions)",
      );
      return;
    }

    console.log(
      `✓ Found ${availablePackages.length} packages: ${availablePackages.join(", ")}`,
    );

    // Demonstrate package loading
    const packageName = availablePackages[0];
    console.log(`\n📦 Loading package: ${packageName}`);

    const evaluationPackage = packageLoader.loadPackage(packageName);
    console.log(`✓ Package loaded:`);
    console.log(`  - Source files: ${evaluationPackage.sourceFiles.length}`);
    console.log(`  - Type files: ${evaluationPackage.typeFiles.length}`);

    // Create RootContext for the package
    console.log(`\n🔨 Creating RootContext for ${packageName}...`);
    const rootContext = packageLoader.createRootContext(evaluationPackage);
    console.log(`✓ RootContext created successfully`);

    // Extract ground truth
    const groundTruthExtractor = new GroundTruthExtractor(evaluationPackage);
    const groundTruthPredictions = groundTruthExtractor.extractGroundTruth();
    console.log(
      `✓ Extracted ${groundTruthPredictions.length} ground truth type predictions`,
    );

    // Create and run evaluator with RootContext
    const evaluator = new TypeInferenceEvaluator(rootContext);

    const randomApproach = new RandomTypeInferenceApproach();
    evaluator.registerApproach(randomApproach);

    const probabilisticApproach = new ProbabilisticTypeInferenceApproach();
    evaluator.registerApproach(probabilisticApproach);

    // Create a simple test case from the first source file
    if (evaluationPackage.sourceFiles.length > 0) {
      const sourceFile = evaluationPackage.sourceFiles[0];
      const fileName = sourceFile.split("/").pop() || sourceFile;

      try {
        const sourceCode = readFileSync(sourceFile, "utf8");

        const testCase = {
          id: `${packageName}-${fileName}`,
          name: `${packageName}: ${fileName}`,
          sourceCode: sourceCode.slice(0, 1000), // Limit for demo
          groundTruth: groundTruthPredictions.slice(0, 5).map((gt) => ({
            identifier: gt.identifier,
            actualType: gt.predictedType,
            position: gt.position,
            scope: gt.context?.scope || "global",
          })),
        };

        console.log(`\n🔍 Running package-based evaluation...`);
        console.log(`  Test case: ${testCase.name}`);
        console.log(`  Ground truth items: ${testCase.groundTruth.length}`);

        const configMap = new Map<
          string,
          { [key: string]: unknown; rootContext: typeof rootContext }
        >();
        configMap.set(RANDOM_APPROACH_NAME, { rootContext });
        configMap.set(PROBABILISTIC_APPROACH_NAME, { rootContext });

        const results = await evaluator.evaluateAllApproaches(
          [testCase],
          configMap,
        );

        printComparisonResults(results, `Package-based (${packageName})`);
      } catch (fileError) {
        console.warn(`⚠️  Could not read source file: ${fileError}`);
      }
    }
  } catch (error) {
    console.warn("⚠️  Package evaluation demo failed:", error);
    console.log(
      "💡 Make sure packages are set up with 'npm run setup-packages'",
    );
  }
}

/**
 * Print comparison results between approaches
 */
function printComparisonResults(
  results: Map<
    string,
    {
      accuracy: number;
      correctPredictions: number;
      totalPredictions: number;
      executionTime: number;
    }
  >,
  title: string,
): void {
  console.log(`\n📊 ${title} Results:`);
  console.log("-".repeat(title.length + 10));

  const approaches = [...results.keys()];
  if (approaches.length === 0) {
    console.log("No results available");
    return;
  }

  // Print summary table
  console.log("| Approach | Accuracy | Correct/Total | Time (ms) |");
  console.log("|----------|----------|---------------|-----------|");

  for (const approach of approaches) {
    const result = results.get(approach);
    if (result) {
      const accuracy = (result.accuracy * 100).toFixed(1);
      const ratio = `${result.correctPredictions}/${result.totalPredictions}`;
      console.log(
        `| ${approach.padEnd(8)} | ${accuracy.padStart(7)}% | ${ratio.padStart(13)} | ${result.executionTime.toString().padStart(8)} |`,
      );
    }
  }

  // Print improvement analysis
  if (approaches.length >= 2) {
    const randomResult = results.get(RANDOM_APPROACH_NAME);
    const probabilisticResult = results.get(PROBABILISTIC_APPROACH_NAME);

    if (randomResult && probabilisticResult) {
      const improvement =
        ((probabilisticResult.accuracy - randomResult.accuracy) /
          randomResult.accuracy) *
        100;
      console.log(
        `\n💡 Probabilistic approach shows ${improvement.toFixed(1)}% ${improvement >= 0 ? "improvement" : "decrease"} over random baseline`,
      );
    }
  }
}

export { runEvaluationDemo };
