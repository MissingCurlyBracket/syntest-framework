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

export interface RuntimeTypeInfo {
  id: string;
  type: TypeEnum;
  value?: unknown;
  sourceLocation: SourceLocation;
  timestamp: number;
  executionCount: number;
  properties?: Map<string, RuntimeTypeInfo>;
  parameters?: Map<number, RuntimeTypeInfo>;
  returnTypes?: RuntimeTypeInfo[];
}

export interface SourceLocation {
  filePath: string;
  line: number;
  column: number;
  nodeId?: string;
}

export interface PropertyAccessInfo {
  objectId: string;
  propertyName: string;
  propertyType: TypeEnum;
  isAssignment: boolean;
  sourceLocation: SourceLocation;
  timestamp: number;
}

export interface FunctionCallInfo {
  functionId: string;
  parameters: RuntimeTypeInfo[];
  returnType?: RuntimeTypeInfo;
  sourceLocation: SourceLocation;
  timestamp: number;
}

export class TypeCollector {
  private static instance: TypeCollector;
  private _isEnabled: boolean = false;
  private _runtimeTypes: Map<string, RuntimeTypeInfo> = new Map();
  private _propertyAccesses: PropertyAccessInfo[] = [];
  private _functionCalls: FunctionCallInfo[] = [];
  private _throttleLimit: number = 1000; // Max operations per second
  private _lastThrottleReset: number = Date.now();
  private _operationCount: number = 0;

  private constructor() {}

  public static getInstance(): TypeCollector {
    if (!TypeCollector.instance) {
      TypeCollector.instance = new TypeCollector();
    }
    return TypeCollector.instance;
  }

  public enable(): void {
    this._isEnabled = true;
  }

  public disable(): void {
    this._isEnabled = false;
  }

  public setThrottleLimit(limit: number): void {
    this._throttleLimit = limit;
  }

  private _shouldThrottle(): boolean {
    const now = Date.now();
    if (now - this._lastThrottleReset >= 1000) {
      this._lastThrottleReset = now;
      this._operationCount = 0;
    }

    return this._operationCount >= this._throttleLimit;
  }

  private _incrementOperationCount(): void {
    this._operationCount++;
  }

  public collectObjectCreation(
    objectId: string,
    sourceLocation: SourceLocation,
  ): void {
    if (!this._isEnabled || this._shouldThrottle()) return;

    this._incrementOperationCount();

    const typeInfo: RuntimeTypeInfo = {
      id: objectId,
      type: TypeEnum.OBJECT,
      sourceLocation,
      timestamp: Date.now(),
      executionCount: 1,
      properties: new Map(),
    };

    const existing = this._runtimeTypes.get(objectId);
    if (existing) {
      existing.executionCount++;
      existing.timestamp = Date.now();
    } else {
      this._runtimeTypes.set(objectId, typeInfo);
    }
  }

  public collectPropertyAccess(
    objectId: string,
    propertyName: string,
    propertyValue: unknown,
    isAssignment: boolean,
    sourceLocation: SourceLocation,
  ): void {
    if (!this._isEnabled || this._shouldThrottle()) return;

    this._incrementOperationCount();

    const propertyType = this._inferTypeFromValue(propertyValue);
    const propertyId = `${objectId}.${propertyName}`;

    // Update object's property map
    const objectInfo = this._runtimeTypes.get(objectId);
    if (objectInfo && objectInfo.properties) {
      const propertyInfo: RuntimeTypeInfo = {
        id: propertyId,
        type: propertyType,
        value: propertyValue,
        sourceLocation,
        timestamp: Date.now(),
        executionCount: 1,
      };

      const existingProperty = objectInfo.properties.get(propertyName);
      if (existingProperty) {
        existingProperty.executionCount++;
        existingProperty.timestamp = Date.now();
        existingProperty.value = propertyValue;
        existingProperty.type = propertyType;
      } else {
        objectInfo.properties.set(propertyName, propertyInfo);
      }
    }

    // Record property access event
    const accessInfo: PropertyAccessInfo = {
      objectId,
      propertyName,
      propertyType,
      isAssignment,
      sourceLocation,
      timestamp: Date.now(),
    };

    this._propertyAccesses.push(accessInfo);
  }

