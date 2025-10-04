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
import { TypeCollector } from "../../../lib/type/runtime/TypeCollector";

describe("TypeCollector", () => {
  let collector: TypeCollector;

  beforeEach(() => {
    collector = TypeCollector.getInstance();
    collector.clear(); // Clear any previous state
    collector.enable();
  });

  afterEach(() => {
    collector.disable();
    collector.clear();
  });

  describe("Runtime Type Collection", () => {
    it("should collect object creation events", () => {
      const sourceLocation = {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "obj1",
      };

      collector.collectObjectCreation("obj1", sourceLocation);

      const runtimeTypes = collector.getRuntimeTypes();
      expect(runtimeTypes.size).to.be.greaterThan(0);
      expect(runtimeTypes.has("obj1")).to.be.true;
    });

    it("should collect property access events", () => {
      const sourceLocation = {
        filePath: "test.js",
        line: 2,
        column: 5,
        nodeId: "prop1",
      };

      collector.collectPropertyAccess(
        "obj1",
        "name",
        "test",
        false,
        sourceLocation,
      );

      const propertyAccesses = collector.getPropertyAccesses();
      expect(propertyAccesses.length).to.be.greaterThan(0);

      const access = propertyAccesses[0];
      expect(access.objectId).to.equal("obj1");
      expect(access.propertyName).to.equal("name");
      expect(access.propertyType).to.equal(TypeEnum.STRING);
      expect(access.isAssignment).to.be.false;
    });

    it("should collect function call events", () => {
      const arguments_ = ["arg1", 42];
      const returnValue = "result";
      const sourceLocation = {
        filePath: "test.js",
        line: 3,
        column: 10,
        nodeId: "func1",
      };

      collector.collectFunctionCall(
        "func1",
        arguments_,
        returnValue,
        sourceLocation,
      );

      const functionCalls = collector.getFunctionCalls();
      expect(functionCalls.length).to.be.greaterThan(0);

      const call = functionCalls[0];
      expect(call.functionId).to.equal("func1");
      expect(call.parameters).to.have.length(2);
      expect(call.returnType?.type).to.equal(TypeEnum.STRING);
    });

    it("should handle throttling", () => {
      collector.setThrottleLimit(2);

      // Collect more events than the throttle limit
      for (let index = 0; index < 5; index++) {
        collector.collectPropertyAccess(`obj${index}`, "prop", "value", false, {
          filePath: "test.js",
          line: index,
          column: 1,
          nodeId: `prop${index}`,
        });
      }

      // Should still be functional despite throttling
      const propertyAccesses = collector.getPropertyAccesses();
      expect(propertyAccesses.length).to.be.at.least(1);
      expect(propertyAccesses.length).to.be.at.most(2);
    });
  });

  describe("Type Inference", () => {
    it("should infer types from collected values", () => {
      collector.collectObjectCreation("obj1", {
        filePath: "test.js",
        line: 0,
        column: 1,
        nodeId: "obj1",
      });

      collector.collectPropertyAccess("obj1", "stringProp", "hello", false, {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "prop1",
      });

      collector.collectPropertyAccess("obj1", "numberProp", 42, false, {
        filePath: "test.js",
        line: 2,
        column: 1,
        nodeId: "prop2",
      });

      collector.collectPropertyAccess("obj1", "boolProp", true, false, {
        filePath: "test.js",
        line: 3,
        column: 1,
        nodeId: "prop3",
      });

      // Check that different types were inferred from property accesses
      const propertyAccesses = collector.getPropertyAccesses();
      expect(propertyAccesses.length).to.equal(3);

      const stringProperty = propertyAccesses.find(
        (access) => access.propertyName === "stringProp",
      );
      const numberProperty = propertyAccesses.find(
        (access) => access.propertyName === "numberProp",
      );
      const boolProperty = propertyAccesses.find(
        (access) => access.propertyName === "boolProp",
      );

      expect(stringProperty?.propertyType).to.equal(TypeEnum.STRING);
      expect(numberProperty?.propertyType).to.equal(TypeEnum.INTEGER);
      expect(boolProperty?.propertyType).to.equal(TypeEnum.BOOLEAN);
    });
  });

  describe("Statistics and Confidence", () => {
    it("should provide confidence scores", () => {
      collector.collectPropertyAccess("obj1", "prop", "value", false, {
        filePath: "test.js",
        line: 1,
        column: 1,
        nodeId: "prop1",
      });

      const confidence = collector.getConfidenceScore("prop1");
      expect(confidence).to.be.a("number");
      expect(confidence).to.be.at.least(0);
      expect(confidence).to.be.at.most(1);
    });
  });
});
