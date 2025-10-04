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

import { TypeEnum } from "../resolving/TypeEnum";

import {
  FunctionCallInfo,
  PropertyAccessInfo,
  RuntimeTypeInfo,
  SourceLocation,
} from "./TypeCollector";

export interface StoredTypeInfo extends RuntimeTypeInfo {
  confidenceScore: number;
  staticTypeScore?: number;
  lastUpdated: number;
  sourceType: "runtime" | "static" | "hybrid";
}

export interface TypeEvidence {
  type: TypeEnum;
  confidence: number;
  sourceLocation: SourceLocation;
  timestamp: number;
  source: "runtime" | "static";
}

export class RuntimeTypeStore {
  private _storedTypes: Map<string, StoredTypeInfo> = new Map();
  private _typeEvidence: Map<string, TypeEvidence[]> = new Map();
  private _propertyMappings: Map<string, Set<string>> = new Map(); // objectId -> property names
  private _functionMappings: Map<string, Set<string>> = new Map(); // functionId -> parameter/return ids

  public storeRuntimeType(
    typeInfo: RuntimeTypeInfo,
    confidenceScore: number,
  ): void {
    const existing = this._storedTypes.get(typeInfo.id);

    const storedInfo: StoredTypeInfo = {
      ...typeInfo,
      confidenceScore,
      lastUpdated: Date.now(),
      sourceType: existing?.sourceType === "static" ? "hybrid" : "runtime",
    };

    if (existing) {
      this._mergeWithExisting(storedInfo, existing, typeInfo, confidenceScore);
    }

    this._storedTypes.set(typeInfo.id, storedInfo);
    this._addTypeEvidence(
      typeInfo.id,
      typeInfo.type,
      confidenceScore,
      typeInfo.sourceLocation,
      "runtime",
    );
  }

  private _mergeWithExisting(
    storedInfo: StoredTypeInfo,
    existing: StoredTypeInfo,
    typeInfo: RuntimeTypeInfo,
    confidenceScore: number,
  ): void {
    // Merge with existing information
    storedInfo.executionCount += existing.executionCount;
    storedInfo.confidenceScore = Math.max(
      confidenceScore,
      existing.confidenceScore,
    );

    // Merge properties if they exist
    if (existing.properties && typeInfo.properties) {
      const mergedProperties = new Map(existing.properties);
      for (const [key, value] of typeInfo.properties) {
        mergedProperties.set(key, value);
      }
      storedInfo.properties = mergedProperties;
    } else if (existing.properties) {
      storedInfo.properties = existing.properties;
    }

    // Merge parameters and return types for functions
    if (existing.parameters && typeInfo.parameters) {
      const mergedParameters = new Map(existing.parameters);
      for (const [key, value] of typeInfo.parameters) {
        mergedParameters.set(key, value);
      }
      storedInfo.parameters = mergedParameters;
    } else if (existing.parameters) {
      storedInfo.parameters = existing.parameters;
    }

    if (existing.returnTypes && typeInfo.returnTypes) {
      storedInfo.returnTypes = [
        ...existing.returnTypes,
        ...typeInfo.returnTypes,
      ];
    } else if (existing.returnTypes) {
      storedInfo.returnTypes = existing.returnTypes;
    }
  }

  public storeStaticType(
    id: string,
    type: TypeEnum,
    sourceLocation: SourceLocation,
    confidence: number = 0.8,
  ): void {
    const existing = this._storedTypes.get(id);

    const storedInfo: StoredTypeInfo = {
      id,
      type,
      sourceLocation,
      timestamp: Date.now(),
      executionCount: 0,
      confidenceScore: confidence,
      staticTypeScore: confidence,
      lastUpdated: Date.now(),
      sourceType: existing?.sourceType === "runtime" ? "hybrid" : "static",
    };

    if (existing && existing.sourceType === "runtime") {
      // Keep runtime information and mark as hybrid
      storedInfo.executionCount = existing.executionCount;
      storedInfo.properties = existing.properties;
      storedInfo.parameters = existing.parameters;
      storedInfo.returnTypes = existing.returnTypes;
      storedInfo.confidenceScore = Math.max(
        existing.confidenceScore,
        confidence,
      );
    }

    this._storedTypes.set(id, storedInfo);
    this._addTypeEvidence(id, type, confidence, sourceLocation, "static");
  }

