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
    <article className="group">
      <div className="mb-6 aspect-square w-full overflow-hidden border border-border bg-muted transition-all duration-500 group-hover:-translate-y-1">
        {portraitUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={portraitUrl}
            alt={name}
            className="h-full w-full object-cover transition-transform duration-700 [filter:grayscale(100%)_contrast(120%)_brightness(90%)_sepia(20%)] group-hover:scale-105"
          />
        )}
      </div>
      <h3 className="mb-2 font-serif text-xl font-semibold text-foreground">{name}</h3>
      <p className="font-sans text-sm leading-relaxed text-muted-foreground">{description}</p>
    </article>
  );
}
