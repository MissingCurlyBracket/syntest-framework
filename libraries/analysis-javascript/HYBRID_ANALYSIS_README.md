# SynTest JavaScript Type Inference Enhancement

This enhancement adds hybrid analysis and complex type representation capabilities to the SynTest JavaScript type inference system.

## New Features

### 1. Runtime Type Collection System

Located in `lib/type/runtime/`:

#### TypeCollector

- **Purpose**: Instrument code execution to capture runtime type information
- **Features**:
  - Intercepts object property access/assignments
  - Captures types during program execution
  - Records dynamically added properties
  - Tracks actual parameter and return types at runtime
  - Throttling mechanism to manage performance impact

```typescript
import { TypeCollector } from "@syntest/analysis-javascript";

const collector = TypeCollector.getInstance();
collector.enable();

// The collector will now capture runtime type information
// when instrumented code is executed
```

#### RuntimeTypeStore

- **Purpose**: Store and manage runtime type information with confidence scores
- **Features**:
  - Maintains runtime type information with source locations
  - Associates types with static analysis identifiers
  - Includes confidence scores based on execution frequency
  - Merges static and runtime type information

```typescript
import { RuntimeTypeStore } from "@syntest/analysis-javascript";

const store = new RuntimeTypeStore();
// Store runtime type information
store.storeRuntimeType(typeInfo, confidenceScore);

// Get confidence-based type resolution
const resolved = store.resolveType(elementId);
```

#### InstrumentationFactory

- **Purpose**: Transform code to inject runtime type collection
- **Features**:
  - Injects instrumentation at key points (object creation, property access, function calls)
  - Uses minimal overhead to avoid affecting program behavior
  - Supports selective instrumentation for performance
  - Configurable instrumentation options

```typescript
import { InstrumentationFactory } from "@syntest/analysis-javascript";

const factory = new InstrumentationFactory({
  enabled: true,
  instrumentObjectCreation: true,
  instrumentPropertyAccess: true,
  instrumentFunctionCalls: true,
  throttleLimit: 1000,
});

const result = factory.instrumentCode(sourceCode, filePath);
```

### 2. Enhanced TypeExtractor with Hybrid Analysis

Enhanced `TypeExtractor.ts` with:

#### Hybrid Analysis Configuration

```typescript
interface HybridAnalysisConfig {
  enableRuntimeFeedback: boolean;
  runtimeWeightRatio: number; // 0.0 to 1.0, weight of runtime vs static analysis
  minimumConfidenceThreshold: number;
  maxIterations: number;
}
```

#### Hybrid Analysis Method

```typescript
const extractor = new TypeExtractor(false, {
  enableRuntimeFeedback: true,
  runtimeWeightRatio: 0.7,
  minimumConfidenceThreshold: 0.5,
  maxIterations: 3,
});

const result = extractor.extractTypesWithRuntimeFeedback(
  filepath,
  ast,
  runtimeCollector,
);
```

### 3. Union and Intersection Types

#### Extended TypeEnum

```typescript
export enum TypeEnum {
  // ... existing types
  UNION = "union",
  INTERSECTION = "intersection",
}
```

#### New Type Classes

**UnionType**: Represents types like `string | number | boolean`

```typescript
import {
  UnionType,
  PrimitiveType,
  TypeUtils,
} from "@syntest/analysis-javascript";

const stringType = new PrimitiveType("str", TypeEnum.STRING);
const numberType = new PrimitiveType("num", TypeEnum.NUMERIC);
const unionType = TypeUtils.createUnion("str-or-num", [stringType, numberType]);

console.log(unionType.toString()); // "string | number"
```

**IntersectionType**: Represents types like `A & B & C`

```typescript
import { IntersectionType, TypeUtils } from "@syntest/analysis-javascript";

const intersection = TypeUtils.createIntersection("complex", [type1, type2]);
console.log(intersection.toString()); // "Type1 & Type2"
```

#### Enhanced TypeNode

- Track composite types (unions/intersections)
- Methods for type combination: `addUnionType()`, `addIntersectionType()`
- Probability calculations for composite types: `getCompositeTypeProbabilities()`

#### Enhanced TypeModel

- Methods: `addUnionType()`, `addIntersectionType()`
- Composite type resolution: `getBestCompositeType()`
- Subtyping relationships handling

### 4. Type Utilities

Located in `lib/type/utils/TypeUtils.ts`:

#### TypeComparator

- Type compatibility checking
- Compatibility degree calculation
- Common supertype finding

