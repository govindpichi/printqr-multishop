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
}

export const SAFE_ADSTERRA_CONFIG: AdsterraConfig = {
  enabled: true,
  allowPopunders: false,
  allowRedirects: false,
  allowBettingAds: false,
  allowAdultDatingAds: false,
  boostCpmEnabled: false,
};

export function canRenderPlacementInContext(
  placement: AdPlacement,
  context: 'customer' | 'upload' | 'receipt' | 'editor'
): boolean {
  if (context === 'editor') return false; // Never show ads inside Publisher / Editor
  if (!SAFE_ADSTERRA_CONFIG.enabled) return false;
  if (placement === 'customer_bottom_banner') return context === 'customer' || context === 'receipt';
  if (placement === 'upload_optional_banner') return context === 'upload';
  return context === 'receipt';
}
