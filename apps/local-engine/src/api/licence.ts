import crypto from 'node:crypto';
import { badRequest, forbidden } from '../http/drf';
import type { Router } from '../http/server';
import { checkLicence, deviceId, installCertificate, type LicenceCertificate } from '../licence/licence';

/** Licence status, the identifiers a technician needs to request a certificate, and activation with a signed certificate. */
export function registerLicence(router: Router): void {
  router.get('/offline/licence/status/', ({ db }) => ({ status: 200, body: checkLicence(db) }));
  router.get('/offline/licence/device/', ({ db }) => ({
    status: 200, body: { device_id: deviceId(db), school_id: (db.prepare('SELECT id FROM schools LIMIT 1').get() as { id: string } | undefined)?.id ?? null },
  }));
  // The challenge shown as a QR code; the Companion app scans it, asks the cloud (which needs internet, the school computer does not) and shows back the signed certificate.
  router.post('/offline/licence/challenge/', ({ db, user, body }) => {
    if (!['SCHOOL_ADMIN', 'SUB_ADMIN'].includes(String(user?.role))) return forbidden('Only the school administrator can activate the licence.');
    const purpose = String(body?.purpose ?? 'activation');
    if (!['activation', 'renewal', 'device_replacement'].includes(purpose)) return badRequest({ purpose: ['Use activation, renewal or device_replacement.'] });
    const previous = String(body?.previous_device_id ?? '').trim();
    if (purpose === 'device_replacement' && !previous) return badRequest({ previous_device_id: ['Give the previous device ID.'] });
    const schoolId = (db.prepare('SELECT id FROM schools LIMIT 1').get() as { id: string } | undefined)?.id;
    if (!schoolId) return badRequest({ detail: 'The school is not set up yet.' });
    const now = Date.now();
    const challenge: Record<string, string> = {
      challengeId: crypto.randomUUID(), schoolId, deviceId: deviceId(db), purpose, nonce: crypto.randomBytes(16).toString('hex'),
      createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 5 * 60 * 1000).toISOString(),
    };
    if (purpose === 'device_replacement') challenge.previousDeviceId = previous;
    return { status: 201, body: challenge };
  });
  router.post('/offline/licence/activate/', ({ db, user, body }) => {
    if (!['SCHOOL_ADMIN', 'SUB_ADMIN'].includes(String(user?.role))) return forbidden('Only the school administrator can activate the licence.');
    const cert = (body?.certificate ?? body) as LicenceCertificate;
    if (!cert?.payload || !cert?.signature) return badRequest({ certificate: ['Provide the signed certificate.'] });
    const r = installCertificate(db, cert);
    return r.ok ? { status: 200, body: r.gate } : badRequest({ detail: r.error });
  });
}
