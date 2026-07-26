import Link from 'next/link';
import { ThemeToggle } from '@/components/reader/ThemeToggle';

export default function ReaderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-20 w-full max-w-[1200px] items-center justify-between px-5 md:px-16">
          <Link href="/library" className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            ReadGrafX
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="mt-24 border-t border-border">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col items-center gap-2 px-5 py-12 text-center md:px-16">
          <span className="font-serif text-lg font-semibold text-foreground">ReadGrafX</span>
          <p className="font-sans text-xs text-muted-foreground">Digital ink on physical paper.</p>
        </div>
      </footer>
    </div>
  );
}
