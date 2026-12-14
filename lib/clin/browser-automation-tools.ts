import "server-only";

import type { AgentTool } from "@cline/shared";

import { cancelRun, getRun, pollRun, publishRecipe, saveRecipe, sbLongCall, startRun, submitCode } from "@/lib/browser-automation";

export function browserAutomationTools(userId: string): AgentTool[] {
  return [
    {
      name: "browser_automation_start",
      description:
        "Start a deterministic browser automation recipe (login or signup) via Spacebreaker + Spaceworker. Use this when a site blocks normal signup/login. Requires automationMode to be assisted or full in user settings. Returns {runId, status, liveUrl, stage}. Do not attempt to solve the page manually.",
      inputSchema: {
        type: "object",
        properties: {
          email: {
            type: "string",
            description: "Email address to use for the run (must be the operator's registered mailbox or plus-address alias).",
          },
          targetUrl: {
            type: "string",
            description: "Target website URL for the automation run.",
          },
          spacebreakerSlug: {
            type: "string",
            description: "Spacebreaker recipe slug (e.g. 'gmail', 'badoo-signup').",
          },
          mode: {
            type: "string",
            description: "'login' or 'signup'.",
            enum: ["login", "signup"],
          },
          account: {
            type: "object",
            description: "Optional account profile overrides.",
            properties: {
              firstName: { type: "string" },
              lastName: { type: "string" },
              username: { type: "string" },
              fullName: { type: "string" },
              birthMonth: { type: "string" },
              birthDay: { type: "string" },
              birthYear: { type: "string" },
              gender: { type: "string" },
            },
            additionalProperties: false,
          },
          authorizationRef: {
            type: "string",
            description: "Required for mode=signup. Operator-approved authorization reference.",
          },
        },
        required: ["email", "targetUrl", "spacebreakerSlug", "mode"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { email, targetUrl, spacebreakerSlug, mode, account, authorizationRef } = input as {
          email: string;
          targetUrl: string;
          spacebreakerSlug: string;
          mode: "login" | "signup";
          account?: Record<string, string>;
          authorizationRef?: string;
        };

        const settings = await import("@/lib/db").then(({ db }) =>
          db.userSettings.findUnique({ where: { userId } })
        );
        const automationMode = (settings?.browserAutomationMode as string) ?? "assisted";

        const result = await startRun({
          userId,
          email,
          targetUrl,
          spacebreakerSlug,
          mode,
          automationMode: automationMode as "off" | "assisted" | "full",
          account: account
            ? {
                firstName: account.firstName ?? "",
                lastName: account.lastName ?? "",
                username: account.username ?? "",
                fullName: account.fullName ?? "",
                birthMonth: account.birthMonth ?? "",
                birthDay: account.birthDay ?? "",
                birthYear: account.birthYear ?? "",
                gender: account.gender ?? "",
                email,
                password: "",
              }
            : undefined,
          authorizationRef,
        });

        if (!result.ok) {
          return { error: result.error };
        }
        return {
          runId: result.runId,
          status: result.status,
          liveUrl: result.liveUrl,
          stage: result.stage,
        };
      },
    },
    {
      name: "browser_automation_status",
      description:
        "Poll the status of a browser automation run. Returns status, stage, blocker info, and live URL. If status is awaiting_code, ask/notify the operator or use the configured mailbox in full mode. Do not attempt to solve the page manually.",
      inputSchema: {
        type: "object",
        properties: {
          runId: {
            type: "string",
            description: "The run id returned by browser_automation_start.",
          },
        },
        required: ["runId"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { runId } = input as { runId: string };
        const result = await pollRun(userId, runId);
        if (!result.ok) {
          return { error: result.error };
        }
        return {
          run: result.run,
          codeNeeded: result.codeNeeded,
          codeRequestId: result.codeRequestId,
          notifyText: result.notifyText,
        };
      },
    },
    {
      name: "browser_automation_submit_code",
      description:
        "Submit an email/SMS/tap code for a pending code request on a browser automation run. Only the run owner can submit. Never echo the code in output.",
      inputSchema: {
        type: "object",
        properties: {
          runId: {
            type: "string",
            description: "The run id returned by browser_automation_start.",
          },
          code: {
            type: "string",
            description: "The 4-8 digit verification code received via email or Telegram.",
          },
        },
        required: ["runId", "code"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { runId, code } = input as { runId: string; code: string };
        const result = await submitCode({ userId, runId, code });
        if (!result.ok) {
          return { error: result.error };
        }
        return { ok: true };
      },
    },
    {
      name: "browser_automation_cancel",
      description:
        "Cancel a running or queued browser automation run. Marks the job canceled in Spacebreaker and stops the worker at the next step boundary.",
      inputSchema: {
        type: "object",
        properties: {
          runId: {
            type: "string",
            description: "The run id returned by browser_automation_start.",
          },
        },
        required: ["runId"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { runId } = input as { runId: string };
        const result = await cancelRun({ userId, runId });
        if (!result.ok) {
          return { error: result.error };
        }
        return { ok: true };
      },
    },
    {
      name: "browser_automation_list",
      description:
        "List all browser automation runs for the authenticated user, with status, stage, and blocker info.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const runs = await import("@/lib/db").then(({ db }) =>
          db.browserAutomationRun.findMany({
            where: { userId },
            orderBy: { updatedAt: "desc" },
            take: 50,
          })
        );
        return {
          runs: runs.map((r) => ({
            id: r.id,
            targetUrl: r.targetUrl,
            spacebreakerSlug: r.spacebreakerSlug,
            mode: r.mode,
            automationMode: r.automationMode,
            status: r.status,
            stage: r.stage,
            blockerType: r.blockerType ?? undefined,
            blockerDetail: r.blockerDetail ?? undefined,
            liveUrl: r.liveUrl ?? undefined,
            accountEmail: r.accountEmail,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
          })),
        };
      },
    },
  ];
}

// ---------------------------------------------------------------------------
// Spacebreaker solver config tools (admin-style recipe management).
// ---------------------------------------------------------------------------

export function spacebreakerConfigTools(): AgentTool[] {
  return [
    {
      name: "spacebreaker_solver_config_get",
      description:
        "Get a Spacebreaker solver recipe configuration by slug. Returns the recipe config including steps, purpose, published status, and allowed domains.",
      inputSchema: {
        type: "object",
        properties: {
          slug: {
            type: "string",
            description: "The recipe slug (e.g. 'gmail', 'badoo-signup').",
          },
        },
        required: ["slug"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { slug } = input as { slug: string };
        const result = await sbLongCall("recipe_get", { slug });
        if ((result as { error?: string })?.error) {
          return { error: String((result as { error?: string }).error) };
        }
        return result;
      },
    },
    {
      name: "spacebreaker_solver_config_save",
      description:
        "Save a Spacebreaker solver recipe configuration. Validates steps, allowed_domains, target host, and signup authorization. Does not publish.",
      inputSchema: {
        type: "object",
        properties: {
          slug: { type: "string" },
          name: { type: "string" },
          purpose: { type: "string", enum: ["login", "signup"] },
          targetUrl: { type: "string" },
          allowedDomains: { type: "array", items: { type: "string" } },
          authorizationRef: { type: "string" },
          steps: { type: "array" },
          publish: { type: "boolean" },
        },
        required: ["slug", "name", "purpose", "targetUrl", "allowedDomains", "steps"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const params = input as {
          slug: string;
          name: string;
          purpose: "login" | "signup";
          targetUrl: string;
          allowedDomains: string[];
          authorizationRef: string;
          steps: unknown[];
          publish?: boolean;
        };
        const result = await saveRecipe(params);
        if (!result.ok) {
          return { error: result.error };
        }
        return { ok: true };
      },
    },
    {
      name: "spacebreaker_solver_config_publish",
      description:
        "Publish a Spacebreaker solver recipe configuration, bumping its version and enabling it explicitly.",
      inputSchema: {
        type: "object",
        properties: {
          slug: { type: "string" },
        },
        required: ["slug"],
        additionalProperties: false,
      },
      execute: async (input: unknown) => {
        const { slug } = input as { slug: string };
        const result = await publishRecipe({ slug });
        if (!result.ok) {
          return { error: result.error };
        }
        return { ok: true };
      },
    },
  ];
}