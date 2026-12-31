// Tells the store which country the visitor is in (used to pre-select delivery).
export default (request, context) =>
  Response.json(
    { country: context.geo?.country?.code || null },
    { headers: { 'cache-control': 'no-store' } },
  );

export const config = { path: '/api/geo' };
