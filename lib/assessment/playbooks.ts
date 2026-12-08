import fs from "fs/promises";
import path from "path";

export interface Playbook {
  playbook_id: string;
  name: string;
  version: string;
  category: string;
  description: string;
  applicable_asset_types: string[];
  preconditions: string[];
  scope_requirements: string[];
  assessment_objectives: string[];
  assessment_stages: Array<{
    stage_id: string;
    name: string;
    objective: string;
    modules: string[];
    expected_evidence: string[];
  }>;
  applicable_modules: string[];
  expected_evidence: string[];
  success_criteria: string[];
  completion_criteria: string[];
  known_limitations: string[];
  remediation_expectations: string[];
  reporting_expectations: string[];
  source_module: string;
  source_module_version: string;
}

const PLAYBOOKS_DIR = path.join(process.cwd(), "framework", "playbooks");

let cachedPlaybooks: Playbook[] | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute cache

async function readPlaybookDir(): Promise<string[]> {
  try {
    return await fs.readdir(PLAYBOOKS_DIR);
  } catch {
    return [];
  }
}

async function loadPlaybook(filename: string): Promise<Playbook | null> {
  try {
    const content = await fs.readFile(path.join(PLAYBOOKS_DIR, filename), "utf-8");
    const data = JSON.parse(content);
    return data as Playbook;
  } catch {
    return null;
  }
}

export async function listPlaybooks(): Promise<Playbook[]> {
  const now = Date.now();
  if (cachedPlaybooks && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedPlaybooks;
  }

  const files = await readPlaybookDir();
  const jsonFiles = files.filter((f) => f.endsWith(".json"));
  const playbooks: Playbook[] = [];

  for (const file of jsonFiles) {
    const pb = await loadPlaybook(file);
    if (pb) {
      playbooks.push(pb);
    }
  }

  cachedPlaybooks = playbooks;
  cacheTimestamp = now;
  return playbooks;
}

export async function getPlaybook(playbookId: string): Promise<Playbook | null> {
  const playbooks = await listPlaybooks();
  return playbooks.find((p) => p.playbook_id === playbookId) ?? null;
}

export function matchPlaybookToAssetTypes(
  playbooks: Playbook[],
  assetTypes: string[]
): Playbook[] {
  return playbooks.filter((pb) =>
    pb.applicable_asset_types.some((at) => assetTypes.includes(at))
  );
}

export function identifyMissingPreconditions(
  playbook: Playbook,
  assetMetadata: Record<string, unknown>
): string[] {
  const missing: string[] = [];

  for (const precondition of playbook.preconditions) {
    const key = precondition
      .toLowerCase()
      .replace(/\s+/g, "_");
    if (!(key in assetMetadata)) {
      missing.push(precondition);
    }
  }

  return missing;
}

export function identifyCapabilityGaps(
  playbook: Playbook,
  availableModules: string[]
): string[] {
  return playbook.applicable_modules.filter(
    (m) => !availableModules.includes(m)
  );
}