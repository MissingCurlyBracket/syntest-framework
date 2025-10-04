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

import { TypeEnum } from "./TypeEnum";

export class ObjectType {
  // name -> id
  properties: Map<string, string>;

  // array
  // id
  elements: Set<string>;

  // function
  // index -> id
  parameters: Map<number, string>;
  // index -> name
  parameterNames: Map<number, string>;
  // id
  return: Set<string>;

  constructor() {
    this.properties = new Map();
    this.elements = new Set();
    this.parameters = new Map();
    this.parameterNames = new Map();
    this.return = new Set();
  }

  public merge(other: ObjectType): ObjectType {
    const combined = new ObjectType();

    combined.properties = new Map([
      ...this.properties.entries(),
      ...other.properties.entries(),
    ]);
    combined.elements = new Set(...this.elements, ...other.elements);
    combined.parameters = new Map([
      ...this.parameters.entries(),
      ...other.parameters.entries(),
    ]);
    combined.parameterNames = new Map([
      ...this.parameterNames.entries(),
      ...other.parameterNames.entries(),
    ]);
    combined.return = new Set(...this.return, ...other.return);

    return combined;
  }
}

/**
 * Base class for all type representations
 */
export abstract class Type {
  public id: string;
  public typeEnum: TypeEnum;

  constructor(id: string, typeEnum: TypeEnum) {
    this.id = id;
    this.typeEnum = typeEnum;
  }

  /**
   * Check if this type is compatible with another type
   */
  public abstract isCompatibleWith(other: Type): boolean;

  /**
   * Get a string representation of this type
   */
  public abstract toString(): string;

  /**
   * Check if this type is a subtype of another type
   */
  public isSubtypeOf(other: Type): boolean {
    if (this.typeEnum === other.typeEnum) {
      return true;
    }

    // Handle subtyping rules
    if (other instanceof UnionType) {
      return other.types.some((type) => this.isSubtypeOf(type));
    }

    if (this instanceof IntersectionType) {
      return this.types.every((type) => type.isSubtypeOf(other));
    }

    return false;
  }

  /**
   * Calculate the probability that a value of this type would be compatible
   */
  public calculateCompatibilityProbability(other: Type): number {
    if (this.isCompatibleWith(other)) {
      return 1;
    }

    if (this instanceof UnionType || other instanceof UnionType) {
      return this._calculateUnionCompatibility(other);
    }

    if (this instanceof IntersectionType || other instanceof IntersectionType) {
      return this._calculateIntersectionCompatibility(other);
    }

    return 0;
  }

  private _calculateUnionCompatibility(other: Type): number {
    if (this instanceof UnionType) {
      const compatibleTypes = this.types.filter((type) =>
        type.isCompatibleWith(other),
      );
      return compatibleTypes.length / this.types.length;
    }

    if (other instanceof UnionType) {
      const compatibleTypes = other.types.filter((type) =>
        this.isCompatibleWith(type),
      );
      return compatibleTypes.length / other.types.length;
    }

    return 0;
  }

  private _calculateIntersectionCompatibility(other: Type): number {
    if (this instanceof IntersectionType) {
      return this.types.every((type) => type.isCompatibleWith(other)) ? 1 : 0;
    }

    if (other instanceof IntersectionType) {
      return other.types.some((type) => this.isCompatibleWith(type)) ? 1 : 0;
    }

    return 0;
  }
}

/**
 * Represents a primitive type (string, number, boolean, etc.)
 */
export class PrimitiveType extends Type {
  constructor(id: string, typeEnum: TypeEnum) {
    super(id, typeEnum);
  }

  public isCompatibleWith(other: Type): boolean {
    if (other instanceof UnionType) {
      return other.types.some((type) => this.isCompatibleWith(type));
    }

    if (other instanceof IntersectionType) {
      return other.types.every((type) => this.isCompatibleWith(type));
    }

    return this.typeEnum === other.typeEnum;
  }

  public toString(): string {
    return this.typeEnum;
  }
}

/**
 * Represents a union type (A | B | C)
 */
export class UnionType extends Type {
  public types: Type[];

  constructor(id: string, types: Type[]) {
    super(id, TypeEnum.UNION);
    this.types = types;
  }

