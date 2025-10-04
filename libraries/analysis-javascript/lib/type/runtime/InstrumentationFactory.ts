/*
 * Copyright 2020-2023 SynTest contributor    public instrumentCode(
        code: string,
        filePath: string,
        sourceMap?: InputSourceMap
    ): InstrumentationResult { * This file is part of SynTest Framework - SynTest JavaScript.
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

import {
  NodePath,
  PluginObj,
  TransformOptions,
  transformSync,
} from "@babel/core";
import * as t from "@babel/types";

export interface SourceMap {
  version: number;
  sources: string[];
  names: string[];
  mappings: string;
  file?: string;
  [key: string]: unknown;
}

export interface InstrumentationConfig {
  enabled: boolean;
  instrumentObjectCreation: boolean;
  instrumentPropertyAccess: boolean;
  instrumentFunctionCalls: boolean;
  throttleLimit: number;
  filePatterns?: string[];
  excludePatterns?: string[];
}

export interface InstrumentationResult {
  code: string;
  map?: SourceMap;
  instrumentedNodes: number;
}

export class InstrumentationFactory {
  private _config: InstrumentationConfig;
  private _collectorVariableName: string = "__syntest_collector__";

  constructor(config: InstrumentationConfig) {
    this._config = config;
  }

  public instrumentCode(
    code: string,
    filePath: string,
    sourceMap?: SourceMap,
  ): InstrumentationResult {
    if (!this._config.enabled || this._shouldExcludeFile(filePath)) {
      return { code, map: sourceMap, instrumentedNodes: 0 };
    }

    let instrumentedNodes = 0;

    let result;
    try {
      const transformOptions: TransformOptions = {
        filename: filePath,
        sourceMaps: Boolean(sourceMap),
        plugins: [
          (): PluginObj => ({
            name: "syntest-type-instrumentation",
            visitor: {
              Program: {
                enter: (path: NodePath<t.Program>): void => {
                  // Inject collector initialization at the top
                  const collectorInit = this._createCollectorInitialization();
                  path.node.body.unshift(collectorInit);
                },
              },

              ObjectExpression: (path: NodePath<t.ObjectExpression>): void => {
                if (this._config.instrumentObjectCreation) {
                  this._instrumentObjectCreation(path, filePath);
                  instrumentedNodes++;
                }
              },

              NewExpression: (path: NodePath<t.NewExpression>): void => {
                if (this._config.instrumentObjectCreation) {
                  this._instrumentObjectCreation(path, filePath);
                  instrumentedNodes++;
                }
              },

              MemberExpression: (path: NodePath<t.MemberExpression>): void => {
                if (
                  this._config.instrumentPropertyAccess &&
                  !this._isCollectorAccess(path)
                ) {
                  this._instrumentPropertyAccess(path, filePath);
                  instrumentedNodes++;
                }
              },

              AssignmentExpression: (
                path: NodePath<t.AssignmentExpression>,
              ): void => {
                if (
                  this._config.instrumentPropertyAccess &&
                  t.isMemberExpression(path.node.left) &&
                  !this._isCollectorMemberExpression(path.node.left)
                ) {
                  this._instrumentPropertyAssignment(path, filePath);
                  instrumentedNodes++;
                }
              },

              CallExpression: (path: NodePath<t.CallExpression>): void => {
                if (
                  this._config.instrumentFunctionCalls &&
                  !this._isCollectorCall(path)
                ) {
                  this._instrumentFunctionCall(path, filePath);
                  instrumentedNodes++;
                }
              },
            },
          }),
        ],
      };

      if (sourceMap) {
        (transformOptions as Record<string, unknown>)["inputSourceMap"] =
          sourceMap;
      }

      result = transformSync(code, transformOptions);
    } catch (error) {
      console.warn("Failed to instrument code:", error);
      result = undefined;
    }

    return {
      code: result?.code || code,
      map: result?.map,
      instrumentedNodes,
    };
  }

  private _shouldExcludeFile(filePath: string): boolean {
    if (this._config.excludePatterns) {
      for (const pattern of this._config.excludePatterns) {
        if (filePath.includes(pattern)) {
          return true;
        }
      }
    }

    if (this._config.filePatterns && this._config.filePatterns.length > 0) {
      return !this._config.filePatterns.some((pattern) =>
        filePath.includes(pattern),
      );
    }

    return false;
  }

  private _createCollectorInitialization(): t.VariableDeclaration {
    // const __syntest_collector__ = require('@syntest/analysis-javascript').TypeCollector.getInstance();
    return t.variableDeclaration("const", [
      t.variableDeclarator(
        t.identifier(this._collectorVariableName),
        t.callExpression(
          t.memberExpression(
            t.memberExpression(
              t.callExpression(t.identifier("require"), [
                t.stringLiteral("@syntest/analysis-javascript"),
              ]),
              t.identifier("TypeCollector"),
            ),
            t.identifier("getInstance"),
          ),
          [],
        ),
      ),
    ]);
  }

  private _instrumentObjectCreation(
    path: NodePath<t.ObjectExpression | t.NewExpression>,
    filePath: string,
  ): void {
    const { line, column } = path.node.loc?.start || { line: 0, column: 0 };
    const objectId = this._generateId(filePath, line, column);

    // Create instrumentation call
    const instrumentationCall = t.callExpression(
      t.memberExpression(
        t.identifier(this._collectorVariableName),
        t.identifier("collectObjectCreation"),
      ),
      [
        t.stringLiteral(objectId),
        this._createSourceLocationObject(filePath, line, column, objectId),
      ],
    );

    // Wrap the object creation in a sequence expression that calls instrumentation
    const sequenceExpression = t.sequenceExpression([
      instrumentationCall,
      path.node as t.Expression,
    ]);

    path.replaceWith(sequenceExpression);
  }

  private _instrumentPropertyAccess(
    path: NodePath<t.MemberExpression>,
    filePath: string,
  ): void {
    const { line, column } = path.node.loc?.start || { line: 0, column: 0 };
    const objectId = this._generateId(filePath, line, column);

    const propertyName = t.isIdentifier(path.node.property)
      ? path.node.property.name
      : "computed";

    // Create instrumentation call
    const instrumentationCall = t.callExpression(
      t.memberExpression(
        t.identifier(this._collectorVariableName),
        t.identifier("collectPropertyAccess"),
      ),
      [
        t.stringLiteral(objectId),
        t.stringLiteral(propertyName),
        path.node as t.Expression, // The property value
        t.booleanLiteral(false), // isAssignment
        this._createSourceLocationObject(filePath, line, column, objectId),
      ],
    );

    // Create a sequence expression that performs instrumentation then returns the property access
    const sequenceExpression = t.sequenceExpression([
      instrumentationCall,
      path.node as t.Expression,
    ]);

    path.replaceWith(sequenceExpression);
  }

  private _instrumentPropertyAssignment(
    path: NodePath<t.AssignmentExpression>,
    filePath: string,
  ): void {
    const { line, column } = path.node.loc?.start || { line: 0, column: 0 };
    const objectId = this._generateId(filePath, line, column);
    const memberExpression = path.node.left as t.MemberExpression;

    const propertyName = t.isIdentifier(memberExpression.property)
      ? memberExpression.property.name
      : "computed";

    // Create instrumentation call
    const instrumentationCall = t.callExpression(
      t.memberExpression(
        t.identifier(this._collectorVariableName),
        t.identifier("collectPropertyAccess"),
      ),
      [
        t.stringLiteral(objectId),
        t.stringLiteral(propertyName),
        path.node.right, // The assigned value
        t.booleanLiteral(true), // isAssignment
        this._createSourceLocationObject(filePath, line, column, objectId),
      ],
    );

    // Insert instrumentation call after the assignment
    const blockStatement = t.blockStatement([
      t.expressionStatement(path.node),
      t.expressionStatement(instrumentationCall),
    ]);

    path.replaceWith(
      t.callExpression(t.arrowFunctionExpression([], blockStatement), []),
    );
  }

  private _instrumentFunctionCall(
    path: NodePath<t.CallExpression>,
    filePath: string,
  ): void {
    const { line, column } = path.node.loc?.start || { line: 0, column: 0 };
    const functionId = this._generateId(filePath, line, column);

    // Create parameters array
    const parametersArray = t.arrayExpression(
      path.node.arguments as t.Expression[],
    );

    // Create a wrapper function that captures the return value
    const wrapperFunction = t.callExpression(
      t.arrowFunctionExpression(
        [],
        t.blockStatement([
          t.variableDeclaration("const", [
            t.variableDeclarator(t.identifier("__result__"), path.node),
          ]),
          t.expressionStatement(
            t.callExpression(
              t.memberExpression(
                t.identifier(this._collectorVariableName),
                t.identifier("collectFunctionCall"),
              ),
              [
                t.stringLiteral(functionId),
                parametersArray,
                t.identifier("__result__"),
                this._createSourceLocationObject(
                  filePath,
                  line,
                  column,
                  functionId,
                ),
              ],
            ),
          ),
          t.returnStatement(t.identifier("__result__")),
        ]),
      ),
      [],
    );

    path.replaceWith(wrapperFunction);
  }

  private _createSourceLocationObject(
    filePath: string,
    line: number,
    column: number,
    nodeId: string,
  ): t.ObjectExpression {
    return t.objectExpression([
      t.objectProperty(t.identifier("filePath"), t.stringLiteral(filePath)),
      t.objectProperty(t.identifier("line"), t.numericLiteral(line)),
      t.objectProperty(t.identifier("column"), t.numericLiteral(column)),
      t.objectProperty(t.identifier("nodeId"), t.stringLiteral(nodeId)),
    ]);
  }

  private _generateId(filePath: string, line: number, column: number): string {
    const fileName = filePath.split("/").pop() || "unknown";
    return `${fileName}:${line}:${column}`;
  }

  private _isCollectorMemberExpression(
    memberExpression: t.MemberExpression,
  ): boolean {
    return (
      t.isIdentifier(memberExpression.object) &&
      memberExpression.object.name === this._collectorVariableName
    );
  }

  private _isCollectorAccess(path: NodePath<t.MemberExpression>): boolean {
    return (
      t.isIdentifier(path.node.object) &&
      path.node.object.name === this._collectorVariableName
    );
  }

  private _isCollectorCall(path: NodePath<t.CallExpression>): boolean {
    return (
      t.isMemberExpression(path.node.callee) &&
      t.isIdentifier(path.node.callee.object) &&
      path.node.callee.object.name === this._collectorVariableName
    );
  }

  public updateConfig(config: Partial<InstrumentationConfig>): void {
    this._config = { ...this._config, ...config };
  }

  public getConfig(): InstrumentationConfig {
    return { ...this._config };
  }
}
