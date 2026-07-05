import { createClient } from '@supabase/supabase-js';
import { generateImage } from './lib/imageProvider';
import type { SceneJson } from './extractScene';

export function assembleImagePrompt(scene: SceneJson, characterDescriptions: { name: string; description: string }[], artStyle: string): string {
  const characterBlock = scene.charactersPresent
    .map(name => characterDescriptions.find(c => c.name === name))
    .filter(Boolean)
    .map(c => `${c!.name}: ${c!.description}`)
    .join('; ');
  return `${artStyle}. Setting: ${scene.setting}. Lighting: ${scene.lighting}. Mood: ${scene.mood}. Action: ${scene.keyVisualAction}. Characters: ${characterBlock}.`;
}

export async function generateAndStoreIllustration(
  bookId: string,
  chunkId: string,
  scene: SceneJson,
  characterDescriptions: { name: string; description: string }[],
  artStyle: string,
  justification: string
) {
  const prompt = assembleImagePrompt(scene, characterDescriptions, artStyle);
  const { imageBuffer, providerResponse } = await generateImage(prompt);
  // providerResponse.steps embeds the same base64 image bytes as imageBuffer (output_image
  // is just an SDK-derived accessor over steps) — store only identifying metadata here,
  // not the full interaction, or every row duplicates its own image into Postgres.
  const { id, model, status, created } = providerResponse as { id?: string; model?: string; status?: string; created?: string };
  const providerMetadata = { id, model, status, created };

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const storagePath = `${bookId}/${chunkId}.png`;
  const { error: uploadErr } = await supabase.storage.from('illustrations').upload(storagePath, imageBuffer, { contentType: 'image/png', upsert: true });
  if (uploadErr) throw uploadErr;

  const { data: publicUrlData } = supabase.storage.from('illustrations').getPublicUrl(storagePath);

  const { data: illustration, error: insertErr } = await supabase
    .from('illustrations')
    .insert({
      book_id: bookId,
      chunk_id: chunkId,
      image_url: publicUrlData.publicUrl,
      justification,
      image_provider: process.env.IMAGE_PROVIDER,
      provider_response: providerMetadata,
    })
    .select()
    .single();
  if (insertErr) throw insertErr;

  return { illustrationId: illustration.id as string };
}
