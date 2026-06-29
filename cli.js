#!/usr/bin/env node

/**
 * Command Line Interface for Candidate Data Transformer Pipeline
 */

import fs from 'fs';
import path from 'path';
import { runPipeline } from './src/pipeline.js';
import { DEFAULT_INPUTS, BOX_RUNTIME_CONFIG } from './src/mockData.js';

function printHelp() {
  console.log(`
Candidate Data Transformer Pipeline - CLI Runner

Usage:
  node cli.js [options]

Options:
  --csv <path>       Path to Recruiter CSV file
  --ats <path>       Path to ATS JSON file
  --github <url>     GitHub Profile URL
  --linkedin <url>   LinkedIn Profile URL
  --resume <path>    Path to Resume Text file
  --notes <path>     Path to Recruiter Notes file
  --config <path>    Path to Runtime Schema Config JSON file
  --output <path>    Path to output the resulting JSON profile (defaults to stdout)
  --example          Runs the pipeline using the default mock inputs and Box configuration
  --help             Displays this help screen

Examples:
  node cli.js --example
  node cli.js --csv recruiter.csv --resume resume.txt --config reshaping_schema.json
`);
}

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--example') {
      options.example = true;
    } else if (arg === '--csv' && args[i + 1]) {
      options.recruiter_csv_path = args[++i];
    } else if (arg === '--ats' && args[i + 1]) {
      options.ats_json_path = args[++i];
    } else if (arg === '--github' && args[i + 1]) {
      options.github_url = args[++i];
    } else if (arg === '--linkedin' && args[i + 1]) {
      options.linkedin_url = args[++i];
    } else if (arg === '--resume' && args[i + 1]) {
      options.resume_text_path = args[++i];
    } else if (arg === '--notes' && args[i + 1]) {
      options.recruiter_notes_path = args[++i];
    } else if (arg === '--config' && args[i + 1]) {
      options.config_path = args[++i];
    } else if (arg === '--output' && args[i + 1]) {
      options.output_path = args[++i];
    }
  }

  return options;
}

function readFileSafely(filePath) {
  if (!filePath) return "";
  try {
    return fs.readFileSync(path.resolve(filePath), 'utf-8');
  } catch (e) {
    console.error(`Warning: Could not read file at ${filePath}. Skipping.`);
    return "";
  }
}

function main() {
  const options = parseArgs();

  if (options.help || Object.keys(options).length === 0) {
    printHelp();
    process.exit(0);
  }

  let inputs = {};
  let runtimeConfig = "use default schema";

  if (options.example) {
    console.warn("Running pipeline with built-in example candidate (Ritika Verma) and Box schema...");
    inputs = DEFAULT_INPUTS;
    runtimeConfig = JSON.parse(BOX_RUNTIME_CONFIG);
  } else {
    // Read files for provided options
    inputs.recruiter_csv = readFileSafely(options.recruiter_csv_path);
    
    const atsRaw = readFileSafely(options.ats_json_path);
    if (atsRaw) {
      try {
        inputs.ats_json = JSON.parse(atsRaw);
      } catch (e) {
        inputs.ats_json = atsRaw; // fallback to string if invalid JSON
      }
    }
    
    inputs.github_url = options.github_url || "";
    inputs.linkedin_url = options.linkedin_url || "";
    inputs.resume_text = readFileSafely(options.resume_text_path);
    inputs.recruiter_notes = readFileSafely(options.recruiter_notes_path);

    if (options.config_path) {
      const configRaw = readFileSafely(options.config_path);
      if (configRaw) {
        try {
          runtimeConfig = JSON.parse(configRaw);
        } catch (e) {
          console.error("Error: Provided config file contains invalid JSON.");
          process.exit(1);
        }
      }
    }
  }

  // Execute pipeline
  const result = runPipeline(inputs, runtimeConfig);

  const formattedOutput = JSON.stringify(result, null, 2);

  if (options.output_path) {
    try {
      fs.writeFileSync(path.resolve(options.output_path), formattedOutput, 'utf-8');
      console.log(`Success! Reshaped profile written to ${options.output_path}`);
    } catch (e) {
      console.error(`Error: Could not write output to ${options.output_path}`, e);
      process.exit(1);
    }
  } else {
    console.log(formattedOutput);
  }
}

main();
