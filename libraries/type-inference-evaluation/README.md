# Type Inference Evaluation Framework

A comprehensive framework for evaluating different type inference approaches on JavaScript/TypeScript code using real-world packages and RootContext integration.

## Overview

This framework provides a standardized way to:

- Implement and test different type inference approaches with **RootContext** support
- Evaluate approaches against **real-world packages** (Express.js, Lodash) with ground truth from TypeScript definitions
- Compare performance and accuracy metrics across different approaches
- Generate detailed evaluation reports in JSON and Markdown formats
- Add new approaches in a modular way

## Key Features

### 🚀 RootContext Integration

- **Enhanced Type Inference**: Leverages `@syntest/analysis-javascript` RootContext for sophisticated type analysis
- **TypeModel Support**: Uses `getRandomType()` and `getMostLikelyType()` methods for improved accuracy
- **AST-Based Analysis**: Full syntactic and semantic analysis of JavaScript code

### 📦 Package-Based Evaluation

- **Real-World Packages**: Evaluate against Express.js v4.18.2 and Lodash v4.17.21
- **DefinitelyTyped Ground Truth**: Uses TypeScript definitions from `@types/express` and `@types/lodash`
- **Automated Setup**: One-command package installation and configuration

### 📊 Comprehensive Metrics

- **Accuracy Analysis**: Detailed accuracy, coverage, and performance metrics
- **Comparison Reports**: Side-by-side comparison of different approaches
- **Export Formats**: JSON data and human-readable Markdown reports

## Architecture

### Core Components

1. **TypeInferenceApproach Interface** - Enhanced with RootContext support
2. **TypeInferenceEvaluator** - Main evaluation engine with RootContext integration
3. **PackageLoader** - Loads real-world packages and creates RootContext instances
4. **GroundTruthExtractor** - Extracts type information from TypeScript declaration files
5. **TestCase & TestCaseLoader** - Manage test data with ground truth
6. **EvaluationMetrics** - Calculate accuracy, precision, recall, F1 scores

### Current Approaches

- **RandomTypeInferenceApproach**: Enhanced baseline with RootContext support and TypeModel integration
- **ProbabilisticTypeInferenceApproach**: Advanced approach using confidence scoring and TypeModel analysis

## Quick Start

### 1. Setup Evaluation Packages

```bash
npm run setup-packages
```

This will:

- Download Express.js v4.18.2 and Lodash v4.17.21 source code
- Install corresponding TypeScript definitions
- Configure package metadata for evaluation

### 2. Run Package Evaluation

```bash
npm run evaluate-packages
```

This will:

- Create RootContext instances for each package
- Extract ground truth from TypeScript definitions
- Run both Random and Probabilistic approaches
- Generate detailed reports in `results/` directory

### 3. View Interactive Demo

```bash
npm run demo
```

This demonstrates:

- Traditional evaluation without RootContext
- Enhanced evaluation with RootContext
- Package-based evaluation (if packages are available)

## Usage Examples

### Basic RootContext Integration

```typescript
import {
  TypeInferenceEvaluator,
  RandomTypeInferenceApproach,
  ProbabilisticTypeInferenceApproach,
  PackageLoader,
} from "@syntest/type-inference-evaluation";

// Load a real package and create RootContext
const packageLoader = new PackageLoader("./packages");
const evaluationPackage = packageLoader.loadPackage("express");
const rootContext = packageLoader.createRootContext(evaluationPackage);

// Create evaluator with RootContext
const evaluator = new TypeInferenceEvaluator(rootContext);

// Register approaches
evaluator.registerApproach(new RandomTypeInferenceApproach());
evaluator.registerApproach(new ProbabilisticTypeInferenceApproach());

// Configure with RootContext
const config = new Map([
  ["Random Type Inference", { rootContext }],
  ["Probabilistic Type Inference", { rootContext, confidenceThreshold: 0.6 }],
]);

// Run evaluation
const results = await evaluator.evaluateAllApproaches(testCases, config);
```

### Package-Based Evaluation

```typescript
import {
  PackageLoader,
  GroundTruthExtractor,
} from "@syntest/type-inference-evaluation";

// Load Express.js package
const packageLoader = new PackageLoader("./packages");
const expressPackage = packageLoader.loadPackage("express");

// Extract ground truth from TypeScript definitions
const groundTruthExtractor = new GroundTruthExtractor(expressPackage);
const groundTruth = groundTruthExtractor.extractGroundTruth();

console.log(`Extracted ${groundTruth.length} type predictions from Express.js`);
```

### Custom Approach Implementation

```typescript
import {
  TypeInferenceApproach,
  TypePrediction,
} from "@syntest/type-inference-evaluation";
import { RootContext } from "@syntest/analysis-javascript";

export class MyCustomApproach implements TypeInferenceApproach {
  name = "My Custom Approach";

  private _rootContext?: RootContext;

  async initialize(config: {
    rootContext?: RootContext;
    [key: string]: unknown;
  }): Promise<void> {
    this._rootContext = config.rootContext;
    // Custom initialization logic
  }

  async predict(
    sourceCode: string,
    testCaseId: string,
  ): Promise<TypePrediction[]> {
    const predictions: TypePrediction[] = [];

    // Use RootContext if available
    if (this._rootContext) {
      const typeModel = this._rootContext.getTypeModel();
      // Leverage typeModel.getRandomType() or typeModel.getMostLikelyType()
    }

    // Your custom type inference logic here

    return predictions;
  }

  async dispose(): Promise<void> {
    // Cleanup logic
  }
}
```

## Package Structure

