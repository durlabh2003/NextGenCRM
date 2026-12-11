"use client";

// Shown when even the app layout fails (for example the database is unreachable), instead of a blank "Application error".
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f8fafc", margin: 0 }}>
        <main style={{ maxWidth: 420, margin: "15vh auto", padding: 24, background: "#fff", border: "1px solid #fecaca", borderRadius: 12, textAlign: "center" }}>
          <h1 style={{ fontSize: 18, margin: "0 0 8px", color: "#0f172a" }}>We couldn&apos;t load this page</h1>
          <p style={{ fontSize: 14, color: "#64748b", margin: 0 }}>
            The server could not reach the database or hit an unexpected error. Please try again in a minute.
          </p>
          {error.digest && <p style={{ fontSize: 12, color: "#94a3b8" }}>Reference: {error.digest}</p>}
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 16 }}>
            <button onClick={reset} style={{ background: "#4f46e5", color: "#fff", border: 0, borderRadius: 8, padding: "8px 16px", fontSize: 14, cursor: "pointer" }}>
              Try again
            </button>
            <a href="/api/health" style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 16px", fontSize: 14, color: "#334155", textDecoration: "none" }}>
              Check connection
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
