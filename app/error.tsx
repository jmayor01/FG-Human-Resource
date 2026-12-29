"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="narrow">
      <h1>This page couldn&apos;t load</h1>
      <p>Check the internet connection, then try again.</p>
      <button className="btn" onClick={reset}>Try again</button>
    </main>
  );
}