  private _addTypeEvidence(
    id: string,
    type: TypeEnum,
    confidence: number,
    sourceLocation: SourceLocation,
    source: "runtime" | "static",
  ): void {
    if (!this._typeEvidence.has(id)) {
      this._typeEvidence.set(id, []);
    }

    const evidence = this._typeEvidence.get(id) || [];
    evidence.push({
      type,
      confidence,
      sourceLocation,
      timestamp: Date.now(),
      source,
    });
    this._typeEvidence.set(id, evidence);

    // Keep only the most recent 10 pieces of evidence
    if (evidence.length > 10) {
      evidence.splice(0, evidence.length - 10);
    }
  }

  public getStoredType(id: string): StoredTypeInfo | undefined {
    return this._storedTypes.get(id);
  }

  public getAllStoredTypes(): Map<string, StoredTypeInfo> {
    return new Map(this._storedTypes);
  }

  public getTypeEvidence(id: string): TypeEvidence[] {
    return this._typeEvidence.get(id) || [];
  }

  public getConfidenceScore(id: string): number {
    const stored = this._storedTypes.get(id);
    if (!stored) return 0;

    // Calculate weighted confidence based on evidence
    const evidence = this._typeEvidence.get(id) || [];
    if (evidence.length === 0) return stored.confidenceScore;

    const runtimeEvidence = evidence.filter(
      (item) => item.source === "runtime",
    );
    const staticEvidence = evidence.filter((item) => item.source === "static");

    // Runtime evidence gets higher weight
    const runtimeWeight = 0.7;
    const staticWeight = 0.3;

    const runtimeConfidence =
      runtimeEvidence.length > 0
        ? runtimeEvidence.reduce((sum, item) => sum + item.confidence, 0) /
          runtimeEvidence.length
        : 0;

    const staticConfidence =
      staticEvidence.length > 0
        ? staticEvidence.reduce((sum, item) => sum + item.confidence, 0) /
          staticEvidence.length
        : 0;

    if (runtimeEvidence.length > 0 && staticEvidence.length > 0) {
      return (
        runtimeConfidence * runtimeWeight + staticConfidence * staticWeight
      );
    }

    return runtimeEvidence.length > 0 ? runtimeConfidence : staticConfidence;
  }

  public updateFromPropertyAccesses(accesses: PropertyAccessInfo[]): void {
    for (const access of accesses) {
      // Update object property mappings
      if (!this._propertyMappings.has(access.objectId)) {
        this._propertyMappings.set(access.objectId, new Set());
      }
      const objectProperties = this._propertyMappings.get(access.objectId);
      if (objectProperties) {
        objectProperties.add(access.propertyName);
      }

      // Store property type information
      const propertyId = `${access.objectId}.${access.propertyName}`;
      this.storeRuntimeType(
        {
          id: propertyId,
          type: access.propertyType,
          sourceLocation: access.sourceLocation,
          timestamp: access.timestamp,
          executionCount: 1,
        },
        0.9,
      ); // High confidence for observed property access
    }
  }

  public updateFromFunctionCalls(calls: FunctionCallInfo[]): void {
    for (const call of calls) {
      // Update function parameter mappings
      if (!this._functionMappings.has(call.functionId)) {
        this._functionMappings.set(call.functionId, new Set());
      }

      // Store parameter type information
      for (const [index, parameter] of call.parameters.entries()) {
        const parameterId = `${call.functionId}:param:${index}`;
        const functionMapping = this._functionMappings.get(call.functionId);
        if (functionMapping) {
          functionMapping.add(parameterId);
        }

        this.storeRuntimeType(parameter, 0.9);
      }

      // Store return type information
      if (call.returnType) {
        const returnId = `${call.functionId}:return`;
        const functionMapping = this._functionMappings.get(call.functionId);
        if (functionMapping) {
          functionMapping.add(returnId);
        }
        this.storeRuntimeType(call.returnType, 0.9);
      }
    }
  }

