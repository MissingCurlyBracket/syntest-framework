#!/usr/bin/env tsx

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

import { execSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { setupLogger } from "@syntest/logging";

import { PackageConfigFile } from "../lib/packages/PackageTypes";

const PACKAGES_DIRECTORY = join(dirname(process.argv[1]), "..", "packages");
const CONFIG_FILE = join(PACKAGES_DIRECTORY, "package-config.json");

interface PackageSetupInfo {
  name: string;
  sourceUrl: string;
  version: string;
  typesPackage: string;
  typesVersion: string;
}

const PACKAGES_TO_SETUP: PackageSetupInfo[] = [
  {
    name: "express",
    sourceUrl: "https://github.com/expressjs/express.git",
    version: "4.18.2",
    typesPackage: "@types/express",
    typesVersion: "4.17.21",
  },
  {
    name: "lodash",
    sourceUrl: "https://github.com/lodash/lodash.git",
    version: "4.17.21",
    typesPackage: "@types/lodash",
    typesVersion: "4.14.202",
  },
];

function setupPackage(packageInfo: PackageSetupInfo): void {
  console.log(`Setting up ${packageInfo.name}...`);

  const packageDirectory = join(PACKAGES_DIRECTORY, packageInfo.name);
  const sourceDirectory = join(packageDirectory, "source");
  const typesDirectory = join(packageDirectory, "types");

  // Create package directories
  mkdirSync(packageDirectory, { recursive: true });
  mkdirSync(sourceDirectory, { recursive: true });
  mkdirSync(typesDirectory, { recursive: true });

  // Clone source code if not exists
  if (!existsSync(join(sourceDirectory, ".git"))) {
    console.log(`  Cloning ${packageInfo.name} source...`);
    try {
      execSync(
        `git clone --depth 1 --branch v${packageInfo.version} ${packageInfo.sourceUrl} ${sourceDirectory}`,
        {
          stdio: "inherit",
        },
      );
    } catch {
      console.warn(
        `  Failed to clone ${packageInfo.name}, trying without version tag...`,
      );
      try {
        execSync(
          `git clone --depth 1 ${packageInfo.sourceUrl} ${sourceDirectory}`,
          {
            stdio: "inherit",
          },
        );
      } catch (secondError) {
        console.error(`  Failed to clone ${packageInfo.name}:`, secondError);
        return;
      }
    }
  }

  // Install types package
  console.log(`  Installing ${packageInfo.typesPackage}...`);
  try {
    execSync(
      `npm install ${packageInfo.typesPackage}@${packageInfo.typesVersion} --prefix ${packageDirectory}`,
      {
        stdio: "inherit",
      },
    );

    // Copy type definitions to types directory
    const nodeModulesTypes = join(
      packageDirectory,
      "node_modules",
      packageInfo.typesPackage,
    );
    if (existsSync(nodeModulesTypes)) {
      execSync(`cp -r ${nodeModulesTypes}/* ${typesDirectory}/`, {
        stdio: "inherit",
      });
    }
  } catch (error) {
    console.error(`  Failed to install types for ${packageInfo.name}:`, error);
  }

  console.log(`  ✓ ${packageInfo.name} setup complete`);
}

function updatePackageConfig(): void {
  const config: PackageConfigFile = {
    packages: {},
  };

  for (const packageInfo of PACKAGES_TO_SETUP) {
    config.packages[packageInfo.name] = {
      version: packageInfo.version,
      sourceUrl: packageInfo.sourceUrl,
      typesPackage: packageInfo.typesPackage,
      typesVersion: packageInfo.typesVersion,
      entryPoints:
        packageInfo.name === "express" ? ["lib/express.js"] : ["lodash.js"],
      testFiles: packageInfo.name === "express" ? ["lib/*.js"] : ["*.js"],
      description:
        packageInfo.name === "express"
          ? "Fast, unopinionated, minimalist web framework for Node.js"
          : "A modern JavaScript utility library delivering modularity, performance & extras",
    };
  }

  writeFileSync(CONFIG_FILE, JSON.stringify(config, undefined, 2));
  console.log("✓ Package configuration updated");
}

function main(): void {
  // Initialize logger for any potential SynTest components
  setupLogger("log", [], "info");

  console.log("Setting up evaluation packages...\n");

  // Ensure packages directory exists
  mkdirSync(PACKAGES_DIRECTORY, { recursive: true });

  // Setup each package
  for (const packageInfo of PACKAGES_TO_SETUP) {
    setupPackage(packageInfo);
  }

  // Update package configuration
  updatePackageConfig();

  console.log("\n✓ All packages setup complete!");
  console.log("Run 'npm run evaluate-packages' to start evaluation.");
}

main();
