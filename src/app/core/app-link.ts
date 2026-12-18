/** The full link to a page in the app, to share. `path` starts with "/" (hash routing). */
export function appLink(path: string): string {
  return `${document.baseURI.replace(/#.*$/, '')}#${path}`;
}

/** `url` if it is a path in the app, never an external address; else `fallback`. */
export function safeUrl(url: string | undefined, fallback: string): string {
  return url && url.startsWith('/') && !url.startsWith('//') ? url : fallback;
}
