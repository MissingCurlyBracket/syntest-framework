#!/usr/bin/env tsx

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

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { setupLogger } from "@syntest/logging";

import { ProbabilisticTypeInferenceApproach } from "../lib/approaches/ProbabilisticTypeInferenceApproach";
import { RandomTypeInferenceApproach } from "../lib/approaches/RandomTypeInferenceApproach";
import { GroundTruthExtractor } from "../lib/packages/GroundTruthExtractor";
import { PackageLoader } from "../lib/packages/PackageLoader";
import { TestCase } from "../lib/test-cases/TestCase";
import { TypeInferenceEvaluator } from "../lib/TypeInferenceEvaluator";

const PACKAGES_DIRECTORY = join(dirname(process.argv[1]), "..", "packages");
const RESULTS_DIRECTORY = join(dirname(process.argv[1]), "..", "results");

interface EvaluationResult {
  packageName: string;
  approach: string;
  accuracy: number;
  coverage: number;
  totalInferences: number;
  correctInferences: number;
  executionTime: number;
  timestamp: string;
}

interface EvaluationSummary {
  results: EvaluationResult[];
  summary: {
    totalPackages: number;
    totalApproaches: number;
    averageAccuracy: Record<string, number>;
    executionTime: number;
  };
}

function createTestCasesFromPackage(
  packageName: string,
  packageLoader: PackageLoader,
): TestCase[] {
  console.log(`  🔍 Creating test cases for ${packageName}...`);

  const evaluationPackage = packageLoader.loadPackage(packageName);
  const testCases: TestCase[] = [];

  // Create a GroundTruthExtractor for this package
  const groundTruthExtractor = new GroundTruthExtractor(evaluationPackage);
  const groundTruthPredictions = groundTruthExtractor.extractGroundTruth();

  // Create test cases from source files (limit to first 3 for demo)
  const sourceFilesToProcess = evaluationPackage.sourceFiles.slice(0, 3);

  for (const sourceFile of sourceFilesToProcess) {
    if (!existsSync(sourceFile)) {
      continue;
    }

    try {
      const sourceCode = readFileSync(sourceFile, "utf8");
      const fileName = sourceFile.split("/").pop() || sourceFile;

      // Use all ground truth predictions for simplicity
      // In a real implementation, you'd filter by source file
      const relevantGroundTruth = groundTruthPredictions.slice(0, 10); // Limit for demo

      if (relevantGroundTruth.length === 0) {
        continue; // Skip files without ground truth
      }

      testCases.push({
        id: `${packageName}-${fileName}`,
        name: `${packageName}: ${fileName}`,
        sourceCode,
        groundTruth: relevantGroundTruth.map((gt) => ({
          identifier: gt.identifier,
          actualType: gt.predictedType,
          position: gt.position,
          scope: gt.context?.scope || "global",
        })),
      });
    } catch (error) {
      console.warn(`    ⚠️  Failed to read source file ${sourceFile}:`, error);
    }
  }

  console.log(`  ✓ Created ${testCases.length} test cases`);
  return testCases;
}

