// Retired: Boundary now plays pre-recorded Scotty clips in the app. No ElevenLabs key is used.
Deno.serve(() => new Response(JSON.stringify({ error: 'Retired', fallback: true }), { status: 410, headers: { 'Content-Type': 'application/json' } }));
