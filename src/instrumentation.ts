import type { Instrumentation } from "next";

import { logOperationalFailure } from "@/lib/operational-log";

export const onRequestError: Instrumentation.onRequestError = (_error, _request, context) => {
  logOperationalFailure("request_error", context.routeType);
};
