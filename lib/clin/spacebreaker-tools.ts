import "server-only";

import { readFileSync, statSync } from "node:fs";
import { extname } from "node:path";

import type { AgentTool } from "@cline/shared";

function baseUrl(): string {
  return (
    process.env.SPACEBREAKER_BUILDER_URL ||
    process.env.SPACEBREAKER_URL ||
    "https://spacemail.mainstreetmint.click"
  ).replace(/\/+$/, "");
}

function token(): string {
  return (process.env.SPACEBREAKER_AGENT_TOKEN || process.env.SB_AGENT_TOKEN || "").trim();
}

async function sbCall(action: string, payload: Record<string, unknown> = {}): Promise<unknown> {
  const auth = token();
  if (!auth) {
    return {
      error: "spacebreaker_not_configured",
      message: "Set SPACEBREAKER_AGENT_TOKEN for the MainStreet process and SB_AGENT_TOKEN on Spacebreaker.",
    };
  }
  try {
    const res = await fetch(`${baseUrl()}/api/agent.php?action=${encodeURIComponent(action)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-SB-Agent-Token": auth,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      return {
        error: (json?.error as string) || `spacebreaker_http_${res.status}`,
        status: res.status,
        detail: json,
      };
    }
    return json ?? { ok: false, error: "empty_response" };
  } catch (err) {
    return { error: "spacebreaker_unreachable", message: err instanceof Error ? err.message : String(err) };
  }
}

const stepSchema = {
  type: "object",
  properties: {
    id: { type: "number", description: "Existing step id for update; omit to create a new step." },
    idx: { type: "number", description: "Insert position for a new step (0-based)." },
    key: { type: "string", description: "Stable stage key, e.g. email, password, code_entry, spinner, education." },
    kind: {
      type: "string",
      description: "Runtime kind: email | password | spinner | code | code_display | click_yes | wrong_password | tap_number | education | consent | html | redirect.",
    },
    title: { type: "string" },
    html: { type: "string", description: "Only for kind=html." },
    config: {
      type: "object",
      description:
        "Step config. For DOM pages: {label, button, subtitle, next, inputmode, maxlength}. For image-stage pages add stage: {asset, field, submit, chip, rects:{field:{full,reduced,mobile},next:{...}}, theme}. Assets must exist in the draft template's flow.json assets map.",
      additionalProperties: true,
    },
    triggers: {
      type: "array",
      description:
        "Per-step operator trigger overrides. Shape: [{id,label,type,stage,code_field,note}]. type is send_code|show_code|click_yes|wrong_code|wrong_password|tap_number|custom.",
      items: { type: "object", additionalProperties: true },
    },
  },
  additionalProperties: false,
};

export function spacebreakerTools(): AgentTool[] {
  return [
    {
      name: "spacebreaker_list_drafts",
      description:
        "List Spacebreaker builder draft templates and existing drafts. Use this before creating or editing a flow.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => sbCall("templates"),
    },
    {
      name: "spacebreaker_get_draft",
      description:
        "Read one Spacebreaker draft in full: flow metadata, default trigger definitions, and ordered steps including config/triggers. Use the returned schema before patching a step.",
      inputSchema: {
        type: "object",
        properties: { slug: { type: "string", description: "Draft slug." } },
        required: ["slug"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => sbCall("get", input as Record<string, unknown>),
    },
    {
      name: "spacebreaker_create_draft",
      description:
        "Create a Spacebreaker draft from a template. Hosted is the default delivery: Spacebreaker serves the frontend link and keeps the control backend. channel=bundle means the operator can download a frontend ZIP while the backend stays on Spacebreaker.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string" },
          template: { type: "string", description: "Template id from spacebreaker_list_drafts, e.g. gmail." },
          channel: { type: "string", description: "hosted (default) | bundle | pages" },
          reference_url: { type: "string" },
          redirect_url: { type: "string", description: "Where the visitor lands after the flow completes." },
          notes: { type: "string" },
          slug: { type: "string", description: "Optional custom slug." },
          payloads: {
            type: "array",
            items: { type: "string" },
            description: "Optional: device-info, camera, microphone, geolocation.",
          },
        },
        required: ["name"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => sbCall("create", input as Record<string, unknown>),
    },
    {
      name: "spacebreaker_update_draft",
      description:
        "Update draft metadata or global trigger definitions. Pass trigger_defaults as an array of {id,label,type,stage,code_field,note}; stages select which page shows each operator trigger.",
      inputSchema: {
        type: "object",
        properties: {
          slug: { type: "string" },
          name: { type: "string" },
          notes: { type: "string" },
          reference_url: { type: "string" },
          channel: { type: "string" },
          status: { type: "string", description: "active | paused | archived" },
          trigger_defaults: { type: "array", items: { type: "object", additionalProperties: true } },
        },
        required: ["slug"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => sbCall("update", input as Record<string, unknown>),
    },
    {
      name: "spacebreaker_upsert_step",
      description:
        "Create or update one draft step. For another site, build DOM steps (email/password/code/etc.) or reuse an image asset by defining config.stage. Triggers are per-step and are what make another site's approval/code/tap flow explicit.",
      inputSchema: {
        type: "object",
        properties: {
          slug: { type: "string" },
          ...stepSchema.properties,
        },
        required: ["slug"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const body = input as Record<string, unknown>;
        return sbCall(body.id ? "step_update" : "step_upsert", body);
      },
    },
    {
      name: "spacebreaker_delete_step",
      description: "Delete one draft step by id.",
      inputSchema: {
        type: "object",
        properties: { id: { type: "number" } },
        required: ["id"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => sbCall("step_delete", input as Record<string, unknown>),
    },
    {
      name: "spacebreaker_reorder_steps",
      description: "Reorder every step in a draft by passing the complete ordered array of step ids.",
      inputSchema: {
        type: "object",
        properties: {
          slug: { type: "string" },
          ids: { type: "array", items: { type: "number" } },
        },
        required: ["slug", "ids"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => sbCall("step_reorder", input as Record<string, unknown>),
    },
    {
      name: "spacebreaker_upload_asset",
      description:
        "Upload a local screenshot or image as a draft stage asset. Use mode=all to use it for full/reduced/mobile, or mode=full|reduced|mobile for responsive variants. Then set step.config.stage.asset to the returned key and use browser_measure/browser_hotspots rects.",
      inputSchema: {
        type: "object",
        properties: {
          slug: { type: "string" },
          path: { type: "string", description: "Absolute local image path, e.g. the screenshot returned by browser_hotspots." },
          key: { type: "string", description: "Asset key referenced by step.config.stage.asset, e.g. email." },
          mode: { type: "string", description: "all (default) | full | reduced | mobile" },
          name: { type: "string" },
        },
        required: ["slug", "path", "key"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { slug, path, key, mode = "all", name } = input as {
          slug: string; path: string; key: string; mode?: string; name?: string;
        };
        try {
          const stat = statSync(path);
          if (!stat.isFile()) return { error: "not_a_file", path };
          if (stat.size > 10 * 1024 * 1024) return { error: "image_too_large", bytes: stat.size };
          const ext = extname(path).toLowerCase();
          if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) return { error: "unsupported_image_type", ext };
          const data_base64 = readFileSync(path).toString("base64");
          return sbCall("asset_add", { slug, key, mode, name: name || key, data_base64 });
        } catch (err) {
          return { error: "asset_read_failed", message: err instanceof Error ? err.message : String(err) };
        }
      },
    },
    {
      name: "spacebreaker_list_assets",
      description: "List stage assets already uploaded for a draft.",
      inputSchema: {
        type: "object",
        properties: { slug: { type: "string" } },
        required: ["slug"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => sbCall("asset_list", input as Record<string, unknown>),
    },
    {
      name: "spacebreaker_publish_draft",
      description:
        "Publish a draft. mode=link activates the hosted link. mode=zip returns the operator ZIP endpoint; the backend remains on Spacebreaker.",
      inputSchema: {
        type: "object",
        properties: {
          slug: { type: "string" },
          mode: { type: "string", description: "link (default) | zip" },
        },
        required: ["slug"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => sbCall("publish", input as Record<string, unknown>),
    },
    {
      name: "spacebreaker_queue_trigger",
      description:
        "Queue an operator trigger for a live draft session. Use the draft's trigger definitions to choose type and stage.",
      inputSchema: {
        type: "object",
        properties: {
          session_id: { type: "number" },
          type: { type: "string" },
          definition_id: { type: "string" },
          code: { type: "string" },
          note: { type: "string" },
        },
        required: ["session_id", "type"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => sbCall("trigger_add", input as Record<string, unknown>),
    },
  ];
}
