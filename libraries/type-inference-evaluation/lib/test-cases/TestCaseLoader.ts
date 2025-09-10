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

import { TestCase } from "./TestCase";

export const TestCaseLoader = {
  /**
   * Get sample test cases for initial testing
   * @returns Array of sample test cases
   */
  getSampleTestCases(): TestCase[] {
    return [
      {
        id: "sample-001",
        name: "Basic variable declarations",
        sourceCode: `
const count = 42;
const message = "hello world";
const isActive = true;
const items = [1, 2, 3];
const user = { name: "John", age: 30 };

function processData(data) {
  const result = data.length;
  return result * 2;
}
        `.trim(),
        groundTruth: [
          {
            identifier: "count",
            actualType: "number",
            position: { line: 1, column: 7 },
            scope: "global",
          },
          {
            identifier: "message",
            actualType: "string",
            position: { line: 2, column: 7 },
            scope: "global",
          },
          {
            identifier: "isActive",
            actualType: "boolean",
            position: { line: 3, column: 7 },
            scope: "global",
          },
          {
            identifier: "items",
            actualType: "number[]",
            position: { line: 4, column: 7 },
            scope: "global",
          },
          {
            identifier: "user",
            actualType: "object",
            position: { line: 5, column: 7 },
            scope: "global",
          },
          {
            identifier: "data",
            actualType: "unknown",
            position: { line: 7, column: 22 },
            scope: "function:processData",
          },
          {
            identifier: "result",
            actualType: "number",
            position: { line: 8, column: 9 },
            scope: "function:processData",
          },
        ],
      },
      {
        id: "sample-002",
        name: "Class with methods",
        sourceCode: `
class Calculator {
  constructor(initialValue) {
    this.value = initialValue;
  }
  
  add(num) {
    this.value += num;
    return this;
  }
  
  getValue() {
    return this.value;
  }
}

const calc = new Calculator(10);
const result = calc.add(5).getValue();
        `.trim(),
        groundTruth: [
          {
            identifier: "initialValue",
            actualType: "unknown",
            position: { line: 2, column: 15 },
            scope: "class:Calculator.constructor",
          },
          {
            identifier: "num",
            actualType: "unknown",
            position: { line: 6, column: 7 },
            scope: "class:Calculator.add",
          },
          {
            identifier: "calc",
            actualType: "Calculator",
            position: { line: 16, column: 7 },
            scope: "global",
          },
          {
            identifier: "result",
            actualType: "number",
            position: { line: 17, column: 7 },
            scope: "global",
          },
        ],
      },
    ];
  },
};
