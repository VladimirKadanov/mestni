/** For Docker's health check: this server answers. The API has its own at /v1/health. */
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ status: 'ok' });
}
