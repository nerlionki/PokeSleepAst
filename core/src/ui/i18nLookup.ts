// Translations come only from the installed resource snapshot. Missing entries retain the Chinese source.
export type Catalog = {
  schemaVersion?: number;
  aliases?: Record<string, string>;
  locales?: Record<string, { messages?: Record<string, unknown> }>;
};

export function readCatalog(meta: unknown): Catalog | undefined {
  if (!meta || typeof meta !== 'object' || !('i18n' in meta)) return;
  const i18n = (meta as { i18n?: Catalog }).i18n;
  return i18n?.schemaVersion === 1 ? i18n : undefined;
}

type Values = Readonly<Record<string, string | number>>;

export function hasInterfaceTranslations(
  data: Catalog | undefined,
  next: string
): boolean {
  if (next === 'zh-CN') return true;
  const label = data?.locales?.[next]?.messages?.['界面语言'];
  return typeof label === 'string' && !!label.trim();
}

const catalogKey = /^(?:活动标题|活动礼包)#/;

export function fill(result: string, values?: Values): string {
  return values
    ? result.replace(/\{(\w+)\}/g, (token, name: string) =>
        Object.hasOwn(values, name) ? String(values[name]) : token
      )
    : result;
}

export function translate(
  data: Catalog | undefined,
  language: string,
  key = '',
  values?: Values,
  scope?: string
): string {
  const aliases = data?.aliases;
  const alias =
    aliases && Object.hasOwn(aliases, key) ? aliases[key] : undefined;
  const source = typeof alias === 'string' && alias.trim() ? alias : key;
  const messages =
    language !== 'zh-CN' ? data?.locales?.[language]?.messages : undefined;
  // A display string can alias back to 活动标题#… / 活动礼包#…. Follow that only when
  // the locale actually has a translation; otherwise the raw key would replace the text.
  if (catalogKey.test(source) && !catalogKey.test(key)) {
    const via = messages?.[source];
    return fill(typeof via === 'string' && via.trim() ? via : key, values);
  }
  const lookup = source.includes('\n')
    ? source.replace(/\s+/g, ' ').trim()
    : source;
  const lookupMessage = (name: string) => {
    const value = messages && Object.hasOwn(messages, name) ? messages[name] : undefined;
    return typeof value === 'string' && value.trim() ? value : undefined;
  };
  const result = (scope ? lookupMessage(lookup + '#' + scope) : undefined)
    ?? lookupMessage(lookup) ?? source;
  return fill(result, values);
}