  public isCompatibleWith(other: Type): boolean {
    if (other instanceof UnionType) {
      // Every type in this union must be compatible with at least one type in the other union
      return this.types.every((thisType) =>
        other.types.some((otherType) => thisType.isCompatibleWith(otherType)),
      );
    }

    if (other instanceof IntersectionType) {
      // At least one type in this union must be compatible with all types in the intersection
      return this.types.some((thisType) => thisType.isCompatibleWith(other));
    }

    // At least one type in the union must be compatible with the other type
    return this.types.some((type) => type.isCompatibleWith(other));
  }

  public toString(): string {
    return this.types.map((type) => type.toString()).join(" | ");
  }

  /**
   * Add a type to this union, avoiding duplicates
   */
  public addType(type: Type): void {
    if (
      !this.types.some(
        (existingType) => existingType.typeEnum === type.typeEnum,
      )
    ) {
      this.types.push(type);
    }
  }

  /**
   * Remove a type from this union
   */
  public removeType(typeEnum: TypeEnum): void {
    this.types = this.types.filter((type) => type.typeEnum !== typeEnum);
  }

  /**
   * Check if this union contains a specific type
   */
  public containsType(typeEnum: TypeEnum): boolean {
    return this.types.some((type) => type.typeEnum === typeEnum);
  }

  /**
   * Get the most likely type in this union based on probability
   */
  public getMostLikelyType(): Type | undefined {
    if (this.types.length === 0) return undefined;
    if (this.types.length === 1) return this.types[0];

    // For now, return the first type - this could be enhanced with probability calculations
    return this.types[0];
  }

  /**
   * Simplify this union by removing redundant types
   */
  public simplify(): UnionType {
    const simplified: Type[] = [];

    for (const type of this.types) {
      // Don't add if there's already a supertype
      const hasSuper = simplified.some((existing) =>
        type.isSubtypeOf(existing),
      );
      if (!hasSuper) {
        // Remove any existing subtypes
        const withoutSubtypes = simplified.filter(
          (existing) => !existing.isSubtypeOf(type),
        );
        simplified.length = 0;
        simplified.push(...withoutSubtypes, type);
      }
    }

    return new UnionType(this.id, simplified);
  }
}

/**
 * Represents an intersection type (A & B & C)
 */
export class IntersectionType extends Type {
  public types: Type[];

  constructor(id: string, types: Type[]) {
    super(id, TypeEnum.INTERSECTION);
    this.types = types;
  }

  public isCompatibleWith(other: Type): boolean {
    if (other instanceof UnionType) {
      // All types in this intersection must be compatible with at least one type in the union
      return this.types.every((thisType) =>
        other.types.some((otherType) => thisType.isCompatibleWith(otherType)),
      );
    }

    if (other instanceof IntersectionType) {
      // Every type in this intersection must be compatible with every type in the other intersection
      return this.types.every((thisType) =>
        other.types.every((otherType) => thisType.isCompatibleWith(otherType)),
      );
    }

    // All types in the intersection must be compatible with the other type
    return this.types.every((type) => type.isCompatibleWith(other));
  }

  public toString(): string {
    return this.types.map((type) => type.toString()).join(" & ");
  }

  /**
   * Add a type to this intersection
   */
  public addType(type: Type): void {
    // Check if type already exists before adding
    const typeExists = this.types.some(
      (existingType) =>
        existingType.typeEnum === type.typeEnum && existingType.id === type.id,
    );

    if (!typeExists) {
      this.types.push(type);
    }
  }

  /**
   * Remove a type from this intersection
   */
  public removeType(typeEnum: TypeEnum): void {
    this.types = this.types.filter((type) => type.typeEnum !== typeEnum);
  }

  /**
   * Check if this intersection contains a specific type
   */
  public containsType(typeEnum: TypeEnum): boolean {
    return this.types.some((type) => type.typeEnum === typeEnum);
  }

  /**
   * Check if this intersection is satisfiable (not contradictory)
   */
  public isSatisfiable(): boolean {
    // Check for obvious contradictions
    const primitiveTypes = this.types.filter(
      (type) => type instanceof PrimitiveType,
    );
    if (primitiveTypes.length > 1) {
      const uniqueTypes = new Set(primitiveTypes.map((type) => type.typeEnum));
      if (uniqueTypes.size > 1) {
        return false; // Can't be both string and number, for example
      }
    }

    return true;
  }

