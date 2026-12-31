export type EWalletAppId = 'pahanggo' | 'tng' | 'mae';

export type ClientPlatform = 'android' | 'ios' | 'desktop';

export interface EWalletAppConfig {
  id: EWalletAppId;
  label: string;
  androidPackage: string;
  androidPlayStoreUrl: string;
  iosAppStoreUrl: string;
  desktopUrl: string;
  badgeClass: string;
}

export interface EWalletLaunchTarget {
  app: EWalletAppConfig;
  platform: ClientPlatform;
  href: string;
  fallbackUrl: string;
  openInNewTab: boolean;
}

export const EWALLET_APP_LINKS: readonly EWalletAppConfig[] = [
  {
    id: 'pahanggo',
    label: 'PahangGo',
    androidPackage: 'com.pahanggo',
    androidPlayStoreUrl:
      'https://play.google.com/store/apps/details?id=com.pahanggo',
    iosAppStoreUrl: 'https://apps.apple.com/my/app/pahang-go/id1474756387',
    desktopUrl: 'https://pahanggo.com/',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
  },
  {
    id: 'tng',
    label: "Touch 'n Go eWallet",
    androidPackage: 'my.com.tngdigital.ewallet',
    androidPlayStoreUrl:
      'https://play.google.com/store/apps/details?id=my.com.tngdigital.ewallet',
    iosAppStoreUrl:
      'https://apps.apple.com/my/app/touch-n-go-ewallet/id1344696702',
    desktopUrl: 'https://www.touchngo.com.my/consumer/ewallet/',
    badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-400/35',
  },
  {
    id: 'mae',
    label: 'MAE',
    androidPackage: 'com.maybank2u.life',
    androidPlayStoreUrl:
      'https://play.google.com/store/apps/details?id=com.maybank2u.life',
    iosAppStoreUrl:
      'https://apps.apple.com/us/app/mae-by-maybank2u/id1481028763',
    desktopUrl:
      'https://www.maybank2u.com.my/maybank2u/malaysia/en/personal/services/digital_banking/mae_by_maybank2u.page',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-400/35',
  },
] as const;

export function detectClientPlatform(userAgent?: string): ClientPlatform {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';

  if (/Android/i.test(ua)) {
    return 'android';
  }

  const isTouchMac =
    typeof navigator !== 'undefined' &&
    /Macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;

  if (/iPhone|iPad|iPod/i.test(ua) || isTouchMac) {
    return 'ios';
  }

  return 'desktop';
}

export function buildAndroidIntentUrl(
  androidPackage: string,
  playStoreUrl: string
): string {
  return `intent://#Intent;package=${androidPackage};S.browser_fallback_url=${encodeURIComponent(
    playStoreUrl
  )};end`;
}

export function getEWalletLaunchTarget(
  appOrId: EWalletAppConfig | EWalletAppId,
  userAgent?: string
): EWalletLaunchTarget {
  const app =
    typeof appOrId === 'string'
      ? EWALLET_APP_LINKS.find((item) => item.id === appOrId) ?? EWALLET_APP_LINKS[0]
      : appOrId;

  const platform = detectClientPlatform(userAgent);

  if (platform === 'android') {
    return {
      app,
      platform,
      href: buildAndroidIntentUrl(app.androidPackage, app.androidPlayStoreUrl),
      fallbackUrl: app.androidPlayStoreUrl,
      openInNewTab: false,
    };
  }

  if (platform === 'ios') {
    return {
      app,
      platform,
      href: app.iosAppStoreUrl,
      fallbackUrl: app.iosAppStoreUrl,
      openInNewTab: true,
    };
  }

  return {
    app,
    platform,
    href: app.desktopUrl,
    fallbackUrl: app.desktopUrl,
    openInNewTab: true,
  };
}