async function evaluatePackage(
  packageName: string,
): Promise<EvaluationResult[]> {
  console.log(`\n📦 Evaluating package: ${packageName}`);

  const packageLoader = new PackageLoader(PACKAGES_DIRECTORY);

  try {
    // Load the package and create test cases
    const evaluationPackage = packageLoader.loadPackage(packageName);
    const rootContext = packageLoader.createRootContext(evaluationPackage);
    const testCases = createTestCasesFromPackage(packageName, packageLoader);

    if (testCases.length === 0) {
      console.warn(`  ⚠️  No test cases generated for ${packageName}`);
      return [];
    }

    console.log(
      `  ✓ Created RootContext with ${evaluationPackage.sourceFiles.length} source files`,
    );
    console.log(`  ✓ Generated ${testCases.length} test cases`);

    // Initialize approaches
    const approaches = [
      new RandomTypeInferenceApproach(),
      new ProbabilisticTypeInferenceApproach(),
    ];

    const results: EvaluationResult[] = [];

    // Evaluate each approach
    for (const approach of approaches) {
      console.log(`  🔍 Running ${approach.name} approach...`);

      // Create evaluator and register approach
      const evaluator = new TypeInferenceEvaluator(rootContext);
      evaluator.registerApproach(approach);

      // Run evaluation
      const evaluationResult = await evaluator.evaluateApproach(
        approach.name,
        testCases,
        { rootContext },
      );

      console.log(
        `    ✓ Accuracy: ${(evaluationResult.accuracy * 100).toFixed(1)}%`,
      );
      console.log(`    ✓ Time: ${evaluationResult.executionTime}ms`);

      // Calculate coverage
      const totalPossibleInferences = testCases.reduce(
        (sum, tc) => sum + tc.groundTruth.length,
        0,
      );
      const coverage =
        totalPossibleInferences > 0
          ? evaluationResult.totalPredictions / totalPossibleInferences
          : 0;

      results.push({
        packageName,
        approach: approach.name,
        accuracy: evaluationResult.accuracy,
        coverage,
        totalInferences: evaluationResult.totalPredictions,
        correctInferences: evaluationResult.correctPredictions,
        executionTime: evaluationResult.executionTime,
        timestamp: new Date().toISOString(),
      });
    }

    return results;
  } catch (error) {
    console.error(`  ❌ Failed to evaluate ${packageName}:`, error);
    return [];
  }
}

function generateReport(results: EvaluationResult[]): void {
  // Create results directory
  if (!existsSync(RESULTS_DIRECTORY)) {
    mkdirSync(RESULTS_DIRECTORY, { recursive: true });
  }

  // Calculate summary statistics
  const totalPackages = new Set(results.map((r) => r.packageName)).size;
  const totalApproaches = new Set(results.map((r) => r.approach)).size;

  const averageAccuracy: Record<string, number> = {};
  const approaches = new Set(results.map((r) => r.approach));

  for (const approach of approaches) {
    const approachResults = results.filter((r) => r.approach === approach);
    const avgAccuracy =
      approachResults.reduce((sum, r) => sum + r.accuracy, 0) /
      approachResults.length;
    averageAccuracy[approach] = avgAccuracy;
  }

  const totalExecutionTime = results.reduce(
    (sum, r) => sum + r.executionTime,
    0,
  );

  const summary: EvaluationSummary = {
    results,
    summary: {
      totalPackages,
      totalApproaches,
      averageAccuracy,
      executionTime: totalExecutionTime,
    },
  };

  // Write detailed JSON report
  const jsonFile = join(
    RESULTS_DIRECTORY,
    `evaluation-${new Date().toISOString().split("T")[0]}.json`,
  );
  writeFileSync(jsonFile, JSON.stringify(summary, undefined, 2));

  // Generate markdown report
  const markdownFile = join(
    RESULTS_DIRECTORY,
    `evaluation-${new Date().toISOString().split("T")[0]}.md`,
  );
  const markdown = generateMarkdownReport(summary);
  writeFileSync(markdownFile, markdown);

  console.log(`\n📊 Reports generated:`);
  console.log(`  📄 JSON: ${jsonFile}`);
  console.log(`  📝 Markdown: ${markdownFile}`);
}