  /**
   * Simplify this intersection by removing redundant types
   */
  public simplify(): IntersectionType {
    if (!this.isSatisfiable()) {
      // Return an empty intersection for unsatisfiable types
      return new IntersectionType(this.id, []);
    }

    const simplified: Type[] = [];

    for (const type of this.types) {
      // Don't add if there's already a subtype
      const hasSub = simplified.some((existing) => existing.isSubtypeOf(type));
      if (!hasSub) {
        // Remove any existing supertypes
        const withoutSupertypes = simplified.filter(
          (existing) => !type.isSubtypeOf(existing),
        );
        simplified.length = 0;
        simplified.push(...withoutSupertypes, type);
      }
    }

    return new IntersectionType(this.id, simplified);
  }
}

/**
 * Utility functions for working with types
 */
export class TypeUtils {
  /**
   * Create a union of multiple types
   */
  public static createUnion(id: string, types: Type[]): UnionType {
    const union = new UnionType(id, []);
    for (const type of types) {
      if (type instanceof UnionType) {
        // Flatten nested unions
        for (const nestedType of type.types) {
          union.addType(nestedType);
        }
      } else {
        union.addType(type);
      }
    }
    return union.simplify();
  }

  /**
   * Create an intersection of multiple types
   */
  public static createIntersection(
    id: string,
    types: Type[],
  ): IntersectionType {
    const intersection = new IntersectionType(id, []);
    for (const type of types) {
      if (type instanceof IntersectionType) {
        // Flatten nested intersections
        for (const nestedType of type.types) {
          intersection.addType(nestedType);
        }
      } else {
        intersection.addType(type);
      }
    }
    return intersection.simplify();
  }

  /**
   * Check if two types are equivalent
   */
  public static areEquivalent(type1: Type, type2: Type): boolean {
    if (type1.typeEnum !== type2.typeEnum) {
      return false;
    }

    if (type1 instanceof UnionType && type2 instanceof UnionType) {
      return (
        type1.types.length === type2.types.length &&
        type1.types.every((t1) =>
          type2.types.some((t2) => TypeUtils.areEquivalent(t1, t2)),
        )
      );
    }

    if (
      type1 instanceof IntersectionType &&
      type2 instanceof IntersectionType
    ) {
      return (
        type1.types.length === type2.types.length &&
        type1.types.every((t1) =>
          type2.types.some((t2) => TypeUtils.areEquivalent(t1, t2)),
        )
      );
    }

    return type1.id === type2.id;
  }

  /**
   * Convert a TypeEnum to a Type instance
   */
  public static fromTypeEnum(id: string, typeEnum: TypeEnum): Type {
    switch (typeEnum) {
      case TypeEnum.UNION:
      case TypeEnum.INTERSECTION: {
        throw new Error(
          `Cannot create ${typeEnum} type without component types`,
        );
      }
      default: {
        return new PrimitiveType(id, typeEnum);
      }
    }
  }
}

export const functionProperties = new Set([
  "arguments",
  "caller",
  "displayName",
  "length",
  "name",
  // functions
  "apply",
  "bind",
  "call",
  "toString",
]);

export const arrayProperties = new Set([
  "length",
  // functions
  "at",
  "concat",
  "copyWithin",
  "entries",
  "fill",
  "filter",
  "find",
  "findIndex",
  "flat",
  "flatMap",
  "includes",
  "indexOf",
  "join",
  "keys",
  "lastIndexOf",
  "map",
  "pop",
  "push",
  "reduce",
  "reduceRight",
  "reverse",
  "shift",
  "slice",
  "toLocaleString",
  "toString",
  "unshift",
  "values",
]);

export const stringProperties = new Set([
  "length",
  // functions
  "at",
  "charAt",
  "charCodeAt",
  "codePointAt",
  "concat",
  "includes",
  "endsWith",
  "indexOf",
  "lastIndexOf",
  "localeCompare",
  "match",
  "matchAll",
  "normalize",
  "padEnd",
  "padStart",
  "repeat",
  "replace",
  "replaceAll",
  "search",
  "slice",
  "split",
  "startsWith",
  "substring",
  "toLocaleLowerCase",
  "toLocaleUpperCase",
  "toLowerCase",
  "toString",
  "toUpperCase",
  "trim",
  "trimStart",
  "trimEnd",
  "valueOf",
]);
