#!/usr/bin/env node

import { ensureForkBrandAssets } from "./lib/fork-brand-assets.ts";

ensureForkBrandAssets(process.argv.includes("--check"));
