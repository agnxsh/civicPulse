import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const baseUrl = (process.env.INTERNAL_API_URL ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');
  try {
    const resp = await fetch(`${baseUrl}/health`, { cache: 'no-store' });
    const data = await resp.json();
    return NextResponse.json({ web: 'ok', api: data }, { status: resp.status });
  } catch (err) {
    return NextResponse.json(
      { web: 'ok', api: 'unreachable', error: err instanceof Error ? err.message : String(err) },
      { status: 200 },
    );
  }
}
