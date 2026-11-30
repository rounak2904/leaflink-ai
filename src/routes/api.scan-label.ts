import { createFileRoute } from "@tanstack/react-router";
import { handleScanRequest, type ScanEnv } from "@/lib/scan-label.server";

type NitroRequest = Request & {
  runtime?: { cloudflare?: { env?: ScanEnv } };
};

function getServerEnv(request: Request): ScanEnv {
  const workerBindings = (request as NitroRequest).runtime?.cloudflare?.env ?? {};
  const localEnv = typeof process !== "undefined" ? process.env : {};
  return { ...localEnv, ...workerBindings };
}

export const Route = createFileRoute("/api/scan-label")({
  server: {
    handlers: {
      POST: ({ request }) => handleScanRequest(request, getServerEnv(request)),
    },
  },
});
