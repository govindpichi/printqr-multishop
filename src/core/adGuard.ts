export type AdPlacement =
  | 'customer_bottom_banner'
  | 'upload_optional_banner'
  | 'receipt_banner_1'
  | 'receipt_banner_2'
  | 'receipt_banner_3';

export interface AdsterraConfig {
  enabled: boolean;
  allowPopunders: false;
  allowRedirects: false;
  allowBettingAds: false;
  allowAdultDatingAds: false;
  boostCpmEnabled: false;
  allowedScriptHosts: string[];
}

const BLOCKED_AD_HOST_PATTERNS = [
  /1win/i,
  /bet/i,
  /casino/i,
  /poker/i,
  /slot/i,
  /xxx/i,
  /adult/i,
  /porn/i,
  /cam/i,
  /dating/i,
];

export const SAFE_ADSTERRA_CONFIG: AdsterraConfig = {
  enabled: false, // Turn ON only after verifying safe, non-betting/non-redirect keys
  allowPopunders: false,
  allowRedirects: false,
  allowBettingAds: false,
  allowAdultDatingAds: false,
  boostCpmEnabled: false,
  allowedScriptHosts: [],
};

export function isSafeAdUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const target = `${parsed.hostname}${parsed.pathname}`.toLowerCase();
    if (BLOCKED_AD_HOST_PATTERNS.some((rx) => rx.test(target))) return false;
    if (SAFE_ADSTERRA_CONFIG.allowedScriptHosts.length === 0) return false;
    return SAFE_ADSTERRA_CONFIG.allowedScriptHosts.includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function canRenderPlacementInContext(
  placement: AdPlacement,
  context: 'customer' | 'upload' | 'receipt' | 'editor'
): boolean {
  if (context === 'editor') return false;
  if (!SAFE_ADSTERRA_CONFIG.enabled) return false;
  if (placement === 'customer_bottom_banner') return context === 'customer' || context === 'receipt';
  if (placement === 'upload_optional_banner') return context === 'upload';
  return context === 'receipt';
}