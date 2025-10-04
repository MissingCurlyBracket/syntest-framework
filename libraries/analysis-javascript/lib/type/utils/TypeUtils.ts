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

import {
  IntersectionType,
  PrimitiveType,
  Type,
  TypeUtils,
  UnionType,
} from "../resolving/Type";
import { TypeEnum } from "../resolving/TypeEnum";

/**
 * Utility class for type comparison and compatibility checking
 */
export class TypeComparator {
  /**
   * Check if two types are compatible for assignment
   */
  public static isAssignable(source: Type, target: Type): boolean {
    // Same type is always assignable
    if (TypeUtils.areEquivalent(source, target)) {
      return true;
    }

    // Handle null/undefined special cases
    if (
      source instanceof PrimitiveType &&
      target instanceof PrimitiveType &&
      (source.typeEnum === TypeEnum.NULL ||
        source.typeEnum === TypeEnum.UNDEFINED)
    ) {
      return true; // null/undefined can be assigned to any type in JavaScript
    }

    // Use the type compatibility system
    return source.isCompatibleWith(target);
  }

  /**
   * Calculate the degree of compatibility between two types (0.0 to 1.0)
   */
  public static calculateCompatibility(type1: Type, type2: Type): number {
    return type1.calculateCompatibilityProbability(type2);
  }

  /**
   * Find the most specific common supertype of multiple types
   */
  public static findCommonSupertype(types: Type[]): Type | undefined {
    if (types.length === 0) return undefined;
    if (types.length === 1) return types[0];

    // If all types are the same, return that type
    const firstType = types[0];
    if (types.every((type) => TypeUtils.areEquivalent(type, firstType))) {
      return firstType;
    }

    // Create a union type as the common supertype
    return TypeUtils.createUnion("common-supertype", types);
  }

  /**
   * Check if a type is a primitive type
   */
  public static isPrimitive(type: Type): boolean {
    return type instanceof PrimitiveType;
  }

  /**
   * Check if a type is a composite type (union or intersection)
   */
  public static isComposite(type: Type): boolean {
    return type instanceof UnionType || type instanceof IntersectionType;
  }

  /**
   * Get all primitive types contained in a composite type
   */
  public static extractPrimitiveTypes(type: Type): Set<TypeEnum> {
    const primitives = new Set<TypeEnum>();

    if (type instanceof PrimitiveType) {
      primitives.add(type.typeEnum);
    } else if (type instanceof UnionType || type instanceof IntersectionType) {
      for (const componentType of type.types) {
        const componentPrimitives =
          TypeComparator.extractPrimitiveTypes(componentType);
        for (const primitive of componentPrimitives) {
          primitives.add(primitive);
        }
      }
    }

    return primitives;
  }
}

/**
 * Utility class for merging type information from different sources
 */
export class TypeMerger {
  /**
   * Merge type information from static and runtime analysis
   */
  public static mergeStaticAndRuntime(
    staticType: Type,
    runtimeType: Type,
    staticConfidence: number,
    runtimeConfidence: number,
  ): { mergedType: Type; confidence: number } {
    // Runtime information gets higher priority by default
    const runtimeWeight = 0.7;
    const staticWeight = 0.3;

    const weightedRuntimeConfidence = runtimeConfidence * runtimeWeight;
    const weightedStaticConfidence = staticConfidence * staticWeight;

    // If confidences are very different, prefer the higher confidence source
    if (Math.abs(runtimeConfidence - staticConfidence) > 0.4) {
      return runtimeConfidence > staticConfidence
        ? { mergedType: runtimeType, confidence: runtimeConfidence }
        : { mergedType: staticType, confidence: staticConfidence };
    }

    // If types are equivalent, return with combined confidence
    if (TypeUtils.areEquivalent(staticType, runtimeType)) {
      return {
        mergedType: staticType,
        confidence: Math.max(
          weightedRuntimeConfidence + weightedStaticConfidence,
          1,
        ),
      };
    }

    // Create a union type combining both possibilities
    const mergedType = TypeUtils.createUnion("merged", [
      staticType,
      runtimeType,
    ]);
    const combinedConfidence =
      weightedRuntimeConfidence + weightedStaticConfidence;

    return { mergedType, confidence: combinedConfidence };
  }

  /**
   * Merge multiple type observations into a single type
   */
  public static mergeObservations(
    observations: Array<{
      type: Type;
      confidence: number;
      weight?: number;
    }>,
  ): { mergedType: Type; confidence: number } {
    if (observations.length === 0) {
      throw new Error("Cannot merge empty observations");
    }

    if (observations.length === 1) {
      return {
        mergedType: observations[0].type,
        confidence: observations[0].confidence,
      };
    }

    // Group observations by type
    const typeGroups = new Map<
      string,
      Array<{ confidence: number; weight: number }>
    >();

    for (const obs of observations) {
      const typeKey = obs.type.toString();
      if (!typeGroups.has(typeKey)) {
        typeGroups.set(typeKey, []);
      }
      typeGroups.get(typeKey).push({
        confidence: obs.confidence,
        weight: obs.weight || 1,
      });
    }

    // Find the type with the highest weighted confidence
    let bestType: Type | undefined;
    let bestScore = 0;

    for (const [typeKey, group] of typeGroups) {
      const totalWeight = group.reduce((sum, item) => sum + item.weight, 0);
      const weightedConfidence =
        group.reduce((sum, item) => sum + item.confidence * item.weight, 0) /
        totalWeight;

      if (weightedConfidence > bestScore) {
        bestScore = weightedConfidence;
        bestType = observations.find(
          (obs) => obs.type.toString() === typeKey,
        )?.type;
      }
    }

    if (!bestType) {
      // Fallback: create union of all types
      const allTypes = observations.map((obs) => obs.type);
      return {
        mergedType: TypeUtils.createUnion("merged-fallback", allTypes),
        confidence: 0.5,
      };
    }

    return { mergedType: bestType, confidence: bestScore };
  }
}