```
libraries/type-inference-evaluation/
├── lib/
│   ├── approaches/           # Type inference implementations
│   │   ├── RandomTypeInferenceApproach.ts
│   │   └── ProbabilisticTypeInferenceApproach.ts
│   ├── interfaces/           # Core interfaces
│   │   ├── TypeInferenceApproach.ts
│   │   ├── TypePrediction.ts
│   │   └── EvaluationResult.ts
│   ├── packages/            # Package loading and management
│   │   ├── PackageLoader.ts
│   │   ├── GroundTruthExtractor.ts
│   │   └── PackageTypes.ts
│   ├── test-cases/          # Test case management
│   ├── metrics/             # Evaluation metrics
│   ├── TypeInferenceEvaluator.ts
│   └── demo.ts             # Interactive demonstrations
├── scripts/                # Automation scripts
│   ├── setup-packages.ts   # Package setup automation
│   └── evaluate-packages.ts # Evaluation automation
├── packages/               # Downloaded evaluation packages
│   ├── express/           # Express.js source and types
│   └── lodash/            # Lodash source and types
├── results/               # Evaluation results
└── README.md
```

## Evaluation Results

The framework generates comprehensive evaluation reports including:

### JSON Reports (`results/evaluation-YYYY-MM-DD.json`)

- Detailed raw data for each approach
- Per-package performance metrics
- Execution time analysis
- Configuration parameters used

### Markdown Reports (`results/evaluation-YYYY-MM-DD.md`)

- Human-readable performance comparison
- Accuracy improvements over baseline
- Package-specific analysis
- Visual comparison tables

### Sample Results

| Package | Approach      | Accuracy | Coverage | Correct/Total | Time (ms) |
| ------- | ------------- | -------- | -------- | ------------- | --------- |
| express | Random        | 23.4%    | 78.9%    | 45/192        | 156       |
| express | Probabilistic | 67.8%    | 78.9%    | 130/192       | 234       |
| lodash  | Random        | 18.7%    | 82.1%    | 38/203        | 143       |
| lodash  | Probabilistic | 71.2%    | 82.1%    | 145/203       | 267       |

## Available Scripts

- `npm run setup-packages` - Download and configure evaluation packages
- `npm run evaluate-packages` - Run full evaluation against all packages
- `npm run demo` - Interactive demonstration of all features
- `npm run build` - Compile TypeScript code
- `npm run test` - Run test suite

## Dependencies

### Core Dependencies

- `@syntest/analysis-javascript` - RootContext and TypeModel integration
- `@babel/parser` - JavaScript/TypeScript AST parsing
- `@babel/types` - AST type definitions

### Evaluation Packages

- Express.js v4.18.2 with `@types/express` v4.17.21
- Lodash v4.17.21 with `@types/lodash` v4.14.202

## Contributing

### Adding New Approaches

1. Implement the `TypeInferenceApproach` interface
2. Add RootContext support in the `initialize()` method
3. Leverage TypeModel methods for enhanced accuracy
4. Register the approach with `TypeInferenceEvaluator`

### Adding New Packages

1. Update `packages/package-config.json`
2. Add package information to `scripts/setup-packages.ts`
3. Ensure TypeScript definitions are available
4. Test with `npm run evaluate-packages`

## License

Licensed under the Apache License, Version 2.0.
availableTypes: ["boolean", "string", "number", "object"],
randomTypeProbability: 1.0,
});

// Evaluate
const results = await evaluator.evaluateAllApproaches(testCases, config);
evaluator.printResults(results);

````

### Running the Demo

```bash
# Build the project
npm run build

# Run the demo
npm run evaluate
````

## Adding New Approaches

To add a new type inference approach:

1. Implement the `TypeInferenceApproach` interface:

```typescript
export class MyTypeInferenceApproach implements TypeInferenceApproach {
  readonly name = "My Approach";
  readonly description = "Description of my approach";

  async initialize(config: Record<string, unknown>): Promise<void> {
    // Setup logic
  }

  async predict(
    sourceCode: string,
    filePath?: string,
  ): Promise<TypePrediction[]> {
    // Type inference logic
    return predictions;
  }

  async dispose(): Promise<void> {
    // Cleanup logic
  }
}
```

2. Register it with the evaluator:

```typescript
evaluator.registerApproach(new MyTypeInferenceApproach());
```

## Test Cases

### Sample Test Cases

The framework includes sample test cases covering:

- Basic variable declarations (primitives, objects, arrays)
- Class definitions with methods
- Function parameters and return types

### Custom Test Cases

Create custom test cases by implementing the `TestCase` interface:

```typescript
const customTestCase: TestCase = {
  id: "custom-001",
  name: "Custom test",
  sourceCode: "const x = 42;",
  groundTruth: [
    {
      identifier: "x",
      actualType: "number",
      position: { line: 1, column: 7 },
      scope: "global",
    },
  ],
};
```

## Evaluation Metrics

The framework calculates:

- **Overall Accuracy**: Percentage of correct type predictions
- **Precision by Type**: True positives / (True positives + False positives)
- **Recall by Type**: True positives / (True positives + False negatives)
- **F1 Score by Type**: Harmonic mean of precision and recall
- **Execution Time**: Time taken to make predictions

## Integration with SynTest

This framework integrates with the existing SynTest infrastructure:

- Uses `@syntest/ast-visitor-javascript` for AST traversal
- Uses `@syntest/prng` for random number generation
- Compatible with SynTest's logging and diagnostic systems

## Future Extensions

The modular design allows for easy addition of:

- Machine learning-based approaches
- Static analysis approaches
- Hybrid symbolic/ML approaches
- Different evaluation datasets
- Additional metrics (confidence scores, type complexity, etc.)

## Example Output

```
======================================
TYPE INFERENCE EVALUATION RESULTS
## License

Licensed under the Apache License, Version 2.0.
```
