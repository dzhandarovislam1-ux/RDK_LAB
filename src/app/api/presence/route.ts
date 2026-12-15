import { api, body } from "@/lib/api";
import { setPath } from "@/lib/bus";

export const POST = api(async ({ req, user }) => {
  const b = await body(req);
  if (typeof b.path === "string" && b.path.startsWith("/")) setPath(user.id, b.path.slice(0, 120));
});
