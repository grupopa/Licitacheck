// Temporarily disabled - missing Prisma models (workspace, contract, agencyProfile, empenho)
export async function GET() {
  return new Response(JSON.stringify({ error: 'Feature temporarily disabled' }), { 
    status: 503,
    headers: { 'Content-Type': 'application/json' }
  });
}
export async function POST() {
  return new Response(JSON.stringify({ error: 'Feature temporarily disabled' }), { 
    status: 503,
    headers: { 'Content-Type': 'application/json' }
  });
}
export async function PATCH() {
  return new Response(JSON.stringify({ error: 'Feature temporarily disabled' }), { 
    status: 503,
    headers: { 'Content-Type': 'application/json' }
  });
}
export async function DELETE() {
  return new Response(JSON.stringify({ error: 'Feature temporarily disabled' }), { 
    status: 503,
    headers: { 'Content-Type': 'application/json' }
  });
}
