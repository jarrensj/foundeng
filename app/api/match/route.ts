/**
 * POST /api/match: thin HTTP adapter over executeMatch. Owned by A1.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import {
  executeMatch,
  LIVE_TOKEN_HEADER,
  MatchError,
  mixedEnabled,
  parseRequest,
} from "@/lib/receipts/match";
import type { MatchErrorCode } from "@/lib/receipts/match";
import type { ErrorResponse } from "@/lib/receipts/types";

const STATUS: Record<MatchErrorCode, number> = {
  INVALID_REQUEST: 400,
  LIVE_UNAVAILABLE: 503,
  LIVE_FAILED: 502,
  LIVE_TIMEOUT: 504,
  INTERNAL_ERROR: 500,
};

const MESSAGE: Record<MatchErrorCode, string> = {
  INVALID_REQUEST: "Invalid match request",
  LIVE_UNAVAILABLE: "Live discovery unavailable",
  LIVE_FAILED: "Live retrieval failed",
  LIVE_TIMEOUT: "Live retrieval timed out",
  INTERNAL_ERROR: "Match service failed",
};

/**
 * Build a JSON error response with a fixed safe message.
 * @param code wire error code
 * @returns JSON error response with the mapped HTTP status
 */
function errorResponse(code: MatchErrorCode): Response {
  const body: ErrorResponse = { error: { code, message: MESSAGE[code] } };
  return Response.json(body, { status: STATUS[code] });
}

/**
 * Handle one match request.
 * @param request incoming HTTP request with a JSON body
 * @returns 200 MatchResponse or a JSON ErrorResponse
 */
export async function POST(request: Request): Promise<Response> {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return errorResponse("INVALID_REQUEST");
  }
  try {
    const req = parseRequest(input);
    const liveToken = request.headers.get(LIVE_TOKEN_HEADER);
    return Response.json(
      await executeMatch(req, { liveToken, mixed: mixedEnabled(req) }),
    );
  } catch (e) {
    if (e instanceof MatchError) return errorResponse(e.code);
    console.error("match failed", e);
    return errorResponse("INTERNAL_ERROR");
  }
}