```typescript
import { TypeComparator } from "@syntest/analysis-javascript";

const isCompatible = TypeComparator.isAssignable(sourceType, targetType);
const compatibility = TypeComparator.calculateCompatibility(type1, type2);
```

#### TypeMerger

- Merge static and runtime type information
- Weighted confidence calculations
- Multiple observation consolidation

```typescript
import { TypeMerger } from "@syntest/analysis-javascript";

const merged = TypeMerger.mergeStaticAndRuntime(
  staticType,
  runtimeType,
  staticConfidence,
  runtimeConfidence,
);
```

#### TypeConverter

- Convert types to TypeScript/Flow syntax
- Parse types from string representations

```typescript
import { TypeConverter } from "@syntest/analysis-javascript";

const tsString = TypeConverter.toTypeScriptString(unionType);
// "string | number"

const flowString = TypeConverter.toFlowString(unionType);
// "string | number"

const parsedType = TypeConverter.fromString("string | number", "parsed");
```

## Usage Examples

### Basic Hybrid Analysis

```typescript
import {
  TypeExtractor,
  TypeCollector,
  InstrumentationFactory,
} from "@syntest/analysis-javascript";

// 1. Set up instrumentation
const instrumentationFactory = new InstrumentationFactory({
  enabled: true,
  instrumentObjectCreation: true,
  instrumentPropertyAccess: true,
  instrumentFunctionCalls: true,
});

// 2. Instrument code
const instrumented = instrumentationFactory.instrumentCode(
  sourceCode,
  filePath,
);

// 3. Execute instrumented code (this would happen in your runtime)
// ... execution captures type information ...

// 4. Perform hybrid analysis
const extractor = new TypeExtractor(false, {
  enableRuntimeFeedback: true,
  runtimeWeightRatio: 0.7,
});

const collector = TypeCollector.getInstance();
const result = extractor.extractTypesWithRuntimeFeedback(
  filePath,
  ast,
  collector,
);

if (result.success) {
  const { elements, hybridConfidence } = result.result;
  // Use type information with confidence scores
}
```

### Working with Composite Types

```typescript
import { TypeUtils, TypeConverter } from "@syntest/analysis-javascript";

// Create union type
const unionType = TypeUtils.createUnion("dynamic", [
  TypeUtils.fromTypeEnum("str", TypeEnum.STRING),
  TypeUtils.fromTypeEnum("num", TypeEnum.NUMERIC),
]);

// Convert to external format
const typeScriptDeclaration = TypeConverter.toTypeScriptString(unionType);
console.log(`let value: ${typeScriptDeclaration};`); // let value: string | number;

// Check compatibility
const testType = TypeUtils.fromTypeEnum("test", TypeEnum.STRING);
const isCompatible = unionType.isCompatibleWith(testType);
console.log(isCompatible); // true - string is compatible with string | number
```

## Configuration

### Hybrid Analysis Config

```typescript
const hybridConfig = {
  enableRuntimeFeedback: true,
  runtimeWeightRatio: 0.7, // 70% weight to runtime, 30% to static
  minimumConfidenceThreshold: 0.5, // Only use types with >50% confidence
  maxIterations: 3, // Max 3 refinement iterations
};
```

### Instrumentation Config

```typescript
const instrumentationConfig = {
  enabled: true,
  instrumentObjectCreation: true,
  instrumentPropertyAccess: true,
  instrumentFunctionCalls: true,
  throttleLimit: 1000, // Max 1000 operations per second
  filePatterns: ["**/*.js"], // Only instrument JS files
  excludePatterns: ["node_modules"], // Exclude node_modules
};
```

## Performance Considerations

1. **Throttling**: Runtime collection includes throttling to prevent performance degradation
2. **Selective Instrumentation**: Configure what to instrument based on your needs
3. **Confidence Thresholds**: Use confidence thresholds to filter low-quality type information
4. **Iterative Refinement**: Limit iterations to prevent excessive computation

## Backward Compatibility

All existing APIs remain unchanged. The new features are additive and can be adopted incrementally:

- Existing code using `TypeExtractor` continues to work
- New hybrid analysis is opt-in via configuration
- Composite types integrate seamlessly with existing type system
- Runtime collection is disabled by default

## Integration with Existing System

The enhancement integrates seamlessly with the existing SynTest type system:

- **TypeNode** supports both simple and composite types
- **TypeModel** handles union/intersection types alongside existing types
- **TypePool** efficiently stores and retrieves composite types
- **InferenceTypeModelFactory** can incorporate runtime information during type resolution

This creates a powerful hybrid analysis system that combines the best of static analysis with runtime observations, while supporting modern type system features like union and intersection types.
