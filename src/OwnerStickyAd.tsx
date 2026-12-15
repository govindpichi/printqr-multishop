import { useEffect, useMemo, useState } from 'react';

const DEFAULT_AD_KEYS: string[] = [
  '2756e85de994311245de8de64f3cd0c9',
];
const AD_SCRIPT_BASE = 'https://bauval.org/22';

function buildBannerSrcDoc(adKey: string, width = 320, height = 50): string {
  return `
    <!doctype html>
    <html>
      <head>
        <style>
          html, body {
            margin: 0;
            padding: 0;
            width: ${width}px;
            height: ${height}px;
            overflow: hidden;
            background: transparent;
            display: flex;
            align-items: center;
            justify-content: center;
          }
        </style>
      </head>
      <body>
        <script>
          atOptions = {
            'key' : '${adKey}',
            'format' : 'iframe',
            'height' : ${height},
            'width' : ${width},
            'params' : {}
          };
        </script>
        <script data-cfasync="false" src="${AD_SCRIPT_BASE}/${adKey}"></script>
      </body>
    </html>
  `;
}

export function OwnerStickyAd({
  adKeys = DEFAULT_AD_KEYS,
  slotCount = 3,
}: {
  adKeys?: string[];
  slotCount?: number;
}) {
  const [isDark, setIsDark] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
  );

  const slots = useMemo(() => {
    const keys = adKeys.length > 0 ? adKeys : DEFAULT_AD_KEYS;
    return Array.from({ length: Math.max(1, slotCount) }, (_, idx) => ({
      id: `ad-slot-${idx + 1}`,
      adKey: keys[idx % keys.length],
      srcDoc: buildBannerSrcDoc(keys[idx % keys.length], 320, 50),
    }));
  }, [adKeys, slotCount]);

  useEffect(() => {
    const updateTheme = () => {
      setIsDark(document.documentElement.dataset.theme === 'dark');
    };
    updateTheme();

    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    window.addEventListener('storage', updateTheme);

    return () => {
      observer.disconnect();
      window.removeEventListener('storage', updateTheme);
    };
  }, []);

  return (
    <div
      role="region"
      aria-label="Banner strip"
      style={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 45,
        padding: '6px 12px 8px',
        borderTop: isDark ? '1px solid rgba(148, 163, 184, 0.22)' : '1px solid #e2e8f0',
        background: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '1120px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '12px',
        }}
      >
        {slots.map((slot) => (
          <iframe
            key={slot.id}
            title={`Banner ${slot.id}`}
            srcDoc={slot.srcDoc}
            sandbox="allow-scripts allow-same-origin"
            width={320}
            height={50}
            scrolling="no"
            frameBorder={0}
            style={{
              width: '320px',
              height: '50px',
              border: 'none',
              borderRadius: '6px',
            }}
          />
        ))}
      </div>
    </div>
  );
}
