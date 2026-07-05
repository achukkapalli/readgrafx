import { createClient } from '@supabase/supabase-js';
import { generateImage } from './lib/imageProvider';

export async function generatePortraitForSnapshot(snapshotId: string, characterName: string, description: string, artStyle: string) {
  const prompt = `${artStyle} character portrait. ${characterName}: ${description}.`;
  const { imageBuffer } = await generateImage(prompt);

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const storagePath = `${snapshotId}.png`;
  await supabase.storage.from('portraits').upload(storagePath, imageBuffer, { contentType: 'image/png', upsert: true });
  const { data: publicUrlData } = supabase.storage.from('portraits').getPublicUrl(storagePath);

  await supabase.from('character_snapshots').update({ portrait_url: publicUrlData.publicUrl }).eq('id', snapshotId);
}
