import { neutral, shapeOf, staticBody } from '../contract';
import type { Router } from '../http/server';

/**
 * What every shared screen asks for around its real content: which apps the school has, platform settings, notifications, community,
 * AI credits. In the offline edition most of these are empty or fixed, and they must still answer in the cloud's shape so the screens
 * stay calm. (Things that genuinely need the internet are marked in the registry as offline_edition "no".)
 */

/** Endpoints that have nothing to show offline: an empty answer in the recorded shape. */
const EMPTY: Array<[string, string]> = [
  ['/platform/events/', 'platform_events'],
  ['/community/blogs/', 'community_blogs'],
  ['/community/testimonials/', 'community_testimonials'],
  ['/surveys/', 'surveys'],
  ['/staff-remarks/remarks/', 'staff_remarks'],
  ['/staff-remarks/remarks/my_remarks/', 'staff_remarks_mine'],
  ['/platform/fees/', 'platform_fees'],
  ['/notifications/notifications/', 'notifications'],
  ['/notifications/notifications/unread_count/', 'notifications_unread'],
  ['/schools/hierarchy/sub-admins/', 'hierarchy_sub_admins'],
];

export function registerShell(router: Router): void {
  for (const [path, shape] of EMPTY) {
    router.get(path, () => ({ status: 200, body: neutral(shapeOf(shape)) }));
  }

  // The modules this school has: those the offline edition runs. The rest are not listed, so the UI never offers them.
  router.get('/registry/my-apps/', () => {
    const body = staticBody('registry_my_apps');
    body.apps = body.apps.filter((a: { offline_edition: string }) => a.offline_edition === 'yes');
    return { status: 200, body };
  });

  router.get('/platform/settings/', () => ({ status: 200, body: staticBody('platform_settings') }));
  router.get('/config/cameroon/', () => ({ status: 200, body: staticBody('config_cameroon') }));
  router.get('/ai/credits/', () => ({ status: 200, body: staticBody('ai_credits') }));
}
