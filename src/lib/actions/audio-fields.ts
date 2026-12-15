import { Property } from '@activepieces/pieces-framework';

// Current public API catalog; older models are retained for existing workflows.
export const model = Property.StaticDropdown({
  displayName: 'Model', required: true, defaultValue: 'chirp-v6',
  options: { options: [
    { label: 'Suno v6', value: 'chirp-v6' },
    { label: 'Suno v6 Mini', value: 'chirp-v6-mini' },
    { label: 'Suno v6 Wild', value: 'chirp-v6-wild' },
    { label: 'Suno v6.1', value: 'chirp-v6.1' },
    { label: 'Suno v6.1 Wild', value: 'chirp-v6.1-wild' },
    { label: 'Suno v5.5 (legacy)', value: 'chirp-v5-5' },
    { label: 'Suno v5 (legacy)', value: 'chirp-v5' },
    { label: 'Suno v4.5 Plus (legacy)', value: 'chirp-v4-5-plus' },
    { label: 'Suno v4.5 (legacy)', value: 'chirp-v4-5' },
    { label: 'Suno v4 (legacy)', value: 'chirp-v4' },
    { label: 'Suno v3.5 (legacy)', value: 'chirp-v3-5' },
    { label: 'Suno v3 (legacy)', value: 'chirp-v3-0' },
  ] },
});

export const instrumental = Property.Checkbox({
  displayName: 'Instrumental only', required: false, defaultValue: false,
});

export const lyric = Property.LongText({
  displayName: 'Lyrics', required: false,
  description: 'Exact lyrics in custom mode. Leave empty when using a lyric prompt or instrumental music.',
});

export const lyricPrompt = Property.LongText({
  displayName: 'Lyric prompt', required: false,
  description: 'Describe the lyrics to generate; only used when exact lyrics are empty.',
});

export const style = Property.ShortText({ displayName: 'Music style', required: false });
export const title = Property.ShortText({ displayName: 'Title', required: false });

export function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export function checkLength(value: string | undefined, max: number, label: string): void {
  if (value && Array.from(value).length > max) throw new Error(`${label} must be at most ${max} characters.`);
}

export function customFields(values: {
  lyric?: string; lyricPrompt?: string; style?: string; title?: string; instrumental?: boolean;
}): Record<string, unknown> {
  const lyrics = optionalText(values.lyric);
  const prompt = optionalText(values.lyricPrompt);
  if (!values.instrumental && !lyrics && !prompt) {
    throw new Error('Custom vocal music requires lyrics or a lyric prompt.');
  }
  if (values.instrumental && (lyrics || prompt)) {
    throw new Error('Remove lyrics and lyric prompt for instrumental music.');
  }
  const style = optionalText(values.style);
  const title = optionalText(values.title);
  checkLength(lyrics, 5000, 'Lyrics');
  checkLength(style, 1000, 'Music style');
  checkLength(title, 100, 'Title');
  return {
    ...(lyrics ? { lyric: lyrics } : {}),
    ...(prompt && !lyrics ? { lyric_prompt: prompt } : {}),
    ...(style ? { style } : {}),
    ...(title ? { title } : {}),
  };
}
