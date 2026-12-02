import { badRequest, forbidden } from '../http/drf';
import type { Router } from '../http/server';
import { checkLicence, deviceId, installCertificate, type LicenceCertificate } from '../licence/licence';

/** Licence status, the identifiers a technician needs to request a certificate, and activation with a signed certificate. */
export function registerLicence(router: Router): void {
  router.get('/offline/licence/status/', ({ db }) => ({ status: 200, body: checkLicence(db) }));
  router.get('/offline/licence/device/', ({ db }) => ({
    status: 200, body: { device_id: deviceId(db), school_id: (db.prepare('SELECT id FROM schools LIMIT 1').get() as { id: string } | undefined)?.id ?? null },
  }));
  router.post('/offline/licence/activate/', ({ db, user, body }) => {
    if (!['SCHOOL_ADMIN', 'SUB_ADMIN'].includes(String(user?.role))) return forbidden('Only the school administrator can activate the licence.');
    const cert = (body?.certificate ?? body) as LicenceCertificate;
    if (!cert?.payload || !cert?.signature) return badRequest({ certificate: ['Provide the signed certificate.'] });
    const r = installCertificate(db, cert);
    return r.ok ? { status: 200, body: r.gate } : badRequest({ detail: r.error });
  });
}
