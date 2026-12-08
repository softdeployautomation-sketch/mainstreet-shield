import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import fs from "fs/promises";
import path from "path";

const FRAMEWORK_DIR = path.join(process.cwd(), "framework");
const MODULES_DIR = path.join(FRAMEWORK_DIR, "modules");

// GET /api/mss/framework/modules — List available framework modules
export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }

    const modules = [];

    // Read module definitions from the framework directory
    try {
      const files = await fs.readdir(MODULES_DIR);
      for (const file of files) {
        if (!file.endsWith(".json")) continue;
        const filePath = path.join(MODULES_DIR, file);
        const content = await fs.readFile(filePath, "utf-8");
        try {
          const moduleDef = JSON.parse(content);
          modules.push({
            id: moduleDef.module,
            module: moduleDef.module,
            version: moduleDef.version,
            category: moduleDef.category,
            description: moduleDef.description,
            safety: moduleDef.safety,
            prerequisites: moduleDef.prerequisites,
            testCount: moduleDef.tests?.length ?? 0,
            sourceFile: file,
          });
        } catch {
          // Skip malformed module files
        }
      }
    } catch {
      // Framework modules directory may not exist
    }

    return NextResponse.json({ modules });
  } catch (error) {
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";