  public collectFunctionCall(
    functionId: string,
    parameters: unknown[],
    returnValue: unknown,
    sourceLocation: SourceLocation,
  ): void {
    if (!this._isEnabled || this._shouldThrottle()) return;

    this._incrementOperationCount();

    const parameterInfos: RuntimeTypeInfo[] = parameters.map(
      (parameter, index) => ({
        id: `${functionId}:param:${index}`,
        type: this._inferTypeFromValue(parameter),
        value: parameter,
        sourceLocation,
        timestamp: Date.now(),
        executionCount: 1,
      }),
    );

    const returnTypeInfo: RuntimeTypeInfo = {
      id: `${functionId}:return`,
      type: this._inferTypeFromValue(returnValue),
      value: returnValue,
      sourceLocation,
      timestamp: Date.now(),
      executionCount: 1,
    };

    const callInfo: FunctionCallInfo = {
      functionId,
      parameters: parameterInfos,
      returnType: returnTypeInfo,
      sourceLocation,
      timestamp: Date.now(),
    };

    this._functionCalls.push(callInfo);

    // Update function type info
    const functionInfo = this._runtimeTypes.get(functionId);
    if (functionInfo) {
      functionInfo.executionCount++;
      functionInfo.timestamp = Date.now();

      if (!functionInfo.parameters) {
        functionInfo.parameters = new Map();
      }
      if (!functionInfo.returnTypes) {
        functionInfo.returnTypes = [];
      }

      // Update parameter types
      for (const [index, parameterInfo] of parameterInfos.entries()) {
        functionInfo.parameters.set(index, parameterInfo);
      }

      // Add return type
      functionInfo.returnTypes.push(returnTypeInfo);
    } else {
      const newFunctionInfo: RuntimeTypeInfo = {
        id: functionId,
        type: TypeEnum.FUNCTION,
        sourceLocation,
        timestamp: Date.now(),
        executionCount: 1,
        parameters: new Map(parameterInfos.map((info, index) => [index, info])),
        returnTypes: [returnTypeInfo],
      };
      this._runtimeTypes.set(functionId, newFunctionInfo);
    }
  }

  private _inferTypeFromValue(value: unknown): TypeEnum {
    if (value === null) return TypeEnum.NULL;
    if (value === undefined) return TypeEnum.UNDEFINED;

    const jsType = typeof value;
    switch (jsType) {
      case "string": {
        return TypeEnum.STRING;
      }
      case "number": {
        return Number.isInteger(value) ? TypeEnum.INTEGER : TypeEnum.NUMERIC;
      }
      case "boolean": {
        return TypeEnum.BOOLEAN;
      }
      case "function": {
        return TypeEnum.FUNCTION;
      }
      case "object": {
        if (Array.isArray(value)) return TypeEnum.ARRAY;
        if (value instanceof RegExp) return TypeEnum.REGEX;
        return TypeEnum.OBJECT;
      }
      default: {
        return TypeEnum.OBJECT; // fallback
      }
    }
  }

  public getRuntimeTypes(): Map<string, RuntimeTypeInfo> {
    return new Map(this._runtimeTypes);
  }

  public getPropertyAccesses(): PropertyAccessInfo[] {
    return [...this._propertyAccesses];
  }

  public getFunctionCalls(): FunctionCallInfo[] {
    return [...this._functionCalls];
  }

  public clear(): void {
    this._runtimeTypes.clear();
    this._propertyAccesses.length = 0;
    this._functionCalls.length = 0;
    this._operationCount = 0;
    this._lastThrottleReset = Date.now();
    this._throttleLimit = 1000;
  }

  public getConfidenceScore(id: string): number {
    const typeInfo = this._runtimeTypes.get(id);
    if (!typeInfo) return 0;

    // Calculate confidence based on execution frequency
    const baseConfidence = Math.min(typeInfo.executionCount / 10, 1);
    const recencyBonus = Math.max(
      0,
      1 - (Date.now() - typeInfo.timestamp) / (1000 * 60 * 60),
    ); // Decay over 1 hour

    return Math.min(baseConfidence + recencyBonus * 0.2, 1);
  }
}