function generateMarkdownReport(summary: EvaluationSummary): string {
  const { results, summary: summaryStats } = summary;

  let markdown = `# Type Inference Evaluation Report\n\n`;
  markdown += `**Generated:** ${new Date().toISOString()}\n\n`;

  // Summary section
  markdown += `## Summary\n\n`;
  markdown += `- **Packages Evaluated:** ${summaryStats.totalPackages}\n`;
  markdown += `- **Approaches Tested:** ${summaryStats.totalApproaches}\n`;
  markdown += `- **Total Execution Time:** ${summaryStats.executionTime}ms\n\n`;

  // Average accuracy by approach
  markdown += `## Average Accuracy by Approach\n\n`;
  for (const [approach, accuracy] of Object.entries(
    summaryStats.averageAccuracy,
  )) {
    markdown += `- **${approach}:** ${(accuracy * 100).toFixed(1)}%\n`;
  }
  markdown += `\n`;

  // Detailed results table
  markdown += `## Detailed Results\n\n`;
  markdown += `| Package | Approach | Accuracy | Coverage | Correct/Total | Time (ms) |\n`;
  markdown += `|---------|----------|----------|----------|---------------|----------|\n`;

  for (const result of results) {
    markdown += `| ${result.packageName} | ${result.approach} | ${(result.accuracy * 100).toFixed(1)}% | ${(result.coverage * 100).toFixed(1)}% | ${result.correctInferences}/${result.totalInferences} | ${result.executionTime} |\n`;
  }

  markdown += `\n## Performance Analysis\n\n`;

  // Group by package for comparison
  const packageGroups = new Map<string, EvaluationResult[]>();
  for (const result of results) {
    if (!packageGroups.has(result.packageName)) {
      packageGroups.set(result.packageName, []);
    }
    const existing = packageGroups.get(result.packageName);
    if (existing) {
      existing.push(result);
    }
  }

  for (const [packageName, packageResults] of packageGroups) {
    markdown += `### ${packageName}\n\n`;

    const randomResult = packageResults.find((r) => r.approach === "Random");
    const probabilisticResult = packageResults.find(
      (r) => r.approach === "Probabilistic",
    );

    if (randomResult && probabilisticResult) {
      const improvement =
        ((probabilisticResult.accuracy - randomResult.accuracy) /
          randomResult.accuracy) *
        100;
      markdown += `- **Probabilistic vs Random:** ${improvement.toFixed(1)}% improvement in accuracy\n`;
      markdown += `- **Random Baseline:** ${(randomResult.accuracy * 100).toFixed(1)}% accuracy\n`;
      markdown += `- **Probabilistic Performance:** ${(probabilisticResult.accuracy * 100).toFixed(1)}% accuracy\n`;
    }

    markdown += `\n`;
  }

  return markdown;
}

async function main(): Promise<void> {
  // Initialize logger before using any SynTest components
  setupLogger("log", [], "error");

  console.log("🚀 Starting Type Inference Evaluation...\n");

  const packageLoader = new PackageLoader(PACKAGES_DIRECTORY);
  const availablePackages = packageLoader.getAvailablePackages();

  if (availablePackages.length === 0) {
    console.error("❌ No packages found. Run 'npm run setup-packages' first.");
    process.exit(1);
  }

  console.log(
    `📋 Found ${availablePackages.length} packages: ${availablePackages.join(", ")}`,
  );

  const allResults: EvaluationResult[] = [];

  // Evaluate each package
  for (const packageName of availablePackages) {
    const packageResults = await evaluatePackage(packageName);
    allResults.push(...packageResults);
  }

  if (allResults.length === 0) {
    console.error("❌ No evaluation results generated.");
    process.exit(1);
  }

  // Generate reports
  generateReport(allResults);

  console.log("\n✨ Evaluation complete!");

  // Print summary to console
  const approaches = new Set(allResults.map((r) => r.approach));
  console.log("\n📈 Final Results:");
  for (const approach of approaches) {
    const approachResults = allResults.filter((r) => r.approach === approach);
    const avgAccuracy =
      approachResults.reduce((sum, r) => sum + r.accuracy, 0) /
      approachResults.length;
    console.log(
      `  ${approach}: ${(avgAccuracy * 100).toFixed(1)}% average accuracy`,
    );
  }
}

// eslint-disable-next-line unicorn/prefer-top-level-await
main().catch(console.error);
