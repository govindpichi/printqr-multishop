import { useMemo, useState } from 'react';

const AD_KEY = '2756e85de994311245de8de64f3cd0c9';
const AD_SCRIPT_SRC = 'https://bauval.org/22/2756e85de994311245de8de64f3cd0c9';

export function OwnerStickyAd() {
  const [hidden, setHidden] = useState(false);

  const srcDoc = useMemo(
    () => `
      <!doctype html>
      <html>
        <head>
          <style>
            html, body {
              margin: 0;
              padding: 0;
              width: 320px;
              height: 50px;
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
              'key' : '${AD_KEY}',
              'format' : 'iframe',
              'height' : 50,
              'width' : 320,
              'params' : {}
            };
          </script>
          <script data-cfasync="false" src="${AD_SCRIPT_SRC}"></script>
        </body>
      </html>
    `,
    []
  );

  if (hidden) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: 'rgba(255, 255, 255, 0.96)',
        borderTop: '1px solid #e2e8f0',
        boxShadow: '0 -2px 10px rgba(0, 0, 0, 0.08)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '336px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '2px 8px 0',
          fontSize: '10px',
          color: '#94a3b8',
        }}
      >
        <span>Ad</span>
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label="Hide banner"
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: '0 4px',
            fontSize: '12px',
            lineHeight: 1,
            color: '#64748b',
          }}
        >
          ×
        </button>
      </div>
      <iframe
        title="Shop dashboard banner ad"
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        width={320}
        height={50}
        scrolling="no"
        frameBorder="0"
        style={{
          width: '320px',
          height: '50px',
          marginBottom: '4px',
          border: 'none',
        }}
      />
    </div>
  );
}