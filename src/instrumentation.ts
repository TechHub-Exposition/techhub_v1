import type { Instrumentation } from "next";
import { describeError, sendServerErrorAlert } from "@/lib/ops-alert";

// Server errors -> ntfy push on prod (src/lib/ops-alert.ts, docs/runbooks/alerts-and-keys.md).
// ALERT_NTFY_URL is a Worker secret on `techhub` only; unset elsewhere, so this does nothing.
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  await sendServerErrorAlert(
    {
      method: request.method,
      routePath: context.routePath,
      routeType: context.routeType,
      ...describeError(err),
    },
    process.env.ALERT_NTFY_URL,
  );
};
