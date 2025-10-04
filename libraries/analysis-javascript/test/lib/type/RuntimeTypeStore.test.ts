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

import { expect } from "chai";

import { TypeEnum } from "../../../lib/type/resolving/TypeEnum";
import { RuntimeTypeStore } from "../../../lib/type/runtime/RuntimeTypeStore";
import type {
  RuntimeTypeInfo,
  SourceLocation,
} from "../../../lib/type/runtime/TypeCollector";

describe("RuntimeTypeStore", () => {
  let store: RuntimeTypeStore;

  beforeEach(() => {
    store = new RuntimeTypeStore();
  });

  describe("Static Type Storage", () => {
    it("should store static type information", () => {
      const sourceLocation: SourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "test1",
      };

      store.storeStaticType("element1", TypeEnum.STRING, sourceLocation, 0.8);

      const resolved = store.resolveType("element1");
      expect(resolved).to.not.be.null;
      expect(resolved?.type).to.equal(TypeEnum.STRING);
      expect(resolved?.confidence).to.equal(0.8);
    });

    it("should handle multiple static types for the same element", () => {
      const sourceLocation: SourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "test1",
      };

      store.storeStaticType("element1", TypeEnum.STRING, sourceLocation, 0.6);
      store.storeStaticType("element1", TypeEnum.NUMERIC, sourceLocation, 0.8);

      const resolved = store.resolveType("element1");
      expect(resolved).to.not.be.null;
      // Should resolve to higher confidence type
      expect(resolved?.type).to.equal(TypeEnum.NUMERIC);
      expect(resolved?.confidence).to.equal(0.8);
    });
  });

  describe("Runtime Type Storage", () => {
    it("should store runtime type information", () => {
      const runtimeInfo: RuntimeTypeInfo = {
        id: "runtime1",
        type: TypeEnum.OBJECT,
        value: { prop: "value" },
        sourceLocation: {
          filePath: "test.js",
          line: 2,
          column: 5,
          nodeId: "runtime1",
        },
        timestamp: Date.now(),
        executionCount: 1,
      };

      store.storeRuntimeType(runtimeInfo, 0.9);

      const resolved = store.resolveType("runtime1");
      expect(resolved).to.not.be.null;
      expect(resolved?.type).to.equal(TypeEnum.OBJECT);
      expect(resolved?.confidence).to.equal(0.9);
    });

    it("should accumulate execution count for repeated runtime observations", () => {
      const baseInfo: RuntimeTypeInfo = {
        id: "runtime2",
        type: TypeEnum.STRING,
        value: "test",
        sourceLocation: {
          filePath: "test.js",
          line: 3,
          column: 1,
          nodeId: "runtime2",
        },
        timestamp: Date.now(),
        executionCount: 1,
      };

      store.storeRuntimeType(baseInfo, 0.7);
      store.storeRuntimeType({ ...baseInfo, executionCount: 2 }, 0.8);

      const resolved = store.resolveType("runtime2");
      expect(resolved).to.not.be.null;
      expect(resolved?.confidence).to.be.greaterThan(0.7);
    });
  });

  describe("Hybrid Type Resolution", () => {
    it("should prioritize runtime types over static types when confidence is higher", () => {
      const sourceLocation: SourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "hybrid1",
      };

      // Store static type with lower confidence
      store.storeStaticType("hybrid1", TypeEnum.STRING, sourceLocation, 0.6);

      // Store runtime type with higher confidence
      const runtimeInfo: RuntimeTypeInfo = {
        id: "hybrid1",
        type: TypeEnum.NUMERIC,
        value: 42,
        sourceLocation,
        timestamp: Date.now(),
        executionCount: 5,
      };
      store.storeRuntimeType(runtimeInfo, 0.9);

      const resolved = store.resolveType("hybrid1");
      expect(resolved).to.not.be.null;
      expect(resolved?.type).to.equal(TypeEnum.NUMERIC);
      expect(resolved?.confidence).to.equal(0.9);
    });

    it("should prioritize static types when runtime confidence is lower", () => {
      const sourceLocation: SourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "hybrid2",
      };

      // Store static type with higher confidence
      store.storeStaticType("hybrid2", TypeEnum.BOOLEAN, sourceLocation, 0.9);

      // Store runtime type with lower confidence
      const runtimeInfo: RuntimeTypeInfo = {
        id: "hybrid2",
        type: TypeEnum.STRING,
        value: "false",
        sourceLocation,
        timestamp: Date.now(),
        executionCount: 1,
      };
      store.storeRuntimeType(runtimeInfo, 0.5);

      const resolved = store.resolveType("hybrid2");
      expect(resolved).to.not.be.null;
      expect(resolved?.type).to.equal(TypeEnum.BOOLEAN);
      expect(resolved?.confidence).to.equal(0.9);
    });

    it("should combine static and runtime evidence when both are present for the same type", () => {
      const sourceLocation: SourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "hybrid3",
      };

      // Store static type
      store.storeStaticType("hybrid3", TypeEnum.STRING, sourceLocation, 0.6);

      // Store runtime type of the same type
      const runtimeInfo: RuntimeTypeInfo = {
        id: "hybrid3",
        type: TypeEnum.STRING,
        value: "example",
        sourceLocation,
        timestamp: Date.now(),
        executionCount: 3,
      };
      store.storeRuntimeType(runtimeInfo, 0.5);

      const resolved = store.resolveType("hybrid3");
      expect(resolved).to.not.be.null;
      expect(resolved?.type).to.equal(TypeEnum.STRING);
      expect(resolved?.confidence).to.equal(0.6 * 0.2 + 0.5 * 0.8);
    });
  });

  describe("Confidence Scoring", () => {
    it("should calculate confidence scores", () => {
      const sourceLocation: SourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "conf1",
      };

      store.storeStaticType("conf1", TypeEnum.STRING, sourceLocation, 0.7);

      const confidence = store.getConfidenceScore("conf1");
      expect(confidence).to.be.a("number");
      expect(confidence).to.equal(0.7);
    });

    it("should return 0 confidence for unknown elements", () => {
      const confidence = store.getConfidenceScore("unknown");
      expect(confidence).to.equal(0);
    });
  });

  describe("Property Access Integration", () => {
    it("should update types from property accesses", () => {
      const propertyAccesses = [
        {
          objectId: "obj1",
          propertyName: "prop1",
          propertyType: TypeEnum.STRING,
          isAssignment: false,
          sourceLocation: {
            filePath: "test.js",
            line: 1,
            column: 1,
            nodeId: "prop1",
          },
          timestamp: Date.now(),
        },
        {
          objectId: "obj1",
          propertyName: "prop2",
          propertyType: TypeEnum.NUMERIC,
          isAssignment: true,
          sourceLocation: {
            filePath: "test.js",
            line: 2,
            column: 1,
            nodeId: "prop2",
          },
          timestamp: Date.now(),
        },
      ];

      store.updateFromPropertyAccesses(propertyAccesses);

      const property1Resolution = store.resolveType("obj1.prop1");
      const property2Resolution = store.resolveType("obj1.prop2");

      expect(property1Resolution?.type).to.equal(TypeEnum.STRING);
      expect(property2Resolution?.type).to.equal(TypeEnum.NUMERIC);
    });
  });

  describe("Function Call Integration", () => {
    it("should update types from function calls", () => {
      const functionCalls = [
        {
          functionId: "func1",
          parameters: [
            {
              id: "func1:param:0",
              type: TypeEnum.STRING,
              value: "test",
              sourceLocation: {
                filePath: "test.js",
                line: 1,
                column: 1,
                nodeId: "param0",
              },
              timestamp: Date.now(),
              executionCount: 1,
            },
          ],
          returnType: {
            id: "func1:return",
            type: TypeEnum.BOOLEAN,
            value: true,
            sourceLocation: {
              filePath: "test.js",
              line: 1,
              column: 10,
              nodeId: "return1",
            },
            timestamp: Date.now(),
            executionCount: 1,
          },
          sourceLocation: {
            filePath: "test.js",
            line: 1,
            column: 1,
            nodeId: "func1",
          },
          timestamp: Date.now(),
        },
      ];

      store.updateFromFunctionCalls(functionCalls);

      const parameterResolution = store.resolveType("func1:param:0");
      const returnResolution = store.resolveType("func1:return");

      expect(parameterResolution?.type).to.equal(TypeEnum.STRING);
      expect(returnResolution?.type).to.equal(TypeEnum.BOOLEAN);
    });
  });

  describe("Statistics", () => {
    it("should provide comprehensive statistics", () => {
      const sourceLocation: SourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "stats1",
      };

      store.storeStaticType("static1", TypeEnum.STRING, sourceLocation, 0.8);
      store.storeStaticType("static2", TypeEnum.NUMERIC, sourceLocation, 0.7);

      const runtimeInfo: RuntimeTypeInfo = {
        id: "runtime1",
        type: TypeEnum.BOOLEAN,
        value: true,
        sourceLocation,
        timestamp: Date.now(),
        executionCount: 3,
      };
      store.storeRuntimeType(runtimeInfo, 0.9);

      const statistics = store.getStatistics();
      expect(statistics.totalTypes).to.be.at.least(3);
      expect(statistics.staticTypes).to.be.at.least(2);
      expect(statistics.runtimeTypes).to.be.at.least(1);
      expect(statistics.averageConfidence).to.be.a("number");
      expect(statistics.averageConfidence).to.be.at.least(0);
      expect(statistics.averageConfidence).to.be.at.most(1);
    });
  });

  describe("Clear Functionality", () => {
    it("should clear all stored data", () => {
      const sourceLocation: SourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "clear1",
      };

      store.storeStaticType("clear1", TypeEnum.STRING, sourceLocation, 0.8);

      let resolved = store.resolveType("clear1");
      expect(resolved).to.not.be.undefined;

      store.clear();

      resolved = store.resolveType("clear1");
      expect(resolved).to.be.undefined;
    });
  });
});
