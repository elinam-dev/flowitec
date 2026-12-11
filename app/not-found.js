import Link from 'next/link';

export const metadata = {
  title: 'Page Not Found',
  robots: { index: false },
};

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-20">
      <div className="text-center max-w-lg">
        <p className="text-sm font-semibold text-primary mb-2">404</p>
        <h1 className="text-3xl font-bold mb-4">Page not found</h1>
        <p className="text-muted-foreground mb-8">
          This page may have moved, or the vacancy you were looking for may have closed.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn primary">Home</Link>
          <Link href="/products" className="btn">Products</Link>
          <Link href="/careers" className="btn">Careers</Link>
        </div>
      </div>
    </div>
  );
}
