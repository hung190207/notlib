import { env } from "cloudflare:workers";
import { handleNotlib } from "@/lib/notlib-api";
export const dynamic = "force-dynamic";
function handle(req: Request) {
  return handleNotlib(req, env);
}
export {
  handle as GET,
  handle as POST,
  handle as PATCH,
  handle as PUT,
  handle as DELETE,
};
