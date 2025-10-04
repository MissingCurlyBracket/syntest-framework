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

import { InstrumentationFactory } from "../../../lib/type/runtime/InstrumentationFactory";

describe("InstrumentationFactory", () => {
  let factory: InstrumentationFactory;
  const testCode = "const test = { prop: 'value' };";

  beforeEach(() => {
    factory = new InstrumentationFactory({
      enabled: true,
      instrumentObjectCreation: true,
      instrumentPropertyAccess: true,
      instrumentFunctionCalls: true,
      throttleLimit: 1000,
    });
  });

  describe("Configuration", () => {
    it("should create factory with configuration", () => {
      expect(factory).to.not.be.undefined;
      expect(factory.getConfig()).to.have.property("enabled", true);
      expect(factory.getConfig()).to.have.property(
        "instrumentObjectCreation",
        true,
      );
    });

    it("should update configuration", () => {
      factory.updateConfig({ throttleLimit: 500 });
      expect(factory.getConfig().throttleLimit).to.equal(500);
    });
  });

  describe("Code Instrumentation", () => {
    it("should return original code when disabled", () => {
      const disabledFactory = new InstrumentationFactory({
        enabled: false,
        instrumentObjectCreation: false,
        instrumentPropertyAccess: false,
        instrumentFunctionCalls: false,
        throttleLimit: 1000,
      });

      const code = "const test = 'value';";
      const result = disabledFactory.instrumentCode(code, "test.js");

      expect(result.code).to.equal(code);
      expect(result.instrumentedNodes).to.equal(0);
    });

    it("should instrument simple code", () => {
      const result = factory.instrumentCode(testCode, "test.js");

      expect(result).to.have.property("code");
      expect(result).to.have.property("instrumentedNodes");
      expect(result.code).to.be.a("string");
      expect(result.instrumentedNodes).to.be.a("number");
    });

    it("should handle invalid code gracefully", () => {
      const invalidCode = "const incomplete = ;";
      const result = factory.instrumentCode(invalidCode, "test.js");

      // Should return original code without crashing
      expect(result.code).to.equal(invalidCode);
      expect(result.instrumentedNodes).to.equal(0);
    });

    it("should exclude files based on patterns", () => {
      const factoryWithExclusions = new InstrumentationFactory({
        enabled: true,
        instrumentObjectCreation: true,
        instrumentPropertyAccess: true,
        instrumentFunctionCalls: true,
        throttleLimit: 1000,
        excludePatterns: ["node_modules", "test"],
      });

      const result = factoryWithExclusions.instrumentCode(
        testCode,
        "node_modules/package/index.js",
      );

      expect(result.code).to.equal(testCode);
      expect(result.instrumentedNodes).to.equal(0);
    });

    it("should include only specified file patterns", () => {
      const factoryWithInclusions = new InstrumentationFactory({
        enabled: true,
        instrumentObjectCreation: true,
        instrumentPropertyAccess: true,
        instrumentFunctionCalls: true,
        throttleLimit: 1000,
        filePatterns: [".js", ".ts"],
      });

      const resultIncluded = factoryWithInclusions.instrumentCode(
        testCode,
        "app.js",
      );
      const resultExcluded = factoryWithInclusions.instrumentCode(
        testCode,
        "style.css",
      );

      expect(resultIncluded.instrumentedNodes).to.be.greaterThan(0);
      expect(resultExcluded.instrumentedNodes).to.equal(0);
    });
  });

  describe("Source Map Support", () => {
    it("should handle source maps", () => {
      const sourceMap = {
        version: 3,
        sources: ["test.js"],
        names: ["test", "prop"],
        mappings: "AAAA,MAAM,IAAI,GAAG,EAAE,IAAI,EAAE,OAAO,EAAE",
      };

      const result = factory.instrumentCode(testCode, "test.js", sourceMap);

      expect(result).to.have.property("code");
      expect(result).to.have.property("map");
    });
  });
});
