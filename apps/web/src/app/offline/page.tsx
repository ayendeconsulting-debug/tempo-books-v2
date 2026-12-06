'use client';

export default function OfflinePage() {
  return (
    <div style={{
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      background: 'hsl(var(--background))',
      color: 'hsl(var(--foreground))',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      padding: '24px',
    }}>
      <div style={{
        background: 'hsl(var(--card))',
        borderRadius: '16px',
        padding: '40px 32px',
        maxWidth: '360px',
        width: '100%',
        textAlign: 'center',
        border: '1px solid hsl(var(--border))',
      }}>
        <div style={{
          width: '56px',
          height: '56px',
          background: 'hsl(var(--primary))',
          borderRadius: '14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px',
        }}>
          <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
            <rect x="1" y="18" width="5" height="10" rx="1.5" fill="white" opacity={0.5}/>
            <rect x="12" y="12" width="5" height="16" rx="1.5" fill="white" opacity={0.75}/>
            <rect x="23" y="4" width="5" height="24" rx="1.5" fill="white"/>
          </svg>
        </div>
        <h1 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '8px' }}>
          You&apos;re offline
        </h1>
        <p style={{ fontSize: '14px', color: 'hsl(var(--muted-foreground))', lineHeight: 1.6, marginBottom: '24px' }}>
          Tempo Books requires an internet connection to sync your transactions and reports.
          Please check your connection and try again.
        </p>
        <button
          onClick={() => window.location.reload()}
          style={{
            background: 'hsl(var(--primary))',
            color: 'hsl(var(--primary-foreground))',
            border: 'none',
            borderRadius: '8px',
            padding: '10px 24px',
            fontSize: '14px',
            fontWeight: 500,
            cursor: 'pointer',
            fontFamily: 'inherit',
          }}
        >
          Try again
        </button>
      </div>
    </div>
  );
}
