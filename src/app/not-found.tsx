import Link from "next/link";

export default function NotFound() {
  return (
    <div className="message-page">
      <h1>Page not found</h1>
      <p>That screen doesn&apos;t exist.</p>
      <div className="message-actions">
        <Link href="/floor" className="btn btn-primary btn-lg">
          Back to Floor
        </Link>
      </div>
    </div>
  );
}
