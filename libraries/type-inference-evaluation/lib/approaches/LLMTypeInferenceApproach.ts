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

import * as fs from "node:fs";
import path from "node:path";

import { parse } from "@babel/parser";
import { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";

import { TypeInferenceApproach } from "../interfaces/TypeInferenceApproach";
import { TypePrediction } from "../interfaces/TypePrediction";

interface LLMTypePredictionResponse {
  entity: "function" | "variable" | "class";
  name: string;
  types: {
    params?: { [parameterName: string]: string };
    return?: string;
  };
}

/**
 * LLM-based type inference approach using OpenAI GPT-4/5
 * Sends AST-extracted code to LLM for type inference
 */
export class LLMTypeInferenceApproach implements TypeInferenceApproach {
  readonly name = "LLM Type Inference";
  readonly description = "Uses OpenAI LLM to infer types from source code AST";

  private _openaiClient: unknown = undefined;
  private _model = "gpt-3.5-turbo";
  private _temperature = 0.1;
  private _maxTokens = 2000;

  async initialize(config: Record<string, unknown>): Promise<void> {
    const apiKey = config["openaiApiKey"] as string;
    if (!apiKey) {
      throw new Error("OpenAI API key is required for LLM type inference");
    }

    try {
      const { default: OpenAI } = await import("openai");
      this._openaiClient = new OpenAI({
        apiKey: apiKey,
      });
    } catch (error) {
      throw new Error(`Failed to initialize OpenAI client: ${String(error)}`);
    }

    if (config["model"]) {
      this._model = config["model"] as string;
    }

    if (config["temperature"]) {
      this._temperature = config["temperature"] as number;
    }

    if (config["maxTokens"]) {
      this._maxTokens = config["maxTokens"] as number;
    }
  }

  async predict(sourceCode: string): Promise<TypePrediction[]> {
    if (!this._openaiClient) {
      throw new Error("LLM Type Inference approach not initialized");
    }

    const visitor = new LLMTypeVisitor();

    try {
      // Parse the source code using Babel parser to extract metadata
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

      if (traverseFunction) {
        traverseFunction(ast, visitor.getVisitorMethods());
      }

      // Use the original source code instead of reconstructed entities
      if (sourceCode.trim().length === 0) {
        return [];
      }

      // Send original source code to LLM for type inference
      const llmPredictions = await this._queryLLM(sourceCode);

      // Convert LLM response to TypePrediction[]
      return this._convertLLMResponseToPredictions(
        llmPredictions,
        visitor.getEntityMetadata(),
      );
    } catch (error) {
      console.warn("Error during LLM type inference:", error);
      return [];
    }
  }

  private async _queryLLM(
    sourceCode: string,
  ): Promise<LLMTypePredictionResponse[]> {
    if (!this._openaiClient) {
      throw new Error("OpenAI client not initialized");
    }

    const prompt = this._buildPrompt(sourceCode);

    try {
      // Type assertion for OpenAI client
      const openai = this._openaiClient as {
        chat: {
          completions: {
            create: (options: {
              model: string;
              messages: Array<{ role: string; content: string }>;
              temperature: number;
              max_tokens: number;
            }) => Promise<{
              choices: Array<{
                message?: {
                  content?: string;
                };
              }>;
            }>;
          };
        };
      };

      const completion = await openai.chat.completions.create({
        model: this._model,
        messages: [{ role: "user", content: prompt }],
        temperature: this._temperature,
        max_tokens: this._maxTokens,
      });

      const response = completion.choices[0]?.message?.content || "{}";

      // Clean the response - remove markdown code blocks if present
      const cleanedResponse = this._cleanLLMResponse(response);

      let parsedResponse: LLMTypePredictionResponse[];
      try {
        const parsed: unknown = JSON.parse(cleanedResponse);
        parsedResponse = Array.isArray(parsed)
          ? parsed.filter(
              (item): item is LLMTypePredictionResponse =>
                typeof item === "object" &&
                item !== null &&
                "entity" in item &&
                "name" in item &&
                "types" in item,
            )
          : [];
      } catch (parseError) {
        console.warn("Failed to parse LLM response:", parseError);
        parsedResponse = [];
      }

      // Save the response for debugging
      await this._saveLLMResponse(prompt, response, parsedResponse);

      return parsedResponse;
    } catch (error) {
      console.error("Error querying LLM:", error);
      await this._saveLLMResponse(
        prompt,
        `Error: ${String(error)}`,
        "parse_error",
      );
      return [];
    }
  }

  private _cleanLLMResponse(response: string): string {
    // Remove markdown code blocks
    let cleaned = response.trim();

    // Remove ```json at the beginning
    if (cleaned.startsWith("```json")) {
      cleaned = cleaned.slice(7);
    } else if (cleaned.startsWith("```")) {
      cleaned = cleaned.slice(3);
    }

    // Remove ``` at the end
    if (cleaned.endsWith("```")) {
      cleaned = cleaned.slice(0, Math.max(0, cleaned.length - 3));
    }

    return cleaned.trim();
  }

  private async _saveLLMResponse(
    prompt: string,
    response: string,
    parsedResponse: LLMTypePredictionResponse[] | string,
  ): Promise<void> {
    try {
      const outputDirectory = path.join(process.cwd(), "results");

      // Create results directory if it doesn't exist
      if (!fs.existsSync(outputDirectory)) {
        fs.mkdirSync(outputDirectory, { recursive: true });
      }

      const timestamp = new Date().toISOString().replaceAll(/[.:]/g, "-");
      const filename = `LLM_responses_${timestamp}.json`;
      const filepath = path.join(outputDirectory, filename);

      const responseData = {
        timestamp: new Date().toISOString(),
        model: this._model,
        temperature: this._temperature,
        maxTokens: this._maxTokens,
        prompt,
        response,
        parsedResponse: parsedResponse,
      };

      await fs.promises.writeFile(
        filepath,
        JSON.stringify(responseData, undefined, 2),
      );
      console.log(`LLM response saved to: ${filename}`);
    } catch (error) {
      console.error("Error saving LLM response:", error);
    }
  }

  private _buildPrompt(sourceCode: string): string {
    return `You are a static type inference assistant. Given JavaScript code, infer precise TypeScript-style types.

Analyze the following JavaScript code:

\`\`\`javascript
${sourceCode}
\`\`\`

Respond only with a JSON array using this exact schema for each identifier found:
{
  "entity": "function|variable|class",
  "name": "identifier_name",
  "types": {
    "params": { "paramName": "type" },
    "return": "type"
  }
}

For variables, only use the "return" field in types. For functions, use both "params" and "return".
Use specific TypeScript types like: string, number, boolean, object, array, function, null, undefined.

Return only the JSON array, no markdown formatting or explanations.`;
  }

  private _convertLLMResponseToPredictions(
    llmResponses: LLMTypePredictionResponse[],
    entityMetadata: Map<
      string,
      { line: number; column: number; scope: string }
    >,
  ): TypePrediction[] {
    const predictions: TypePrediction[] = [];

    for (const response of llmResponses) {
      this._processEntityResponse(response, entityMetadata, predictions);
    }

    return predictions;
  }

  private _processEntityResponse(
    response: LLMTypePredictionResponse,
    entityMetadata: Map<
      string,
      { line: number; column: number; scope: string }
    >,
    predictions: TypePrediction[],
  ): void {
    const metadata = entityMetadata.get(response.name);

    if (response.entity === "function" && response.types.params) {
      // Add predictions for function parameters
      for (const [parameterName, parameterType] of Object.entries(
        response.types.params,
      )) {
        predictions.push({
          identifier: parameterName,
          predictedType: parameterType,
          confidence: 0.8, // LLM confidence
          position: metadata
            ? {
                line: metadata.line,
                column: metadata.column,
              }
            : undefined,
          context: {
            scope: metadata?.scope || "unknown",
            syntacticContext: "function-parameter",
            semanticHints: [`function: ${response.name}`],
          },
        });
      }
    }

    // Add prediction for the main entity
    if (response.types.return) {
      predictions.push({
        identifier: response.name,
        predictedType: response.types.return,
        confidence: 0.8, // LLM confidence
        position: metadata
          ? {
              line: metadata.line,
              column: metadata.column,
            }
          : undefined,
        context: {
          scope: metadata?.scope || "unknown",
          syntacticContext: response.entity,
          semanticHints: [`entity-type: ${response.entity}`],
        },
      });
    }
  }

  dispose(): Promise<void> {
    this._openaiClient = undefined;
    return Promise.resolve();
  }
}

/**
 * Visitor that extracts code entities for LLM analysis
 */
class LLMTypeVisitor {
  private _codeEntities: string[] = [];
  private _entityMetadata: Map<
    string,
    { line: number; column: number; scope: string }
  > = new Map();
  private _scopeStack: string[] = ["global"];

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

  getCodeEntities(): string[] {
    return this._codeEntities;
  }

  getEntityMetadata(): Map<
    string,
    { line: number; column: number; scope: string }
  > {
    return this._entityMetadata;
  }

  getVisitorMethods() {
    return {
      FunctionDeclaration: (path: NodePath<t.FunctionDeclaration>) => {
        this._processFunctionDeclaration(path);
      },
      ArrowFunctionExpression: (path: NodePath<t.ArrowFunctionExpression>) => {
        this._processArrowFunction(path);
      },
      FunctionExpression: (path: NodePath<t.FunctionExpression>) => {
        this._processFunctionExpression(path);
      },
      VariableDeclarator: (path: NodePath<t.VariableDeclarator>) => {
        this._processVariableDeclarator(path);
      },
      ClassDeclaration: (path: NodePath<t.ClassDeclaration>) => {
        this._processClassDeclaration(path);
      },
    };
  }

  private _processFunctionDeclaration(
    path: NodePath<t.FunctionDeclaration>,
  ): void {
    const node = path.node;
    if (!node.id) return;

    const functionName = node.id.name;
    const functionCode = this._generateCodeFromNode(node);

    this._codeEntities.push(functionCode);
    this._entityMetadata.set(functionName, {
      line: node.loc?.start.line || 0,
      column: node.loc?.start.column || 0,
      scope: this._currentScope,
    });

    this._enterScope(`function:${functionName}`);
    // The traversal will continue into the function body
    path.traverse({
      exit: () => this._exitScope(),
    });
  }

  private _processArrowFunction(
    path: NodePath<t.ArrowFunctionExpression>,
  ): void {
    const node = path.node;

    // Try to get the function name from parent context
    let functionName = "anonymous";
    const parent = path.parent;
    if (
      parent.type === "VariableDeclarator" &&
      "id" in parent &&
      parent.id &&
      parent.id.type === "Identifier"
    ) {
      functionName = (parent.id as t.Identifier).name;
    }

    const functionCode = this._generateCodeFromNode(node);
    this._codeEntities.push(functionCode);

    this._entityMetadata.set(functionName, {
      line: node.loc?.start.line || 0,
      column: node.loc?.start.column || 0,
      scope: this._currentScope,
    });
  }

  private _processFunctionExpression(
    path: NodePath<t.FunctionExpression>,
  ): void {
    const node = path.node;
    let functionName = node.id?.name || "anonymous";

    // Try to get name from parent context if anonymous
    if (functionName === "anonymous") {
      const parent = path.parent;
      if (
        parent.type === "VariableDeclarator" &&
        "id" in parent &&
        parent.id &&
        parent.id.type === "Identifier"
      ) {
        functionName = (parent.id as t.Identifier).name;
      }
    }

    const functionCode = this._generateCodeFromNode(node);
    this._codeEntities.push(functionCode);

    this._entityMetadata.set(functionName, {
      line: node.loc?.start.line || 0,
      column: node.loc?.start.column || 0,
      scope: this._currentScope,
    });
  }

  private _processVariableDeclarator(
    path: NodePath<t.VariableDeclarator>,
  ): void {
    const node = path.node;
    if (!t.isIdentifier(node.id)) return;

    const variableName = node.id.name;

    // Skip if this is a function (handled by function visitors)
    if (
      t.isFunctionExpression(node.init) ||
      t.isArrowFunctionExpression(node.init)
    ) {
      return;
    }

    const variableCode = this._generateCodeFromNode(node);
    this._codeEntities.push(variableCode);

    this._entityMetadata.set(variableName, {
      line: node.loc?.start.line || 0,
      column: node.loc?.start.column || 0,
      scope: this._currentScope,
    });
  }

  private _processClassDeclaration(path: NodePath<t.ClassDeclaration>): void {
    const node = path.node;
    if (!node.id) return;

    const className = node.id.name;
    const classCode = this._generateCodeFromNode(node);

    this._codeEntities.push(classCode);
    this._entityMetadata.set(className, {
      line: node.loc?.start.line || 0,
      column: node.loc?.start.column || 0,
      scope: this._currentScope,
    });

    this._enterScope(`class:${className}`);
    path.traverse({
      exit: () => this._exitScope(),
    });
  }

  private _generateCodeFromNode(node: t.Node): string {
    // For better LLM analysis, we should try to provide actual code or meaningful examples
    try {
      if (t.isFunctionDeclaration(node)) {
        const parameters = node.params
          .map((p) => {
            if (t.isIdentifier(p)) return p.name;
            if (t.isRestElement(p) && t.isIdentifier(p.argument))
              return `...${p.argument.name}`;
            return "param";
          })
          .join(", ");
        const name = node.id?.name || "anonymous";

        // Try to extract some meaningful info from the function
        const bodyHints = this._extractFunctionBodyHints(node);
        return `function ${name}(${parameters}) {\n  ${bodyHints}\n}`;
      } else if (t.isVariableDeclarator(node)) {
        const name = t.isIdentifier(node.id) ? node.id.name : "variable";

        // Try to infer from the variable name or init value
        const typeHint =
          this._inferTypeFromVariableName(name) ||
          this._extractInitValueHint(node.init);
        return `const ${name} = ${typeHint};`;
      } else if (t.isClassDeclaration(node)) {
        const name = node.id?.name || "AnonymousClass";
        const methods = node.body.body
          .filter((member) => t.isClassMethod(member))
          .map((method) => {
            const classMethod = method as t.ClassMethod;
            if (t.isIdentifier(classMethod.key)) {
              return `  ${classMethod.key.name}() { /* method */ }`;
            }
            return "  method() { /* method */ }";
          })
          .slice(0, 3) // Limit to first 3 methods
          .join("\n");

        return `class ${name} {\n${methods}\n}`;
      } else if (t.isArrowFunctionExpression(node)) {
        const parameters = node.params
          .map((p) => {
            if (t.isIdentifier(p)) return p.name;
            return "param";
          })
          .join(", ");

        const returnHint =
          node.body.type === "BlockStatement"
            ? "{ /* function body */ }"
            : "/* expression */";
        return `(${parameters}) => ${returnHint}`;
      }

      // For other nodes, try to get a meaningful representation
      return this._getNodeDescription(node);
    } catch {
      return `// Code entity at line ${node.loc?.start.line || 0}`;
    }
  }

  private _extractFunctionBodyHints(node: t.FunctionDeclaration): string {
    // Try to extract meaningful hints from function body
    if (!node.body || node.body.body.length === 0) {
      return "// function implementation";
    }

    const statements = node.body.body.slice(0, 2); // Look at first 2 statements
    const hints: string[] = [];

    for (const stmt of statements) {
      if (t.isReturnStatement(stmt)) {
        hints.push("return someValue;");
      } else if (t.isVariableDeclaration(stmt)) {
        hints.push("const variable = value;");
      } else if (t.isIfStatement(stmt)) {
        hints.push("if (condition) { /* ... */ }");
      } else {
        hints.push("// some operation");
      }
    }

    return hints.join("\n  ") || "// function implementation";
  }

  private _inferTypeFromVariableName(name: string): string {
    // Infer likely types from variable names
    const lowerName = name.toLowerCase();

    if (
      lowerName.includes("count") ||
      lowerName.includes("index") ||
      lowerName.includes("length")
    ) {
      return "42";
    }
    if (
      lowerName.includes("name") ||
      lowerName.includes("message") ||
      lowerName.includes("text")
    ) {
      return '"string value"';
    }
    if (
      lowerName.includes("is") ||
      lowerName.includes("has") ||
      lowerName.includes("enabled")
    ) {
      return "true";
    }
    if (
      lowerName.includes("list") ||
      lowerName.includes("items") ||
      lowerName.includes("array")
    ) {
      return "[1, 2, 3]";
    }
    if (
      lowerName.includes("user") ||
      lowerName.includes("data") ||
      lowerName.includes("config")
    ) {
      return '{ key: "value" }';
    }

    return "someValue";
  }

  private _extractInitValueHint(init: t.Expression | null | undefined): string {
    if (!init) return "undefined";

    if (t.isStringLiteral(init)) return `"${init.value}"`;
    if (t.isNumericLiteral(init)) return init.value.toString();
    if (t.isBooleanLiteral(init)) return init.value.toString();
    if (t.isArrayExpression(init)) return "[...]";
    if (t.isObjectExpression(init)) return "{ ... }";
    if (t.isFunctionExpression(init) || t.isArrowFunctionExpression(init))
      return "function() { ... }";
    if (t.isCallExpression(init)) return "functionCall()";

    return "someValue";
  }

  private _getNodeDescription(node: t.Node): string {
    switch (node.type) {
      case "Identifier": {
        return node.name;
      }
      case "CallExpression": {
        return "functionCall()";
      }
      case "BinaryExpression": {
        return "a + b";
      }
      case "AssignmentExpression": {
        return "variable = value";
      }
      default: {
        return `// ${node.type}`;
      }
    }
  }
}
