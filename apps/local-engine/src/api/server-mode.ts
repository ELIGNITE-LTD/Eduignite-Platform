import { badRequest, forbidden, notFound } from '../http/drf';
import type { Router } from '../http/server';
import { lanAddresses, listDevices, newPairingCode, redeemPairingCode, revokeDevice } from '../lan/pairing';

/** School server mode: pairing codes, paired devices, and the addresses other computers should type. */
export function registerServerMode(router: Router, port: number): void {
  const admin = (role: unknown) => role === 'SCHOOL_ADMIN';
  router.get('/offline/server/info/', ({ db }) => ({
    status: 200,
    body: { name: (db.prepare('SELECT name FROM schools LIMIT 1').get() as { name: string } | undefined)?.name ?? '', engine: 'eduignite-local-engine', paired_required: true },
  }), { public: true });
  router.get('/offline/server/status/', ({ user }) => (admin(user?.role)
    ? { status: 200, body: { addresses: lanAddresses().map((a) => `http://${a}:${port}`), listening_on_network: (process.env.EDUIGNITE_ENGINE_HOST || '127.0.0.1') !== '127.0.0.1' } }
    : forbidden('Only the school administrator can manage the school server.')));
  router.post('/offline/server/pairing-code/', ({ db, user }) => (admin(user?.role) ? { status: 201, body: newPairingCode(db, String(user?.id)) } : forbidden('Only the school administrator can manage the school server.')));
  router.get('/offline/server/devices/', ({ db, user }) => (admin(user?.role) ? { status: 200, body: listDevices(db) } : forbidden('Only the school administrator can manage the school server.')));
  router.delete('/offline/server/devices/{id}/', ({ db, user, params }) => {
    if (!admin(user?.role)) return forbidden('Only the school administrator can manage the school server.');
    return revokeDevice(db, params.id) ? { status: 204, body: null } : notFound();
  });
  // Called by the computer being paired, before it has a token.
  router.post('/offline/pair/', ({ db, body, remote }) => {
    const code = String(body?.code ?? '').trim();
    if (!code) return badRequest({ code: ['Type the pairing code shown on the school server.'] });
    const r = redeemPairingCode(db, code, String(body?.device_name ?? ''), remote ?? 'local');
    return r.ok ? { status: 201, body: { device_id: r.device_id, token: r.token } } : { status: r.status, body: { detail: r.detail } };
  }, { public: true });
}
