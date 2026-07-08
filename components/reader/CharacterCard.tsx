import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export function CharacterCard({
  name,
  description,
  portraitUrl,
}: {
  name: string;
  description: string;
  portraitUrl: string | null;
}) {
  return (
    <div className="flex gap-4 rounded-xl border border-border bg-card p-4">
      <div className="shrink-0 rounded-full ring-2 ring-secondary ring-offset-2 ring-offset-card">
        <Avatar className="size-16">
          {portraitUrl && <AvatarImage src={portraitUrl} alt={name} />}
          <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
      </div>
      <div>
        <div className="font-sans font-semibold">{name}</div>
        <div className="mt-1 font-serif text-sm text-muted-foreground">{description}</div>
      </div>
    </div>
  );
}
