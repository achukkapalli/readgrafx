import Link from 'next/link';
import { ThemeToggle } from '@/components/reader/ThemeToggle';

export default function ReaderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/library" className="font-sans text-lg font-bold">
            ReadGrafX
          </Link>
          <ThemeToggle />
        </div>
      </header>
      {children}
    </div>
  );
}
