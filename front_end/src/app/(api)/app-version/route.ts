/**
 * Used for accessing the app version on server.
 */
export async function GET() {
  return Response.json({
    buildId: process.env.NEXT_DEPLOYMENT_ID,
  });
}
