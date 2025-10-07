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

import { EvaluationResult } from "../interfaces/EvaluationResult";
import { TypePrediction } from "../interfaces/TypePrediction";
import { GroundTruthType } from "../test-cases/TestCase";

export class EvaluationMetrics {
  /**
   * Calculate overall accuracy
   * @param predictions Type predictions
   * @param groundTruth Ground truth types
   * @returns Accuracy score (0-1)
   */
  static calculateAccuracy(
    predictions: TypePrediction[],
    groundTruth: GroundTruthType[],
  ): number {
    const matches = EvaluationMetrics.getMatches(predictions, groundTruth);
    const correctPredictions = matches.filter((match) => match.correct).length;
    return matches.length > 0 ? correctPredictions / matches.length : 0;
  }

  /**
   * Generate a complete evaluation result
   * @param approachName Name of the evaluated approach
   * @param predictions Type predictions
   * @param groundTruth Ground truth types
   * @param executionTime Execution time in milliseconds
   * @returns Complete evaluation result
   */
  static generateEvaluationResult(
    approachName: string,
    predictions: TypePrediction[],
    groundTruth: GroundTruthType[],
    executionTime: number,
  ): EvaluationResult {
    const matches = EvaluationMetrics.getMatches(predictions, groundTruth);
    const correctPredictions = matches.filter((match) => match.correct).length;

    console.log(`\n--- Detailed Predictions for ${approachName} ---`);
    console.log(
      "Identifier | Line:Col | Predicted Type | Ground Truth | Correct",
    );
    console.log("-".repeat(70));

    for (const match of matches) {
      const status = match.correct ? "✓" : "✗";
      const identifier = match.prediction.identifier.padEnd(10);
      const position = match.prediction.position
        ? `${match.prediction.position.line}:${match.prediction.position.column}`.padEnd(
            8,
          )
        : "N/A".padEnd(8);
      const predicted = match.predictedType.padEnd(14);
      const actual = match.actualType.padEnd(12);
      console.log(
        `${identifier} | ${position} | ${predicted} | ${actual} | ${status}`,
      );
    }

    if (matches.length === 0) {
      console.log("No matching predictions found");
    }

    console.log("-".repeat(70));

    const accuracy = EvaluationMetrics.calculateAccuracy(
      predictions,
      groundTruth,
    );

    return {
      approachName,
      predictions,
      accuracy,
      totalPredictions: matches.length,
      correctPredictions,
      executionTime,
    };
  }

  /**
   * Match predictions with ground truth based on position and identifier
   */
  private static getMatches(
    predictions: TypePrediction[],
    groundTruth: GroundTruthType[],
  ): Array<{
    prediction: TypePrediction;
    groundTruth: GroundTruthType;
    correct: boolean;
    predictedType: string;
    actualType: string;
  }> {
    const matches: Array<{
      prediction: TypePrediction;
      groundTruth: GroundTruthType;
      correct: boolean;
      predictedType: string;
      actualType: string;
    }> = [];

    for (const prediction of predictions) {
      // First try to match by identifier and position (most precise)
      let matchingGroundTruth = groundTruth.find(
        (gt) =>
          gt.identifier === prediction.identifier &&
          prediction.position &&
          gt.position.line === prediction.position.line &&
          gt.position.column === prediction.position.column,
      );

      // If no position-based match and no position info, fall back to identifier-only matching
      if (!matchingGroundTruth && !prediction.position) {
        matchingGroundTruth = groundTruth.find(
          (gt) => gt.identifier === prediction.identifier,
        );
      }

      if (matchingGroundTruth) {
        matches.push({
          prediction,
          groundTruth: matchingGroundTruth,
          correct: prediction.predictedType === matchingGroundTruth.actualType,
          predictedType: prediction.predictedType,
          actualType: matchingGroundTruth.actualType,
        });
      }
    }

    return matches;
  }
}
