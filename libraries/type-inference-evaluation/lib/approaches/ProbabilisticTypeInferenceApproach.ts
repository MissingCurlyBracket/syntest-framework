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
/* eslint-disable @typescript-eslint/no-unsafe-member-access */

import { parse } from "@babel/parser";
import { Node, type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { TypeEnum, TypeModel } from "@syntest/analysis-javascript";

import { TypeInferenceApproach } from "../interfaces/TypeInferenceApproach";
import { TypePrediction } from "../interfaces/TypePrediction";

/**
 * Probabilistic type inference approach using TypeModel.getMostLikelyType()
 * This approach leverages statistical analysis to predict the most probable types
 */
export class ProbabilisticTypeInferenceApproach
  implements TypeInferenceApproach
{
  readonly name = "Probabilistic Type Inference";
  readonly description =
    "Uses statistical analysis from TypeModel to predict the most likely types based on observed patterns";

  private _typeModel: TypeModel;

  constructor() {
    this._typeModel = new TypeModel();
  }

  initialize(config: Record<string, unknown>): Promise<void> {
    // Configuration options could include:
    // - Training data paths
    // - Confidence thresholds
    // - Type model parameters
    if (config["typeModel"] && config["typeModel"] instanceof TypeModel) {
      this._typeModel = config["typeModel"];
    }
    return Promise.resolve();
  }

  async predict(
    sourceCode: string,
    filePath?: string,
  ): Promise<TypePrediction[]> {
    const visitor = new ProbabilisticTypeVisitor(this._typeModel, filePath);

    try {
      // Parse the source code using Babel parser
      const ast = parse(sourceCode, {
        sourceType: "module",
        plugins: ["typescript", "jsx"],
        allowImportExportEverywhere: true,
        allowReturnOutsideFunction: true,
      });

      let traverseFunction;

      try {
        const nodeModule = await import("node:module");
        const createRequire = (
          nodeModule as { createRequire: (from: string) => NodeRequire }
        ).createRequire;
        const require = createRequire(import.meta.url);
        const traverseRequired: unknown = require("@babel/traverse");

        if (typeof traverseRequired === "function") {
          traverseFunction = traverseRequired;
        } else if (
          traverseRequired &&
          typeof traverseRequired === "object" &&
          "default" in traverseRequired &&
          typeof traverseRequired.default === "function"
        ) {
          traverseFunction = traverseRequired.default;
        }
      } catch (requireError: unknown) {
        const errorMessage =
          requireError instanceof Error
            ? requireError.message
            : String(requireError);
        console.warn("createRequire failed:", errorMessage);
      }

      console.log("Found traverse function, starting AST traversal...");
      if (traverseFunction) {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        traverseFunction(ast, visitor.getVisitorMethods());
      }
      console.log(
        `Generated ${visitor.getPredictions().length} predictions from AST traversal`,
      );
    } catch (error) {
      console.warn("Error during AST visiting:", error);
    }

    return visitor.getPredictions();
  }

  dispose(): Promise<void> {
    // Clean up resources if needed
    return Promise.resolve();
  }
}

/**
 * AST visitor for probabilistic type inference
 */
class ProbabilisticTypeVisitor {
  private _typeModel: TypeModel;
  private _filePath?: string;
  private _predictions: TypePrediction[] = [];
  private _currentScope = "global";
  private _scopeStack: string[] = ["global"];

  // Constants for semantic hints
  private static readonly LIKELY_NUMBER = "likely-number";
  private static readonly LIKELY_STRING = "likely-string";
  private static readonly LIKELY_BOOLEAN = "likely-boolean";
  private static readonly LIKELY_ARRAY = "likely-array";

  constructor(typeModel: TypeModel, filePath?: string) {
    this._typeModel = typeModel;
    this._filePath = filePath;
  }

  getPredictions(): TypePrediction[] {
    return this._predictions;
  }

  getVisitorMethods() {
    return {
      Identifier: this.Identifier,
      FunctionDeclaration: {
        enter: this.FunctionDeclarationEnter,
        exit: this.FunctionDeclarationExit,
      },
      ClassDeclaration: {
        enter: this.ClassDeclarationEnter,
        exit: this.ClassDeclarationExit,
      },
    };
  }

  private _enterScope(scope: string): void {
    this._scopeStack.push(scope);
    this._currentScope = scope;
  }

  private _exitScope(): void {
    this._scopeStack.pop();
    this._currentScope = this._scopeStack.at(-1) || "global";
  }

  private _generateElementId(
    identifier: string,
    line: number,
    column: number,
  ): string {
    const baseId = this._filePath
      ? `${this._filePath}:${identifier}`
      : identifier;
    return `${baseId}:${line}:${column}`;
  }

  private _makeProbabilisticPrediction(
    identifier: string,
    line: number,
    column: number,
    syntacticContext: string,
  ): void {
    const elementId = this._generateElementId(identifier, line, column);

    try {
      // Create a type node for this identifier if it doesn't exist
      this._typeModel.createTypeNode(elementId);

      // Add heuristic type scores based on semantic hints and syntactic context
      this._addHeuristicTypeScores(elementId, identifier, syntacticContext);

      // Use TypeModel's getMostLikelyType method
      const predictedType = this._typeModel.getMostLikelyType(elementId);

      // Calculate confidence based on type probabilities
      const typeNode = this._typeModel.getTypeNode(elementId);
      const probabilities = typeNode?.getTypeProbabilities();
      let confidence = 0;

      if (probabilities && probabilities.size > 0) {
        const maxProbability = Math.max(...probabilities.values());
        const totalProbability = [...probabilities.values()].reduce(
          (a, b) => a + b,
          0,
        );
        confidence =
          totalProbability > 0 ? maxProbability / totalProbability : 0;
      }

      const prediction: TypePrediction = {
        identifier,
        predictedType,
        confidence,
        position: { line, column },
        context: {
          scope: this._currentScope,
          syntacticContext,
          semanticHints: this._extractSemanticHints(identifier),
        },
      };

      this._predictions.push(prediction);

      console.log(
        `Probabilistic prediction for ${identifier}: ${predictedType} (confidence: ${confidence.toFixed(2)})`,
      );
    } catch (error) {
      // If TypeModel doesn't have information about this identifier,
      // fall back to a heuristic prediction
      console.warn(
        `Error making prediction for ${elementId}:`,
        error,
        "using heuristic fallback",
      );

      const heuristicType = this._getHeuristicType(
        identifier,
        syntacticContext,
      );
      const prediction: TypePrediction = {
        identifier,
        predictedType: heuristicType,
        confidence: 0.1, // Low confidence for fallback
        position: { line, column },
        context: {
          scope: this._currentScope,
          syntacticContext,
          semanticHints: this._extractSemanticHints(identifier),
        },
      };

      this._predictions.push(prediction);
    }
  }

  private _extractSemanticHints(identifier: string): string[] {
    const hints: string[] = [];

    // Simple name-based heuristics (similar to RandomTypeInferenceApproach)
    if (
      identifier.includes("count") ||
      identifier.includes("length") ||
      identifier.includes("size") ||
      identifier.includes("index")
    ) {
      hints.push(ProbabilisticTypeVisitor.LIKELY_NUMBER);
    }
    if (
      identifier.includes("name") ||
      identifier.includes("title") ||
      identifier.includes("text") ||
      identifier.includes("message")
    ) {
      hints.push(ProbabilisticTypeVisitor.LIKELY_STRING);
    }
    if (
      identifier.includes("is") ||
      identifier.includes("has") ||
      identifier.includes("can") ||
      identifier.includes("should")
    ) {
      hints.push(ProbabilisticTypeVisitor.LIKELY_BOOLEAN);
    }
    if (
      identifier.includes("list") ||
      identifier.includes("array") ||
      identifier.includes("items") ||
      identifier.endsWith("s")
    ) {
      hints.push(ProbabilisticTypeVisitor.LIKELY_ARRAY);
    }

    return hints;
  }

  private _addHeuristicTypeScores(
    elementId: string,
    identifier: string,
    syntacticContext: string,
  ): void {
    const semanticHints = this._extractSemanticHints(identifier);
    const typeNode = this._typeModel.getTypeNode(elementId);

    // Add scores based on semantic hints
    for (const hint of semanticHints) {
      switch (hint) {
        case ProbabilisticTypeVisitor.LIKELY_NUMBER: {
          typeNode.addTypeScore(TypeEnum.NUMERIC, 3);
          typeNode.addTypeScore(TypeEnum.INTEGER, 2);
          break;
        }
        case ProbabilisticTypeVisitor.LIKELY_STRING: {
          typeNode.addTypeScore(TypeEnum.STRING, 3);
          break;
        }
        case ProbabilisticTypeVisitor.LIKELY_BOOLEAN: {
          typeNode.addTypeScore(TypeEnum.BOOLEAN, 3);
          break;
        }
        case ProbabilisticTypeVisitor.LIKELY_ARRAY: {
          typeNode.addTypeScore(TypeEnum.ARRAY, 3);
          break;
        }
      }
    }

    // Add scores based on syntactic context
    switch (syntacticContext) {
      case "variable_declaration":
      case "assignment":
      default: {
        // Variables and assignments can be any type, give equal probability to common types
        typeNode.addTypeScore(TypeEnum.STRING, 1);
        typeNode.addTypeScore(TypeEnum.NUMERIC, 1);
        typeNode.addTypeScore(TypeEnum.BOOLEAN, 1);
        typeNode.addTypeScore(TypeEnum.OBJECT, 1);
        break;
      }
      case "member_access": {
        // The base object is likely an object or array
        typeNode.addTypeScore(TypeEnum.OBJECT, 2);
        typeNode.addTypeScore(TypeEnum.ARRAY, 1);
        break;
      }
    }
  }

  private _getHeuristicType(
    identifier: string,
    syntacticContext: string,
  ): string {
    const semanticHints = this._extractSemanticHints(identifier);

    // Use semantic hints first
    if (semanticHints.includes(ProbabilisticTypeVisitor.LIKELY_NUMBER))
      return TypeEnum.NUMERIC;
    if (semanticHints.includes(ProbabilisticTypeVisitor.LIKELY_STRING))
      return TypeEnum.STRING;
    if (semanticHints.includes(ProbabilisticTypeVisitor.LIKELY_BOOLEAN))
      return TypeEnum.BOOLEAN;
    if (semanticHints.includes(ProbabilisticTypeVisitor.LIKELY_ARRAY))
      return TypeEnum.ARRAY;

    // Fall back to syntactic context
    if (syntacticContext === "member_access") {
      return TypeEnum.OBJECT;
    }

    return "unknown";
  }

  /* eslint-disable @typescript-eslint/no-explicit-any,@typescript-eslint/no-unsafe-assignment,@typescript-eslint/no-unsafe-member-access,@typescript-eslint/no-unsafe-call */
  private _shouldSkipIdentifier(path: NodePath<t.Identifier>): boolean {
    const parent: Node = path.parent;
    const node = path.node;

    if (!parent || typeof parent !== "object") {
      return false;
    }

    // Simple type checking for compatibility with different Babel versions
    const parentType = parent.type;
    if (typeof parentType !== "string") {
      return false;
    }

    // Skip function/class names in declarations
    if (parentType === "FunctionDeclaration" && parent.id === node) {
      return true;
    }
    if (parentType === "ClassDeclaration" && parent.id === node) {
      return true;
    }

    // Skip property names in member expressions (unless computed)
    if (
      parentType === "MemberExpression" &&
      parent.property === node &&
      !parent.computed
    ) {
      return true;
    }

    // Skip method/property keys in objects and classes
    if (parentType === "ObjectProperty" && parent.key === node) {
      return true;
    }

    return parentType === "ClassMethod" && parent.key === node;
  }
  /* eslint-enable @typescript-eslint/no-explicit-any,@typescript-eslint/no-unsafe-assignment,@typescript-eslint/no-unsafe-member-access,@typescript-eslint/no-unsafe-call */

  // Babel visitor methods
  Identifier = (path: NodePath<t.Identifier>): void => {
    const identifierName = path.node.name;
    const line = path.node.loc?.start.line || 0;
    const column = (path.node.loc?.start.column || 0) + 1; // Convert to 1-based indexing

    // Skip certain identifiers that shouldn't be predicted
    if (this._shouldSkipIdentifier(path)) {
      return;
    }

    // Extract syntactic context
    // eslint-disable-next-line @typescript-eslint/no-explicit-any,@typescript-eslint/no-unsafe-assignment
    const parent: Node = path.parent;
    let syntacticContext = "identifier";

    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    if (
      parent &&
      typeof parent === "object" &&
      typeof parent.type === "string"
    ) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment,@typescript-eslint/no-unsafe-member-access
      const parentType = parent.type;
      switch (parentType) {
        case "VariableDeclarator": {
          syntacticContext = "variable_declaration";
          break;
        }
        case "AssignmentExpression": {
          syntacticContext = "assignment";
          break;
        }
        case "MemberExpression": {
          syntacticContext = "member_access";
          break;
        }
      }
    }

    this._makeProbabilisticPrediction(
      identifierName,
      line,
      column,
      syntacticContext,
    );
  };

  FunctionDeclarationEnter = (path: NodePath<t.FunctionDeclaration>): void => {
    if (path.node.id) {
      this._enterScope(`function:${path.node.id.name}`);
    }
  };

  FunctionDeclarationExit = (): void => {
    this._exitScope();
  };

  ClassDeclarationEnter = (path: NodePath<t.ClassDeclaration>): void => {
    if (path.node.id) {
      this._enterScope(`class:${path.node.id.name}`);
    }
  };

  ClassDeclarationExit = (): void => {
    this._exitScope();
  };
}