/**
 * Utility class for converting between internal type representations and external formats
 */
export class TypeConverter {
  /**
   * Convert a Type to a TypeScript-like string representation
   */
  public static toTypeScriptString(type: Type): string {
    if (type instanceof PrimitiveType) {
      return TypeConverter._primitiveToTypeScript(type.typeEnum);
    }

    if (type instanceof UnionType) {
      return type.types
        .map((t) => TypeConverter.toTypeScriptString(t))
        .join(" | ");
    }

    if (type instanceof IntersectionType) {
      return type.types
        .map((t) => TypeConverter.toTypeScriptString(t))
        .join(" & ");
    }

    return "unknown";
  }

  /**
   * Convert a Type to a Flow-like string representation
   */
  public static toFlowString(type: Type): string {
    if (type instanceof PrimitiveType) {
      return TypeConverter._primitiveToFlow(type.typeEnum);
    }

    if (type instanceof UnionType) {
      return type.types.map((t) => TypeConverter.toFlowString(t)).join(" | ");
    }

    if (type instanceof IntersectionType) {
      return type.types.map((t) => TypeConverter.toFlowString(t)).join(" & ");
    }

    return "mixed";
  }

  /**
   * Create a Type from a simple string representation
   */
  public static fromString(typeString: string, id: string = "parsed"): Type {
    // Handle union types
    if (typeString.includes("|")) {
      const unionParts = typeString.split("|").map((part) => part.trim());
      const types = unionParts.map((part) =>
        TypeConverter.fromString(part, `${id}:${part}`),
      );
      return TypeUtils.createUnion(id, types);
    }

    // Handle intersection types
    if (typeString.includes("&")) {
      const intersectionParts = typeString
        .split("&")
        .map((part) => part.trim());
      const types = intersectionParts.map((part) =>
        TypeConverter.fromString(part, `${id}:${part}`),
      );
      return TypeUtils.createIntersection(id, types);
    }

    // Handle primitive types
    const typeEnum = TypeConverter._stringToPrimitive(typeString);
    return new PrimitiveType(id, typeEnum);
  }

  private static _primitiveToTypeScript(typeEnum: TypeEnum): string {
    switch (typeEnum) {
      case TypeEnum.STRING: {
        return "string";
      }
      case TypeEnum.NUMERIC:
      case TypeEnum.INTEGER: {
        return "number";
      }
      case TypeEnum.BOOLEAN: {
        return "boolean";
      }
      case TypeEnum.NULL: {
        return "null";
      }
      case TypeEnum.UNDEFINED: {
        return "undefined";
      }
      case TypeEnum.OBJECT: {
        return "object";
      }
      case TypeEnum.ARRAY: {
        return "Array<any>";
      }
      case TypeEnum.FUNCTION: {
        return "Function";
      }
      case TypeEnum.REGEX: {
        return "RegExp";
      }
      default: {
        return "unknown";
      }
    }
  }

  private static _primitiveToFlow(typeEnum: TypeEnum): string {
    switch (typeEnum) {
      case TypeEnum.STRING: {
        return "string";
      }
      case TypeEnum.NUMERIC:
      case TypeEnum.INTEGER: {
        return "number";
      }
      case TypeEnum.BOOLEAN: {
        return "boolean";
      }
      case TypeEnum.NULL: {
        return "null";
      }
      case TypeEnum.UNDEFINED: {
        return "void";
      }
      case TypeEnum.OBJECT: {
        return "Object";
      }
      case TypeEnum.ARRAY: {
        return "Array<any>";
      }
      case TypeEnum.FUNCTION: {
        return "Function";
      }
      case TypeEnum.REGEX: {
        return "RegExp";
      }
      default: {
        return "mixed";
      }
    }
  }

  private static _stringToPrimitive(typeString: string): TypeEnum {
    const normalized = typeString.toLowerCase().trim();
    switch (normalized) {
      case "string": {
        return TypeEnum.STRING;
      }
      case "number":
      case "numeric": {
        return TypeEnum.NUMERIC;
      }
      case "integer":
      case "int": {
        return TypeEnum.INTEGER;
      }
      case "boolean":
      case "bool": {
        return TypeEnum.BOOLEAN;
      }
      case "null": {
        return TypeEnum.NULL;
      }
      case "undefined":
      case "void": {
        return TypeEnum.UNDEFINED;
      }
      case "object": {
        return TypeEnum.OBJECT;
      }
      case "array": {
        return TypeEnum.ARRAY;
      }
      case "function": {
        return TypeEnum.FUNCTION;
      }
      case "regexp":
      case "regex": {
        return TypeEnum.REGEX;
      }
      default: {
        return TypeEnum.OBJECT;
      } // fallback
    }
  }
}
