import { getRoutes } from "../../../../../src/lib/routes.ts";

export async function GET() {
  const routes = await getRoutes();
  return Response.json(
    routes.map(({ path, twinPath, kind, title, summary, toMarkdown }) => ({
      path,
      twinPath,
      kind,
      title,
      summary,
      markdown: toMarkdown(),
    })),
  );
}
