"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="message-page">
      <h1>Something went wrong</h1>
      <p>This screen couldn&apos;t load. Please try again.</p>
      <div className="message-actions">
        <button className="btn btn-primary btn-lg" onClick={() => reset()}>
          Try Again
        </button>
        <Link href="/floor" className="btn btn-secondary btn-lg">
          Back to Floor
        </Link>
      </div>
    </div>
  );
}
