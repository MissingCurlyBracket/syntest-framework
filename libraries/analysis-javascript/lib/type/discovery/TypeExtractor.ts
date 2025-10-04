/*
 * Copyright 2020-2023 SynTest contributors
 *
 * This file is part of SynTest Framework - SynTest JavaScript.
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
import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { Result, success } from "@syntest/diagnostics";

import { Factory } from "../../Factory";
import { elementTypeToTypingType, TypeEnum } from "../resolving/TypeEnum";
import { RuntimeTypeStore } from "../runtime/RuntimeTypeStore";
import { TypeCollector } from "../runtime/TypeCollector";

import { Element, ElementType } from "./element/Element";
import { ElementVisitor } from "./element/ElementVisitor";
import {
  DiscoveredObjectKind,
  DiscoveredObjectType,
} from "./object/DiscoveredType";
import { ObjectVisitor } from "./object/ObjectVisitor";
import { Relation } from "./relation/Relation";
import { RelationVisitor } from "./relation/RelationVisitor";

export interface HybridAnalysisConfig {
  enableRuntimeFeedback: boolean;
  runtimeWeightRatio: number; // 0.0 to 1.0, weight of runtime vs static analysis
  minimumConfidenceThreshold: number;
  maxIterations: number;
}

const defaultHybridConfig: HybridAnalysisConfig = {
  enableRuntimeFeedback: false,
  runtimeWeightRatio: 0.7,
  minimumConfidenceThreshold: 0.5,
  maxIterations: 3,
};

export class TypeExtractor extends Factory {
  private _runtimeStore: RuntimeTypeStore;
  private _hybridConfig: HybridAnalysisConfig;

  constructor(
    syntaxForgiving: boolean = false,
    hybridConfig?: Partial<HybridAnalysisConfig>,
  ) {
    super(syntaxForgiving);
    this._runtimeStore = new RuntimeTypeStore();
    this._hybridConfig = { ...defaultHybridConfig, ...hybridConfig };
  }

  extractElements(filepath: string, ast: t.Node): Result<Map<string, Element>> {
    const elementVisitor = new ElementVisitor(filepath, this.syntaxForgiving);

    traverse(ast, elementVisitor);

    return success(elementVisitor.elementMap);
  }

  extractRelations(
    filepath: string,
    ast: t.Node,
  ): Result<Map<string, Relation>> {
    const relationVisitor = new RelationVisitor(filepath, this.syntaxForgiving);

    traverse(ast, relationVisitor);

    return success(relationVisitor.relationMap);
  }

  extractObjectTypes(
    filepath: string,
    ast: t.Node,
  ): Result<Map<string, DiscoveredObjectType>> {
    const objectVisitor = new ObjectVisitor(filepath, this.syntaxForgiving);

    traverse(ast, objectVisitor);

    return success(objectVisitor.objectTypeMap);
  }

  /**
   * Performs hybrid analysis by combining static analysis with runtime feedback
   */
  public extractTypesWithRuntimeFeedback(
    filepath: string,
    ast: t.Node,
    runtimeCollector?: TypeCollector,
  ): Result<{
    elements: Map<string, Element>;
    relations: Map<string, Relation>;
    objectTypes: Map<string, DiscoveredObjectType>;
    hybridConfidence: Map<string, number>;
  }> {
    // Perform initial static analysis
    const elementsResult = this.extractElements(filepath, ast);
    const relationsResult = this.extractRelations(filepath, ast);
    const objectTypesResult = this.extractObjectTypes(filepath, ast);

    if (!elementsResult.success) {
      return success({
        elements: new Map(),
        relations: new Map(),
        objectTypes: new Map(),
        hybridConfidence: new Map(),
      });
    }
    if (!relationsResult.success) {
      return success({
        elements: new Map(),
        relations: new Map(),
        objectTypes: new Map(),
        hybridConfidence: new Map(),
      });
    }
    if (!objectTypesResult.success) {
      return success({
        elements: new Map(),
        relations: new Map(),
        objectTypes: new Map(),
        hybridConfidence: new Map(),
      });
    }

    const elements = elementsResult.result;
    const relations = relationsResult.result;
    const objectTypes = objectTypesResult.result;
    const hybridConfidence = new Map<string, number>();

    // Store static analysis results
    this._storeStaticAnalysisResults(
      elements,
      relations,
      objectTypes,
      filepath,
    );

    // If runtime feedback is available and enabled, integrate it
    if (this._hybridConfig.enableRuntimeFeedback && runtimeCollector) {
      this._integrateRuntimeFeedback(runtimeCollector, filepath);

      // Perform iterative refinement
      this._performIterativeRefinement(
        elements,
        relations,
        objectTypes,
        hybridConfidence,
      );
    }

    // Calculate final confidence scores
    this._calculateHybridConfidence(elements, hybridConfidence);

    return success({
      elements,
      relations,
      objectTypes,
      hybridConfidence,
    });
  }

  private _storeStaticAnalysisResults(
    elements: Map<string, Element>,
    relations: Map<string, Relation>,
    objectTypes: Map<string, DiscoveredObjectType>,
    filepath: string,
  ): void {
    // Store element types from static analysis
    for (const [id, element] of elements) {
      if (element.type && element.type !== ElementType.Identifier) {
        this._runtimeStore.storeStaticType(
          id,
          elementTypeToTypingType(element.type),
          {
            filePath: filepath,
            line: 0, // Use 0 since location structure is different
            column: 0,
            nodeId: id,
          },
          0.8, // Default confidence for static analysis
        );
      }
    }

    // Store object type information
    for (const [id, objectType] of objectTypes) {
      this._runtimeStore.storeStaticType(
        id,
        objectType.kind === DiscoveredObjectKind.FUNCTION
          ? TypeEnum.FUNCTION
          : TypeEnum.OBJECT,
        {
          filePath: filepath,
          line: 0, // Object types don't have specific line numbers
          column: 0,
          nodeId: id,
        },
        0.7,
      );
    }
  }

  private _integrateRuntimeFeedback(
    runtimeCollector: TypeCollector,
    filepath: string,
  ): void {
    // Get runtime type information
    const runtimeTypes = runtimeCollector.getRuntimeTypes();
    const propertyAccesses = runtimeCollector.getPropertyAccesses();
    const functionCalls = runtimeCollector.getFunctionCalls();

    // Store runtime type information
    for (const [id, runtimeType] of runtimeTypes) {
      if (runtimeType.sourceLocation.filePath === filepath) {
        const confidence = runtimeCollector.getConfidenceScore(id);
        this._runtimeStore.storeRuntimeType(runtimeType, confidence);
      }
    }

    // Update with property access information
    const filePropertyAccesses = propertyAccesses.filter(
      (access) => access.sourceLocation.filePath === filepath,
    );
    this._runtimeStore.updateFromPropertyAccesses(filePropertyAccesses);

    // Update with function call information
    const fileFunctionCalls = functionCalls.filter(
      (call) => call.sourceLocation.filePath === filepath,
    );
    this._runtimeStore.updateFromFunctionCalls(fileFunctionCalls);
  }

  private _performIterativeRefinement(
    elements: Map<string, Element>,
    relations: Map<string, Relation>,
    objectTypes: Map<string, DiscoveredObjectType>,
    hybridConfidence: Map<string, number>,
  ): void {
    let iteration = 0;
    let converged = false;

    while (iteration < this._hybridConfig.maxIterations && !converged) {
      const previousConfidence = new Map(hybridConfidence);

      // Update type information based on runtime feedback
      for (const [id] of elements) {
        const runtimeResolution = this._runtimeStore.resolveType(id);
        if (
          runtimeResolution &&
          runtimeResolution.confidence >=
            this._hybridConfig.minimumConfidenceThreshold
        ) {
          // Note: We store the runtime type information but don't directly modify element.type
          // since ElementType and TypeEnum are different type systems
          // The runtime resolution is available through the runtime store
          hybridConfidence.set(id, runtimeResolution.confidence);
        }
      } // Check for convergence
      converged = this._checkConvergence(previousConfidence, hybridConfidence);
      iteration++;
    }
  }

  private _checkConvergence(
    previousConfidence: Map<string, number>,
    currentConfidence: Map<string, number>,
  ): boolean {
    const threshold = 0.01; // 1% change threshold

    for (const [id, currentValue] of currentConfidence) {
      const previousValue = previousConfidence.get(id) || 0;
      if (Math.abs(currentValue - previousValue) > threshold) {
        return false;
      }
    }

    return true;
  }

  private _calculateHybridConfidence(
    elements: Map<string, Element>,
    hybridConfidence: Map<string, number>,
  ): void {
    for (const [id] of elements) {
      if (!hybridConfidence.has(id)) {
        const storeConfidence = this._runtimeStore.getConfidenceScore(id);
        hybridConfidence.set(id, storeConfidence);
      }
    }
  }

  /**
   * Gets statistics about the hybrid analysis
   */
  public getHybridStatistics(): {
    totalTypes: number;
    runtimeTypes: number;
    staticTypes: number;
    hybridTypes: number;
    averageConfidence: number;
  } {
    return this._runtimeStore.getStatistics();
  }
}