  public getObjectProperties(objectId: string): Set<string> {
    return this._propertyMappings.get(objectId) || new Set();
  }

  public getFunctionSignature(functionId: string): Set<string> {
    return this._functionMappings.get(functionId) || new Set();
  }

  private _calculateTypeConfidence(typeEvidence: TypeEvidence[]): {
    runtimeConfidence: number;
    staticConfidence: number;
    hasRuntimeEvidence: boolean;
  } {
    const runtimeEvidence = typeEvidence.filter(
      (item) => item.source === "runtime",
    );
    const staticEvidence = typeEvidence.filter(
      (item) => item.source === "static",
    );

    const runtimeConfidence =
      runtimeEvidence.length > 0
        ? runtimeEvidence.reduce((sum, item) => sum + item.confidence, 0) /
          runtimeEvidence.length
        : 0;

    const staticConfidence =
      staticEvidence.length > 0
        ? staticEvidence.reduce((sum, item) => sum + item.confidence, 0) /
          staticEvidence.length
        : 0;

    return {
      runtimeConfidence,
      staticConfidence,
      hasRuntimeEvidence: runtimeEvidence.length > 0,
    };
  }

  public resolveType(
    id: string,
  ): { type: TypeEnum; confidence: number } | undefined {
    const evidence = this._typeEvidence.get(id);
    if (!evidence || evidence.length === 0) {
      const stored = this._storedTypes.get(id);
      return stored
        ? { type: stored.type, confidence: stored.confidenceScore }
        : undefined;
    }

    // Group evidence by type
    const typeGroups = new Map<TypeEnum, TypeEvidence[]>();
    for (const evidenceItem of evidence) {
      if (!typeGroups.has(evidenceItem.type)) {
        typeGroups.set(evidenceItem.type, []);
      }
      const group = typeGroups.get(evidenceItem.type);
      if (group) {
        group.push(evidenceItem);
      }
    }

    // Find the type with highest weighted confidence
    let bestType: TypeEnum | undefined;
    let bestConfidence = 0;

    for (const [type, typeEvidence] of typeGroups) {
      const { runtimeConfidence, staticConfidence, hasRuntimeEvidence } =
        this._calculateTypeConfidence(typeEvidence);

      // Runtime evidence gets priority
      const totalConfidence =
        hasRuntimeEvidence && !staticConfidence
          ? runtimeConfidence // Pure runtime evidence
          : staticConfidence && !hasRuntimeEvidence
            ? staticConfidence // Pure static evidence
            : runtimeConfidence * 0.8 + staticConfidence * 0.2; // Mixed evidence

      if (totalConfidence > bestConfidence) {
        bestConfidence = totalConfidence;
        bestType = type;
      }
    }

    return bestType
      ? { type: bestType, confidence: bestConfidence }
      : undefined;
  }

  public clear(): void {
    this._storedTypes.clear();
    this._typeEvidence.clear();
    this._propertyMappings.clear();
    this._functionMappings.clear();
  }

  public getStatistics(): {
    totalTypes: number;
    runtimeTypes: number;
    staticTypes: number;
    hybridTypes: number;
    averageConfidence: number;
  } {
    const types = [...this._storedTypes.values()];
    const runtimeTypes = types.filter((t) => t.sourceType === "runtime");
    const staticTypes = types.filter((t) => t.sourceType === "static");
    const hybridTypes = types.filter((t) => t.sourceType === "hybrid");

    const totalConfidence = types.reduce(
      (sum, t) => sum + t.confidenceScore,
      0,
    );
    const averageConfidence =
      types.length > 0 ? totalConfidence / types.length : 0;

    return {
      totalTypes: types.length,
      runtimeTypes: runtimeTypes.length,
      staticTypes: staticTypes.length,
      hybridTypes: hybridTypes.length,
      averageConfidence,
    };
  }
}
