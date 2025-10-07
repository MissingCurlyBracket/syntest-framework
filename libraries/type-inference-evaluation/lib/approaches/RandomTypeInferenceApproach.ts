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

import { parse } from "@babel/parser";
import { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { RootContext } from "@syntest/analysis-javascript";

import { TypeInferenceApproach } from "../interfaces/TypeInferenceApproach";
import { TypePrediction } from "../interfaces/TypePrediction";

// Simple mock PRNG for demonstration purposes
const simplePRNG = {
  nextBoolean: (probability = 0.5): boolean => {
    return Math.random() < probability;
  },
  pickOne: <T>(array: T[]): T => {
    if (array.length === 0) {
      throw new Error("Cannot pick from empty array");
    }
    const index = Math.floor(Math.random() * array.length);
    return array[index];
  },
};

/**
 * Random type inference approach - randomly assigns types to identifiers
 * This serves as a baseline for comparison with other approaches
 */
export class RandomTypeInferenceApproach implements TypeInferenceApproach {
  readonly name = "Random Type Inference";
  readonly description =
    "Randomly assigns types from a predefined set to identifiers";

  private _availableTypes: string[] = [
    "boolean",
    "string",
    "number",
    "object",
    "array",
    "function",
    "null",
    "undefined",
  ];

  private _randomTypeProbability = 1; // Always use random types for this approach
  private _rootContext?: RootContext;

  initialize(config: {
    rootContext?: RootContext;
    [key: string]: unknown;
  }): Promise<void> {
    if (config.rootContext) {
      this._rootContext = config.rootContext;
    }

    if (config["availableTypes"] && Array.isArray(config["availableTypes"])) {
      this._availableTypes = config["availableTypes"] as string[];
    }

    if (typeof config["randomTypeProbability"] === "number") {
      this._randomTypeProbability = config["randomTypeProbability"];
    }

    return Promise.resolve();
  }

  async predict(
    sourceCode: string,
    _filePath?: string,
  ): Promise<TypePrediction[]> {
    const visitor = new RandomTypeVisitor(
      this._availableTypes,
      this._randomTypeProbability,
      this._rootContext,
    );

    try {
      // Parse the source code using Babel parser with multiple fallback strategies
      let ast;

      // First attempt: Full modern JavaScript/TypeScript support
      try {
        ast = parse(sourceCode, {
          sourceType: "module",
          plugins: [
            "typescript",
            "jsx",
            "decorators-legacy",
            "classProperties",
            "objectRestSpread",
            "asyncGenerators",
            "functionBind",
            "exportDefaultFrom",
            "exportNamespaceFrom",
            "dynamicImport",
            "nullishCoalescingOperator",
            "optionalChaining",
          ],
          allowImportExportEverywhere: true,
          allowReturnOutsideFunction: true,
          allowUndeclaredExports: true,
          strictMode: false,
        });
      } catch (parseError) {
        console.warn("Module parsing failed, trying script mode:", parseError);

        // Second attempt: Script mode for legacy code
        try {
          ast = parse(sourceCode, {
            sourceType: "script",
            plugins: [
              "asyncGenerators",
              "classProperties",
              "objectRestSpread",
              "dynamicImport",
            ],
            allowReturnOutsideFunction: true,
            strictMode: false,
          });
        } catch (scriptError) {
          console.error(
            "Script parsing also failed, using minimal config:",
            scriptError,
          );

          // Third attempt: Minimal configuration
          try {
            ast = parse(sourceCode, {
              sourceType: "script",
              plugins: [],
              allowReturnOutsideFunction: true,
              strictMode: false,
              errorRecovery: true,
            });
          } catch (minimalError) {
            console.error(
              "All parsing attempts failed, using heuristic fallback:",
              minimalError,
            );
          }
        }
      }

      let traverseFunction;

      try {
        const nodeModule = await import("node:module");
        // Try to use createRequire directly
        const createRequire = (
          nodeModule as { createRequire: (from: string) => NodeJS.Require }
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

  async dispose(): Promise<void> {}
}

/**
 * Visitor that randomly assigns types to identifiers
 */
class RandomTypeVisitor {
  private _predictions: TypePrediction[] = [];
  private _availableTypes: string[];
  private _randomTypeProbability: number;
  private _scopeStack: string[] = ["global"];
  private _rootContext?: RootContext;

  constructor(
    availableTypes: string[],
    randomTypeProbability: number,
    rootContext?: RootContext,
  ) {
    this._availableTypes = availableTypes;
    this._randomTypeProbability = randomTypeProbability;
    this._rootContext = rootContext;
  }

  private get _currentScope(): string {
    return this._scopeStack.at(-1) || "global";
  }

  private _enterScope(scope: string): void {
    this._scopeStack.push(scope);
  }

  private _exitScope(): void {
    if (this._scopeStack.length > 1) {
      this._scopeStack.pop();
    }
  }

  getPredictions(): TypePrediction[] {
    return this._predictions;
  }

  getVisitorMethods() {
    return {
      Identifier: this.Identifier,
      ClassDeclaration: this.ClassDeclaration,
      FunctionDeclaration: this.FunctionDeclaration,
      ClassMethod: this.ClassMethod,
      ArrowFunctionExpression: this.ArrowFunctionExpression,
      FunctionExpression: this.FunctionExpression,
    };
  }

  private _getRandomType(identifierId?: string): string {
    // Use RootContext's TypeModel if available
    if (this._rootContext && identifierId) {
      try {
        const typeModel = this._rootContext.getTypeModel();
        if (typeModel && typeof typeModel.getRandomType === "function") {
          // First check if the element exists in the type model
          // to avoid "Element does not exist in type model" errors
          try {
            return typeModel.getRandomType(identifierId);
          } catch {
            // Element doesn't exist in type model, fall back to predefined types
            console.debug(
              `Element ${identifierId} not found in type model, using fallback`,
            );
          }
        }
      } catch (error) {
        // Fall back to predefined types if RootContext fails
        console.warn("Failed to get random type from RootContext:", error);
      }
    }

    return simplePRNG.pickOne(this._availableTypes);
  }

  private _shouldMakePrediction(): boolean {
    return simplePRNG.nextBoolean(this._randomTypeProbability);
  }

  private _extractContext(path: NodePath<t.Node>): string {
    const parent = path.parent;

    if (!parent) {
      return "unknown";
    }

    switch (parent.type) {
      case "AssignmentExpression": {
        return "assignment";
      }
      case "VariableDeclarator": {
        return "variable-declaration";
      }
      case "ClassMethod": {
        return "method-parameter";
      }
      case "MemberExpression": {
        return "member-access";
      }
      case "CallExpression": {
        return "function-call";
      }
      case "ReturnStatement": {
        return "return-statement";
      }
      default: {
        return parent.type || "unknown";
      }
    }
  }

  private _extractSemanticHints(path: NodePath<t.Identifier>): string[] {
    const hints: string[] = [];
    const name = path.node.name;

    // Simple name-based heuristics
    if (
      name.includes("count") ||
      name.includes("length") ||
      name.includes("size") ||
      name.includes("index")
    ) {
      hints.push("likely-number");
    }
    if (
      name.includes("name") ||
      name.includes("title") ||
      name.includes("text") ||
      name.includes("message")
    ) {
      hints.push("likely-string");
    }
    if (
      name.includes("is") ||
      name.includes("has") ||
      name.includes("can") ||
      name.includes("should")
    ) {
      hints.push("likely-boolean");
    }
    if (
      name.includes("list") ||
      name.includes("array") ||
      name.includes("items") ||
      name.endsWith("s")
    ) {
      hints.push("likely-array");
    }

    return hints;
  }

  // Babel visitor methods
  Identifier = (path: NodePath<t.Identifier>): void => {
    const identifierName = path.node.name;
    const line = path.node.loc?.start.line || 0;
    const column = (path.node.loc?.start.column || 0) + 1; // Convert to 1-based indexing

    // Skip certain identifiers that shouldn't be predicted
    if (this._shouldSkipIdentifier(path)) {
      return;
    }

    if (this._shouldMakePrediction()) {
      const prediction: TypePrediction = {
        identifier: identifierName,
        predictedType: this._getRandomType(identifierName),
        position: {
          line: line,
          column: column,
        },
        context: {
          scope: this._currentScope,
          syntacticContext: this._extractContext(path),
          semanticHints: this._extractSemanticHints(path),
        },
      };

      this._predictions.push(prediction);
    }
  };

  /* eslint-disable @typescript-eslint/no-explicit-any,@typescript-eslint/no-unsafe-assignment,@typescript-eslint/no-unsafe-member-access,@typescript-eslint/no-unsafe-call */
  private _shouldSkipIdentifier(path: NodePath<t.Identifier>): boolean {
    const parent: any = path.parent;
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
    if (
      (parentType === "ObjectProperty" || parentType === "Property") &&
      parent.key === node
    ) {
      return true;
    }

    return parentType === "ClassMethod" && parent.key === node;
  }

  ClassDeclaration = {
    enter: (path: NodePath<t.ClassDeclaration>): void => {
      if (path.node.id) {
        this._enterScope(`class:${path.node.id.name}`);
      }
    },
    exit: (): void => {
      this._exitScope();
    },
  };

  FunctionDeclaration = {
    enter: (path: NodePath<t.FunctionDeclaration>): void => {
      if (path.node.id) {
        this._enterScope(`function:${path.node.id.name}`);
      }
    },
    exit: (): void => {
      this._exitScope();
    },
  };

  ClassMethod = {
    enter: (path: NodePath<t.ClassMethod>): void => {
      if (t.isIdentifier(path.node.key)) {
        this._enterScope(`${this._currentScope}.${path.node.key.name}`);
      }
    },
    exit: (): void => {
      this._exitScope();
    },
  };

  ArrowFunctionExpression = {
    enter: (): void => {
      this._enterScope(`${this._currentScope}.arrow`);
    },
    exit: (): void => {
      this._exitScope();
    },
  };

  FunctionExpression = {
    enter: (path: NodePath<t.FunctionExpression>): void => {
      const name = path.node.id?.name || "anonymous";
      this._enterScope(`${this._currentScope}.${name}`);
    },
    exit: (): void => {
      this._exitScope();
    },
  };
}
